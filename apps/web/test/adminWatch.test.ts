// 2026-12-25: the Watch tab's rules and findings (watch.ts) and the Trail tab's reads.

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { STATUS_ACTIONS } from '../src/admin/actions/status';
import { TRAIL_ACTIONS } from '../src/admin/actions/trail';
import { AdminAlerts } from '../src/admin/adminAlerts';
import { isReadAction } from '../src/admin/adminServer';
import { DEFAULT_RULES, Watcher, parseRules } from '../src/admin/watch';
import { testContext, testDeps } from './support/adminDeps';
import { MemoryAdminStore, dayText, memoryCharacter } from './support/memoryAdminStore';

const quiet = { info() {}, warn() {} };
const record = (id: number, num: number) => `0,${id},0,0,,${num},0,0,0,0,0,0,0,0,0,0,0/$`;
/** A trade without Perins or Red Chips. */
const PENYA_ONLY = { perins: 0, chips: 0, perinsBack: 0, chipsBack: 0 };

function world() {
  const store = new MemoryAdminStore({ characters: [
    memoryCharacter('0000001', 'Jump', 'a', { gold: 900_000_000 }), memoryCharacter('0000002', 'Calm', 'b', { gold: 5_000_000 }),
  ] });
  let now = 1_763_000_000_000;
  const clock = () => now;
  const store2 = Object.assign(store, {});
  return { store: store2, clock, forward: (ms: number) => { now += ms; } };
}

it('reads rules only as whole numbers in range, an item once, 20 items at most', () => {
  expect(parseRules({ ...DEFAULT_RULES })).toEqual(DEFAULT_RULES);
  expect(parseRules({ ...DEFAULT_RULES, gainPenya: -1 })).toBeUndefined();
  expect(parseRules({ ...DEFAULT_RULES, tradePenya: '5' })).toBeUndefined();
  expect(parseRules({ ...DEFAULT_RULES, items: [{ id: 500, jump: 0 }] })).toBeUndefined();
  expect(parseRules({ ...DEFAULT_RULES, items: [{ id: 500, jump: 5 }, { id: 500, jump: 9 }] })).toBeUndefined();
  expect(parseRules({ ...DEFAULT_RULES, items: Array.from({ length: 21 }, (_, i) => ({ id: i + 1, jump: 1 })) })).toBeUndefined();
  // one account on an address is no finding: 1 means 2
  expect(parseRules({ ...DEFAULT_RULES, accountsPerAddress: 1 })!.accountsPerAddress).toBe(2);
});

it('finds a big gain, a shared address, a big trade and an item jump, each once, and says them on Discord', async () => {
  const { store, clock, forward } = world();
  const day = new Date(clock() - 86_400_000);
  store.goldDays.set(`${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`,
    new Map([['0000001', 100_000_000], ['0000002', 4_000_000]]));
  store.sharedAddresses = [{ ip: '203.0.113.9', accounts: ['a', 'b', 'c', 'd', 'e'] }, { ip: '203.0.113.10', accounts: ['x', 'y'] }];
  store.bigTrades = [{ tradeId: 77, at: new Date(clock()).toISOString(), giverId: '0000001', otherId: '0000002', penya: 2_000_000_000, penyaBack: 0, itemsBack: 0, ...PENYA_ONLY }];
  store.holders = [{ place: 'bag', owner: '0000001', name: 'Jump', account: 'a', items: record(500, 10), num: 0 }];
  const posts: string[] = [];
  const alerts = new AdminAlerts({ on: () => true, post: async (m) => { posts.push(m.content); return { posted: true }; } }, quiet, clock);
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'flyffweb-watch-')), 'admin-watch.json');
  const watch = new Watcher(file, () => store, (id) => (id === 500 ? 'Vagrant Cap' : `item ${id}`), quiet, alerts, clock);
  watch.saveRules({ ...DEFAULT_RULES, items: [{ id: 500, jump: 50 }] });

  const first = await watch.check();
  expect(first.map((f) => f.kind).sort()).toEqual(['address', 'gain', 'trade']);
  expect(first.find((f) => f.kind === 'gain')!.text).toContain('Jump (account a) gained 800,000,000 penya');
  expect(first.find((f) => f.kind === 'trade')!.text).toBe('Jump gave 2,000,000,000 penya to Calm in one trade and got nothing back.');
  expect(first.find((f) => f.kind === 'address')!.text).toContain('5 accounts played from the address 203.0.113.9');
  await new Promise((resolve) => setImmediate(resolve));
  expect(posts).toHaveLength(3);
  expect(await watch.check()).toEqual([]);   // the same things are found once

  // an hour later the item's count jumped from 10 to 100
  store.holders[0]!.items = record(500, 100);
  forward(61 * 60_000);
  const second = await watch.check();
  expect(second).toMatchObject([{ kind: 'item', itemId: 500 }]);
  expect(second[0]!.text).toContain('Vagrant Cap (id 500): 90 more');

  expect(watch.unseen()).toBe(4);
  expect(watch.markSeen(first[0]!.key)).toBe(1);
  expect(watch.markSeen()).toBe(3);
  // kept in the file: a new service start still knows the findings and the rules
  const again = new Watcher(file, () => store, () => 'x', quiet, undefined, clock);
  expect(again.findings()).toHaveLength(4);
  expect(again.unseen()).toBe(0);
  expect(again.rules().items).toEqual([{ id: 500, jump: 50 }]);
  expect(JSON.parse(readFileSync(file, 'utf8')).rules.gainPenya).toBe(DEFAULT_RULES.gainPenya);
});

