// GTOP100 daily vote (2026-11-26, docs/2026-11-26-gtop-vote.md): the game's Vote window's routes, on the player's site
// session (the game opens it at login), reached through Support / VIP's routes once the POST's Origin, JSON type,
// session and CSRF token were checked (vip/siteVip.ts):
//
// - `POST /api/vote/status` `{opened?}`: `200 {state, token, nextAt, waitSec, openedAgoSec, reason, reward, cooldownHours,
//   pendingSec}`. The states, from the database's row (every time on the server's clock):
//     off       the vote is off (no GTOP100_PINGBACK_KEY): nothing is read or made;
//     vote      the account's open vote was never opened: Vote Now opens GTOP100 with its token;
//     pending   Vote Now was pressed under 15 minutes ago and GTOP100 has not said yet;
//     delayed   Vote Now was pressed 15 minutes ago or more and GTOP100 has still not said (an outage, or no vote made);
//               the vote stays open: a late pingback still counts;
//     failed    GTOP100 said the vote did not count (`reason`), after the last Vote Now;
//     ready     GTOP100 said it counted and the last reward is 24 hours old: Claim;
//     cooldown  the last reward is under 24 hours old (`nextAt`, `waitSec`): no vote token is made until then.
//   `opened: true` (sent right after the game opened GTOP100) marks the open vote's Vote Now time.
// - `POST /api/vote/claim` `{character, requestId}`: `200 {ok, claimId, repeat, nextAt, waitSec, reward}`; the reward goes
//   to the character (its idPlayer, checked to be the account's) by in-game mail, right after the answer and, if that
//   fails, by the vote's mail job within 5 minutes. Refusals: `400 {error:'invalid', field}`, `409 {error:
//   'not_verified' | 'cooldown' | 'character', nextAt, waitSec}`, `429 {error:'too_many'}`.
// Limits: 400 status calls an hour per account (the window checks every 20 s while a vote is pending, only while open);
// 30 claim presses an hour per account (a repeat not counted).
//
// One log line per Vote Now and claim: `vote <address> <account> <what>`.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import { readBody } from '../server';
import { logWord, parseObject, refuseUnread, send } from '../vip/siteVip';
import type { VoteSettings } from './voteSettings';
import { newToken as randomToken, VOTE_COOLDOWN_HOURS, VOTE_PENDING_SECONDS, VOTE_REWARD } from './voteStore';
import type { VoteRow, VoteSiteStore } from './voteStore';

export const VOTE_STATUS_PER_HOUR = 400;
export const VOTE_CLAIMS_PER_HOUR = 30;
const BODY_LIMIT = 256;

export type VoteState = 'off' | 'vote' | 'pending' | 'delayed' | 'failed' | 'ready' | 'cooldown';

export type VoteRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string, account: string) => Promise<boolean>;

export interface VoteRouteDeps {
  store: VoteSiteStore;
  settings(): VoteSettings | null;
  statusByAccount: HourlyLimit;
  claimsByAccount: HourlyLimit;
  /** Mails the claim's reward now (voteDelivery.ts deliverVoteClaim). A failure only waits for the mail job. */
  deliver(claimId: number): Promise<void>;
  log: Logger;
  newToken?: () => string;
}

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

/** The window's state from the database's row. */
export function stateOf(row: VoteRow): VoteState {
  const vote = row.vote;
  if (vote === null) return 'cooldown';
  if (vote.verifiedAt !== null) return row.waitSec > 0 ? 'cooldown' : 'ready';
  if (vote.failedAt !== null && (vote.openedAt === null || vote.failedAt >= vote.openedAt)) return 'failed';
  if (vote.openedAt === null) return 'vote';
  return (vote.openedAgoSec ?? 0) < VOTE_PENDING_SECONDS ? 'pending' : 'delayed';
}

const common = { reward: VOTE_REWARD, cooldownHours: VOTE_COOLDOWN_HOURS, pendingSec: VOTE_PENDING_SECONDS };

export function voteRoutes(deps: VoteRouteDeps): VoteRoutes {
  const { store, log } = deps;
  const makeToken = deps.newToken ?? randomToken;
  return async (req, res, path, address, account) => {
    const claiming = path === '/api/vote/claim';
    if (!claiming && path !== '/api/vote/status') return false;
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
    const who = `vote ${address} ${logWord(account)}`;
    if (deps.settings() === null) {
      send(res, claiming ? 503 : 200, claiming ? { error: 'off' } : { state: 'off', token: null, nextAt: null, waitSec: 0, ...common });
      return true;
    }

    if (!claiming) {
      if (!deps.statusByAccount.allows(account)) {
        send(res, 429, { error: 'too_many' });
        return true;
      }
      deps.statusByAccount.add(account);
      const opened = body.opened === true;
      const row = await store.state(account, makeToken(), opened);
      const state = stateOf(row);
      if (opened) log.info(`${who} vote now (${state})`);
      const vote = row.vote;
      send(res, 200, {
        state,
        // the open vote's token, for the GTOP100 link (pingUsername); none once it counted or while waiting 24 hours
        token: vote !== null && vote.verifiedAt === null ? vote.token : null,
        nextAt: row.nextAt, waitSec: row.waitSec,
        openedAgoSec: vote?.openedAgoSec ?? null,
        verified: vote?.verifiedAt !== null && vote?.verifiedAt !== undefined,
        reason: state === 'failed' ? vote?.failReason ?? null : null,
        ...common,
      });
      return true;
    }

    const { character, requestId } = body;
    if (typeof character !== 'number' || !Number.isInteger(character) || character < 1 || character > 9_999_999) {
      send(res, 400, { error: 'invalid', field: 'character' });
      return true;
    }
    if (typeof requestId !== 'string' || !/^[\x21-\x7e]{1,64}$/.test(requestId)) {
      send(res, 400, { error: 'invalid', field: 'requestId' });
      return true;
    }
    if (!deps.claimsByAccount.allows(account)) {
      log.info(`${who} claim too_many`);
      send(res, 429, { error: 'too_many' });
      return true;
    }
    const idPlayer = String(character).padStart(7, '0');
    const characterName = await store.character(account, idPlayer);
    if (characterName === undefined) {
      deps.claimsByAccount.add(account);
      log.info(`${who} claim character`);
      send(res, 409, { error: 'character', nextAt: null, waitSec: 0 });
      return true;
    }
    const answer = await store.claim({ account, requestId, idPlayer, characterName, address });
    if (!(answer.ok && answer.repeat)) deps.claimsByAccount.add(account);
    if (!answer.ok) {
      log.info(`${who} claim ${answer.refused}`);
      send(res, 409, { error: answer.refused, nextAt: answer.nextAt, waitSec: answer.waitSec });
      return true;
    }
    log.info(`${who} claim ${answer.claimId} ${answer.repeat ? 'repeat' : 'ok'} for ${logWord(characterName)}`);
    // the answer first: a slow mail write must never turn a claimed reward into "can't reach"; the mail follows at once,
    // and the mail job writes it within 5 minutes when this fails
    send(res, 200, { ok: true, claimId: answer.claimId, repeat: answer.repeat, nextAt: answer.nextAt, waitSec: answer.waitSec, reward: VOTE_REWARD });
    if (!answer.repeat) {
      const claimId = answer.claimId;
      void Promise.resolve().then(() => deps.deliver(claimId)).catch((error: unknown) => {
        log.warn(`vote: claim ${claimId} not mailed now (the mail job tries again): ${message(error)}`);
      });
    }
    return true;
  };
}
