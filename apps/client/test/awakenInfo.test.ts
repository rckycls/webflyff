// @vitest-environment jsdom
// custom (owner 2026-12-08): the Awakening Info window (items/awakenInfo.ts, items/awakenInfoWindow.ts): the chances of the
// lines, of a stat and of each value as the World rolls them, the tooltip's words, a gauntlet's six stats, Attack Speed's two
// values that the tooltip shows alike, the missing table; the chances in words (`1 in 190 lines`, rounded as a person says
// it, the stat's chance counted in); the window's tabs, its place beside the Awaken window, its toggle.

import { afterEach, describe, expect, it } from 'vitest';
import { RANDOM_OPTION_KEY } from '@flyffweb/formats';
import type { WebRandomOptions } from '@flyffweb/formats';
import type { ClientText } from '../src/world/gameData';
import {
  INFO_TABS, awakenInfo, chanceText, linesText, loadRandomOptions, roundOneIn, valueText,
} from '../src/world/items/awakenInfo';
import { AWAKEN_INFO, AwakenInfoWindow } from '../src/world/items/awakenInfoWindow';
import { AwakenWindow } from '../src/world/items/awakenWindow';
import { itemProp, newVagrant } from './helpers/ownState';

/** A cut of this server's Awakening block: its rows' shapes and weights (the high-rate table's own). */
const TABLE: WebRandomOptions = {
  version: 1,
  awakening: {
    lines: [35, 35, 30],
    stats: [
      { dst: 1, weight: 8, values: [[5, 472511552], [20, 527488448]] }, // STR
      { dst: 9, weight: 7, values: [[5, 900000000], [10, 100000000]] }, // critical chance (%)
      { dst: 24, weight: 7, values: [[100, 500000000], [500, 296474516], [511, 203525484]] }, // attack speed: 500 and 511 both +25%
      { dst: 35, weight: 7, values: [[250, 600000000], [500, 500000000], [511, 100000000]] }, // Max. HP: past 1e9, 511 cut
      { dst: 36, weight: 7, values: [[250, 1000000000]] }, // Max. MP
      { dst: 83, weight: 7, values: [[25, 1000000000]] }, // attack
      { dst: 26, weight: 7, values: [[20, 1000000000]] }, // defence (not a gauntlet's)
    ],
  },
  blessing: null, systemPet: null, eatPet: null,
};

const texts = new Map<string, ClientText>(Object.entries({
  TID_TOOLTIP_STR: 'STR', TID_TOOLTIP_DST_CRITICAL_RATE: 'Critical Chance', TID_TOOLTIP_ATKSPEED: 'Attack Speed',
  TID_TOOLTIP_MAXHP: 'Max. HP', TID_TOOLTIP_MAXMP: 'Max. MP', TID_TOOLTIP_ATKPOWER_VALUE: 'Attack', TID_TOOLTIP_DEFENCE: 'Defense',
}).map(([id, text]) => [id, { id, text, color: 0xffffffff }]));

afterEach(() => document.body.replaceChildren());

