// The GM Panel's rules (gm/gmPanelRules.ts, owner 2026-12-23): what each account and each item gets, and the lines sent.
// The World's side of the item rules is tools/gm-panel-rules-test (outer repo), with the same numbers.
import { expect, test } from 'vitest';
import type { WebItemProp, WebMover, WebUltimate } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import {
  announceLine, canCreate, cardsOf, clampAmount, createLine, editLines, editOf, editRules, editable, gemsOf, gmJobs, gmTabs, heldEdit, jewelsOf,
  isMonsterAi, makeLine, makeOf, mayUse, monsterIndex, penyaLine, playerName, searchMonsters, seesGmPanel, spawnLine,
} from '../src/world/gm/gmPanelRules';

const letter = (c: string): number => c.charCodeAt(0);
const prop = (over: Partial<WebItemProp>): WebItemProp => ({ id: 1, name: 'Item', kind1: 1, kind2: 2, kind3: 2, part: 10, ...over }) as WebItemProp;
const item = (over: Partial<InventoryItem> = {}): InventoryItem => ({ objectId: 7, itemId: 1, count: 1, ...over });
/** SetParam: 9 bits of amount, a sign, 7 bits of stat, from bit 8. */
const stats = (...pairs: Array<[number, number]>): bigint => pairs.reduce((raw, [dst, adj], i) =>
  raw | (BigInt((dst << 10) | (adj < 0 ? 0x200 : 0) | Math.abs(adj)) << BigInt(8 + 18 * i)), 0n);

const SWORD = prop({}), ULTIMATE = prop({ referStat1: 2 }), SHIELD = prop({ kind1: 2, kind2: 8, kind3: 16, part: 11 });
const SUIT = prop({ kind1: 2, kind2: 7, kind3: 18, part: 2 }), BOOTS = prop({ kind1: 2, kind2: 8, kind3: 20, part: 5 });
const CAPE = prop({ id: 20250, kind1: 2, kind2: 9, kind3: 23, part: 8 }), RING = prop({ kind2: 13, kind3: 51, part: 20 });
const POTION = prop({ kind1: 3, kind2: 14, kind3: 40, part: -1 }), COLLECTOR = prop({ id: 26452, kind2: 19, kind3: 60, part: -1 });
const EX = item({ abilityOption: 10, ultimate: [0] });

test('who sees the panel, and which tabs', () => {
  for (const c of ['D', 'F', '1', '4', 'G', 'H', 'J']) expect(seesGmPanel(letter(c)), c).toBe(false);
  expect(gmTabs(letter('F'))).toEqual([]);
  expect(gmTabs(letter('P'))).toEqual(['create', 'edit', 'monsters', 'tools', 'drops']);
  expect(gmTabs(letter('K'))).toEqual(['create', 'edit', 'monsters', 'tools']);
  expect(gmTabs(letter('N'))).toEqual(['monsters', 'tools']);
  expect(gmTabs(letter('L'))).toEqual(['tools']);
});

test('an Event GM sets stats and nothing else of an item', () => {
  expect(mayUse(letter('K'), 'gmstat')).toBe(true);
  for (const name of ['gmedit', 'getgold', 'level', 'onekill', 'rmvnpc']) expect(mayUse(letter('K'), name), name).toBe(false);
  expect(mayUse(letter('P'), 'gmedit')).toBe(true);
  expect(mayUse(letter('O'), 'gmedit')).toBe(false);
});

test('what each kind of item takes', () => {
  const of = (p: WebItemProp, i = item(), accessory = false) => editRules(p, i, accessory);
  expect(of(SWORD)).toMatchObject({ minOption: 0, maxOption: 10, element: true, maxSockets: 10, cardKind: 63, stats: true });
  expect(of(SHIELD)).toMatchObject({ maxOption: 10, element: false, maxSockets: 10, cardKind: 63 });
  expect(of(SUIT)).toMatchObject({ maxOption: 10, element: true, maxSockets: 4, cardKind: 62 });
  expect(of(BOOTS)).toMatchObject({ maxOption: 10, element: false, maxSockets: 0 });
  expect(of(SUIT, EX)).toMatchObject({ minOption: 10, maxOption: 15, diamondOnly: true });
  expect(of(CAPE)).toMatchObject({ maxOption: -1, element: false, maxSockets: 4, cardKind: 149, stats: true });
  expect(of(RING, item(), true)).toMatchObject({ maxOption: 20, element: false, maxSockets: 0, stats: false });
  expect(of(COLLECTOR)).toMatchObject({ maxOption: 5 });
  expect([0, 5, 6, 10].map(of(ULTIMATE).jewelSlots)).toEqual([0, 0, 1, 5]);
  expect([10, 14, 15].map(of(SUIT, EX).jewelSlots)).toEqual([1, 1, 2]);
  expect(of(SWORD).jewelSlots(10)).toBe(0);
  expect(editable(of(POTION), true, true)).toBe(false);
  expect(editable(of(BOOTS), false, true)).toBe(true);
  expect(editable(of(RING, item(), true), false, true)).toBe(false); // an Event GM can set nothing on a ring
});