it('keeps looking at the other rules when one fails, and a limit of 0 turns a rule off', async () => {
  const { store, clock } = world();
  store.bigTrades = [{ tradeId: 5, at: new Date(clock()).toISOString(), giverId: '0000001', otherId: null, penya: 3_000_000_000, penyaBack: 5, itemsBack: 2, ...PENYA_ONLY }];
  store.sharedAddresses = [{ ip: '203.0.113.9', accounts: ['a', 'b', 'c', 'd', 'e'] }];
  store.failing.add('economy');
  const watch = new Watcher(undefined, () => store, () => 'x', quiet, undefined, clock);
  watch.saveRules({ ...DEFAULT_RULES, accountsPerAddress: 0 });
  const found = await watch.check();
  expect(found.map((f) => f.kind)).toEqual(['trade']);
  expect(found[0]!.text).toContain('and got back 5 penya and 2 kinds of item');
});

it('serves the watch and the trail through the panel, and counts the findings on Status', async () => {
  const { store, clock } = world();
  store.bigTrades = [{ tradeId: 5, at: new Date(clock()).toISOString(), giverId: '0000001', otherId: '0000002', penya: 3_000_000_000, penyaBack: 0, itemsBack: 0, ...PENYA_ONLY }];
  store.tradesOf.set('0000001', [{ tradeId: 5, at: new Date(clock()).toISOString(), ip: '1.1.1.1', otherId: '0000002', otherIp: '1.1.1.1', gavePenya: 3_000_000_000, gotPenya: 0, gave: [{ itemId: 500, count: 1, upgrade: 0 }], got: [] }]);
  store.itemTradeRows = [{ itemId: 500, tradeId: 5, at: new Date(clock()).toISOString(), giverId: '0000001', otherId: '0000002', count: 1, upgrade: 0, gotPenya: 0 }];
  store.itemLogLines = [{ at: '20261225010000', state: 'T', name: 'Jump', other: 'Calm', item: '500', count: 1, upgrade: 0, gold: 1, goldAfter: 2 }];
  const deps = testDeps({ store, catalog: [{ id: 500, name: 'Vagrant Cap', packMax: 1, upgradable: true }] });
  const ctx = testContext(deps);
  expect((await TRAIL_ACTIONS['watch.read']({}, ctx, deps)).body).toMatchObject({ on: false });
  expect((await TRAIL_ACTIONS['watch.now']({}, ctx, deps)).status).toBe(409);
  deps.watch = new Watcher(undefined, () => store, () => 'x', quiet, undefined, clock);
  expect((await TRAIL_ACTIONS['watch.now']({}, ctx, deps)).body).toMatchObject({ found: 1 });
  expect((await STATUS_ACTIONS.status({}, ctx, deps)).body.watchNew).toBe(1);
  expect((await TRAIL_ACTIONS['watch.save']({ rules: { ...DEFAULT_RULES, items: [{ id: 9, jump: 5 }] } }, ctx, deps)).status).toBe(400);
  expect((await TRAIL_ACTIONS['watch.save']({ rules: { ...DEFAULT_RULES, gainPenya: 1, items: [{ id: 500, jump: 5 }] } }, ctx, deps)).status).toBe(200);
  expect(store.log.at(-1)).toMatchObject({ action: 'watch.save', result: 'ok' });
  expect((await TRAIL_ACTIONS['watch.read']({}, ctx, deps)).body).toMatchObject({ on: true, rules: { gainPenya: 1, items: [{ id: 500, name: 'Vagrant Cap' }] } });
  expect((await TRAIL_ACTIONS['watch.seen']({}, ctx, deps)).body).toMatchObject({ changed: 1 });

  const trail = (await TRAIL_ACTIONS['trail.character']({ idPlayer: '0000001' }, ctx, deps)).body;
  expect(trail).toMatchObject({ name: 'Jump', trades: [{ otherName: 'Calm', gave: [{ name: 'Vagrant Cap' }] }], log: [{ state: 'T', itemName: 'Vagrant Cap' }] });
  expect((await TRAIL_ACTIONS['trail.character']({ idPlayer: '0000009' }, ctx, deps)).status).toBe(404);
  expect((await TRAIL_ACTIONS['trail.item']({ itemId: 500 }, ctx, deps)).body).toMatchObject({ name: 'Vagrant Cap', trades: [{ giverName: 'Jump', otherName: 'Calm' }], log: [{ name: 'Jump' }] });
  expect(isReadAction('trail.item') && isReadAction('trail.character') && isReadAction('watch.read')).toBe(true);
  expect(isReadAction('watch.save') || isReadAction('watch.seen') || isReadAction('watch.now')).toBe(false);
});

