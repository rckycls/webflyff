// Invite Friends (2026-12-25): the panel's routes (POST /api/invite/status and /api/invite/claim, on the player's site
// session), on the real web server against the memory invite store.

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
import { CODE_PATTERN } from '../src/invite/inviteRules';
import { FRIEND_CHECK_EVERY_MS, inviteRoutes } from '../src/invite/siteInvite';
import { RefusalLog } from '../src/refusalLog';
import { createWebServer } from '../src/server';
import { SiegeCache } from '../src/siege';
import { SignUpBook } from '../src/signUpBook';
import { StatusCache } from '../src/status';
import { TicketBook } from '../src/ticket';
import { siteVipRoutes } from '../src/vip/siteVip';
import { VipFiles } from '../src/vip/vipFiles';
import { testConfig } from './support/adminDeps';
import { MemoryInviteStore } from './support/memoryInviteStore';
import { MemoryVipStore, siteView } from './support/memoryVipStore';

const ORIGIN = testConfig.siteOrigin;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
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

async function start(options: { invite?: boolean } = {}) {
  let now = new Date(2026, 11, 25, 12, 0, 0).getTime(); // a Friday, local time: its week is Monday 2026-12-21
  const clock = () => now;
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), warn: (line: string) => lines.push(line) };
  const vip = new MemoryVipStore([
    { account: 'tester1', passwordHash: hashPassword('password-one') },
    { account: 'tester2', passwordHash: hashPassword('password-two') },
  ], clock);
  const store = new MemoryInviteStore(clock);
  let on = true;
  const delivered: number[] = [];
  const joined: Array<{ newAccount: string; code: string; address: string; browser: string }> = [];
  const dir = mkdtempSync(path.join(os.tmpdir(), 'invite-site-'));
  dirs.push(dir);
  const routes = siteVipRoutes({
    config: testConfig, vip: { uploadsDir: dir, maxPendingPerAccount: 3, deleteRejectedAfterDays: 30 }, store: siteView(vip), files: new VipFiles(dir), log,
    sessions: new SessionBook(clock, 60 * MINUTE, 30 * DAY),
    loginFailsByAddress: new HourlyLimit(10, clock), loginFailsByAccount: new HourlyLimit(10, clock), loginsByAccount: new HourlyLimit(20, clock), requestsByAccount: new HourlyLimit(6, clock),
    ...(options.invite === false ? {} : {
      invite: inviteRoutes({
        store, on: () => on, secure: true, log, now: clock,
        statusByAccount: new HourlyLimit(400, clock), claimsByAccount: new HourlyLimit(30, clock),
        deliver: async (claimId) => { delivered.push(claimId); },
      }),
    }),
  });
  const server = createWebServer({
    config: testConfig, store: accountStore, log, refusals: new RefusalLog(log),
    tickets: new TicketBook(testConfig.ticketSecret, clock),
    attempts: new HourlyLimit(20, clock), createdByAddress: new HourlyLimit(3, clock), createdInAll: new HourlyLimit(60, clock),
    ticketsByAddress: new HourlyLimit(60, clock), siege: new SiegeCache(accountStore, clock),
    status: new StatusCache(async () => ({ online: true, players: 0, checkedAt: '2026-12-25T00:00:00.000Z' }), clock),
    signUps: new SignUpBook(undefined, log), prereg: () => PREREG_OFF,
    vip: routes,
    invite: async (join) => { joined.push(join); },
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: (server.address() as AddressInfo).port, store, lines, delivered, joined,
    advance: (ms: number) => { now += ms; },
    setNow: (ms: number) => { now = ms; },
    turn: (value: boolean) => { on = value; },
  };
}

interface Reply { status: number; body: any; cookies: string[] }

function post(port: number, url: string, body: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: url, headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode!, body: text === '' ? undefined : JSON.parse(text), cookies: res.headers['set-cookie'] ?? [] });
      });
    });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

async function logIn(port: number, account = 'tester1', password = 'password-one'): Promise<Record<string, string>> {
  const answer = await post(port, '/api/account/login', { account, password });
  return { Cookie: answer.cookies[0]!.split(';')[0]!, 'X-Site-Token': answer.body.csrf };
}

