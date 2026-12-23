// VIP Drops (2026-12-23): the rolls, the job, the window's and the GM Panel's routes on the real web server against the
// memory store, and vipdrops.sql's text (it cannot run here: no SQL Server).

import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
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
import { deliverDrop, DropJob } from '../src/vipdrops/dropJob';
import { firstDropSec, nextDropSec, pickDrop } from '../src/vipdrops/dropStore';
import type { PoolItem } from '../src/vipdrops/dropStore';
import { dropRoutes } from '../src/vipdrops/siteDrops';
import { testConfig } from './support/adminDeps';
import { MemoryDropStore } from './support/memoryDropStore';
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

const COMMON: PoolItem = { itemId: 101, count: 5, rarity: 1 };
const UNCOMMON: PoolItem = { itemId: 201, count: 2, rarity: 2 };
const RARE: PoolItem = { itemId: 301, count: 1, rarity: 3 };
/** Gives the numbers one after another, then the last one again. */
const numbers = (...list: number[]) => () => (list.length > 1 ? list.shift()! : list[0]!);
/** A repeatable random (mulberry32). */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};

describe('the rolls', () => {
  it('picks the rarity by its chance, then an item of it', () => {
    const pool = [COMMON, UNCOMMON, RARE];
    expect(pickDrop(pool, numbers(0.69, 0))).toBe(COMMON);
    expect(pickDrop(pool, numbers(0.71, 0))).toBe(UNCOMMON);
    expect(pickDrop(pool, numbers(0.96, 0))).toBe(RARE);
    expect(pickDrop(pool, numbers(0.9999999, 0.9999999))).toBe(RARE);
    expect(pickDrop([], numbers(0.5))).toBeNull();
  });

  it('leaves out a rarity with no item, and shares its part', () => {
    expect(pickDrop([RARE], numbers(0))).toBe(RARE);
    expect(pickDrop([UNCOMMON, RARE], numbers(0.8, 0))).toBe(UNCOMMON);
    expect(pickDrop([UNCOMMON, RARE], numbers(0.84, 0))).toBe(RARE);
  });

  it('comes about as often as asked', () => {
    expect([nextDropSec(3, () => 0), nextDropSec(3, () => 0.5), nextDropSec(3, () => 1)]).toEqual([14_400, 28_800, 43_200]);
    expect([firstDropSec(() => 0), firstDropSec(() => 1)]).toEqual([300, 3_600]);
  });
});

const CHARACTERS = [
  { account: 'gm', idPlayer: '0000001', name: 'Boss', letter: 'F' },
  { account: 'vipone', idPlayer: '0000002', name: 'Alpha', letter: 'F' },
  { account: 'viptwo', idPlayer: '0000003', name: 'Beta', letter: 'F' },
  { account: 'player', idPlayer: '0000004', name: 'Gamma', letter: 'F' },
  { account: 'event', idPlayer: '0000005', name: 'Host', letter: 'F' },
  { account: 'gmchar', idPlayer: '0000006', name: 'Helper', letter: 'P' },
  { account: 'gmchar', idPlayer: '0000007', name: 'Plain', letter: 'F' },
];

function world() {
  let now = Date.UTC(2026, 11, 23, 8);
  const clock = () => now;
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), warn: (line: string) => lines.push(line) };
  const store = new MemoryDropStore(CHARACTERS, clock);
  for (const [account, letter] of [['gm', 'P'], ['vipone', 'A'], ['viptwo', 'E'], ['player', 'F'], ['event', 'K'], ['gmchar', 'F']] as const) store.letters.set(account, letter);
  store.vips.set('vipone', { level: 1, endsAt: now + 30 * DAY });
  store.vips.set('viptwo', { level: 4, endsAt: now + 30 * DAY });
  return { store, log, lines, clock, advance: (ms: number) => { now += ms; } };
}

