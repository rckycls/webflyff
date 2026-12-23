// VIP Drops (custom, owner 2026-12-23): the game's VIP Drops window's routes and the GM Panel's tab's, on the player's site
// session, reached through Support / VIP's routes once the POST's Origin, JSON type, session and CSRF token were checked
// (vip/siteVip.ts):
//
// - `POST /api/vipdrops/state` `{}`: `200 {vip, perDay, random, nextSec, drops, pool}`: the live VIP level (0: none), whether
//   random drops are on, the seconds to the next one (null: no time yet, or no VIP), the account's drops (the open ones
//   first), and for an account without VIP the random list, to show it locked.
// - `POST /api/vipdrops/claim` `{drop, character, requestId}`: `200 {ok, repeat}`; the item goes to the character by in-game
//   mail, right after the answer. Refusals: `400 {error:'invalid', field}`, `409 {error: 'gone' | 'no_vip' | 'character'}`.
// - `POST /api/vipdrops/gm` `{op, character, ...}`: full administrators only (the letter the character plays with is P, read
//   from the database each time; else 403). Every answer is the tab's whole list `{perDay, vips, pool, sends}`:
//     `list`; `perDay` `{perDay}`; `add` `{itemId, count, rarity}`; `remove` `{itemId}`;
//     `send` `{target, name, itemId, count, requestId}`: also `sentTo`. Refusals: `409 {error: 'full' | 'no_player' | 'nobody'}`.
// Limits, an hour per account: 400 states, 60 claim presses, 600 GM calls.
//
// One log line per claim and GM change: `vipdrops <address> <account> <what>`.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { gameAuthority } from '@flyffweb/protocol';
import type { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import { readBody } from '../server';
import { logWord, parseObject, refuseUnread, send } from '../vip/siteVip';
import { MAX_COUNT, MAX_PER_DAY } from './dropStore';
import type { DropAdminStore, DropSiteStore, Rarity, SendTarget } from './dropStore';

export const DROP_STATES_PER_HOUR = 400;
export const DROP_CLAIMS_PER_HOUR = 60;
export const DROP_GM_PER_HOUR = 600;
const BODY_LIMIT = 512;
/** AUTH_ADMINISTRATOR, the GM Panel's full game master. */
const ADMINISTRATOR = 'P';

export type DropRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string, account: string) => Promise<boolean>;

export interface DropRouteDeps {
  site: DropSiteStore;
  admin: DropAdminStore;
  statesByAccount: HourlyLimit;
  claimsByAccount: HourlyLimit;
  gmByAccount: HourlyLimit;
  /** Mails a claimed drop now (dropJob.ts deliverDrop). A failure only waits for the job. */
  deliver(dropId: number): Promise<void>;
  log: Logger;
}

const whole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const isRequestId = (value: unknown): value is string => typeof value === 'string' && /^[\x21-\x7e]{1,64}$/.test(value);
const MAX_INT = 2_147_483_647;

