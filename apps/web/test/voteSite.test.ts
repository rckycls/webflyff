// GTOP100 daily vote (2026-11-26): the Vote window's routes (POST /api/vote/status and /api/vote/claim, on the player's
// site session) and GTOP100's pingback (POST /api/vote/gtop100), on the real web server against the memory vote store.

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
import { RefusalLog } from '../src/refusalLog';
import { createWebServer } from '../src/server';
import { SiegeCache } from '../src/siege';
import { SignUpBook } from '../src/signUpBook';
import { StatusCache } from '../src/status';
import { TicketBook } from '../src/ticket';
import { siteVipRoutes } from '../src/vip/siteVip';
import { VipFiles } from '../src/vip/vipFiles';
import { handlePingback, PINGBACK_BAD_KEYS_PER_HOUR } from '../src/vote/pingback';
import { voteRoutes } from '../src/vote/siteVote';
import { deliverVoteClaim, voteMailTitle } from '../src/vote/voteDelivery';
import type { VoteSettings } from '../src/vote/voteSettings';
import { TOKEN_PATTERN, VOTE_REWARD } from '../src/vote/voteStore';
import { testConfig } from './support/adminDeps';
import { MemoryVipStore, siteView } from './support/memoryVipStore';
import { MemoryVoteStore } from './support/memoryVoteStore';

const ORIGIN = testConfig.siteOrigin;
const KEY = 'pb-key-0123456789abcdef';
const SITE = 107338;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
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

async function start(options: { settings?: VoteSettings | null; vote?: boolean } = {}) {
  let now = Date.UTC(2026, 10, 26, 8);
  const clock = () => now;
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), warn: (line: string) => lines.push(line) };
  const vip = new MemoryVipStore([
    { account: 'tester1', passwordHash: hashPassword('password-one') },
    { account: 'tester2', passwordHash: hashPassword('password-two') },
  ], clock);
  const store = new MemoryVoteStore([
    { account: 'tester1', idPlayer: '0000001', name: 'Alpha' },
    { account: 'tester1', idPlayer: '0000003', name: 'Gamma' },
    { account: 'tester2', idPlayer: '0000002', name: 'Beta' },
  ], clock);
  let settings: VoteSettings | null = options.settings === undefined ? { pingbackKey: KEY, siteId: SITE, from: [] } : options.settings;
  const delivered: number[] = [];
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vote-site-'));
  dirs.push(dir);
  const routes = siteVipRoutes({
    config: testConfig, vip: { uploadsDir: dir, maxPendingPerAccount: 3, deleteRejectedAfterDays: 30 }, store: siteView(vip), files: new VipFiles(dir), log,
    sessions: new SessionBook(clock, 60 * MINUTE, 12 * HOUR),
    loginFailsByAddress: new HourlyLimit(10, clock), loginFailsByAccount: new HourlyLimit(10, clock), loginsByAccount: new HourlyLimit(20, clock), requestsByAccount: new HourlyLimit(6, clock),
    ...(options.vote === false ? {} : {
      vote: voteRoutes({
        store, settings: () => settings, log,
        statusByAccount: new HourlyLimit(400, clock), claimsByAccount: new HourlyLimit(30, clock),
        deliver: async (claimId) => {
          delivered.push(claimId);
          await deliverVoteClaim({ admin: store, mail: store }, log, claimId);
        },
      }),
    }),
  });
  const badKeys = new HourlyLimit(PINGBACK_BAD_KEYS_PER_HOUR, clock);
  const server = createWebServer({
    config: testConfig, store: accountStore, log, refusals: new RefusalLog(log),
    tickets: new TicketBook(testConfig.ticketSecret, clock),
    attempts: new HourlyLimit(20, clock), createdByAddress: new HourlyLimit(3, clock), createdInAll: new HourlyLimit(60, clock),
    ticketsByAddress: new HourlyLimit(60, clock), siege: new SiegeCache(accountStore, clock),
    status: new StatusCache(async () => ({ online: true, players: 0, checkedAt: '2026-11-26T00:00:00.000Z' }), clock),
    signUps: new SignUpBook(undefined, log), prereg: () => PREREG_OFF,
    vip: routes,
    ...(options.vote === false ? {} : { votePingback: (req, res, address) => handlePingback(req, res, address, { store, settings: () => settings, badKeys, log }) }),
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: (server.address() as AddressInfo).port, store, lines, delivered,
    advance: (ms: number) => { now += ms; },
    setSettings: (next: VoteSettings | null) => { settings = next; },
  };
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

const status = (port: number, headers: Record<string, string>, opened = false) => post(port, '/api/vote/status', opened ? { opened: true } : {}, headers);
let ids = 0;
const claim = (port: number, headers: Record<string, string>, more: Record<string, unknown> = {}) =>
  post(port, '/api/vote/claim', { character: 1, requestId: `r${++ids}`, ...more }, headers);

/** A pingback as GTOP100's page shows it: JSON, siteid, key and "Common" votes of one-key objects. */
const jsonVote = (token: string, success = 0, reason = 'Vote accepted', id = 1) =>
  [{ pb_id: id }, { ip: '111.11.11.111' }, { success }, { reason }, { pb_name: token }];
const pingback = (port: number, votes: unknown[], over: Record<string, unknown> = {}) =>
  raw(port, '/api/vote/gtop100', JSON.stringify({ siteid: SITE, pingbackkey: KEY, Common: votes, ...over }), { 'Content-Type': 'application/json' });

it('answers off while there is no pingback key: no token, no claim, no pingback', async () => {
  const site = await start({ settings: null });
  const headers = await logIn(site.port);
  const answer = await status(site.port, headers);
  expect(answer.status).toBe(200);
  expect(answer.body.state).toBe('off');
  expect(answer.body.token).toBeNull();
  expect(site.store.votes).toHaveLength(0);
  expect((await claim(site.port, headers)).body).toEqual({ error: 'off' });
  expect((await pingback(site.port, [jsonVote('A'.repeat(16))])).status).toBe(503);
});

it('needs the session, the site origin and the CSRF token', async () => {
  const site = await start();
  expect((await status(site.port, {})).status).toBe(401);
  const headers = await logIn(site.port);
  expect((await status(site.port, { Cookie: headers.Cookie! })).status).toBe(403);
  expect((await post(site.port, '/api/vote/status', {}, { ...headers, Origin: 'https://evil.example' })).status).toBe(403);
});

it('gives one token per account, marks Vote Now, and shows pending then delayed (never a success)', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const first = await status(site.port, headers);
  expect(first.body.state).toBe('vote');
  expect(first.body.token).toMatch(TOKEN_PATTERN);
  expect(first.body.reward).toEqual(VOTE_REWARD);
  expect(first.body.cooldownHours).toBe(24);
  expect((await status(site.port, headers)).body.token).toBe(first.body.token);
  const opened = await status(site.port, headers, true);
  expect(opened.body.state).toBe('pending');
  expect(site.lines.some((l) => l.includes('vote now (pending)'))).toBe(true);
  site.advance(14 * MINUTE);
  expect((await status(site.port, headers)).body.state).toBe('pending');
  site.advance(2 * MINUTE);
  const late = await status(site.port, headers);
  expect(late.body.state).toBe('delayed');
  expect(late.body.token).toBe(first.body.token);
  expect((await claim(site.port, headers)).body.error).toBe('not_verified');
  // another account has its own token
  const other = await status(site.port, await logIn(site.port, 'tester2', 'password-two'));
  expect(other.body.token).not.toBe(first.body.token);
});