const status = (port: number, headers: Record<string, string>) => post(port, '/api/invite/status', {}, headers);
let ids = 0;
const claim = (port: number, headers: Record<string, string>, kind: string, more: Record<string, unknown> = {}) =>
  post(port, '/api/invite/claim', { kind, requestId: `r${++ids}`, ...more }, headers);

/** An inviter 'tester1' (opened from another address) with `count` friends, each with one character of `level`. */
async function withFriends(s: Awaited<ReturnType<typeof start>>, count: number, level: number): Promise<void> {
  await s.store.state({ account: 'tester1', newCode: 'AAAAAA', address: '8.8.8.8', browser: 'home', week: '2026-12-21', perWeek: 5 });
  for (let i = 1; i <= count; i++) {
    await s.store.join({ newAccount: `friend${i}`, code: 'AAAAAA', address: `2.2.2.${i}`, browser: `b${i}` });
    s.store.addCharacter(`friend${i}`, `000010${i}`, `Friend${i}`, level);
  }
}

it('gives a new account its code and an invite cookie, once', async () => {
  const s = await start();
  const session = await logIn(s.port);
  const first = await status(s.port, session);
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({
    on: true, shareClaimed: false, welcome: 'none', invited: 0, reached: 0, paidThisWeek: 0, claimable: 0, perWeek: 5, level: 100, hasCharacter: false,
  });
  expect(first.body.code).toMatch(CODE_PATTERN);
  expect(first.cookies).toHaveLength(1);
  expect(first.cookies[0]).toMatch(/^fw_inv=[A-Za-z0-9_-]{22}; Path=\/api; Max-Age=34560000; HttpOnly; SameSite=Strict; Secure$/);
  const id = first.cookies[0]!.split(';')[0]!;
  expect(s.store.codes[0]!.lastBrowser).toBe(id.slice('fw_inv='.length));
  const second = await status(s.port, { ...session, Cookie: `${session.Cookie}; ${id}` });
  expect(second.cookies).toHaveLength(0);
  expect(second.body.code).toBe(first.body.code);
});

it('tries another code when the first is taken', async () => {
  const s = await start();
  await s.store.state({ account: 'someone', newCode: 'AAAAAA', address: '9.9.9.9', browser: '', week: '2026-12-21', perWeek: 5 });
  const codes = ['AAAAAA', 'AAAAAA', 'BBBBBB'];
  // the route's own code maker is replaced through the store: the first two tries meet a taken code
  const real = s.store.state.bind(s.store);
  s.store.state = (q) => real({ ...q, newCode: codes.shift() ?? q.newCode });
  const answer = await status(s.port, await logIn(s.port));
  expect(answer.status).toBe(200);
  expect(answer.body.code).toBe('BBBBBB');
});

it('counts a friend at level 100, never one below it or with no character, and looks once a minute', async () => {
  const s = await start();
  const session = await logIn(s.port);
  await withFriends(s, 2, 99);
  await s.store.join({ newAccount: 'empty', code: 'AAAAAA', address: '3.3.3.3', browser: 'e' });
  expect((await status(s.port, session)).body).toMatchObject({ invited: 3, reached: 0, claimable: 0 });
  s.store.addCharacter('friend1', '0000201', 'Friend1b', 100);
  expect((await status(s.port, session)).body).toMatchObject({ reached: 0 }); // looked under a minute ago
  s.advance(FRIEND_CHECK_EVERY_MS);
  expect((await status(s.port, session)).body).toMatchObject({ invited: 3, reached: 1, claimable: 1 });
});

it('pays the weekly share to the playing character, once a week', async () => {
  const s = await start();
  const session = await logIn(s.port);
  s.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  const first = await claim(s.port, session, 'share', { character: 1 });
  expect(first.status).toBe(200);
  expect(first.body).toEqual({ ok: true, claimId: 1, repeat: false });
  expect(s.delivered).toEqual([1]);
  expect(s.store.claims[0]).toMatchObject({ account: 'tester1', kind: 'S', idPlayer: '0000001', week: '2026-12-21' });
  expect(s.lines.some((line) => /^invite \S+ tester1 claim S 1 ok$/.test(line))).toBe(true);
  const again = await claim(s.port, session, 'share', { character: 1 });
  expect(again.status).toBe(409);
  expect(again.body).toEqual({ error: 'nothing' });
  expect((await status(s.port, session)).body).toMatchObject({ shareClaimed: true });
  s.setNow(new Date(2026, 11, 27, 23, 59).getTime()); // Sunday night: the same week
  expect((await claim(s.port, await logIn(s.port), 'share', { character: 1 })).status).toBe(409);
  s.setNow(new Date(2026, 11, 28, 0, 1).getTime()); // Monday: a new week
  const monday = await claim(s.port, await logIn(s.port), 'share', { character: 1 });
  expect(monday.status).toBe(200);
  expect(s.store.claims.at(-1)).toMatchObject({ kind: 'S', week: '2026-12-28' });
});

