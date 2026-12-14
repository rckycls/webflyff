// 2026-12-10 (custom, the owner's request): the Event GM tab: what each Event GM (letter K) did, and the items they gave.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { EVENT_GM_ACTIONS } from '../src/admin/actions/eventGm';
import { isReadAction } from '../src/admin/adminServer';
import { eventGmRows } from '../src/admin/eventGmLog';
import { testContext, testDeps } from './support/adminDeps';
import { MemoryAdminStore, memoryAccount, memoryCharacter } from './support/memoryAdminStore';

const NOW = 1_763_000_000_000;
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function seeded() {
  const store = new MemoryAdminStore({
    accounts: [memoryAccount('host', { authority: 'K' }), memoryAccount('tester')],
    characters: [
      memoryCharacter('0000007', 'Hostess', 'host', { authority: 'K' }),
      memoryCharacter('0000008', 'Winner', 'tester'),
      memoryCharacter('0000009', 'Boss', 'owner', { authority: 'P' }),
    ],
    gmLines: [
      { idPlayer: '0000007', at: ago(90), words: '[EventGM] /createitem 21 1' },
      { idPlayer: '0000007', at: ago(80), words: 'hello all' },
      { idPlayer: '0000009', at: ago(70), words: '[EventGM] somebody else' },
      { idPlayer: '0000007', at: ago(60 * 24 * 30), words: '[EventGM] a month ago' },
      { idPlayer: '0000007', at: ago(20), words: '[EventGM] system Welcome to the event' },
    ],
    trades: [
      {
        tradeId: 501, at: ago(40), from: '0000007', toId: '0000008', penya: 0, items: [
          { itemId: 21, count: 1, upgrade: 10, element: 1, elementLevel: 5, randomOpt: '0' },
          { itemId: 99999, count: 50, upgrade: 0, element: 0, elementLevel: 0, randomOpt: '0' },
        ],
      },
      { tradeId: 502, at: ago(30), from: '0000008', toId: '0000009', penya: 5, items: [] },
    ],
  }, () => NOW);
  const deps = testDeps({ store, catalog: [{ id: 21, name: 'Wooden Sword', packMax: 1, upgradable: true }] });
  return { store, deps, ctx: testContext(deps) };
}

const list = EVENT_GM_ACTIONS['eventgm.list'];
const log = EVENT_GM_ACTIONS['eventgm.log'];

it('lists only the Event GM characters, with their accounts', async () => {
  const { deps, ctx } = seeded();
  expect(await list({}, ctx, deps)).toEqual({ status: 200, body: { characters: [{ idPlayer: '0000007', name: 'Hostess', account: 'host' }] } });
});

it('shows the commands and the trades of one Event GM within the dates, newest first; their plain chat is not shown', async () => {
  const { deps, ctx } = seeded();
  const answer = await log({ idPlayer: '0000007', from: ago(60 * 24), to: ago(0) }, ctx, deps);
  expect(answer.status).toBe(200);
  expect(answer.body).toEqual({
    full: false,
    rows: [
      { at: ago(20), kind: 'command', text: 'system Welcome to the event' },
      {
        at: ago(40), kind: 'trade', tradeId: 501, to: 'Winner', penya: 0, items: [
          { itemId: 21, name: 'Wooden Sword', count: 1, upgrade: 10, element: 1, elementLevel: 5, randomOpt: '0' },
          { itemId: 99999, name: 'item 99999', count: 50, upgrade: 0, element: 0, elementLevel: 0, randomOpt: '0' },
        ],
      },
      { at: ago(90), kind: 'command', text: '/createitem 21 1' },
    ],
  });
});

it('refuses a bad character id, a bad time, dates the wrong way round and more than 100 days', async () => {
  const { store, deps, ctx } = seeded();
  const good = { idPlayer: '0000007', from: ago(60), to: ago(0) };
  for (const bad of [{ idPlayer: '7' }, { idPlayer: undefined }, { from: 'yesterday' }, { to: 5 }, { from: ago(0), to: ago(60) }, { from: ago(60 * 24 * 101) }]) {
    expect((await log({ ...good, ...bad }, ctx, deps)).status).toBe(400);
  }
  expect(store.calls).not.toContain('eventGmLog');
  expect((await log(good, ctx, deps)).status).toBe(200);
});

it('both actions only read: no request id, no audit row', async () => {
  const { store, deps, ctx } = seeded();
  expect(isReadAction('eventgm.list')).toBe(true);
  expect(isReadAction('eventgm.log')).toBe(true);
  await list({}, ctx, deps);
  await log({ idPlayer: '0000007', from: ago(60), to: ago(0) }, ctx, deps);
  expect(store.log).toEqual([]);
});

it('puts a trade\'s item rows together, keeps a trade without items, and names a character the database no longer has by its id', () => {
  const item = { itemId: 21, count: 1, upgrade: 0, element: 0, elementLevel: 0, randomOpt: '0' };
  const none = { itemId: null, count: 0, upgrade: 0, element: 0, elementLevel: 0, randomOpt: '0' };
  const rows = eventGmRows([{ at: ago(5), words: '[EventGM] /fly  ' }], [
    { tradeId: 9, at: ago(1), toId: '0000008', penya: 0, ...item },
    { tradeId: 9, at: ago(1), toId: '0000008', penya: 0, ...item, itemId: 22 },
    { tradeId: 8, at: ago(9), toId: '0000001', penya: 700, ...none },
  ], (id) => (id === '0000008' ? 'Winner' : undefined));
  expect(rows).toEqual([
    { at: ago(1), kind: 'trade', tradeId: 9, to: 'Winner', penya: 0, items: [item, { ...item, itemId: 22 }] },
    { at: ago(5), kind: 'command', text: '/fly' },
    { at: ago(9), kind: 'trade', tradeId: 8, to: 'character 0000001', penya: 700, items: [] },
  ]);
});

it('says when the list is full: the newest 500 of a kind', async () => {
  const { store, deps, ctx } = seeded();
  store.gmLines.length = 0;
  for (let i = 0; i < 501; i++) store.gmLines.push({ idPlayer: '0000007', at: ago(i / 60), words: `[EventGM] line ${i}` });
  const answer = await log({ idPlayer: '0000007', from: ago(60), to: new Date(NOW + 1).toISOString() }, ctx, deps);
  const rows = answer.body.rows as { kind: string; text?: string }[];
  expect(answer.body.full).toBe(true);
  expect(rows.filter((r) => r.kind === 'command')).toHaveLength(500);
  expect(rows[0]!.text).toBe('line 0');
});

it('2026-12-14: the tab says only what the log has: a refused command leaves no line', () => {
  const page = readFileSync(fileURLToPath(new URL('../admin/js/eventgm.js', import.meta.url)), 'utf8');
  const text = /class: 'sub', text: '(What each Event GM[^']*)'/.exec(page)?.[1];
  expect(text).toBe('What each Event GM (K) did: the commands the server carried out, and every item they gave by trade.');
});
