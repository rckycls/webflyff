// @vitest-environment jsdom
// custom (owner 2026-11-24): the Item Directory (world/directory/directoryData.ts, itemDirectoryWindow.ts) on a small
// catalog: the search (any case, any part, best first, capped), the chance's words, the rows of an item (own drops, a
// random-kind drop, a quest drop, the world-wide drops worked out with each monster's reach), the other sources, the
// places; a catalog that is missing, old or fails to load; and the window's list, details, tabs, "More" and its fallbacks.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { dropRoll } from '@flyffweb/formats';
import type { WebItemDirectory, WebItemProp } from '@flyffweb/formats';
import {
  buildSearchIndex, formatChance, kindLine, loadItemDirectory, monsterRows, otherSources, placeLabel, placeLines, searchItems,
} from '../src/world/directory/directoryData';
import { ItemDirectoryWindow, SEARCH_DELAY_MS } from '../src/world/directory/itemDirectoryWindow';
import type { GameData } from '../src/world/gameData';
import type { UiArt } from '../src/world/hud/art';

const prop = (id: number, name: string, extra: Partial<WebItemProp> = {}): WebItemProp => ({
  id, name, packMax: 1, kind1: 3, kind2: 16, kind3: 34, handed: 0, part: -1, abilityMin: 0, abilityMax: 0, weaponType: 0,
  attackSpeed: 0, attackRange: 0, destParams: [-1, -1, -1], adjParams: [0, 0, 0], sfxHit: -1, sfxMissile: -1,
  linkKindBullet: -1, model: null, dropModel: null, icon: `ui/item/i${id}.png`, ...extra,
} as WebItemProp);

const ITEMS = new Map<number, WebItemProp>([
  [2950, prop(2950, 'Twinkle Stone')],
  [2951, prop(2951, 'Twinkle Stone', { limitLevel: 30 })],
  [2544, prop(2544, 'VitalDrink 100', { kind2: 12, kind3: 26 })],
  [502, prop(502, 'Vagrant Suit', { kind1: 2, kind2: 7, kind3: 18 })],
  [26000, prop(26000, 'Gift Box')],
  [9, prop(9, '')],
  [7000, prop(7000, 'Stone of Twinkles')],
]);

const TEXTS = new Map([['TID_GAME_CONT_FLARIS', { text: 'Flaris' }]]);

const DIRECTORY: WebItemDirectory = {
  version: 1,
  itemRate: { value: 10, source: 'HighRateProfile.h' },
  worlds: { '1': 'Madrigal', '6': 'Mars Dungeon' },
  areas: ['Flarine - Field'],
  monsters: {
    '20': { name: 'Aibatt', level: 1, rank: 1, maxItems: 2, killable: true, spawns: [{ w: 1, x: 10, z: 20, n: 5, a: 0, c: 1 }, { w: 1, x: 30, z: 40, n: 7, c: 1 }],
      reach: { a: [0, 0], b: [0.5, 0.25] } },
    '23': { name: 'Giant Aibatt', level: 5, rank: 4, maxItems: 11, killable: true, spawns: [{ w: 6, x: 1, z: 2, n: 1 }],
      reach: { a: [1, 1], b: [0, 0] } },
    '99': { name: 'Wall', level: 3, rank: 1, maxItems: 0, spawns: [] },
  },
  quests: { '1500': 'The Stones' },
  items: {
    '2950': [
      { t: 'drop', m: 20, raw: 300000000, p: [0.139698, 1], count: 1 },
      { t: 'kind', m: 23, p: [null, null], pick: 4 },
      { t: 'questDrop', m: 23, quest: 1500, state: 1, raw: 1000, p: 0.0000005, count: 2 },
      { t: 'box', box: 26000, p: 0.5, count: 1 },
      { t: 'shop', npc: 'Lui', tab: 'Gems', at: [{ w: 1, x: 5, z: 5, n: 1, a: 0, c: 1 }] },
      { t: 'reward', quest: 1500, count: 3, sex: 0 },
    ],
  },
  events: [
    { item: 2544, raw: 100000000, minLevel: 1, maxLevel: 4 },
    { item: 26000, raw: 61600, minLevel: 1, maxLevel: 150 },
  ],
};