it('pays one reward for the same press sent twice and for two presses at once', async () => {
  const s = await start();
  const session = await logIn(s.port);
  s.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  const one = await post(s.port, '/api/invite/claim', { kind: 'share', character: 1, requestId: 'same-press' }, session);
  const two = await post(s.port, '/api/invite/claim', { kind: 'share', character: 1, requestId: 'same-press' }, session);
  expect(one.body).toEqual({ ok: true, claimId: 1, repeat: false });
  expect(two.body).toEqual({ ok: true, claimId: 1, repeat: true });
  expect(s.delivered).toEqual([1]);

  const t = await start();
  const other = await logIn(t.port);
  t.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  const both = await Promise.all([claim(t.port, other, 'share', { character: 1 }), claim(t.port, other, 'share', { character: 1 })]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(t.store.claims).toHaveLength(1);
});

it('refuses a character of another account', async () => {
  const s = await start();
  const session = await logIn(s.port);
  s.store.addCharacter('tester2', '0000002', 'Beta', 30);
  const answer = await claim(s.port, session, 'share', { character: 2 });
  expect(answer.status).toBe(409);
  expect(answer.body).toEqual({ error: 'character' });
  expect(s.store.claims).toHaveLength(0);
});

it('takes a claim with no character from the site, once the account has one', async () => {
  const s = await start();
  const session = await logIn(s.port);
  const none = await claim(s.port, session, 'share');
  expect(none.status).toBe(409);
  expect(none.body).toEqual({ error: 'no_character' });
  s.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  const ok = await claim(s.port, session, 'share');
  expect(ok.status).toBe(200);
  expect(s.store.claims[0]).toMatchObject({ kind: 'S', idPlayer: null });
});

it('pays the welcome gift to an invited friend once', async () => {
  const s = await start();
  await s.store.state({ account: 'tester2', newCode: 'AAAAAA', address: '8.8.8.8', browser: 'home', week: '2026-12-21', perWeek: 5 });
  await s.store.join({ newAccount: 'tester1', code: 'AAAAAA', address: '2.2.2.2', browser: 'mine' });
  s.store.addCharacter('tester1', '0000001', 'Alpha', 5);
  const session = await logIn(s.port);
  expect((await status(s.port, session)).body).toMatchObject({ welcome: 'open', hasCharacter: true });
  expect((await claim(s.port, session, 'welcome', { character: 1 })).status).toBe(200);
  expect((await claim(s.port, session, 'welcome', { character: 1 })).body).toEqual({ error: 'nothing' });
  expect((await status(s.port, session)).body).toMatchObject({ welcome: 'claimed' });
});

it('pays five friend rewards a week, then says the limit', async () => {
  const s = await start();
  const session = await logIn(s.port);
  s.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  await withFriends(s, 7, 100);
  expect((await status(s.port, session)).body).toMatchObject({ invited: 7, reached: 7, claimable: 5 });
  for (let i = 0; i < 5; i++) expect((await claim(s.port, session, 'friend', { character: 1 })).status).toBe(200);
  const sixth = await claim(s.port, session, 'friend', { character: 1 });
  expect(sixth.status).toBe(409);
  expect(sixth.body).toEqual({ error: 'limit' });
  expect((await status(s.port, session)).body).toMatchObject({ paidThisWeek: 5, claimable: 0 });
});

it('refuses a claim that is not one', async () => {
  const s = await start();
  const session = await logIn(s.port);
  expect((await post(s.port, '/api/invite/claim', { kind: 'gold', requestId: 'r' }, session)).body).toEqual({ error: 'invalid', field: 'kind' });
  expect((await post(s.port, '/api/invite/claim', { kind: 'share', character: 'x', requestId: 'r' }, session)).body).toEqual({ error: 'invalid', field: 'character' });
  expect((await post(s.port, '/api/invite/claim', { kind: 'share', character: 1 }, session)).body).toEqual({ error: 'invalid', field: 'requestId' });
  expect((await post(s.port, '/api/invite/claim', [1], session)).status).toBe(400);
  expect(s.store.claims).toHaveLength(0);
});

it('stops an account past its claim presses an hour', async () => {
  const s = await start();
  const session = await logIn(s.port);
  s.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  for (let i = 0; i < 30; i++) await claim(s.port, session, 'friend', { character: 1 });
  const answer = await claim(s.port, session, 'friend', { character: 1 });
  expect(answer.status).toBe(429);
  expect(answer.body).toEqual({ error: 'too_many' });
});

it('answers off, and touches nothing, while the feature is off', async () => {
  const s = await start();
  const session = await logIn(s.port);
  s.store.addCharacter('tester1', '0000001', 'Alpha', 30);
  await withFriends(s, 1, 100);
  const calls = s.store.calls.length;
  s.turn(false);
  const off = await status(s.port, session);
  expect(off.status).toBe(200);
  expect(off.body).toEqual({ on: false });
  expect(off.cookies).toHaveLength(0);
  const refused = await claim(s.port, session, 'share', { character: 1 });
  expect(refused.status).toBe(503);
  expect(refused.body).toEqual({ error: 'off' });
  expect(s.store.calls).toHaveLength(calls);
  // on again: the friend and its reward are still there
  s.turn(true);
  expect((await status(s.port, session)).body).toMatchObject({ invited: 1, reached: 1, claimable: 1 });
});

it('answers off without the routes, and refuses without a session as the vote does', async () => {
  const none = await start({ invite: false });
  const session = await logIn(none.port);
  expect((await status(none.port, session)).status).toBe(503);
  const s = await start();
  for (const url of ['/api/invite/status', '/api/invite/claim']) {
    const mine = await post(s.port, url, {});
    const votes = await post(s.port, '/api/vote/status', {});
    expect(mine.status).toBe(401);
    expect(mine.body).toEqual({ error: 'session' });
    expect(votes.status === 401 || votes.status === 503).toBe(true);
  }
  const bad = await post(s.port, '/api/invite/status', {}, { ...(await logIn(s.port)), Origin: 'https://evil.example' });
  expect(bad.status).toBe(403);
});

it('passes the sign-up form\'s invite code and the browser\'s invite cookie on', async () => {
  const s = await start();
  const ticket = await new Promise<string>((resolve, reject) => {
    httpRequest({ host: '127.0.0.1', port: s.port, method: 'GET', path: '/api/sign-up/ticket' }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')).ticket));
    }).on('error', reject).end();
  });
  s.advance(5000);
  const made = await post(s.port, '/api/sign-up', { account: 'newhero1', password: 'abc12345', email: '', website: '', ticket, ref: 'k7m2qx' },
    { Cookie: 'fw_inv=AAAAAAAAAAAAAAAAAAAAAA' });
  expect(made.status).toBe(201);
  expect(s.joined).toEqual([{ newAccount: 'newhero1', code: 'K7M2QX', address: '127.0.0.1', browser: 'AAAAAAAAAAAAAAAAAAAAAA' }]);
});

// review 2026-12-25: more waiting friends than one look checks
it('reaches the friends past the first 50 who never level, a page per look', async () => {
  const s = await start();
  const session = await logIn(s.port);
  await withFriends(s, 55, 99);
  for (let i = 51; i <= 55; i++) s.store.addCharacter(`friend${i}`, `00009${i}`, `Late${i}`, 100);
  expect((await status(s.port, session)).body).toMatchObject({ invited: 55, reached: 0 });
  s.advance(FRIEND_CHECK_EVERY_MS);
  expect((await status(s.port, session)).body).toMatchObject({ reached: 5, claimable: 5 });
  // and the next look starts from the oldest again
  s.store.addCharacter('friend1', '0000991', 'Friend1c', 100);
  s.advance(FRIEND_CHECK_EVERY_MS);
  expect((await status(s.port, session)).body).toMatchObject({ reached: 6 });
});
