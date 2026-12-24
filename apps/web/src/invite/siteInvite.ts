// Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md): the panel's routes, on the
// player's site session (the game opens it at login; the Free & VIP page has its own login), reached through Support /
// VIP's routes once the POST's Origin, JSON type, session and CSRF token were checked (vip/siteVip.ts):
//
// - `POST /api/invite/status` `{}`: `200 {on: true, code, shareClaimed, welcome, invited, reached, paidThisWeek, claimable,
//   perWeek, level, hasCharacter}`, or `200 {on: false}` while the feature is off (nothing is read or made). It makes the
//   account's invite code the first time, gives the browser its `fw_inv` cookie when it has none, and, at most once a
//   minute per account, looks whether the friends still waiting have a character of the level now.
// - `POST /api/invite/claim` `{kind: 'share' | 'welcome' | 'friend', character?, requestId}`: `200 {ok, claimId, repeat}`;
//   the capsule goes by in-game mail, right after the answer and, if that fails, by the mail job within 5 minutes. With
//   `character` (the game) it goes to that character (checked to be the account's); without (the site) the mail
//   procedure chooses the online or most played one. Refusals: `400 {error:'invalid', field}`, `409 {error: 'nothing' |
//   'limit' | 'character' | 'no_character'}`, `429 {error:'too_many'}`, `503 {error:'off'}`.
// Nobody checks that a post was made: the share reward is a weekly gift for pressing a share button (owner 2026-12-25).
// Limits: 400 status calls and 30 claim presses an hour per account (a repeat not counted).
//
// One log line per claim: `invite <address> <account> claim <kind> <what>`.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import { readBody } from '../server';
import { logWord, parseObject, refuseUnread, send } from '../vip/siteVip';
import { inviteBrowserOf, newInviteCookie } from './inviteCookie';
import { INVITE_FRIENDS_PER_WEEK, INVITE_LEVEL, newCode as randomCode, weekOf } from './inviteRules';
import type { InviteKind } from './inviteRules';
import type { InviteSiteStore, InviteState } from './inviteStore';

export const INVITE_STATUS_PER_HOUR = 400;
export const INVITE_CLAIMS_PER_HOUR = 30;
/** The friends looked at per look, oldest first. */
export const FRIENDS_CHECKED_PER_OPEN = 50;
/** One account's waiting friends are looked at this often at most. */
export const FRIEND_CHECK_EVERY_MS = 60_000;
const CODE_TRIES = 3;
const BODY_LIMIT = 256;
/** The accounts whose last look is remembered; past it the oldest half is forgotten (they are just looked at again). */
const MAX_REMEMBERED = 20_000;

export type InviteRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string, account: string) => Promise<boolean>;

export interface InviteRouteDeps {
  store: InviteSiteStore;
  /** The feature's switch (INVITE_FRIENDS=on in the --env file, inviteSetting.ts). */
  on(): boolean;
  /** The site is on https: the cookie is Secure. */
  secure: boolean;
  statusByAccount: HourlyLimit;
  claimsByAccount: HourlyLimit;
  /** Mails the claim's reward now (inviteDelivery.ts deliverInviteClaim). A failure only waits for the mail job. */
  deliver(claimId: number): Promise<void>;
  log: Logger;
  now(): number;
  newCode?: () => string;
}

const KINDS: Record<string, InviteKind> = { share: 'S', welcome: 'W', friend: 'F' };
const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

