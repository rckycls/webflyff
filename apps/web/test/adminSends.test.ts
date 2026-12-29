import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { SEND_ACTIONS } from '../src/admin/actions/sends';
import { loadItemCatalog, searchItems } from '../src/admin/itemCatalog';
import { MemoryAdminStore, memoryCharacter } from './support/memoryAdminStore';
import { testContext, testDeps } from './support/adminDeps';

const FIXTURE = fileURLToPath(new URL('./fixtures/assets', import.meta.url));
const catalog = loadItemCatalog(FIXTURE, () => {});

function setUp(gold = 1000) {
  let deps: ReturnType<typeof testDeps>;
  const store = new MemoryAdminStore({
    characters: [memoryCharacter('0000001', 'Hero', 'tester1', { gold }), memoryCharacter('0000002', 'Busy', 'tester1', { online: true })],
  }, () => deps.now());
  deps = testDeps({ store, catalog });
  return { deps, store, ctx: testContext(deps) };
}

const act = (name: keyof typeof SEND_ACTIONS, body: Record<string, unknown>, s: ReturnType<typeof setUp>) =>
  SEND_ACTIONS[name](body, s.ctx, s.deps);

it('loads the item list from the converted data, without nameless items, with the server-only OSF Premium Gacha Box', () => {
  // custom (owner 2026-12-07): and Hide and Seek's four boxes
  // custom (owner 2026-12-09): and the eight CBT carry-over boxes
  // custom (owner 2026-12-12/13): and the Christmas exchange's Ornaments, Holly and Mistletoe
  expect(catalog.map((i) => i.id)).toEqual([21, 500, 2001, 5000,
    // custom (owner 2026-12-22): the S weapon cards; below, the wing cape cards
    20261, 20262, 20263, 20264, 20265,
    20283, 20284, 20285, 20286, 20287, 20288, 20289,
    20290, 20291, 20292, 20293, 20294, 20295, 20296, 20297,
    20308, 20309, 20310, 20311, 20312, 20313, 20314, 20315, 20316, 20317, 20318,
    20320, 20321, 20322, 20323, 20324, 20325,
    // custom (owner 2026-12-15): the Dodgers #17 Ohtani set
    ...Array.from({ length: 10 }, (_, i) => 20520 + i),
    // and the four soccer sets
    ...Array.from({ length: 24 }, (_, i) => 20530 + i),
    // and the 13 Iced Vampire weapons
    ...Array.from({ length: 13 }, (_, i) => 20554 + i),
    // custom (owner 2026-12-23): and the 12 Aurora accessories
    ...Array.from({ length: 12 }, (_, i) => 20600 + i),
    20612, 20613, 20614, // and their pieces
    // and the eight jobs' Aurora sets, ten ids each
    ...Array.from({ length: 80 }, (_, i) => 20650 + i),
    // and the White Christmas Rudolf set, ten ids
    ...Array.from({ length: 10 }, (_, i) => 20730 + i),
    // custom (owner 2026-12-25): and the D and C Class Scrolls of Pet Revival
    20783, 20784,
    // custom (owner 2026-12-28): and the Scroll of Max Skills
    20786,
    // custom (owner 2026-12-29): and the Combine Stone
    20787,
    // custom (owner 2026-12-17): and the Scroll of Unlink
    20800,
    // custom (owner 2026-12-19): and the jet black Vader set, hair and Neko mask
    ...Array.from({ length: 14 }, (_, i) => 20885 + i),
    // custom (owner 2026-12-19): and the jet black sets, their boxes and the three wing capes
    ...Array.from({ length: 93 }, (_, i) => 20899 + i),
    // custom (owner 2026-12-21): and the four Auto Play Time Capsules
    20992, 20993, 20994, 20995,
    // custom (owner 2026-12-21): and the Scrolls of Transfer Piercing and Transfer Awakening
    20998, 20999,
    // custom (owner 2026-12-29): and the job gear: 18 weapons, the five jobs' 40 set parts, 8 cards, 12 accessories, 4 wing cards
    ...Array.from({ length: 18 }, (_, i) => 21500 + i),
    ...Array.from({ length: 50 }, (_, i) => 21520 + i).filter((id) => id % 5 !== 4),
    ...Array.from({ length: 8 }, (_, i) => 21570 + i),
    ...Array.from({ length: 16 }, (_, i) => 21580 + i),
    // custom (owner 2026-12-29): and the job weapon cards' B and A grades
    ...Array.from({ length: 8 }, (_, i) => 21620 + i),
    // custom (owner 2026-12-20): and Extreme Armor's Obsidian Stone
    26970,
    // custom (owner 2026-12-23): and the EX Protection Scroll
    26971]);
  const jobGear = catalog.filter((i) => i.id >= 21500 && i.id <= 21599);
  expect(jobGear).toHaveLength(82);
  expect(jobGear.filter((i) => i.upgradable).length).toBe(18 + 40); // weapons and armor; an accessory is not upgraded from the panel, as the 12 before
  expect([21500, 21528, 21570, 21591, 21595].map((id) => catalog.find((i) => i.id === id)!.name)).toEqual([
    'Ancient Ravager Axe', 'Drakmira Boots', 'Juggernaut Card (S)', 'Aurora Oracle Necklace', 'Wing Card of the Sorcerer']);
  expect(catalog.filter((i) => i.id >= 21620 && i.id <= 21627)).toEqual(['Juggernaut', 'Falcon', 'Viper', 'Glyph', 'Juggernaut', 'Falcon', 'Viper', 'Glyph']
    .map((word, i) => ({ id: 21620 + i, name: `${word} Card (${i < 4 ? 'B' : 'A'})`, packMax: 9999, upgradable: false })));
  expect(catalog.filter((i) => i.id >= 20308 && i.id <= 20315).map((i) => i.name)).toEqual([
    'CBT Special Box (M)', 'CBT Special Box (F)', 'Wing Cape Gacha Box', 'Looter Pet Gacha Box', 'Mask & Glasses Gacha Box',
    'Starter Fashion Gacha Box (M)', 'Starter Fashion Gacha Box (F)', 'CBT Scroll Pack']);
  expect(catalog.find((i) => i.id === 20308)).toEqual({ id: 20308, name: 'CBT Special Box (M)', packMax: 9999, upgradable: false });
  // custom (owner 2026-12-07): the new scrolls can be sent
  expect(searchItems(catalog, 'greater smelting').map((i) => i.id)).toEqual([20289]);
  expect(catalog.find((i) => i.id === 20288)).toEqual({ id: 20288, name: 'Scroll of Triple Awakening', packMax: 9999, upgradable: false });
  expect(catalog.find((i) => i.id === 20287)).toEqual({ id: 20287, name: 'OSF Premium Gacha Box (Bound)', packMax: 9999, upgradable: false });
  expect(catalog.find((i) => i.id === 20283)).toEqual({ id: 20283, name: 'OSF Premium Gacha Box', packMax: 9999, upgradable: false });
  expect(searchItems(catalog, 'gacha').map((i) => i.id)).toEqual([20283, 20287, 20310, 20311, 20312, 20313, 20314]);
  expect(catalog.find((i) => i.id === 500)).toEqual({ id: 500, name: 'Vagrant Cap', packMax: 1, upgradable: true });
  expect(catalog.find((i) => i.id === 2001)!.upgradable).toBe(false);
  const warnings: string[] = [];
  expect(loadItemCatalog('C:/no/such/folder', (w) => warnings.push(w))).toEqual([]);
  expect(warnings).toHaveLength(1);
});