test('an item read, and no line for one left as it is', () => {
  const worn = item({ abilityOption: 7, resist: 2, resistOption: 5, piercing: [26597, 0, 0], ultimate: [2062, 0], randomOption: stats([1, 28], [9, -3]) });
  const edit = editOf(worn);
  expect(edit).toEqual({ option: 7, element: 2, elementLevel: 5, sockets: 3, cards: [26597], jewels: [2062], stats: [{ dst: 1, adj: 28 }, { dst: 9, adj: -3 }] });
  expect(editLines(worn, editRules(ULTIMATE, worn, false), edit, true, true)).toEqual([]);
});

test('one Apply: one line for the make, one for the stats, untouched parts left alone', () => {
  const rules = editRules(ULTIMATE, item(), false);
  const edit = { ...editOf(item()), option: 10, element: 1, elementLevel: 10, sockets: 4, cards: [26597, 26597], jewels: [2062, 2042], stats: [{ dst: 1, adj: 28 }] };
  expect(editLines(item(), rules, edit, true, true)).toEqual(['/gmedit 7 10 1 10 4 26597 26597 0 0 2 2062 2042', '/gmstat 7 1 28']);
  expect(editLines(item(), rules, { ...editOf(item()), option: 3 }, true, true)).toEqual(['/gmedit 7 3 -1 0 -1 -1']);
  expect(editLines(item(), rules, edit, false, true)).toEqual(['/gmstat 7 1 28']);
  // the stats cleared, the element taken off
  const old = item({ resist: 1, resistOption: 4, randomOption: stats([1, 5]) });
  expect(editLines(old, rules, { ...editOf(old), element: 0, stats: [] }, true, true)).toEqual(['/gmedit 7 -1 0 0 -1 -1', '/gmstat 7']);
});

test('an edit is held to what fits', () => {
  const rules = editRules(ULTIMATE, item(), false);
  const edit = { option: 99, element: 3, elementLevel: 0, sockets: 2, cards: [1, 2, 3], jewels: [1, 2, 3, 4, 5, 6], stats: [{ dst: 1, adj: 900 }, { dst: 2, adj: 0 }, { dst: 3, adj: -900 }] };
  expect(heldEdit(edit, rules)).toEqual({ option: 10, element: 3, elementLevel: 1, sockets: 2, cards: [1, 2], jewels: [1, 2, 3, 4, 5], stats: [{ dst: 1, adj: 511 }, { dst: 3, adj: -511 }] });
  // a lower upgrade has fewer jewel slots
  expect(heldEdit({ ...edit, option: 6 }, rules).jewels).toEqual([1]);
  expect(heldEdit({ ...edit, option: 0 }, editRules(SUIT, EX, false)).option).toBe(10);
});

test('the cards of a kind and the jewels', () => {
  const props = new Map([prop({ id: 1, name: 'Fire Card (A)', kind3: 63 }), prop({ id: 2, name: 'Volcano Card', kind3: 62 }), prop({ id: 3, name: 'Earth Card', kind3: 63 })].map((p) => [p.id, p]));
  expect(cardsOf(props, 63).map((p) => p.id)).toEqual([3, 1]);
  const ultimate = { abilities: [{ dst: 1, jewels: [{ jewel: 2033, ability: 2066, values: [15] }, { jewel: 2029, ability: 2062, values: [65] }] }], levelGems: [], descriptions: {} } as unknown as WebUltimate;
  expect(jewelsOf(ultimate, false).map((j) => j.ability)).toEqual([2062, 2066]);
  expect(jewelsOf(ultimate, true)).toEqual([{ ability: 2062, gem: 2029, dst: 1, value: 65 }]);
  expect(jewelsOf(undefined, false)).toEqual([]);
});

test('Create: what can be made, and how many', () => {
  expect(canCreate(SWORD)).toBe(true);
  expect(canCreate(prop({ kind3: 10 }))).toBe(false);
  expect(canCreate(prop({ id: 99, kind3: 120 }))).toBe(false);
  expect(canCreate(prop({ id: 21029, kind3: 120 }))).toBe(true);
  expect(createLine(26456, 5)).toBe('/createitem 26456 5');
  expect(createLine(26456, 99999)).toBe('/createitem 26456 9999');
  expect(clampAmount('1,250', 1, 9999)).toBe(1250);
  expect(clampAmount('', 1, 9999)).toBe(1);
  expect(clampAmount('abc', 1, 9999)).toBe(1);
  expect(clampAmount('-5', -511, 511)).toBe(-5);
});