// review 2026-12-25 ------------------------------------------------------------------------------------------------
it('shows a character\'s trades when the item log cannot be read', async () => {
  const { store, clock } = world();
  store.tradesOf.set('0000001', [{ tradeId: 5, at: new Date(clock()).toISOString(), ip: '1.1.1.1', otherId: '0000002', otherIp: '1.1.1.1', gavePenya: 1, gotPenya: 0, gave: [], got: [] }]);
  store.itemTradeRows = [{ itemId: 500, tradeId: 5, at: new Date(clock()).toISOString(), giverId: '0000001', otherId: '0000002', count: 1, upgrade: 0, gotPenya: 0 }];
  store.itemLog = async () => { throw new Error('Timeout: Request failed to complete in 10000ms'); };
  const deps = testDeps({ store, catalog: [{ id: 500, name: 'Vagrant Cap', packMax: 1, upgradable: true }] });
  const ctx = testContext(deps);
  const mine = await TRAIL_ACTIONS['trail.character']({ idPlayer: '0000001' }, ctx, deps);
  expect(mine.status).toBe(200);
  expect(mine.body).toMatchObject({ trades: [{ tradeId: 5 }], log: [], logFailed: true });
  const item = await TRAIL_ACTIONS['trail.item']({ itemId: 500 }, ctx, deps);
  expect(item.body).toMatchObject({ trades: [{ tradeId: 5 }], log: [], logFailed: true });
});

it('does not call an item jump when a place gave its full 300 rows (the count is cut short)', async () => {
  const { store, clock, forward } = world();
  const watch = new Watcher(undefined, () => store, () => 'Vagrant Cap', quiet, undefined, clock);
  watch.saveRules({ ...DEFAULT_RULES, gainPenya: 0, accountsPerAddress: 0, tradePenya: 0, items: [{ id: 500, jump: 5 }] });
  store.holders = [{ place: 'bag', owner: '0000001', name: 'Jump', account: 'a', items: record(500, 10), num: 0 }];
  await watch.check();
  forward(2 * 3_600_000);
  store.holders = Array.from({ length: 300 }, (_, i) => ({ place: 'bag' as const, owner: String(i).padStart(7, '0'), name: `P${i}`, account: 'a', items: record(500, 10), num: 0 }));
  await watch.check();
  expect(watch.findings().filter((f) => f.kind === 'item')).toHaveLength(0);
});