export function dropRoutes(deps: DropRouteDeps): DropRoutes {
  const { site, admin, log } = deps;

  const claim = async (res: ServerResponse, body: Record<string, unknown>, who: string, address: string, account: string): Promise<void> => {
    const { drop, character, requestId } = body;
    if (!whole(drop, 1, MAX_INT)) return send(res, 400, { error: 'invalid', field: 'drop' });
    if (!whole(character, 1, 9_999_999)) return send(res, 400, { error: 'invalid', field: 'character' });
    if (!isRequestId(requestId)) return send(res, 400, { error: 'invalid', field: 'requestId' });
    if (!deps.claimsByAccount.allows(account)) return send(res, 429, { error: 'too_many' });
    deps.claimsByAccount.add(account);
    const idPlayer = String(character).padStart(7, '0');
    const characterName = await site.character(account, idPlayer);
    if (characterName === undefined) return send(res, 409, { error: 'character' });
    const answer = await site.claim({ account, dropId: drop, requestId, idPlayer, characterName, address });
    log.info(`${who} claim ${drop} ${answer.ok ? (answer.repeat ? 'repeat' : 'ok') : answer.refused} for ${logWord(characterName)}`);
    if (!answer.ok) return send(res, 409, { error: answer.refused });
    // the answer first: a slow mail must never turn a claimed drop into "can't reach"
    send(res, 200, { ok: true, repeat: answer.repeat });
    if (!answer.repeat) void deps.deliver(drop);
  };

  const gm = async (res: ServerResponse, body: Record<string, unknown>, who: string, account: string): Promise<void> => {
    if (!deps.gmByAccount.allows(account)) return send(res, 429, { error: 'too_many' });
    deps.gmByAccount.add(account);
    const { op, character } = body;
    if (!whole(character, 1, 9_999_999)) return send(res, 400, { error: 'invalid', field: 'character' });
    const [letter, playing] = await Promise.all([admin.letter(account), admin.findCharacter({ idPlayer: String(character).padStart(7, '0') })]);
    if (letter === undefined || playing === undefined || playing.account.toLowerCase() !== account.toLowerCase()
      || gameAuthority(letter, playing.letter) !== ADMINISTRATOR) {
      log.warn(`${who} gm refused`);
      return send(res, 403, { error: 'not_gm' });
    }
    const invalid = (field: string): void => send(res, 400, { error: 'invalid', field });
    const list = async (extra: Record<string, unknown> = {}): Promise<void> => send(res, 200, { ...(await admin.list()), ...extra });

    if (op === 'list') return list();
    if (op === 'perDay') {
      if (!whole(body.perDay, 0, MAX_PER_DAY)) return invalid('perDay');
      await admin.setPerDay(body.perDay);
      log.info(`${who} gm ${body.perDay} random drops a day`);
      return list();
    }
    const itemId = body.itemId;
    if (!whole(itemId, 1, MAX_INT)) return invalid('itemId');
    if (op === 'remove') {
      await admin.removePool(itemId);
      log.info(`${who} gm removed ${itemId} from the random list`);
      return list();
    }
    const count = body.count;
    if (!whole(count, 1, MAX_COUNT)) return invalid('count');
    if (op === 'add') {
      if (!whole(body.rarity, 1, 3)) return invalid('rarity');
      if (!(await admin.savePool({ itemId, count, rarity: body.rarity as Rarity }, account))) return send(res, 409, { error: 'full' });
      log.info(`${who} gm added ${itemId} x${count} (rarity ${body.rarity}) to the random list`);
      return list();
    }
    if (op === 'send') {
      const { target, name, requestId } = body;
      if (!whole(target, 0, 4) && target !== 9) return invalid('target');
      if (!isRequestId(requestId)) return invalid('requestId');
      let to: { account: string; name: string } | null = null;
      if (target === 9) {
        if (typeof name !== 'string' || name.trim() === '' || name.length > 32) return invalid('name');
        to = (await admin.findCharacter({ name: name.trim() })) ?? null;
        if (to === null) return send(res, 409, { error: 'no_player' });
      }
      const sentTo = await admin.send({ requestId, by: account, target: target as SendTarget, account: to?.account ?? null, name: to?.name ?? null, itemId, count });
      log.info(`${who} gm sent ${itemId} x${count} to ${target === 9 ? logWord(to!.name) : target === 0 ? 'all' : `vip${target}`}: ${sentTo}`);
      if (sentTo === 0) return send(res, 409, { error: 'nobody' });
      return list({ sentTo });
    }
    return invalid('op');
  };

  return async (req, res, path, address, account) => {
    if (path !== '/api/vipdrops/state' && path !== '/api/vipdrops/claim' && path !== '/api/vipdrops/gm') return false;
    const { body: raw, whole: all } = await readBody(req, BODY_LIMIT);
    if (!all || raw.length > BODY_LIMIT) {
      refuseUnread(req, res, 413, { error: 'size' });
      return true;
    }
    const body = parseObject(raw);
    const who = `vipdrops ${address} ${logWord(account)}`;
    if (body === undefined) send(res, 400, { error: 'invalid' });
    else if (path === '/api/vipdrops/claim') await claim(res, body, who, address, account);
    else if (path === '/api/vipdrops/gm') await gm(res, body, who, account);
    else if (!deps.statesByAccount.allows(account)) send(res, 429, { error: 'too_many' });
    else {
      deps.statesByAccount.add(account);
      const state = await site.state(account);
      const random = state.perDay > 0 && state.pool.length > 0;
      send(res, 200, { ...state, random, nextSec: random && state.vip > 0 ? state.nextSec : null, pool: state.vip > 0 ? [] : state.pool });
    }
    return true;
  };
}