test('Monsters: only what /createnpc makes, found by name, level or ID', () => {
  const mover = (index: number, name: string, ai: number, level: number): [number, WebMover] => [index, { index, name, ai, level, rank: 2 } as WebMover];
  const index = monsterIndex(new Map([mover(22, 'Mushpang', 2, 3), mover(21, 'Aibatt', 2, 1), mover(12, 'Julia', 0, 1), mover(30, 'Pet', 5, 1), mover(31, '0', 2, 1)]));
  expect(index.map((m) => m.id)).toEqual([21, 22]);
  expect(searchMonsters(index, 'PANG').map((m) => m.id)).toEqual([22]);
  expect(searchMonsters(index, '3').map((m) => m.id)).toEqual([22]);
  expect(searchMonsters(index, '21').map((m) => m.id)).toEqual([21]);
  expect(searchMonsters(index, '')).toHaveLength(2);
  expect([2, 4, 6, 7, 8, 10, 100].map(isMonsterAi)).not.toContain(false);
  expect([0, 1, 3, 5, 9, undefined].map(isMonsterAi)).not.toContain(true); // a shop's NPC, a pet, its egg
  expect(spawnLine(21, 500, true)).toBe('/createnpc 21 100 1');
  expect(spawnLine(21, 0, false)).toBe('/createnpc 21 1 0');
});

test('GM tools: the level lines, Penya, names and the announcement', () => {
  const names = ['Vagrant', 'Mercenary', 'Acrobat', 'Assist', 'Magician', 'Puppeteer', 'Knight', 'Blade', 'Jester', 'Ranger', 'Ringmaster', 'Billposter', 'Psykeeper', 'Elementor', 'Gatekeeper', 'Doppler'];
  const jobs = gmJobs([...names, ...names.slice(6, 14), ...names.slice(6, 14)].map((title) => ({ title })));
  expect(jobs).toHaveLength(29);
  const line = (name: string, level: number) => jobs.find((job) => job.name === name)!.line(level);
  expect(line('Vagrant', 99)).toBe('/level Vagrant 15');
  expect(line('Mercenary', 1)).toBe('/level Mercenary 16');
  expect(line('Knight', 120)).toBe('/level Knight 120');
  expect(line('Master Knight', 120)).toBe('/level Knight 120 1');
  expect(line('Hero Elementor', 200)).toBe('/level Elementor 129 2');
  expect(penyaLine(5e9)).toBe('/getgold 2100000000');
  expect(playerName(' Webby ')).toBe('Webby');
  for (const bad of ['', 'two words', '"x"', '/x']) expect(playerName(bad), bad).toBeNull();
  expect(announceLine('  Event at \n 8 PM ')).toBe('/system Event at 8 PM');
  expect(announceLine('  ')).toBeNull();
});

test('Make: a level 120+ set piece becomes Extreme, a weapon its Ultimate form (owner 2026-12-26)', () => {
  const suit = prop({ id: 50, kind1: 2, kind2: 7, kind3: 18, part: 2, limitLevel: 120 });
  const general = prop({ id: 60, referStat1: 0, referTarget1: 61 }), unique = prop({ id: 61, referStat1: 1, referTarget1: 62 });
  const ultimate = prop({ id: 62, referStat1: 2, referTarget1: 61 }), lone = prop({ id: 63, referStat1: 1, referTarget1: -1 });
  const lost = prop({ id: 64, referStat1: 1, referTarget1: 999 }), toUnique = prop({ id: 65, referStat1: 0, referTarget1: 63 });
  const props = new Map([suit, general, unique, ultimate, lone, lost, toUnique].map((p) => [p.id, p]));
  expect(makeOf(suit, item(), true, props)).toEqual({ kind: 'extreme' });
  expect(makeOf(suit, item({ abilityOption: 10, ultimate: [0] }), true, props)).toBeNull(); // already Extreme
  expect(makeOf(suit, item(), false, props)).toBeNull(); // not of a set
  expect(makeOf({ ...suit, limitLevel: 105 }, item(), true, props)).toBeNull();
  expect(makeOf(general, item(), false, props)).toEqual({ kind: 'ultimate', itemId: 62 });
  expect(makeOf(unique, item(), false, props)).toEqual({ kind: 'ultimate', itemId: 62 });
  for (const none of [ultimate, lone, lost, toUnique, prop({ id: 66 })]) expect(makeOf(none, item(), false, props), String(none.id)).toBeNull();
  // an armor names no weapon: its dwReferTarget1 is something else
  expect(makeOf(prop({ id: 67, kind1: 2, kind2: 7, kind3: 18, referTarget1: 61 }), item(), false, props)).toBeNull();
  expect(makeLine(7)).toBe('/gmmake 7');
  expect(mayUse(letter('P'), 'gmmake')).toBe(true);
  expect(mayUse(letter('K'), 'gmmake')).toBe(false);
});

test('the jewels are picked a gem at a time, the best first', () => {
  const block = (dst: number, first: number) => ({ dst, jewels: [{ jewel: 2033, ability: first + 4, values: [15] }, { jewel: 2029, ability: first, values: [65] }] });
  const ultimate = { abilities: [block(35, 2062), block(83, 2072)], levelGems: [], descriptions: {} } as unknown as WebUltimate;
  expect(gemsOf(jewelsOf(ultimate, false))).toEqual([2029, 2033]);
  expect(gemsOf(jewelsOf(ultimate, true))).toEqual([2029]);
  expect(gemsOf([])).toEqual([]);
});