// 2026-12-28 (owner: "include the Perins and Redchip in Watch log and Economy") ---------------------------------------
it('counts a Perin as 100,000,000 penya in the gain, and finds a gain of Red Chips', async () => {
  const { store, clock } = world();
  const [jump, calm] = store.characters;
  Object.assign(jump!, { gold: 10_000_000, perins: 9, chips: 40 });
  Object.assign(calm!, { perins: 0, chips: 1500 });
  const day = dayText(clock(), -1);
  store.goldDays.set(day, new Map([['0000001', 10_000_000], ['0000002', 5_000_000]]));
  store.currencyDays.set(day, new Map([['0000001', { perins: 2, chips: 40 }], ['0000002', { perins: 0, chips: 100 }]]));
  const watch = new Watcher(undefined, () => store, () => 'x', quiet, undefined, clock);
  const found = await watch.check();
  expect(found.map((f) => f.kind).sort()).toEqual(['chips', 'gain']);
  expect(found.find((f) => f.kind === 'gain')!.text).toBe('Jump (account a) gained 700,000,000 penya since the day before: 210,000,000 then, 910,000,000 now. That counts his Perins as 100,000,000 penya each: 2 then, 9 now.');
  expect(found.find((f) => f.kind === 'chips')).toMatchObject({ idPlayer: '0000002', text: 'Calm (account b) gained 1,400 Red Chips since the day before: 100 then, 1,500 now.' });
  // a limit of 0 turns the Red Chip rule off by itself
  const off = new Watcher(undefined, () => store, () => 'x', quiet, undefined, clock);
  off.saveRules({ ...DEFAULT_RULES, gainChips: 0 });
  expect((await off.check()).map((f) => f.kind)).toEqual(['gain']);
});

it('compares penya only while the day before was written without Perins, and finds no Red Chip gain from it', async () => {
  const { store, clock } = world();
  Object.assign(store.characters[0]!, { gold: 10_000_000, perins: 50, chips: 9000 });
  store.goldDays.set(dayText(clock(), -1), new Map([['0000001', 10_000_000]]));
  const watch = new Watcher(undefined, () => store, () => 'x', quiet, undefined, clock);
  expect(await watch.check()).toEqual([]);
});

it('finds Perins and Red Chips given in a trade, and takes off what came back in the same currency', async () => {
  const { store, clock } = world();
  const at = new Date(clock()).toISOString();
  store.bigTrades = [
    // 12 Perins and 2,500 Red Chips for one item
    { tradeId: 1, at, giverId: '0000001', otherId: '0000002', penya: 200_000_000, penyaBack: 0, itemsBack: 1, perins: 12, chips: 2500, perinsBack: 0, chipsBack: 0 },
    // 20 Perins sold for 2,000,000,000 penya, seen from each side: no wealth moved
    { tradeId: 2, at, giverId: '0000001', otherId: '0000002', penya: 0, penyaBack: 2_000_000_000, itemsBack: 0, perins: 20, chips: 0, perinsBack: 0, chipsBack: 0 },
    { tradeId: 2, at, giverId: '0000002', otherId: '0000001', penya: 2_000_000_000, penyaBack: 0, itemsBack: 0, perins: 0, chips: 0, perinsBack: 20, chipsBack: 0 },
    // Red Chips alone, under the penya limit
    { tradeId: 3, at, giverId: '0000002', otherId: '0000001', penya: 0, penyaBack: 0, itemsBack: 0, perins: 0, chips: 1000, perinsBack: 0, chipsBack: 0 },
    // found before 2026-12-28 under the trade's id alone
    { tradeId: 4, at, giverId: '0000001', otherId: '0000002', penya: 3_000_000_000, penyaBack: 0, itemsBack: 0, ...PENYA_ONLY },
  ];
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'flyffweb-watch-')), 'admin-watch.json');
  // a file from before: no Red Chip limits, and trade 4 already found
  writeFileSync(file, JSON.stringify({
    rules: { gainPenya: 0, accountsPerAddress: 0, tradePenya: 1_000_000_000, items: [] },
    findings: [{ key: 'trade|4', kind: 'trade', at, text: 'old', seen: true }],
  }));
  const watch = new Watcher(file, () => store, () => 'x', quiet, undefined, clock);
  expect(watch.rules()).toMatchObject({ tradePenya: 1_000_000_000, gainChips: DEFAULT_RULES.gainChips, tradeChips: DEFAULT_RULES.tradeChips });
  const found = await watch.check();
  expect(found.map((f) => f.text)).toEqual([
    'Jump gave 200,000,000 penya, 12 Perins (1,200,000,000 penya) and 2,500 Red Chips to Calm in one trade and got back 1 kind of item.',
    'Calm gave 1,000 Red Chips to Jump in one trade and got nothing back.',
  ]);
  expect(await watch.check()).toEqual([]);
  // the Red Chip limit off: the first trade is still found for its penya and Perins, the third is not
  const penyaOnly = new Watcher(undefined, () => store, () => 'x', quiet, undefined, clock);
  penyaOnly.saveRules({ ...DEFAULT_RULES, gainPenya: 0, accountsPerAddress: 0, tradeChips: 0 });
  expect((await penyaOnly.check()).map((f) => f.key)).toEqual(['trade|1|0000001', 'trade|4|0000001']);
});
