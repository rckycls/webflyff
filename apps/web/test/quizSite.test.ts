// Quiz Event (2026-11-28): the game's routes (POST /api/quiz/me|join|answer on the player's site session) and the public
// GET /api/quiz/public, on the real web server with the real engine on the memory quiz store and a fake clock.

import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { hashPassword, PREREG_OFF } from '@flyffweb/protocol';
import type { AccountStore } from '../src/accountStore';
import { SessionBook } from '../src/admin/sessions';
import { HourlyLimit } from '../src/hourlyLimit';
import { QuizEngine } from '../src/quiz/quizEngine';
import { manilaInstant } from '../src/quiz/quizTime';
import { quizRoutes } from '../src/quiz/siteQuiz';
import { RefusalLog } from '../src/refusalLog';
import { createWebServer } from '../src/server';
import { SiegeCache } from '../src/siege';
import { SignUpBook } from '../src/signUpBook';
import { StatusCache } from '../src/status';
import { TicketBook } from '../src/ticket';
import { siteVipRoutes } from '../src/vip/siteVip';
import { VipFiles } from '../src/vip/vipFiles';
import { testConfig } from './support/adminDeps';
import { MemoryQuizStore } from './support/memoryQuizStore';
import { MemoryVipStore, siteView } from './support/memoryVipStore';

const ORIGIN = testConfig.siteOrigin;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = '2026-12-01';
const at = (time: string, plusMs = 0): number => manilaInstant(DAY, time) + plusMs;
const servers: Server[] = [];
const dirs: string[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const accountStore: AccountStore = {
  create: async () => 1, onlineCount: async () => 0,
  siegeWeekly: async () => ({ champion: null, mvp: null, endedAt: null, expiresAt: null }), siegeRanking: async () => [],
};

async function start(o: { quiz?: boolean; meLimit?: number } = {}) {
  const clock = { now: at('06:44') };
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), warn: (line: string) => lines.push(line) };
  const clockFn = () => clock.now;
  const vip = new MemoryVipStore([
    { account: 'tester1', passwordHash: hashPassword('password-one') },
    { account: 'tester2', passwordHash: hashPassword('password-two') },
  ], clockFn);
  const store = new MemoryQuizStore([
    { account: 'tester1', idPlayer: '0000001', name: 'Alpha' },
    { account: 'tester2', idPlayer: '0000002', name: 'Beta' },
  ]);
  store.addQuestions(30);
  const rewards: number[] = [];
  const engine = new QuizEngine({ store, log, clock: clockFn, onReward: (id) => rewards.push(id) });
  const dir = mkdtempSync(path.join(os.tmpdir(), 'quiz-site-'));
  dirs.push(dir);
  const routes = siteVipRoutes({
    config: testConfig, vip: { uploadsDir: dir, maxPendingPerAccount: 3, deleteRejectedAfterDays: 30 }, store: siteView(vip), files: new VipFiles(dir), log,
    sessions: new SessionBook(clockFn, 60 * MINUTE, 12 * HOUR),
    loginFailsByAddress: new HourlyLimit(10, clockFn), loginFailsByAccount: new HourlyLimit(10, clockFn), loginsByAccount: new HourlyLimit(20, clockFn), requestsByAccount: new HourlyLimit(6, clockFn),
    ...(o.quiz === false ? {} : {
      quiz: quizRoutes({
        engine, log,
        meByAccount: new HourlyLimit(o.meLimit ?? 600, clockFn), joinsByAccount: new HourlyLimit(60, clockFn), answersByAccount: new HourlyLimit(200, clockFn),
      }),
    }),
  });
  const server = createWebServer({
    config: testConfig, store: accountStore, log, refusals: new RefusalLog(log),
    tickets: new TicketBook(testConfig.ticketSecret, clockFn),
    attempts: new HourlyLimit(20, clockFn), createdByAddress: new HourlyLimit(3, clockFn), createdInAll: new HourlyLimit(60, clockFn),
    ticketsByAddress: new HourlyLimit(60, clockFn), siege: new SiegeCache(accountStore, clockFn),
    status: new StatusCache(async () => ({ online: true, players: 0, checkedAt: '2026-11-26T00:00:00.000Z' }), clockFn),
    signUps: new SignUpBook(undefined, log), prereg: () => PREREG_OFF,
    vip: routes,
    ...(o.quiz === false ? {} : { quizPublic: () => engine.publicView() }),
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const tickAt = async (t: number) => { clock.now = t; await engine.tick(); };
  return { port: (server.address() as AddressInfo).port, store, lines, rewards, clock, tickAt };
}

interface Reply { status: number; body: any }

function raw(port: number, url: string, body: string | Buffer, headers: Record<string, string>, method = 'POST'): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode!, body: text === '' ? undefined : JSON.parse(text) });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