describe('awakenInfo', () => {
  it('gives the lines, each stat its chance a line, its values in the tooltip words with their chances', () => {
    const info = awakenInfo(TABLE, 10, texts);
    expect(info.lines).toEqual([0.35, 0.35, 0.3]);
    expect(info.stats.map((stat) => stat.name)).toEqual(['STR', 'Critical Chance', 'Attack Speed', 'Max. HP', 'Max. MP', 'Attack', 'Defense']);
    const str = info.stats[0]!;
    expect(str.chance).toBeCloseTo(8 / 50);
    expect(str.values.map((value) => value.text)).toEqual(['+5', '+20']);
    expect(str.values.map((value) => value.chance)).toEqual([0.472511552, 0.527488448]);
    // a value's chance a line: the stat's chance a line x the value's chance once the stat is rolled
    expect(str.values[0]!.perLine).toBeCloseTo((8 / 50) * 0.472511552, 12);
    expect(str.values[1]!.perLine).toBeCloseTo((8 / 50) * 0.527488448, 12);
    expect(info.stats[1]!.values.map((value) => value.text)).toEqual(['+5%', '+10%']);
    // 500 and 511 both show +25% (Attack Speed / 20, cut): one row, their chances added
    const speed = info.stats[2]!;
    expect(speed.values.map((value) => value.text)).toEqual(['+5%', '+25%']);
    expect(speed.values[1]!.chance).toBeCloseTo(0.5);
    expect(speed.values[1]!.perLine).toBeCloseTo((7 / 50) * 0.5, 12);
    // the World rolls xRandom( 1e9 ): weights past it are cut (0.6 + 0.4 of the 0.5, 511 never)
    expect(info.stats[3]!.values).toMatchObject([{ text: '+250', chance: 0.6 }, { text: '+500', chance: 0.4 }]);
  });

  it('words STR on a suit as the owner counted it, from the server table (STR 7 of 100, its own value weights)', () => {
    const server: WebRandomOptions = { ...TABLE, awakening: { lines: [35, 35, 30], stats: [
      { dst: 1, weight: 7, values: [
        [5, 472511552], [20, 204555556], [35, 119407408], [50, 76833334], [65, 51288888],
        [80, 34259260], [95, 22095238], [110, 12972222], [125, 5876542], [140, 200000],
      ] },
      { dst: 2, weight: 93, values: [[5, 1000000000]] }, // the other 13 stats' weight, as one
    ] } };
    const str = awakenInfo(server, 2, texts).stats[0]!;
    expect(chanceText(str.chance)).toBe('1 in 14 lines');
    expect(str.values.map((value) => `${value.text} ${chanceText(value.perLine)}`)).toEqual([
      '+5 1 in 30 lines', '+20 1 in 70 lines', '+35 1 in 120 lines', '+50 1 in 190 lines', '+65 1 in 280 lines',
      '+80 1 in 420 lines', '+95 1 in 650 lines', '+110 1 in 1,100 lines', '+125 1 in 2,400 lines', '+140 1 in 71,000 lines',
    ]);
  });

  it('gives a gauntlet only its six stats (AwakeningExtension), their chances among those, and who rolls each', () => {
    const info = awakenInfo(TABLE, 4, texts);
    expect(info.stats.map((stat) => stat.dst)).toEqual([9, 24, 36, 83]);
    expect(info.stats[0]!.chance).toBeCloseTo(0.25);
    expect(info.stats.find((stat) => stat.dst === 36)!.items).toEqual(['Weapon', 'Shield', 'Suit', 'Gauntlet', 'Boots', 'Helmet']);
    expect(info.stats.find((stat) => stat.dst === 83)!.items).toEqual(['Weapon', 'Shield', 'Suit', 'Gauntlet']);
    expect(awakenInfo(TABLE, 6, texts).stats.map((stat) => stat.dst)).toEqual([1, 36]);
    expect(awakenInfo(TABLE, 5, texts).stats.map((stat) => stat.dst)).toEqual([35, 36, 26]);
  });

  it('adds a DST written twice into one stat, and names a DST the texts lack by its number', () => {
    const twice: WebRandomOptions = { ...TABLE, awakening: { lines: [1, 0, 0], stats: [
      { dst: 1, weight: 1, values: [[5, 1000000000]] }, { dst: 77, weight: 2, values: [[5, 1000000000]] },
      { dst: 1, weight: 1, values: [[20, 1000000000]] },
    ] } };
    const info = awakenInfo(twice, 2, texts);
    expect(info.stats.map((stat) => [stat.name, stat.chance])).toEqual([['STR', 0.5], ['DST 77', 0.5]]);
    expect(info.lines).toEqual([1, 0, 0]);
  });

  it('words values', () => {
    expect(valueText(1, 20)).toBe('+20');
    expect(valueText(1, -5)).toBe('-5');
    expect(valueText(24, 300)).toBe('+15%');
  });

  it('rounds 1 in N as a person says it: whole under 100, tens under 1,000, hundreds under 10,000, then 2 figures', () => {
    expect(roundOneIn(0.4)).toBe(1);
    expect(roundOneIn(14.29)).toBe(14);
    expect(roundOneIn(30.23)).toBe(30);
    expect(roundOneIn(99.4)).toBe(99);
    expect(roundOneIn(99.6)).toBe(100);
    expect(roundOneIn(119.6)).toBe(120);
    expect(roundOneIn(185.9)).toBe(190);
    expect(roundOneIn(994)).toBe(990);
    expect(roundOneIn(1101)).toBe(1100);
    expect(roundOneIn(2431)).toBe(2400);
    expect(roundOneIn(9960)).toBe(10000);
    expect(roundOneIn(71428)).toBe(71000);
    expect(roundOneIn(123456)).toBe(120000);
    expect(roundOneIn(5_250_000)).toBe(5_300_000);
  });

  it('words a chance: 1 in N under a half, N in 10 from a half, every line near all, never at none', () => {
    expect(chanceText(0.07)).toBe('1 in 14 lines');
    expect(chanceText(0.186)).toBe('1 in 5 lines');
    expect(chanceText(0.1628)).toBe('1 in 6 lines');
    expect(chanceText(0.000014)).toBe('1 in 71,000 lines');
    expect(chanceText(0.0000002)).toBe('1 in 5,000,000 lines');
    expect(chanceText(0.49)).toBe('1 in 2 lines');
    expect(chanceText(0.5)).toBe('5 in 10 lines');
    expect(chanceText(0.73)).toBe('7 in 10 lines');
    expect(chanceText(0.97)).toBe('9 in 10 lines');
    expect(chanceText(0.996)).toBe('every line');
    expect(chanceText(1)).toBe('every line');
    expect(chanceText(0)).toBe('never');
    expect(chanceText(0.35, 'time', 'times')).toBe('1 in 3 times');
  });

  it('says how many lines an awakening gives', () => {
    expect(linesText([0.35, 0.35, 0.3])).toBe('Each awakening gives 1, 2 or 3 lines (about equally likely).');
    expect(linesText([0.5, 0, 0.5])).toBe('Each awakening gives 1 or 3 lines (about equally likely).');
    expect(linesText([1, 0, 0])).toBe('Each awakening gives 1 line.');
    expect(linesText([0, 0, 1])).toBe('Each awakening gives 3 lines.');
    expect(linesText([0.7, 0.2, 0.1])).toBe('Each awakening gives 1 line (7 in 10 times), 2 lines (1 in 5 times) or 3 lines (1 in 10 times).');
    expect(linesText([0, 0, 0])).toBe('Awakening gives no lines.');
  });

  it('loads the table, or says what to run without it', async () => {
    const errors: string[] = [];
    const report = (error: Error): void => void errors.push(error.message);
    expect(await loadRandomOptions({ url: () => null, json: async () => TABLE as never }, report)).toBeNull();
    expect(errors).toEqual(['randomOption.json missing: run npm run convert -- --only awakening']);
    const asked: string[] = [];
    const store = { url: (key: string) => `/assets/${key}`, json: async <T>(key: string): Promise<T> => { asked.push(key); return TABLE as T; } };
    expect(await loadRandomOptions(store, report)).toBe(TABLE);
    expect(asked).toEqual([RANDOM_OPTION_KEY]);
    expect(await loadRandomOptions({ ...store, json: async <T>() => ({ version: 2 }) as T }, report)).toBeNull();
    expect(errors[1]).toBe('randomOption.json is not a table this client reads');
  });
});

