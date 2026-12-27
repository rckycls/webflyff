// 2026-12-25: the Economy tab (totals, richest, gains, who has an item), an account's history, the Reports tab, the
// backups list, a send to many, and the owner's Discord alerts.

import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { INSIGHT_ACTIONS } from '../src/admin/actions/insights';
import { SEND_ACTIONS } from '../src/admin/actions/sends';
import { SERVER_ACTIONS } from '../src/admin/actions/servers';
import { AdminAlerts } from '../src/admin/adminAlerts';
import { isReadAction } from '../src/admin/adminServer';
import { countItem, itemHolders, readBackups } from '../src/admin/insights';
import { testContext, testDeps } from './support/adminDeps';
import { MemoryAdminStore, dayText, memoryAccount, memoryCharacter } from './support/memoryAdminStore';

const record = (place: number, id: number, num: number) => `${place},${id},0,0,,${num},0,0,0,0,0,0,0,0,0,0,0`;

it('counts an item in a saved item text by its id field only', () => {
  const text = `${record(0, 20998, 3)}/${record(1, 500, 20998)}/${record(2, 20998, 7)}/$`;
  expect(countItem(text, 20998)).toEqual({ count: 10, stacks: 2 });
  expect(countItem('$', 20998)).toEqual({ count: 0, stacks: 0 });
  expect(countItem('broken,20998/$', 20998)).toEqual({ count: 0, stacks: 0 });
  const rows = itemHolders([
    { place: 'bag', owner: '0000001', name: 'One', account: 'a', items: text, num: 0 },
    { place: 'bag', owner: '0000002', name: 'Two', account: 'b', items: `${record(0, 500, 20998)}/$`, num: 0 },
    { place: 'mail', owner: '0000001', name: 'One', account: 'a', items: null, num: 20 },
  ], 20998);
  expect(rows.map((r) => `${r.name} ${r.place} ${r.count}`)).toEqual(['One mail 20', 'One bag 10']);
});

it('shows the penya totals, the richest, and who gained the most since the day before', async () => {
  const store = new MemoryAdminStore({ characters: [
    memoryCharacter('0000001', 'Rich', 'a', { gold: 900_000_000, bankPenya: 100_000_000 }),
    memoryCharacter('0000002', 'Jump', 'b', { gold: 50_000_000 }),
    memoryCharacter('0000003', 'Gone', 'c', { gold: 2_000_000_000, deleted: true }),
  ] });
  const deps = testDeps({ store });
  const ctx = testContext(deps);
  // yesterday's rows: Rich the same, Jump had 2,000,000
  const day = new Date(deps.now() - 86_400_000);
  store.goldDays.set(`${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`,
    new Map([['0000001', 1_000_000_000], ['0000002', 2_000_000]]));
  const body = (await INSIGHT_ACTIONS['economy.read']({}, ctx, deps)).body as { bagGold: number; bankGold: number; richest: { name: string }[]; gains: { name: string; now: number; before: number }[] };
  expect(body.bagGold).toBe(950_000_000);
  expect(body.bankGold).toBe(100_000_000);
  expect(body.richest.map((r) => r.name)).toEqual(['Rich', 'Jump']);
  expect(body.gains).toMatchObject([{ name: 'Jump', now: 50_000_000, before: 2_000_000 }]);
  // the look wrote today's rows, once
  expect(store.goldDays.size).toBe(2);
  await INSIGHT_ACTIONS['economy.read']({}, ctx, deps);
  expect(store.goldDays.size).toBe(2);
  expect(isReadAction('economy.read') && isReadAction('economy.holders') && isReadAction('reports.read') && isReadAction('accounts.history')).toBe(true);
});