describe('the job', () => {
  it('gives each VIP their own times and items, about three a day, and a player without VIP none', async () => {
    const w = world();
    w.store.pool = [COMMON, UNCOMMON, RARE];
    const job = new DropJob(w.store, w.log, seeded(7));
    await job.run();
    expect(w.store.drops).toEqual([]); // a new VIP's first time only
    for (let minute = 0; minute < 10 * 24 * 60; minute += 5) {
      w.advance(5 * MINUTE);
      await job.run();
    }
    const of = (account: string) => w.store.drops.filter((d) => d.account === account);
    for (const account of ['vipone', 'viptwo']) {
      expect(of(account).length).toBeGreaterThanOrEqual(24);
      expect(of(account).length).toBeLessThanOrEqual(36);
    }
    expect(of('player')).toEqual([]);
    expect(of('vipone').map((d) => d.itemId)).not.toEqual(of('viptwo').map((d) => d.itemId));
    expect(w.store.drops[0]!.expiresAt - w.clock()).toBeLessThan(DAY);
  });

  it('gives one drop after a long stop, not a pile, and one to two jobs at once', async () => {
    const w = world();
    w.store.pool = [COMMON];
    const job = new DropJob(w.store, w.log, seeded(1));
    await job.run();
    w.advance(5 * DAY);
    await Promise.all([job.run(), new DropJob(w.store, w.log, seeded(2)).run()]);
    await job.run();
    expect(w.store.drops.map((d) => d.account).sort()).toEqual(['vipone', 'viptwo']);
  });

  it('stops with no drops a day or an empty list, and starts again with new times', async () => {
    const w = world();
    w.store.pool = [COMMON];
    const job = new DropJob(w.store, w.log, seeded(1));
    await job.run();
    w.store.perDay = 0;
    w.advance(DAY);
    await job.run();
    expect(w.store.drops).toEqual([]);
    w.store.perDay = 3;
    await job.run();
    expect(w.store.drops).toEqual([]);
    w.advance(HOUR);
    await job.run();
    expect(w.store.drops).toHaveLength(2);
  });

  it('says the same trouble once, and mails what waited when the database is back', async () => {
    const w = world();
    const job = new DropJob(w.store, w.log, seeded(1));
    await w.store.send({ requestId: 'a', by: 'gm', target: 1, account: null, name: null, itemId: 9, count: 2 });
    await w.store.claim({ account: 'vipone', dropId: 1, requestId: 'c', idPlayer: '0000002' });
    w.store.down = 'no such procedure';
    await deliverDrop(w.store, w.log, 1);
    await job.run();
    await job.run();
    expect(w.lines).toHaveLength(3);
    w.store.down = null;
    await job.run();
    await job.run();
    expect(w.store.mails).toEqual([{ dropId: 1, to: '0000002', title: 'VIP drop #1', itemId: 9, count: 2 }]);
  });
});

const accountStore: AccountStore = {
  create: async () => 1, onlineCount: async () => 0,
  siegeWeekly: async () => ({ champion: null, mvp: null, endedAt: null, expiresAt: null }), siegeRanking: async () => [],
};

interface Reply { status: number; body: any; cookie: string }