const post = (port: number, url: string, body: unknown, headers: Record<string, string> = {}): Promise<Reply> =>
  raw(port, url, JSON.stringify(body), { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers });

async function logIn(port: number, account = 'tester1', password = 'password-one'): Promise<Record<string, string>> {
  const answer = await new Promise<{ cookie: string; csrf: string }>((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/api/account/login', headers: { 'Content-Type': 'application/json', Origin: ORIGIN } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({ cookie: String(res.headers['set-cookie']).split(';')[0]!, csrf: JSON.parse(Buffer.concat(chunks).toString('utf8')).csrf }));
    });
    req.on('error', reject);
    req.end(JSON.stringify({ account, password }));
  });
  return { Cookie: answer.cookie, 'X-Site-Token': answer.csrf };
}

/** The quiz open (06:45) and its event id. */
async function opened() {
  const site = await start();
  await site.tickAt(at('06:44'));
  await site.tickAt(at('06:45'));
  const eventId = site.store.events.find((e) => e.date === DAY && e.time === '07:00')!.id;
  const headers = await logIn(site.port);
  return { ...site, eventId, headers };
}

it('answers the public state without a session, with no question or right answer in it', async () => {
  const site = await opened();
  const answer = await raw(site.port, '/api/quiz/public', '', {}, 'GET');
  expect(answer.status).toBe(200);
  expect(answer.body.enabled).toBe(true);
  expect(answer.body.event).toMatchObject({ id: site.eventId, status: 'open', registered: 0 });
  expect(answer.body.announcements[0].kind).toBe('soon');
  expect(JSON.stringify(answer.body)).not.toMatch(/right|choices|Test question/);
});

it('answers the public state as off (200) when the quiz does not run here', async () => {
  const site = await start({ quiz: false });
  const answer = await raw(site.port, '/api/quiz/public', '', {}, 'GET');
  expect(answer.status).toBe(200);
  expect(answer.body).toMatchObject({ enabled: false, schedule: [], event: null, announcements: [] });
  expect(typeof answer.body.serverNow).toBe('number');
  const headers = await logIn(site.port);
  expect((await post(site.port, '/api/quiz/me', { eventId: 1 }, headers)).status).toBe(503);
});

it('needs the session, the site origin and the CSRF token', async () => {
  const site = await opened();
  const body = { eventId: site.eventId };
  expect((await post(site.port, '/api/quiz/me', body, {})).status).toBe(401);
  expect((await post(site.port, '/api/quiz/me', body, { Cookie: site.headers.Cookie! })).status).toBe(403);
  expect((await post(site.port, '/api/quiz/me', body, { ...site.headers, Origin: 'https://evil.example' })).status).toBe(403);
  expect((await post(site.port, '/api/quiz/join', { ...body, character: 1 }, {})).status).toBe(401);
  expect((await post(site.port, '/api/quiz/answer', { ...body, position: 1, choice: 0 }, {})).status).toBe(401);
});