it('searches by id first, then by name in any case', () => {
  expect(searchItems(catalog, '500').map((i) => i.id)[0]).toBe(500);
  // custom (owner 2026-12-09): "cap" also finds the CBT Wing Cape Gacha Box
  expect(searchItems(catalog, 'cap').map((i) => i.name)).toEqual([
    'Vagrant Cap', 'Captain Hat Scroll', 'Wing Cape Gacha Box', 'Dodgers Ohtani Cap(M)', 'Dodgers Ohtani Cap(F)',
    // custom (owner 2026-12-19): and the jet black wing capes
    'Jet Black Elegant Wings Cape', 'Jet Black Angelic Wings Cape', 'Jet Black Divine Prophet Wings Cape',
    // custom (owner 2026-12-21): and the Auto Play Time Capsules
    'APT Capsule (1h)', 'APT Capsule (2h)', 'APT Capsule (5h)',
    'APT Capsule (10h)']);
  expect(searchItems(catalog, '')).toEqual([]);
  // custom (owner 2026-12-15): the Iced Vampire weapons are found by name, and can carry +0 to +10
  expect(searchItems(catalog, 'iced vampire knuckle')).toEqual([
    { id: 20560, name: 'Iced Vampire Knuckle (Physical)', packMax: 1, upgradable: true },
    { id: 20561, name: 'Iced Vampire Knuckle (Magic)', packMax: 1, upgradable: true }]);
});