/** 2026-12-02: a Rangda that moves between two spots, and a monster only the giant's summon brings, both giving item 7000. */
const SPAWN_WAYS: WebItemDirectory = {
  ...DIRECTORY,
  monsters: {
    ...DIRECTORY.monsters,
    '30': { name: 'Rangda', level: 40, rank: 7, maxItems: 1, roams: true, spawns: [{ w: 1, x: 10, z: 20, n: 1, a: 0, c: 1 }, { w: 6, x: 1, z: 2, n: 1 }] },
    '31': { name: 'Small Nyx', level: 50, rank: 1, maxItems: 1, spawns: [], summonedBy: [23] },
  },
  items: {
    ...DIRECTORY.items,
    '7000': [{ t: 'drop', m: 30, raw: 3000000, p: [0.001, 0.01], count: 1 }, { t: 'drop', m: 31, raw: 1000000, p: [0.0005, 0.005], count: 1 }],
  },
};

describe('the search', () => {
  const index = buildSearchIndex(ITEMS, DIRECTORY);

  it('skips nameless rows; knows which items have a source', () => {
    expect(index.map((e) => e.id)).not.toContain(9);
    expect(index.find((e) => e.id === 2950)!.known).toBe(true);
    expect(index.find((e) => e.id === 26000)!.known).toBe(true); // a world-wide drop counts
    expect(index.find((e) => e.id === 7000)!.known).toBe(false);
  });

  it('any case, any part; the whole name, then its start, then a word; known items first; capped with the total', () => {
    expect(searchItems(index, 'TWINKLE', 10).results.map((e) => e.id)).toEqual([2950, 2951, 7000]);
    // a word of a known item, then the start of an unknown one, then a word of an unknown one
    expect(searchItems(index, '  stone ', 10).results.map((e) => e.id)).toEqual([2950, 7000, 2951]);
    expect(searchItems(index, 'drink', 10).results.map((e) => e.id)).toEqual([2544]);
    expect(searchItems(index, 'twinkle stone', 1)).toEqual({ results: [expect.objectContaining({ id: 2950 })], total: 2 });
    expect(searchItems(index, '', 10)).toEqual({ results: [], total: 0 });
    expect(searchItems(index, 'zzz', 10).total).toBe(0);
  });

  it('2026-12-02: an item the catalog hides (only a GM boss or event gives it) is not listed; an older catalog hides none', () => {
    expect(buildSearchIndex(ITEMS, { ...DIRECTORY, hidden: [2951] }).map((e) => e.id)).not.toContain(2951);
    expect(index.map((e) => e.id)).toContain(2951);
  });

  it('without a catalog every item is searchable and none is known', () => {
    expect(buildSearchIndex(ITEMS, null).every((e) => !e.known)).toBe(true);
  });

  it('a large table is searched quickly', () => {
    const many = new Map<number, WebItemProp>();
    for (let i = 1; i <= 20000; i++) many.set(i, prop(i, `Item number ${i}`));
    const big = buildSearchIndex(many, null);
    const started = performance.now();
    const { results, total } = searchItems(big, 'number 1', 2000);
    expect(total).toBe(11111);
    expect(results).toHaveLength(2000);
    expect(performance.now() - started).toBeLessThan(250);
  });
});

describe('the words', () => {
  it('a chance: never a percent mistaken for a raw value, "1 in N" under 1%, unknown as such', () => {
    expect(formatChance(null)).toBe('Unknown');
    expect(formatChance(1)).toBe('100%');
    expect(formatChance(0.999999)).toBe('99.99%');
    expect(formatChance(0.767169)).toBe('76.72%');
    expect(formatChance(0.139698)).toBe('13.97%');
    expect(formatChance(0.05)).toBe('5%');
    expect(formatChance(0.005)).toBe('0.5% (1 in 200)');
    expect(formatChance(0.000286851)).toBe('0.0287% (1 in 3,486)');
    expect(formatChance(0)).toBe('0%');
  });

  it('a place: the titled region and the continent in Madrigal, the world elsewhere', () => {
    expect(placeLabel(DIRECTORY, { w: 1, x: 0, z: 0, n: 1, a: 0, c: 1 }, TEXTS)).toBe('Flarine - Field (Flaris)');
    expect(placeLabel(DIRECTORY, { w: 1, x: 0, z: 0, n: 1, c: 1 }, TEXTS)).toBe('Flaris');
    expect(placeLabel(DIRECTORY, { w: 1, x: 0, z: 0, n: 1, c: 4 }, TEXTS)).toBe('Madrigal');
    expect(placeLabel(DIRECTORY, { w: 6, x: 0, z: 0, n: 1 }, TEXTS)).toBe('Mars Dungeon');
    expect(placeLines(DIRECTORY, DIRECTORY.monsters['20']!.spawns, TEXTS).map((l) => [l.label, l.count])).toEqual([
      ['Flaris', 7], ['Flarine - Field (Flaris)', 5],
    ]);
  });

  it('a kind', () => {
    expect(kindLine({ kind2: 7, kind3: 18 })).toBe('Armor - Suit');
    expect(kindLine({ kind2: 12, kind3: 26 })).toBe('Potion');
    expect(kindLine({ kind2: 99, kind3: 999 })).toBe('');
  });
});

