// Quiz Event (2026-11-28): the game's quiz routes on the player's site session, reached through Support / VIP's routes
// once the POST's Origin, JSON type, session and CSRF token were checked (vip/siteVip.ts):
//
// - `POST /api/quiz/me` `{eventId}`: 200 the account's place (QuizMeView); 600 calls an hour per account.
// - `POST /api/quiz/join` `{eventId, character}` (the character's idPlayer number): 200 `{joined, repeat, registered}`,
//   409 `{error: 'closed' | 'started' | 'character' | 'off'}`; 60 an hour.
// - `POST /api/quiz/answer` `{eventId, position, choice}`: 200 right / winner / wrong / timeout, 409 `{error: 'answered' |
//   'position' | 'not_active' | 'not_running'}`; 200 an hour.
// Bodies are 256 bytes at most; a bad number is `400 {error:'invalid', field}`; too many calls `429 {error:'too_many'}`.
// One log line per refusal of `join`: `quiz <address> <account> join <error>`. The public state is GET /api/quiz/public
// (server.ts, no session).

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import { readBody } from '../server';
import { logWord, parseObject, refuseUnread, send } from '../vip/siteVip';
import type { QuizEngine } from './quizEngine';

export const QUIZ_ME_PER_HOUR = 600;
export const QUIZ_JOINS_PER_HOUR = 60;
export const QUIZ_ANSWERS_PER_HOUR = 200;
const BODY_LIMIT = 256;

export type QuizRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string, account: string) => Promise<boolean>;

export interface QuizRouteDeps {
  engine: QuizEngine;
  meByAccount: HourlyLimit;
  joinsByAccount: HourlyLimit;
  answersByAccount: HourlyLimit;
  log: Logger;
}

const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function quizRoutes(deps: QuizRouteDeps): QuizRoutes {
  const { engine, log } = deps;
  return async (req, res, path, address, account) => {
    if (path !== '/api/quiz/me' && path !== '/api/quiz/join' && path !== '/api/quiz/answer') return false;
    const read = await readBody(req, BODY_LIMIT);
    if (!read.whole || read.body.length > BODY_LIMIT) {
      refuseUnread(req, res, 413, { error: 'size' });
      return true;
    }
    const body = parseObject(read.body);
    if (body === undefined) {
      send(res, 400, { error: 'invalid' });
      return true;
    }
    const invalid = (field: string): true => {
      send(res, 400, { error: 'invalid', field });
      return true;
    };
    const { eventId } = body;
    if (!whole(eventId, 1, 2 ** 31 - 1)) return invalid('eventId');
    const limit = path === '/api/quiz/me' ? deps.meByAccount : path === '/api/quiz/join' ? deps.joinsByAccount : deps.answersByAccount;
    if (path === '/api/quiz/me') {
      if (!limit.allows(account)) {
        send(res, 429, { error: 'too_many' });
        return true;
      }
      limit.add(account);
      send(res, 200, await engine.me(account, eventId));
      return true;
    }
    if (path === '/api/quiz/join') {
      const { character } = body;
      if (!whole(character, 1, 9_999_999)) return invalid('character');
      if (!limit.allows(account)) {
        send(res, 429, { error: 'too_many' });
        return true;
      }
      limit.add(account);
      const joined = await engine.join(account, eventId, String(character).padStart(7, '0'));
      if (!joined.ok) {
        log.info(`quiz ${address} ${logWord(account)} join ${joined.error}`);
        send(res, 409, { error: joined.error });
        return true;
      }
      send(res, 200, { joined: true, repeat: joined.repeat, registered: joined.registered });
      return true;
    }
    const { position, choice } = body;
    if (!whole(position, 1, 20)) return invalid('position');
    if (!whole(choice, 0, 3)) return invalid('choice');
    if (!limit.allows(account)) {
      send(res, 429, { error: 'too_many' });
      return true;
    }
    limit.add(account);
    const answer = await engine.answer(account, eventId, position, choice);
    if (!answer.ok) {
      if (answer.error === 'invalid') return invalid('choice');
      send(res, 409, { error: answer.error });
      return true;
    }
    const { ok: _ok, ...rest } = answer;
    send(res, 200, rest);
    return true;
  };
}