it('verifies a vote by its pingback, claims once, mails the 4 bound items, then waits 24 hours on the server clock', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  const sent = await pingback(site.port, [jsonVote(token)]);
  expect(sent).toEqual({ status: 200, body: { ok: true, counted: 1, repeated: 0, refused: 0, unknown: 0 } });
  const ready = await status(site.port, headers);
  expect(ready.body.state).toBe('ready');
  expect(ready.body.token).toBeNull();

  const claimed = await claim(site.port, headers, { character: 3 });
  expect(claimed.status).toBe(200);
  expect(claimed.body.ok).toBe(true);
  expect(claimed.body.repeat).toBe(false);
  expect(claimed.body.waitSec).toBe(24 * 3600);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(site.delivered).toEqual([claimed.body.claimId]);
  expect(site.store.mails.map((m) => [m.itemId, m.count, m.to, m.title, m.bound])).toEqual(
    VOTE_REWARD.map((r) => [r.itemId, r.count, '0000003', voteMailTitle(claimed.body.claimId), true]),
  );

  const after = await status(site.port, headers);
  expect(after.body.state).toBe('cooldown');
  expect(after.body.token).toBeNull();
  expect(after.body.waitSec).toBe(24 * 3600);
  expect((await claim(site.port, headers)).body.error).toBe('cooldown');
  // a relog (a new session) and another character of the same account: the same account's wait
  const again = await logIn(site.port);
  expect((await status(site.port, again)).body.state).toBe('cooldown');
  expect((await claim(site.port, again, { character: 1 })).body.error).toBe('cooldown');
  // 23 h 59 min later: still waiting; at 24 h a new vote with a new token
  // (a site session lasts 12 hours at most: the game logs in again)
  site.advance(24 * HOUR - MINUTE);
  const later = await logIn(site.port);
  expect((await status(site.port, later)).body).toMatchObject({ state: 'cooldown', waitSec: 60 });
  site.advance(MINUTE);
  const next = await status(site.port, later);
  expect(next.body.state).toBe('vote');
  expect(next.body.token).toMatch(TOKEN_PATTERN);
  expect(next.body.token).not.toBe(token);
  // the old vote's pingback again: nothing (it was verified and claimed)
  expect((await pingback(site.port, [jsonVote(token)])).body.repeated).toBe(1);
  expect((await claim(site.port, later)).body.error).toBe('not_verified');
});