describe('an item\'s rows', () => {
  it('own, random-kind and quest drops, best first, the unknown last', () => {
    const rows = monsterRows(DIRECTORY, 2950, TEXTS);
    expect(rows.map((r) => [r.name, r.way, r.live])).toEqual([
      ['Aibatt', 'drop', 1], ['Giant Aibatt', 'quest', 0.0000005], ['Giant Aibatt', 'kind', null],
    ]);
    expect(rows[2]!.giant).toBe(true);
    expect(rows[1]!.quest).toEqual({ id: 1500, title: 'The Stones', state: 1 });
    expect(rows[0]!.places.map((p) => p.label)).toEqual(['Flaris', 'Flarine - Field (Flaris)']);
  });

  it('a world-wide drop for each killable monster of its range: p * (a * prod(1 - earlier) + b)', () => {
    const rows = monsterRows(DIRECTORY, 26000, TEXTS);
    expect(rows.map((r) => r.monster).sort()).toEqual([20, 23]); // not the wall (not killable)
    const p = [dropRoll(61600, 1), dropRoll(61600, 10)];
    const aibatt = rows.find((r) => r.monster === 20)!;
    expect(aibatt.base).toBeCloseTo(p[0]! * 0.5, 12);
    expect(aibatt.live).toBeCloseTo(p[1]! * 0.25, 12);
    // the giant's first world-wide drop to drop ends its loop (a = 1), but the potion's (levels 1-4) is not one of its own
    const giant = rows.find((r) => r.monster === 23)!;
    expect(giant.live).toBeCloseTo(p[1]!, 12);
    // the potion's range holds the Aibatt only
    expect(monsterRows(DIRECTORY, 2544, TEXTS).map((r) => r.monster)).toEqual([20]);
  });

  it('2026-12-09: a written-out world-wide row of a monster replaces the rule for that item (its own list has it too)', () => {
    const written: WebItemDirectory = {
      ...DIRECTORY,
      items: { ...DIRECTORY.items, '26000': [{ t: 'drop', m: 23, raw: 61600, p: [0.00001, 0.0001], count: 1, event: true }] },
    };
    const rows = monsterRows(written, 26000, TEXTS);
    expect(rows.map((r) => r.monster).sort()).toEqual([20, 23]);
    expect(rows.find((r) => r.monster === 23)).toMatchObject({ way: 'event', base: 0.00001, live: 0.0001 });
  });

  it('2026-12-02: a random event monster roams; a summoned one names who summons it', () => {
    const rows = monsterRows(SPAWN_WAYS, 7000, TEXTS);
    expect(rows.find((r) => r.monster === 30)).toMatchObject({ roams: true, summonedBy: [] });
    expect(rows.find((r) => r.monster === 31)).toMatchObject({ roams: false, summonedBy: ['Giant Aibatt'], places: [] });
  });

  it('the other sources in the window\'s order; an item with none', () => {
    expect(otherSources(DIRECTORY, 2950).map((s) => s.t)).toEqual(['shop', 'reward', 'box']);
    expect(otherSources(DIRECTORY, 7000)).toEqual([]);
    expect(monsterRows(DIRECTORY, 7000, TEXTS)).toEqual([]);
  });
});