it('me: none before joining, then joined', async () => {
  const site = await opened();
  const before = await post(site.port, '/api/quiz/me', { eventId: site.eventId }, site.headers);
  expect(before.status).toBe(200);
  expect(before.body).toMatchObject({ eventId: site.eventId, joined: false, status: 'none', question: null, out: null });
  const join = await post(site.port, '/api/quiz/join', { eventId: site.eventId, character: 1 }, site.headers);
  expect(join).toEqual({ status: 200, body: { joined: true, repeat: false, registered: 1 } });
  expect((await post(site.port, '/api/quiz/join', { eventId: site.eventId, character: 1 }, site.headers)).body).toEqual({ joined: true, repeat: true, registered: 1 });
  const after = await post(site.port, '/api/quiz/me', { eventId: site.eventId }, site.headers);
  expect(after.body).toMatchObject({ joined: true, status: 'active', character: 'Alpha', question: null });
});

it('join refusals are 409 with a log line: character, started, closed', async () => {
  const site = await opened();
  expect((await post(site.port, '/api/quiz/join', { eventId: site.eventId, character: 2 }, site.headers))).toEqual({ status: 409, body: { error: 'character' } });
  expect(site.lines.some((l) => /^quiz \S+ tester1 join character$/.test(l))).toBe(true);
  const other = site.eventId + 1; // the afternoon event, still scheduled
  expect((await post(site.port, '/api/quiz/join', { eventId: other, character: 1 }, site.headers))).toEqual({ status: 409, body: { error: 'closed' } });
  await post(site.port, '/api/quiz/join', { eventId: site.eventId, character: 1 }, site.headers); // someone in, so it starts
  await site.tickAt(at('07:00'));
  expect((await post(site.port, '/api/quiz/join', { eventId: site.eventId, character: 1 }, site.headers))).toEqual({ status: 409, body: { error: 'started' } });
  expect(site.lines.filter((l) => / join /.test(l))).toHaveLength(3);
});

it('refuses bad numbers with 400 invalid and the field', async () => {
  const site = await opened();
  const h = site.headers;
  const e = site.eventId;
  const bad = async (url: string, body: unknown, field: string) =>
    expect(await post(site.port, url, body, h)).toEqual({ status: 400, body: { error: 'invalid', field } });
  await bad('/api/quiz/me', {}, 'eventId');
  await bad('/api/quiz/me', { eventId: 0 }, 'eventId');
  await bad('/api/quiz/me', { eventId: '1' }, 'eventId');
  await bad('/api/quiz/me', { eventId: 2 ** 31 }, 'eventId');
  await bad('/api/quiz/join', { eventId: e }, 'character');
  await bad('/api/quiz/join', { eventId: e, character: 10_000_000 }, 'character');
  await bad('/api/quiz/join', { eventId: e, character: 1.5 }, 'character');
  await bad('/api/quiz/answer', { eventId: e, position: 0, choice: 0 }, 'position');
  await bad('/api/quiz/answer', { eventId: e, position: 21, choice: 0 }, 'position');
  await bad('/api/quiz/answer', { eventId: e, position: 1, choice: 4 }, 'choice');
  await bad('/api/quiz/answer', { eventId: e, position: 1, choice: -1 }, 'choice');
  expect((await post(site.port, '/api/quiz/me', 'x' as unknown, h)).status).toBe(400);
  expect((await raw(site.port, '/api/quiz/me', JSON.stringify({ eventId: e, pad: 'x'.repeat(300) }), { 'Content-Type': 'application/json', Origin: ORIGIN, ...h })).status).toBe(413);
});