export function inviteRoutes(deps: InviteRouteDeps): InviteRoutes {
  const { store, log } = deps;
  const makeCode = deps.newCode ?? randomCode;
  const lastLook = new Map<string, number>();
  /** Where an account's next look starts among its waiting friends: a page a look, so friends who never level do not hide the later ones. */
  const nextSkip = new Map<string, number>();

  /** True when the account's friends are due a look; the look is counted now, so two calls at once make one. */
  const due = (account: string, now: number): boolean => {
    const key = account.toLowerCase();
    const last = lastLook.get(key);
    if (last !== undefined && now - last < FRIEND_CHECK_EVERY_MS) return false;
    if (lastLook.size >= MAX_REMEMBERED) {
      let drop = MAX_REMEMBERED / 2;
      for (const old of lastLook.keys()) {
        if (drop-- <= 0) break;
        lastLook.delete(old);
      }
    }
    lastLook.delete(key);
    lastLook.set(key, now);
    return true;
  };

  const readState = async (account: string, address: string, browser: string, week: string): Promise<InviteState> => {
    for (let tries = 0; tries < CODE_TRIES; tries++) {
      const state = await store.state({ account, newCode: makeCode(), address, browser, week, perWeek: INVITE_FRIENDS_PER_WEEK });
      if (state !== 'code_taken') return state;
    }
    throw new Error('invite: no free invite code after three tries');
  };

  return async (req, res, path, address, account) => {
    const claiming = path === '/api/invite/claim';
    if (!claiming && path !== '/api/invite/status') return false;
    const { body: raw, whole } = await readBody(req, BODY_LIMIT);
    if (!whole || raw.length > BODY_LIMIT) {
      refuseUnread(req, res, 413, { error: 'size' });
      return true;
    }
    const body = parseObject(raw);
    if (body === undefined) {
      send(res, 400, { error: 'invalid' });
      return true;
    }
    if (!deps.on()) {
      send(res, claiming ? 503 : 200, claiming ? { error: 'off' } : { on: false });
      return true;
    }
    const now = deps.now();
    const week = weekOf(now);

    if (!claiming) {
      if (!deps.statusByAccount.allows(account)) {
        send(res, 429, { error: 'too_many' });
        return true;
      }
      deps.statusByAccount.add(account);
      let browser = inviteBrowserOf(req.headers.cookie);
      const headers: Record<string, string> = {};
      if (browser === '') {
        const cookie = newInviteCookie(deps.secure);
        browser = cookie.id;
        headers['Set-Cookie'] = cookie.header;
      }
      let state = await readState(account, address, browser, week);
      if (due(account, now)) {
        const key = account.toLowerCase();
        const skip = nextSkip.get(key) ?? 0;
        const friends = await store.waiting(account, FRIENDS_CHECKED_PER_OPEN, skip);
        let stamped = 0;
        for (const friend of friends) {
          const level = await store.level(friend);
          if (level !== null && level >= INVITE_LEVEL) {
            await store.reached(account, friend);
            stamped++;
          }
        }
        // a stamped friend leaves the list, so the next page starts after the ones still waiting; a short page was the last
        if (friends.length < FRIENDS_CHECKED_PER_OPEN) nextSkip.delete(key);
        else {
          if (nextSkip.size >= MAX_REMEMBERED) nextSkip.clear();
          nextSkip.set(key, skip + friends.length - stamped);
        }
        if (stamped > 0) state = await readState(account, address, browser, week);
      }
      const hasCharacter = (await store.level(account)) !== null;
      send(res, 200, { on: true, ...state, perWeek: INVITE_FRIENDS_PER_WEEK, level: INVITE_LEVEL, hasCharacter }, headers);
      return true;
    }

    const { character, requestId } = body;
    const kind = typeof body.kind === 'string' ? KINDS[body.kind] : undefined;
    if (kind === undefined) {
      send(res, 400, { error: 'invalid', field: 'kind' });
      return true;
    }
    if (character !== undefined && (typeof character !== 'number' || !Number.isInteger(character) || character < 1 || character > 9_999_999)) {
      send(res, 400, { error: 'invalid', field: 'character' });
      return true;
    }
    if (typeof requestId !== 'string' || !/^[\x21-\x7e]{1,64}$/.test(requestId)) {
      send(res, 400, { error: 'invalid', field: 'requestId' });
      return true;
    }
    const who = `invite ${address} ${logWord(account)} claim ${kind}`;
    if (!deps.claimsByAccount.allows(account)) {
      log.info(`${who} too_many`);
      send(res, 429, { error: 'too_many' });
      return true;
    }
    let idPlayer: string | null = null;
    if (character !== undefined) {
      idPlayer = String(character).padStart(7, '0');
      if ((await store.character(account, idPlayer)) === undefined) {
        deps.claimsByAccount.add(account);
        log.info(`${who} character`);
        send(res, 409, { error: 'character' });
        return true;
      }
    } else if ((await store.level(account)) === null) {
      // the site has no character to name: the mail procedure chooses one, so the account must have one
      deps.claimsByAccount.add(account);
      log.info(`${who} no_character`);
      send(res, 409, { error: 'no_character' });
      return true;
    }
    const answer = await store.claim({ account, kind, requestId, idPlayer, address, week, perWeek: INVITE_FRIENDS_PER_WEEK });
    if (!(answer.ok && answer.repeat)) deps.claimsByAccount.add(account);
    if (!answer.ok) {
      log.info(`${who} ${answer.refused}`);
      send(res, 409, { error: answer.refused });
      return true;
    }
    log.info(`${who} ${answer.claimId} ${answer.repeat ? 'repeat' : 'ok'}`);
    // the answer first: a slow mail write must never turn a claimed reward into "can't reach"; the mail follows at once,
    // and the mail job writes it within 5 minutes when this fails
    send(res, 200, { ok: true, claimId: answer.claimId, repeat: answer.repeat });
    if (!answer.repeat) {
      const claimId = answer.claimId;
      void Promise.resolve().then(() => deps.deliver(claimId)).catch((error: unknown) => {
        log.warn(`invite: claim ${claimId} not mailed now (the mail job tries again): ${message(error)}`);
      });
    }
    return true;
  };
}