describe('loading the catalog', () => {
  it('missing, old, unreadable: null, said once', async () => {
    const report = vi.fn();
    expect(await loadItemDirectory({ url: () => null, json: vi.fn() }, report)).toBeNull();
    expect(report.mock.calls[0]![0].message).toMatch(/--only directory/);
    expect(await loadItemDirectory({ url: () => 'x', json: async () => ({ version: 2 }) as never }, report)).toBeNull();
    expect(await loadItemDirectory({ url: () => 'x', json: async () => { throw new Error('404'); } }, report)).toBeNull();
    expect(report).toHaveBeenCalledTimes(3);
    expect(await loadItemDirectory({ url: () => 'x', json: async () => DIRECTORY as never }, report)).toBe(DIRECTORY);
  });
});

describe('the window', () => {
  const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
  const data = { itemProps: ITEMS, texts: TEXTS, jobs: [], movers: new Map() } as unknown as GameData;

  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  function opened(directory: WebItemDirectory | null | 'fail', items: Map<number, WebItemProp> = ITEMS) {
    vi.useFakeTimers();
    const window = new ItemDirectoryWindow({
      data: () => ({ ...data, itemProps: items }) as GameData, viewer: () => null,
      load: () => (directory === 'fail' ? Promise.reject(new Error('x')) : Promise.resolve(directory)),
    }, art);
    document.body.append(window.element);
    window.open();
    const el = window.element;
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    const type = async (text: string): Promise<void> => {
      const input = window.window.input('WIDC_EDIT1');
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 1);
    };
    const rows = () => [...el.querySelectorAll<HTMLElement>('.item-dir-results [role="option"]')];
    return { window, el, type, rows };
  }

  it('a search lists icons and names, tells twins apart; a pick shows the details and the sources', async () => {
    const { el, type, rows } = opened(DIRECTORY);
    await vi.advanceTimersByTimeAsync(0);
    await type('twinkle');
    expect(rows().map((r) => r.textContent)).toEqual(['Twinkle Stone#2950', 'Twinkle StoneLv 30 #2951', 'Stone of Twinkles']);
    expect(rows()[0]!.querySelector('img')!.getAttribute('src')).toBe('/assets/ui/item/i2950.png');
    rows()[0]!.click();
    expect(el.dataset.view).toBe('item');
    expect(el.querySelector('[data-control="WIDC_STATIC1"]')!.textContent).toBe('Twinkle Stone');
    expect(el.querySelector('[data-control="WIDC_TEXT1"]')!.textContent).toContain('Kind: Gem');
    expect([...el.querySelectorAll('.item-dir-mon .item-dir-chance')].map((c) => c.textContent)).toEqual(['100%', '0.00005% (1 in 2,000,000)', 'Unknown']);
    expect([...el.querySelectorAll('.item-dir-src')].map((s) => s.getAttribute('data-kind'))).toEqual(['shop', 'reward', 'box']);
    expect(el.querySelector('.item-dir-src[data-kind="shop"]')!.textContent).toContain('Flarine - Field (Flaris)');
    // a box's name opens that item
    el.querySelector<HTMLButtonElement>('.item-dir-src[data-kind="box"] .item-dir-link')!.click();
    expect(el.querySelector('[data-control="WIDC_STATIC1"]')!.textContent).toBe('Gift Box');
    expect(el.querySelectorAll('.item-dir-mon')).toHaveLength(2);
    expect(el.querySelector('.item-dir-page:not([hidden]) .item-dir-note.item-dir-rule')!.textContent).toContain('x10');
  });

  it('2026-12-28: an Aurora piece names the dungeons whose final boss gives it, Coral Isle with its one piece', async () => {
    const { el, type, rows } = opened(DIRECTORY, new Map([[20612, prop(20612, 'Aurora Ring Piece')]]));
    await vi.advanceTimersByTimeAsync(0);
    await type('aurora');
    rows()[0]!.click();
    expect(el.querySelector('.item-dir-src[data-kind="craft"]')!.textContent).toBe('Dungeons, Hard'
      + "The final boss's chest. Frozen Kebaras and Saint Morning Circus: 4 to 6 pieces in the aurora chest, 2 to 5 in the others. Coral Isle: 1 piece. Each is a ring, earring or necklace piece at random");
  });

  it('2026-12-29: an Aurora accessory is one of the 8 of its kind at Craft Accessory, a job set\'s too', async () => {
    const { el, type, rows } = opened(DIRECTORY, new Map([[21587, prop(21587, 'Aurora Masquerade Earring')]]));
    await vi.advanceTimersByTimeAsync(0);
    await type('masquerade');
    rows()[0]!.click();
    expect(el.querySelector('.item-dir-src[data-kind="craft"]')!.textContent).toBe('Craft Accessory (Bozman)'
      + '10 Aurora Earring Pieces and 10 Craft Stones: 50% success (up to 65% for VIPs), then one of the 8 Aurora earrings at random');
  });

  it('no match says so; Enter picks the first match', async () => {
    const { el, type, window } = opened(DIRECTORY);
    await type('nothing like it');
    expect(el.querySelector('.item-dir-results .item-dir-note')!.textContent).toBe('No item has that in its name.');
    const input = window.window.input('WIDC_EDIT1');
    input.value = 'vital';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(el.querySelector('[data-control="WIDC_STATIC1"]')!.textContent).toBe('VitalDrink 100');
  });

  it('2026-12-03: the clear button shows while the search has words, empties it and keeps the field focused', async () => {
    const { el, type, rows, window } = opened(DIRECTORY);
    const clear = el.querySelector<HTMLButtonElement>('.item-dir-clear')!;
    expect(clear.hidden).toBe(true);
    expect(clear.getAttribute('aria-label')).toBe('Clear the search');
    await type('twinkle');
    expect(clear.hidden).toBe(false);
    expect(rows()).toHaveLength(3);
    clear.click();
    const input = window.window.input('WIDC_EDIT1');
    expect(input.value).toBe('');
    expect(clear.hidden).toBe(true);
    expect(rows()).toHaveLength(0);
    expect(el.querySelector('.item-dir-results .item-dir-note')!.textContent).toBe('Type a name, or part of one.');
    expect(document.activeElement).toBe(input);
  });

  it('without a catalog (missing or failed) the details still show and the sources say why', async () => {
    for (const directory of [null, 'fail'] as const) {
      const { el, type, rows } = opened(directory);
      await vi.advanceTimersByTimeAsync(0);
      await type('vagrant');
      rows()[0]!.click();
      expect(el.querySelector('[data-control="WIDC_STATIC1"]')!.textContent).toBe('Vagrant Suit');
      expect(el.querySelector('.item-dir-page .item-dir-note')!.textContent).toBe('Item sources are not available right now.');
      expect(el.querySelector('[data-control="WIDC_TEXT2"]')!.textContent).toMatch(/not available/);
      document.body.replaceChildren();
      vi.useRealTimers();
    }
  });

  it('2026-12-02: the places say a roaming monster moves between its spots, and a summoned one who summons it', async () => {
    const { el, type, rows } = opened(SPAWN_WAYS);
    await vi.advanceTimersByTimeAsync(0);
    await type('stone of');
    rows()[0]!.click();
    const places = [...el.querySelectorAll('.item-dir-mon .item-dir-places')].map((p) => p.textContent);
    expect(places).toHaveLength(2);
    expect(places[0]).toMatch(/^Moves between .+ \/ Mars Dungeon \(one at a time\)$/);
    expect(places[1]).toBe('Summoned in battle by Giant Aibatt');
  });

  it('more than a page of matches draws a page, then "More"', async () => {
    const many = new Map<number, WebItemProp>();
    for (let i = 1; i <= 250; i++) many.set(i, prop(i, `Rock ${i}`));
    vi.useFakeTimers();
    const window = new ItemDirectoryWindow({ data: () => ({ ...data, itemProps: many }) as GameData, viewer: () => null, load: async () => DIRECTORY }, art);
    document.body.append(window.element);
    window.open();
    const input = window.window.input('WIDC_EDIT1');
    input.value = 'rock';
    input.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 1);
    const list = window.element.querySelector('.item-dir-results')!;
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(100);
    list.querySelector<HTMLButtonElement>('.item-dir-more')!.click();
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(200);
    expect(window.element.querySelector('[data-control="WIDC_STATIC3"]')!.textContent).toBe('250 items');
    window.dispose();
  });
});