// 2026-12-28 (owner: "include the Perins and Redchip in Watch log and Economy")
it('counts Perins and Red Chips: the totals, the richest by penya and Perins together, and who gained Red Chips', async () => {
  const store = new MemoryAdminStore({ characters: [
    memoryCharacter('0000001', 'Penya', 'a', { gold: 900_000_000, bankPenya: 100_000_000 }),
    memoryCharacter('0000002', 'Perin', 'b', { gold: 5_000_000, perins: 30, chips: 700 }),
    memoryCharacter('0000003', 'Chips', 'c', { gold: 1000, chips: 2500 }),
    memoryCharacter('0000004', 'Gone', 'd', { perins: 99, chips: 99, deleted: true }),
  ] });
  store.loosePerins = 4;
  store.looseChips = 50;
  const deps = testDeps({ store });
  const ctx = testContext(deps);
  type Body = {
    perins: number; chips: number; currenciesCompared: boolean; richest: { name: string; perins: number; chips: number }[];
    gains: { name: string; now: number; before: number; perins: number; perinsBefore: number }[];
    chipHolders: { name: string; now: number; before: number | null }[]; chipGains: { name: string; now: number; before: number }[];
  };
  const yesterday = dayText(deps.now(), -1);
  // yesterday's rows were written before Perins were counted: the gains are penya only, and nobody gained a Red Chip
  store.goldDays.set(yesterday, new Map([['0000001', 1_000_000_000], ['0000002', 1_000_000]]));
  let body = (await INSIGHT_ACTIONS['economy.read']({}, ctx, deps)).body as Body;
  expect(body).toMatchObject({ perins: 34, chips: 3250, currenciesCompared: false, chipGains: [] });
  expect(body.richest.map((r) => r.name)).toEqual(['Perin', 'Penya', 'Chips']);   // 30 Perins are 3,000,000,000 penya
  expect(body.richest[0]).toMatchObject({ perins: 30, chips: 700 });
  expect(body.gains).toMatchObject([{ name: 'Perin', now: 5_000_000, before: 1_000_000, perins: 0, perinsBefore: 0 }]);
  expect(body.chipHolders).toMatchObject([{ name: 'Chips', now: 2500, before: null }, { name: 'Perin', now: 700, before: null }]);
  // with yesterday's Perins and Red Chips known
  store.currencyDays.set(yesterday, new Map([['0000002', { perins: 10, chips: 700 }], ['0000003', { perins: 0, chips: 500 }]]));
  body = (await INSIGHT_ACTIONS['economy.read']({}, ctx, deps)).body as Body;
  expect(body.currenciesCompared).toBe(true);
  expect(body.gains).toMatchObject([{ name: 'Perin', now: 3_005_000_000, before: 1_001_000_000, perins: 30, perinsBefore: 10 }]);
  expect(body.chipGains).toMatchObject([{ name: 'Chips', now: 2500, before: 500 }]);
  expect(body.chipHolders[1]).toMatchObject({ name: 'Perin', before: 700 });
  // today's rows keep a character with a Red Chip and no penya to speak of
  const today = [...store.currencyDays.keys()].find((d) => d !== yesterday)!;
  expect(store.currencyDays.get(today)!.get('0000003')).toEqual({ perins: 0, chips: 2500 });
});

it('finds who has an item, gives an account\'s history, and the Reports numbers', async () => {
  const store = new MemoryAdminStore({ accounts: [memoryAccount('tester1')] });
  store.holders = [{ place: 'bank', owner: '0000009', name: 'Nine', account: 'tester1', items: `${record(0, 21, 4)}/$`, num: 0 }];
  store.histories.set('tester1', { sessions: [], addresses: [{ ip: '203.0.113.9', times: 2, last: '20261225010000' }], sameAddress: [{ account: 'other', ip: '203.0.113.9', times: 1, last: '20261224010000' }] });
  store.newAccounts = [{ day: '20261225', made: 3 }];
  const deps = testDeps({ store, catalog: [{ id: 21, name: 'Wooden Sword', packMax: 1, upgradable: true }] });
  const ctx = testContext(deps);
  expect((await INSIGHT_ACTIONS['economy.holders']({ itemId: 21 }, ctx, deps)).body).toMatchObject({ name: 'Wooden Sword', total: 4, rows: [{ name: 'Nine', place: 'bank', count: 4 }] });
  expect((await INSIGHT_ACTIONS['economy.holders']({ itemId: 'x' }, ctx, deps)).status).toBe(400);
  expect((await INSIGHT_ACTIONS['accounts.history']({ account: 'TESTER1' }, ctx, deps)).body).toMatchObject({ account: 'tester1', sameAddress: [{ account: 'other' }] });
  expect((await INSIGHT_ACTIONS['accounts.history']({ account: 'nobody' }, ctx, deps)).status).toBe(404);
  store.failing.add('loginStats');
  expect((await INSIGHT_ACTIONS['reports.read']({}, ctx, deps)).body).toMatchObject({ activeByDay: null, newAccounts: [{ made: 3 }], income: null });
});

it('lists the backup folders newest first, and says off without admin.backupDir', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'flyffweb-backups-'));
  for (const name of ['20261224-0400', '20261225-0400', 'notes']) mkdirSync(path.join(dir, name));
  writeFileSync(path.join(dir, '20261225-0400', 'ACCOUNT_DBF.bak'), 'x'.repeat(1000));
  writeFileSync(path.join(dir, 'backup.log'), 'log');
  const rows = await readBackups(dir);
  expect(rows.map((r) => r.name)).toEqual(['20261225-0400', '20261224-0400']);
  expect(rows[0]).toMatchObject({ bytes: 1000, files: 1 });
  expect(await readBackups(path.join(dir, 'missing'))).toEqual([]);
  const deps = testDeps();
  expect((await SERVER_ACTIONS['servers.backups']({}, testContext(deps), deps)).body).toEqual({ on: false, rows: [] });
  deps.backups = () => readBackups(dir);
  expect((await SERVER_ACTIONS['servers.backups']({}, testContext(deps), deps)).body).toMatchObject({ on: true, rows: [{ name: '20261225-0400' }, {}] });
});