it('sends an item within its stack and upgrade limits, marked as the panel\'s', async () => {
  const s = setUp();
  expect((await act('sends.item', { idPlayer: '0000001', itemId: 2001, count: 10000, upgrade: 0 }, s)).body.field).toBe('count');
  expect((await act('sends.item', { idPlayer: '0000001', itemId: 2001, count: 5, upgrade: 3 }, s)).body.field).toBe('upgrade');
  expect((await act('sends.item', { idPlayer: '0000001', itemId: 500, count: 1, upgrade: 11 }, s)).body.field).toBe('upgrade');
  expect((await act('sends.item', { idPlayer: '0000001', itemId: 999, count: 1, upgrade: 0 }, s)).body.field).toBe('itemId');
  const sent = await act('sends.item', { idPlayer: '0000001', itemId: 500, count: 1, upgrade: 7 }, s);
  expect(sent.status).toBe(200);
  const row = s.store.log.at(-1)!;
  expect(row).toMatchObject({ action: 'sends.item', characterName: 'Hero', result: 'ok' });
  expect(s.store.sends[0]).toMatchObject({ item: '500', count: 1, upgrade: 7, billingNo: `ADMIN${row.id}`, byPanel: true });
});

it('keeps a character\'s penya, with pending sends, within 2,000,000,000', async () => {
  const s = setUp(1_999_999_000);
  await s.store.sendItem('0000001', 'penya', 500, 0, 'ADMIN0');
  expect(await act('sends.penya', { idPlayer: '0000001', amount: 600 }, s)).toMatchObject({ status: 400, body: { field: 'amount' } });
  expect((await act('sends.penya', { idPlayer: '0000001', amount: 500 }, s)).status).toBe(200);
  expect(s.store.sends.at(-1)).toMatchObject({ item: 'penya', count: 500, upgrade: 0 });
  expect((await act('sends.penya', { idPlayer: '0000001', amount: 0 }, s)).body.field).toBe('amount');
});

it('sends while the servers run, to an online character too', async () => {
  const s = setUp();
  expect((await act('sends.item', { idPlayer: '0000002', itemId: 21, count: 1, upgrade: 0 }, s)).status).toBe(200);
});

it('cancels only the panel\'s own sends, and not while the character is in the game', async () => {
  const s = setUp();
  const game = await s.store.sendItem('0000001', '2001', 3, 0, 'GUILD');
  const panel = await s.store.sendItem('0000001', '2001', 3, 0, 'ADMIN9');
  const busy = await s.store.sendItem('0000002', '2001', 3, 0, 'ADMIN10');
  expect(await act('sends.cancel', { idPlayer: '0000001', no: game }, s)).toMatchObject({ status: 409, body: { error: 'refused' } });
  expect(await act('sends.cancel', { idPlayer: '0000002', no: busy }, s)).toMatchObject({ status: 409, body: { error: 'refused' } });
  expect((await act('sends.cancel', { idPlayer: '0000001', no: panel }, s)).status).toBe(200);
  expect(s.store.sends.map((x) => x.no)).toEqual([game, busy]);
  expect((await act('sends.cancel', { idPlayer: '0000001', no: 12345 }, s)).status).toBe(404);
  const list = await act('sends.list', { idPlayer: '0000001' }, s);
  expect(list.body.rows).toMatchObject([{ no: game, byPanel: false, name: 'Blessing of the Goddess' }]);
});