it('gives a repeated claim press its first answer, and two claims at once one reward', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  await pingback(site.port, [jsonVote(token)]);
  const first = await claim(site.port, headers, { requestId: 'same-press' });
  const repeat = await claim(site.port, headers, { requestId: 'same-press' });
  expect(repeat.body).toMatchObject({ ok: true, repeat: true, claimId: first.body.claimId });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(site.delivered).toEqual([first.body.claimId]);
  expect(site.store.mails).toHaveLength(VOTE_REWARD.length);

  const other = await start();
  const tab1 = await logIn(other.port);
  const tab2 = await logIn(other.port);
  const t = (await status(other.port, tab1, true)).body.token as string;
  await pingback(other.port, [jsonVote(t)]);
  const both = await Promise.all([claim(other.port, tab1, { character: 1 }), claim(other.port, tab2, { character: 3 })]);
  expect(both.filter((r) => r.body.ok === true)).toHaveLength(1);
  expect(both.filter((r) => r.body.error === 'cooldown')).toHaveLength(1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(other.store.mails).toHaveLength(VOTE_REWARD.length);
});

it('refuses a character of another account and keeps the vote claimable', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  await pingback(site.port, [jsonVote(token)]);
  expect((await claim(site.port, headers, { character: 2 })).body.error).toBe('character');
  expect((await claim(site.port, headers, { character: 'x' })).body).toEqual({ error: 'invalid', field: 'character' });
  expect((await status(site.port, headers)).body.state).toBe('ready');
  expect((await claim(site.port, headers, { character: 1 })).body.ok).toBe(true);
});

it('refuses a wrong key, another listing and an unknown token, and stops a key guesser', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  expect(await pingback(site.port, [jsonVote(token)], { pingbackkey: 'nope' })).toEqual({ status: 403, body: { error: 'key' } });
  expect(await pingback(site.port, [jsonVote(token)], { pingbackkey: undefined })).toEqual({ status: 403, body: { error: 'key' } });
  expect(await pingback(site.port, [jsonVote(token)], { siteid: 999 })).toEqual({ status: 403, body: { error: 'site' } });
  expect((await status(site.port, headers)).body.state).toBe('pending');
  const unknown = await pingback(site.port, [jsonVote('B'.repeat(16)), jsonVote('not a token!'), jsonVote('')]);
  expect(unknown.body).toMatchObject({ ok: true, counted: 0, unknown: 3 });
  expect(site.lines.some((l) => l.includes(KEY))).toBe(false);
  for (let i = 0; i < PINGBACK_BAD_KEYS_PER_HOUR; i++) await pingback(site.port, [], { pingbackkey: `guess${i}` });
  expect((await pingback(site.port, [jsonVote(token)])).status).toBe(429);
  site.advance(HOUR + MINUTE);
  expect((await pingback(site.port, [jsonVote(token)])).body.counted).toBe(1);
});

it('records GTOP100 refusing a vote with its reason, and a later counted vote still verifies', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  expect((await pingback(site.port, [jsonVote(token, 1, 'You have already voted')])).body.refused).toBe(1);
  const failed = await status(site.port, headers);
  expect(failed.body).toMatchObject({ state: 'failed', reason: 'You have already voted', token });
  site.advance(MINUTE);
  expect((await status(site.port, headers, true)).body.state).toBe('pending');
  expect((await pingback(site.port, [jsonVote(token, 0)])).body.counted).toBe(1);
  expect((await status(site.port, headers)).body.state).toBe('ready');
  // "success" must be 0 itself: a missing or odd one is no vote
  const other = await start();
  const h2 = await logIn(other.port);
  const t2 = (await status(other.port, h2, true)).body.token as string;
  await pingback(other.port, [[{ pb_name: t2 }], [{ pb_name: t2 }, { success: 'yes' }], [{ pb_name: t2 }, { success: true }]]);
  expect((await status(other.port, h2)).body.state).toBe('failed');
});