it('sends an item to many: the list first, then one Log row and a delivery each; a changed list sends nothing', async () => {
  const store = new MemoryAdminStore({ characters: [
    memoryCharacter('0000001', 'One', 'a', { online: true }), memoryCharacter('0000002', 'Two', 'b', { online: true }),
    memoryCharacter('0000003', 'Off', 'c'), memoryCharacter('0000004', 'Gone', 'd', { deleted: true }),
  ] });
  const deps = testDeps({ store, catalog: [{ id: 21, name: 'Wooden Sword', packMax: 1, upgradable: true }] });
  const ctx = testContext(deps);
  const preview = await SEND_ACTIONS['sends.manyPreview']({ target: 'names', names: 'one\nOff, Gone\nNobody\none' }, ctx, deps);
  expect(preview.body).toMatchObject({ count: 2, missing: ['Gone', 'Nobody'] });
  expect(store.sends).toHaveLength(0);
  expect(isReadAction('sends.manyPreview')).toBe(true);
  expect(isReadAction('sends.many')).toBe(false);

  const gift = { kind: 'item', itemId: 21, count: 1, upgrade: 3 };
  expect((await SEND_ACTIONS['sends.many']({ target: 'online', ...gift, expect: 3 }, ctx, deps)).status).toBe(409);
  expect((await SEND_ACTIONS['sends.many']({ target: 'online', ...gift, count: 2, expect: 2 }, ctx, deps)).status).toBe(400);
  expect(store.sends).toHaveLength(0);
  const sent = await SEND_ACTIONS['sends.many']({ target: 'online', ...gift, expect: 2 }, ctx, deps);
  expect(sent.body).toMatchObject({ sent: 2, skipped: [] });
  expect(store.sends.map((s) => s.idPlayer).sort()).toEqual(['0000001', '0000002']);
  expect(store.log.filter((r) => r.action === 'sends.many')).toHaveLength(1);

  // penya: a character it would lift over the ceiling is skipped
  store.characters[0]!.gold = 1_999_999_999;
  const penya = await SEND_ACTIONS['sends.many']({ target: 'online', kind: 'penya', amount: 1000, expect: 2 }, ctx, deps);
  expect(penya.body).toMatchObject({ sent: 1, skipped: ['One'] });
});

it('posts an alert once per kind in 10 minutes, the World down only when the Database server runs, and never throws', async () => {
  let now = 1_763_000_000_000;
  const posts: string[] = [];
  let on = true;
  const alerts = new AdminAlerts({ on: () => on, post: async (m) => { posts.push(m.content); return { posted: true }; } }, { info() {}, warn() {} }, () => now);
  const all = (world: string, database: string) => [{ name: 'World', up: world }, { name: 'Database', up: database }];
  await alerts.servers(all('down', 'down'));   // stopped on purpose: nothing
  await alerts.servers(all('down', 'up'));
  await alerts.servers(all('down', 'up'));     // still down: said once
  expect(posts).toHaveLength(1);
  expect(posts[0]).toContain('World server is down');
  await alerts.servers(all('up', 'up'));
  expect(posts[1]).toContain('up again');
  await alerts.loginFailed('198.51.100.7');
  await alerts.loginFailed('198.51.100.8');
  expect(posts).toHaveLength(3);
  now += 11 * 60_000;
  await alerts.loginFailed('198.51.100.8');
  expect(posts).toHaveLength(4);
  await alerts.backups(new Date(now - 3 * 3_600_000).toISOString());
  expect(posts).toHaveLength(4);
  await alerts.backups(new Date(now - 30 * 3_600_000).toISOString());
  await alerts.backups(null);                  // once a day
  expect(posts).toHaveLength(5);
  on = false;
  expect(await alerts.say('x', 'y')).toBe(false);
  const broken = new AdminAlerts({ on: () => true, post: async () => { throw new Error('no network'); } }, { info() {}, warn() {} }, () => now);
  expect(await broken.say('x', 'y')).toBe(false);
});

// review 2026-12-25: a send to many that stops half way says in the Log who already has it
it('logs who was sent to when a send to many stops half way', async () => {
  const store = new MemoryAdminStore({ characters: [
    memoryCharacter('0000001', 'One', 'a', { online: true }), memoryCharacter('0000002', 'Two', 'b', { online: true }), memoryCharacter('0000003', 'Three', 'c', { online: true }),
  ] });
  const deps = testDeps({ store, catalog: [{ id: 21, name: 'Wooden Sword', packMax: 1, upgradable: true }] });
  const real = store.sendItem.bind(store);
  let n = 0;
  store.sendItem = async (...args) => { if (++n === 3) throw new Error('connection lost'); return real(...args); };
  const answer = await SEND_ACTIONS['sends.many']({ target: 'online', kind: 'item', itemId: 21, count: 1, upgrade: 0, expect: 3 }, testContext(deps), deps);
  expect(answer.status).toBe(500);
  const row = store.log.filter((r) => r.action === 'sends.many').at(-1)!;
  expect(row.result).toBe('failed');
  expect(typeof row.after === 'string' ? row.after : JSON.stringify(row.after)).toContain('"sentTo":["' + store.sends.map((s) => store.characters.find((c) => c.idPlayer === s.idPlayer)!.name).join('","') + '"]');
  expect(String((answer.body as { message: string }).message)).toContain('The last one sent to:');
});