describe('AwakenInfoWindow', () => {
  function rig(table: WebRandomOptions | null = TABLE) {
    const layer = document.createElement('div');
    document.body.append(layer);
    let loads = 0;
    const info = new AwakenInfoWindow({
      texts: () => texts,
      load: async () => { loads++; return table; },
      ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
    });
    const win = (): HTMLElement => layer.querySelector<HTMLElement>('.hud-awaken-info')!;
    const names = (): string[] => [...win().querySelectorAll('.awaken-info-name')].map((name) => name.textContent ?? '');
    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
    return { layer, info, win, names, flush, loads: () => loads };
  }

  it('opens on the item part tab, beside the Awaken window, lists its stats, and changes tab on a press', async () => {
    const { info, win, names, flush, loads } = rig();
    info.toggle(4, { position: { x: 100, y: 50 }, scaledSize: { width: 352, height: 256 } });
    expect(info.isOpen).toBe(true);
    expect(info.chosen).toBe('Gauntlet');
    expect(win().textContent).toContain('Loading the awakening table');
    await flush();
    expect(win().querySelector('.awaken-info-lines')!.textContent).toBe('Each awakening gives 1, 2 or 3 lines (about equally likely).');
    expect(win().textContent).toContain('Scroll of Triple Awakening: always 3 lines.');
    expect(win().textContent).not.toContain('%  ·');
    expect(names()).toEqual(['Critical Chance', 'Attack Speed', 'Max. MP', 'Attack']);
    // a stat: its name, then its chance a line right after it; each value with its own chance a line beside it
    const speed = win().querySelector<HTMLElement>('.awaken-info-stat[data-dst="24"]')!;
    expect(speed.querySelector('.awaken-info-stat-head')!.textContent).toBe('Attack Speed(any value: 1 in 4 lines)');
    const cells = [...speed.querySelectorAll<HTMLElement>('.awaken-info-value')];
    expect(cells.map((cell) => [cell.querySelector('b')!.textContent, cell.querySelector('i')!.textContent]))
      .toEqual([['+5%', '1 in 8 lines'], ['+25%', '1 in 8 lines']]);
    // two columns read down: the first half on the left, the rest on the right
    expect(cells.map((cell) => cell.classList.contains('is-right'))).toEqual([false, true]);
    expect(speed.querySelector<HTMLElement>('.awaken-info-values')!.style.gridTemplateRows).toBe('repeat(1, auto)');
    expect(speed.querySelector('.awaken-info-items')!.textContent).toBe('Rolls on: Weapon, Shield, Suit, Gauntlet');
    // right of the Awaken window, 4 px off
    expect(win().style.left).toBe('456px');
    expect(win().style.top).toBe('50px');
    // the strip's titles are the tabs; a press on Helmet lists its stats
    const titles = [...win().querySelectorAll<HTMLElement>('.hud-tab-title')];
    expect(titles.map((title) => title.textContent)).toEqual(INFO_TABS.map((tab) => tab.label));
    titles[5]!.click();
    expect(info.chosen).toBe('Helmet');
    expect(names()).toEqual(['STR', 'Max. MP']);
    // toggled again: closed; opened again without an item: the tab kept, the table not loaded twice
    info.toggle();
    expect(info.isOpen).toBe(false);
    info.toggle();
    await flush();
    expect(info.chosen).toBe('Helmet');
    expect(loads()).toBe(1);
    win().querySelector<HTMLButtonElement>('[data-control="WIDC_OK"]')!.click();
    expect(info.isOpen).toBe(false);
  });

  it('goes left of the Awaken window when the right has no room', () => {
    const { layer, info, win } = rig();
    Object.defineProperty(layer, 'clientWidth', { value: 1000 });
    info.open(10, { position: { x: 500, y: 20 }, scaledSize: { width: 352, height: 256 } });
    expect(win().style.left).toBe(`${500 - 4 - AWAKEN_INFO.width}px`);
    expect(info.chosen).toBe('Weapon');
  });

  it('opens from the Awaken window Info, on the slotted item part, beside it', () => {
    const own = newVagrant();
    own.inventory!.set(3, { objectId: 3, itemId: 600, count: 1 });
    const layer = document.createElement('div');
    document.body.append(layer);
    const asked: Array<[number | undefined, { x: number; y: number }]> = [];
    const awaken = new AwakenWindow({
      own: () => own, props: new Map([[600, itemProp({ id: 600, kind2: 7, kind3: 18, part: 2, name: 'Suit', icon: 'items/suit.png' })]]),
      texts, say: () => {}, sayText: () => {}, reserve: () => {}, reserved: () => 0, openBag: () => {}, sendAwaken: () => {}, now: () => 0,
      info: (part, beside) => void asked.push([part, beside.position]),
      ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
    });
    awaken.open();
    const info = layer.querySelector<HTMLButtonElement>('[data-control="WIDC_INFO"] button')!;
    expect(info.textContent).toBe('Info');
    info.click();
    awaken.take(3);
    info.click();
    expect(asked.map(([part]) => part)).toEqual([undefined, 2]);
  });

  it('says the table is missing', async () => {
    const { info, win, flush } = rig(null);
    info.open(2);
    await flush();
    expect(info.chosen).toBe('Suit');
    expect(win().querySelector('[data-control="WIDC_TEXT2"]')!.textContent).toContain('The awakening table is not available right now.');
  });
});