it('answers: not_running before the start, then right, nextInMs, winner with the reward id, wrong and timeout carry the explanation once nobody can use it', async () => {
  const site = await opened();
  const e = site.eventId;
  const [h1, h2] = [site.headers, await logIn(site.port, 'tester2', 'password-two')];
  await post(site.port, '/api/quiz/join', { eventId: e, character: 1 }, h1);
  await post(site.port, '/api/quiz/join', { eventId: e, character: 2 }, h2);
  expect((await post(site.port, '/api/quiz/answer', { eventId: e, position: 1, choice: 0 }, h1)).body).toEqual({ error: 'not_running' });
  await site.tickAt(at('07:00'));
  const questions = site.store.eventQuestionRows.get(e)!;
  site.clock.now = at('07:00', 16_000);
  const me = await post(site.port, '/api/quiz/me', { eventId: e }, h1);
  expect(me.body.question).toMatchObject({ position: 1 });
  expect(me.body.question.choices).toHaveLength(4);
  expect(JSON.stringify(me.body)).not.toContain(questions[0]!.explanation);
  // tester2 answers wrong: out, the right choice and the explanation held while tester1 is still on question 1 (F1)
  const wrong = await post(site.port, '/api/quiz/answer', { eventId: e, position: 1, choice: (questions[0]!.right + 1) % 4 }, h2);
  expect(wrong).toEqual({ status: 200, body: { result: 'wrong', rightChoice: null, explanation: null } });
  expect((await post(site.port, '/api/quiz/me', { eventId: e }, h2)).body.out).toEqual({ reason: 'wrong', position: 1, rightChoice: null, explanation: null });
  expect((await post(site.port, '/api/quiz/answer', { eventId: e, position: 1, choice: 0 }, h2)).body).toEqual({ error: 'not_active' });
  // tester1 answers right, again at the same position (position), then wins at 10
  const right = await post(site.port, '/api/quiz/answer', { eventId: e, position: 1, choice: questions[0]!.right }, h1);
  expect(right.body).toEqual({ result: 'right', nextInMs: 1500, position: 2 });
  // nobody is on question 1 any more: tester2's me has them now
  expect((await post(site.port, '/api/quiz/me', { eventId: e }, h2)).body.out)
    .toEqual({ reason: 'wrong', position: 1, rightChoice: questions[0]!.right, explanation: questions[0]!.explanation });
  expect((await post(site.port, '/api/quiz/answer', { eventId: e, position: 1, choice: questions[0]!.right }, h1)).body).toEqual({ error: 'position' });
  let last: Reply = right;
  for (let p = 2; p <= 10; p++) {
    site.clock.now += 2000;
    last = await post(site.port, '/api/quiz/answer', { eventId: e, position: p, choice: questions[p - 1]!.right }, h1);
  }
  expect(last).toEqual({ status: 200, body: { result: 'winner', rewardId: 1 } });
  expect(site.rewards).toEqual([1]);
  const done = await post(site.port, '/api/quiz/me', { eventId: e }, h1);
  expect(done.body).toMatchObject({ status: 'winner', rewardId: 1 });
});

it('a missed deadline is out timeout, shown by answer and by me', async () => {
  const site = await opened();
  const e = site.eventId;
  await post(site.port, '/api/quiz/join', { eventId: e, character: 1 }, site.headers);
  await site.tickAt(at('07:00'));
  const questions = site.store.eventQuestionRows.get(e)!;
  site.clock.now = at('07:00', 15_000 + 11_000);
  const answer = await post(site.port, '/api/quiz/answer', { eventId: e, position: 1, choice: 0 }, site.headers);
  expect(answer).toEqual({ status: 200, body: { result: 'timeout', rightChoice: questions[0]!.right, explanation: questions[0]!.explanation } });
  const me = await post(site.port, '/api/quiz/me', { eventId: e }, site.headers);
  expect(me.body).toMatchObject({ status: 'out', out: { reason: 'timeout', position: 1 } });
});

it('429 too_many past the hourly limit of an account', async () => {
  const site = await start({ meLimit: 2 });
  await site.tickAt(at('06:44'));
  const headers = await logIn(site.port);
  const body = { eventId: 1 };
  expect((await post(site.port, '/api/quiz/me', body, headers)).status).toBe(200);
  expect((await post(site.port, '/api/quiz/me', body, headers)).status).toBe(200);
  expect(await post(site.port, '/api/quiz/me', body, headers)).toEqual({ status: 429, body: { error: 'too_many' } });
});