function raw(port: number, url: string, body: string, headers: Record<string, string>): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: url, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode!, body: JSON.parse(Buffer.concat(chunks).toString('utf8')), cookie: String(res.headers['set-cookie']?.[0] ?? '').split(';')[0]!,
      }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function site(options: { off?: boolean } = {}) {
  const w = world();
  const vip = new MemoryVipStore(['gm', 'vipone', 'viptwo', 'player', 'event', 'gmchar'].map((account) => ({ account, passwordHash: hashPassword('password-one') })), w.clock);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'drops-site-'));
  dirs.push(dir);
  const limit = (n: number) => new HourlyLimit(n, w.clock);
  const routes = siteVipRoutes({
    config: testConfig, vip: { uploadsDir: dir, maxPendingPerAccount: 3, deleteRejectedAfterDays: 30 }, store: siteView(vip), files: new VipFiles(dir), log: w.log,
    sessions: new SessionBook(w.clock, 60 * MINUTE, 12 * HOUR),
    loginFailsByAddress: limit(10), loginFailsByAccount: limit(10), loginsByAccount: limit(20), requestsByAccount: limit(6),
    ...(options.off === true ? {} : {
      drops: dropRoutes({
        site: w.store, admin: w.store, log: w.log, statesByAccount: limit(400), claimsByAccount: limit(60), gmByAccount: limit(600),
        deliver: (dropId) => deliverDrop(w.store, w.log, dropId),
      }),
    }),
  });
  const server = createWebServer({
    config: testConfig, store: accountStore, log: w.log, refusals: new RefusalLog(w.log), tickets: new TicketBook(testConfig.ticketSecret, w.clock),
    attempts: limit(20), createdByAddress: limit(3), createdInAll: limit(60), ticketsByAddress: limit(60), siege: new SiegeCache(accountStore, w.clock),
    status: new StatusCache(async () => ({ online: true, players: 0, checkedAt: '2026-12-23T00:00:00.000Z' }), w.clock),
    signUps: new SignUpBook(undefined, w.log), prereg: () => PREREG_OFF, vip: routes,
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const login = async (account: string) => {
    const answer = await raw(port, '/api/account/login', JSON.stringify({ account, password: 'password-one' }), {});
    expect(answer.status).toBe(200);
    const headers = { Cookie: answer.cookie, 'X-Site-Token': answer.body.csrf };
    return (what: string, body: unknown, over: Record<string, string> = {}) => raw(port, `/api/vipdrops/${what}`, JSON.stringify(body), { ...headers, ...over });
  };
  return { ...w, port, login };
}

const settled = () => new Promise((resolve) => { setTimeout(resolve, 20); });

describe('the window\'s routes', () => {
  it('shows a VIP their drops, and the random list to an account without VIP only', async () => {
    const s = await site();
    s.store.pool = [COMMON, RARE];
    await s.store.send({ requestId: 'a', by: 'gm', target: 0, account: null, name: null, itemId: 9, count: 2 });
    const one = await (await s.login('vipone'))('state', {});
    expect(one).toMatchObject({ status: 200, body: { vip: 1, perDay: 3, random: true, nextSec: null, pool: [], drops: [{ id: 1, itemId: 9, count: 2, rarity: 0, claimed: false, leftSec: 7 * 86_400 }] } });
    const none = await (await s.login('player'))('state', {});
    expect(none.body).toEqual({ vip: 0, perDay: 3, random: true, nextSec: null, drops: [], pool: [COMMON, RARE] });
    await new DropJob(s.store, s.log, () => 0).run();
    expect((await (await s.login('vipone'))('state', {})).body.nextSec).toBe(300);
    s.store.perDay = 0;
    expect((await (await s.login('vipone'))('state', {})).body).toMatchObject({ random: false, nextSec: null });
  });

  it('claims once: a repeat gives the first answer, another press is refused, and one mail goes out', async () => {
    const s = await site();
    await s.store.send({ requestId: 'a', by: 'gm', target: 0, account: null, name: null, itemId: 9, count: 2 });
    const one = await s.login('vipone');
    const claim = { drop: 1, character: 2, requestId: 'press-1' };
    expect((await one('claim', claim)).body).toEqual({ ok: true, repeat: false });
    expect((await one('claim', claim)).body).toEqual({ ok: true, repeat: true });
    expect(await one('claim', { ...claim, requestId: 'press-2' })).toMatchObject({ status: 409, body: { error: 'gone' } });
    await settled();
    expect(s.store.mails).toEqual([{ dropId: 1, to: '0000002', title: 'VIP drop #1', itemId: 9, count: 2 }]);
    expect((await one('state', {})).body.drops[0].claimed).toBe(true);
  });

  it('refuses another account\'s drop or character, a closed drop, and a VIP that ended', async () => {
    const s = await site();
    await s.store.send({ requestId: 'a', by: 'gm', target: 0, account: null, name: null, itemId: 9, count: 1 });
    const one = await s.login('vipone');
    expect((await one('claim', { drop: 2, character: 2, requestId: 'x' })).body).toEqual({ error: 'gone' });
    expect((await one('claim', { drop: 1, character: 3, requestId: 'x' })).body).toEqual({ error: 'character' });
    expect(await one('claim', { drop: 0, character: 2, requestId: 'x' })).toMatchObject({ status: 400, body: { field: 'drop' } });
    s.store.vips.get('vipone')!.endsAt = s.clock();
    expect((await one('claim', { drop: 1, character: 2, requestId: 'x' })).body).toEqual({ error: 'no_vip' });
    s.store.vips.get('vipone')!.endsAt = s.clock() + 30 * DAY;
    s.advance(7 * DAY);
    const again = await s.login('vipone');
    expect((await again('claim', { drop: 1, character: 2, requestId: 'x' })).body).toEqual({ error: 'gone' });
    expect(s.store.mails).toEqual([]);
  });

  it('needs the session and its token, and answers off without the drops', async () => {
    const s = await site();
    const one = await s.login('vipone');
    expect((await one('state', {}, { 'X-Site-Token': 'wrong' })).status).toBe(403);
    expect((await raw(s.port, '/api/vipdrops/state', '{}', {})).status).toBe(401);
    expect((await one('other', {})).status).toBe(404);
    const off = await site({ off: true });
    expect(await raw(off.port, '/api/vipdrops/state', '{}', {})).toMatchObject({ status: 503, body: { error: 'off' } });
  });
});

describe('the GM Panel\'s route', () => {
  it('is for full administrators, by the letter in the database', async () => {
    const s = await site();
    const list = (account: string, character: number) => s.login(account).then((call) => call('gm', { op: 'list', character }));
    expect((await list('gm', 1)).status).toBe(200);
    expect((await list('gmchar', 6)).status).toBe(200); // the character's own letter
    for (const [account, character] of [['gmchar', 7], ['event', 5], ['player', 4], ['viptwo', 3], ['player', 1], ['player', 6]] as const) {
      expect(await list(account, character)).toMatchObject({ status: 403, body: { error: 'not_gm' } });
    }
  });

  it('keeps the random list and the drops a day', async () => {
    const s = await site();
    const call = await s.login('gm');
    const gm = (body: Record<string, unknown>) => call('gm', { character: 1, ...body });
    expect((await gm({ op: 'add', itemId: 101, count: 5, rarity: 1 })).body).toMatchObject({ perDay: 3, vips: [1, 0, 0, 1], pool: [COMMON] });
    expect((await gm({ op: 'add', itemId: 101, count: 9, rarity: 3 })).body.pool).toEqual([{ itemId: 101, count: 9, rarity: 3 }]);
    expect((await gm({ op: 'perDay', perDay: 0 })).body.perDay).toBe(0);
    expect((await gm({ op: 'remove', itemId: 101 })).body.pool).toEqual([]);
    for (const [field, body] of [['count', { op: 'add', itemId: 1, count: 0, rarity: 1 }], ['rarity', { op: 'add', itemId: 1, count: 1, rarity: 4 }], ['itemId', { op: 'add', itemId: 1.5 }],
      ['perDay', { op: 'perDay', perDay: 25 }], ['op', { op: 'drop', itemId: 1, count: 1 }]] as const) {
      expect(await gm(body)).toMatchObject({ status: 400, body: { error: 'invalid', field } });
    }
  });

  it('sends to all, a level or one player, once per press', async () => {
    const s = await site();
    const call = await s.login('gm');
    const send = (body: Record<string, unknown>) => call('gm', { op: 'send', character: 1, itemId: 9, count: 2, ...body });
    expect((await send({ target: 0, requestId: 'a' })).body.sentTo).toBe(2);
    expect((await send({ target: 0, requestId: 'a' })).body.sentTo).toBe(2);
    expect(s.store.drops).toHaveLength(2);
    expect((await send({ target: 4, requestId: 'b' })).body.sentTo).toBe(1);
    expect((await send({ target: 9, name: ' alpha ', requestId: 'c' })).body.sends[0]).toMatchObject({ target: 9, name: 'Alpha', sentTo: 1, claimed: 0 });
    expect(s.store.drops.map((d) => d.account)).toEqual(['vipone', 'viptwo', 'viptwo', 'vipone']);
    expect((await send({ target: 2, requestId: 'd' })).body).toEqual({ error: 'nobody' });
    expect((await send({ target: 9, name: 'Gamma', requestId: 'e' })).body).toEqual({ error: 'nobody' });
    expect((await send({ target: 9, name: 'Nobody', requestId: 'f' })).body).toEqual({ error: 'no_player' });
    expect((await send({ target: 5, requestId: 'g' })).body.field).toBe('target');
    expect((await send({ target: 9, requestId: 'g' })).body.field).toBe('name');
  });
});

describe('vipdrops.sql', () => {
  const text = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../sql/vipdrops.sql'), 'utf8').replace(/--.*$/gm, '');
  const made = [...text.matchAll(/CREATE PROCEDURE dbo\.(\w+)/g)].map((m) => m[1]!);

  it('grants each procedure to one login, by its name, and no table', () => {
    const grants = [...text.matchAll(/GRANT (\w+) ON OBJECT::dbo\.(\w+) TO \[(\w+)\]/g)].map((m) => [m[1], m[2], m[3]]);
    expect(grants.map((g) => g[1]).sort()).toEqual([...made].sort());
    for (const [right, name, login] of grants) expect([right, login]).toEqual(['EXECUTE', name!.startsWith('usp_Web') ? 'flyffweb_site' : 'flyffweb_admin']);
    expect([...text.matchAll(/\bGRANT\b/g)]).toHaveLength(made.length);
  });

  it('can be run again, keeps the tables, and builds no SQL from text', () => {
    for (const name of made) expect(text).toContain(`IF OBJECT_ID(N'dbo.${name}', N'P') IS NOT NULL DROP PROCEDURE dbo.${name}`);
    const tables = [...text.matchAll(/CREATE TABLE dbo\.(\w+)/g)].map((m) => m[1]!);
    expect(tables).toHaveLength(6);
    for (const name of tables) expect(text).toContain(`IF OBJECT_ID(N'dbo.${name}', N'U') IS NULL`);
    expect(text).not.toMatch(/DROP TABLE|TRUNCATE|sp_executesql|EXEC\s*\(/i);
  });

  it('has the procedures and parameters the store calls', () => {
    const store = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/vipdrops/sqlDropStore.ts'), 'utf8');
    for (const block of store.split(/await run(?:Characters)?\('/).slice(1)) {
      const name = block.slice(0, block.indexOf('\''));
      if (name === 'usp_WebCodeCharacter') continue; // vip.sql's
      const head = new RegExp(`CREATE PROCEDURE dbo\\.${name}\\b([\\s\\S]*?)\\bAS\\b`).exec(text)?.[1] ?? '';
      const declared = [...head.matchAll(/@(\w+)/g)].map((m) => m[1]!);
      const given = [...block.slice(0, block.indexOf('    },')).matchAll(/\.input\('(\w+)'/g)].map((m) => m[1]!);
      expect([name, given.sort()]).toEqual([name, declared.sort()]);
    }
  });
});