it('takes the form POST GTOP100 documents (urlencoded and multipart) and the vote token in any case', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  const form = new URLSearchParams({ VoterIP: '1.2.3.4', Successful: '0', Reason: 'Vote accepted', pingUsername: token.toLowerCase(), pingbackkey: KEY });
  const answer = await raw(site.port, '/api/vote/gtop100', form.toString(), { 'Content-Type': 'application/x-www-form-urlencoded' });
  expect(answer.body).toMatchObject({ ok: true, counted: 1 });

  const other = await start();
  const h2 = await logIn(other.port);
  const t2 = (await status(other.port, h2, true)).body.token as string;
  const b = 'XyZ123';
  const part = (name: string, value: string) => `--${b}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  const body = part('VoterIP', '1.2.3.4') + part('Successful', '0') + part('Reason', 'ok') + part('pingUsername', t2) + part('pingbackkey', KEY) + `--${b}--\r\n`;
  expect((await raw(other.port, '/api/vote/gtop100', body, { 'Content-Type': `multipart/form-data; boundary=${b}` })).body.counted).toBe(1);
  expect((await raw(other.port, '/api/vote/gtop100', 'hello', { 'Content-Type': 'text/plain' })).status).toBe(415);
  expect((await raw(other.port, '/api/vote/gtop100', '{bad json', { 'Content-Type': 'application/json' })).status).toBe(400);
  expect((await raw(other.port, '/api/vote/gtop100', '', {}, 'GET')).status).toBe(405);
});

it('ignores prototype keys, caps the size, and answers 503 when the database fails (so GTOP100 may send it again)', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  const sneaky = `{"siteid":${SITE},"pingbackkey":"${KEY}","Common":[[{"__proto__":{"pb_name":"${token}","success":0}}]]}`;
  expect((await raw(site.port, '/api/vote/gtop100', sneaky, { 'Content-Type': 'application/json' })).body).toMatchObject({ counted: 0, unknown: 1 });
  expect((await status(site.port, headers)).body.state).toBe('pending');
  const big = JSON.stringify({ siteid: SITE, pingbackkey: KEY, Common: [jsonVote(token)], pad: 'x'.repeat(70_000) });
  expect((await raw(site.port, '/api/vote/gtop100', big, { 'Content-Type': 'application/json' }).catch(() => ({ status: 413, body: undefined }))).status).toBe(413);
  site.store.failNext = 'database down';
  expect((await pingback(site.port, [jsonVote(token)])).status).toBe(503);
  expect((await pingback(site.port, [jsonVote(token)])).body.counted).toBe(1);
  // a JSON pingback without a siteid is taken on its key (the form POST has none either)
  expect((await pingback(site.port, [jsonVote(token)], { siteid: undefined })).body.repeated).toBe(1);
});

it('takes pingbacks only from GTOP100_PINGBACK_FROM when it lists addresses', async () => {
  const site = await start({ settings: { pingbackKey: KEY, siteId: SITE, from: ['203.0.113.9'] } });
  const headers = await logIn(site.port);
  const token = (await status(site.port, headers, true)).body.token as string;
  expect((await pingback(site.port, [jsonVote(token)])).body).toEqual({ error: 'from' });
  site.setSettings({ pingbackKey: KEY, siteId: SITE, from: ['127.0.0.1'] });
  expect((await pingback(site.port, [jsonVote(token)])).body.counted).toBe(1);
});

it('counts wrong keys sent side by side (the final review): a burst is cut at the hour limit', async () => {
  const site = await start();
  const replies = await Promise.all(Array.from({ length: PINGBACK_BAD_KEYS_PER_HOUR + 10 }, (_, i) => pingback(site.port, [], { pingbackkey: `guess${i}` })));
  expect(replies.filter((r) => r.status === 403).length).toBeLessThanOrEqual(PINGBACK_BAD_KEYS_PER_HOUR);
  expect(replies.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(10);
  // the right key does not use up the place it held
  const other = await start();
  for (let i = 0; i < PINGBACK_BAD_KEYS_PER_HOUR + 5; i++) expect((await pingback(other.port, [])).status).toBe(200);
});

it('answers a claim press again only within the hour: an old press id claims the next vote as a new press (the final review)', async () => {
  const site = await start();
  const headers = await logIn(site.port);
  const first = (await status(site.port, headers, true)).body.token as string;
  await pingback(site.port, [jsonVote(first)]);
  const claimed = await claim(site.port, headers, { requestId: 'kept-press' });
  expect(claimed.body.ok).toBe(true);
  site.advance(25 * HOUR);
  const later = await logIn(site.port);
  const second = (await status(site.port, later, true)).body.token as string;
  await pingback(site.port, [jsonVote(second, 0, 'Vote accepted', 2)]);
  const again = await claim(site.port, later, { requestId: 'kept-press' });
  expect(again.body).toMatchObject({ ok: true, repeat: false });
  expect(again.body.claimId).not.toBe(claimed.body.claimId);
});
