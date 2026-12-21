// @vitest-environment jsdom
// The Forsaken Tower window (2026-11-10, hud/heavenTowerWindow.ts): CWndHeavenTower and its entrance box
// (_Interface/WndField.cpp:21592-21862; docs/superpowers/specs/2026-11-10-arena-tower-research.md §4).

import { afterEach, describe, expect, it } from 'vitest';
import { FLOOR_COSTS, HEAVEN_TOWER, HeavenTowerWindow } from '../src/world/hud/heavenTowerWindow';
import type { HeavenTowerHost } from '../src/world/hud/heavenTowerWindow';
import { art } from './helpers/petData';

const TEXTS: Record<string, string> = {
  TID_TOOLTIP_HEAVENTOWER: 'The Forsaken Tower',
  TID_GAME_HEAVETOWER_FLOOR01: 'Enter Floor B1. (Monster Level 62-72)',
  TID_GAME_HEAVETOWER_FLOOR02: 'Enter Floor B2. (Monster Level 74-84)',
  TID_GAME_HEAVETOWER_FLOOR03: 'Enter Floor B3. (Monster Level 86-96)',
  TID_GAME_HEAVETOWER_FLOOR04: 'Enter Floor B4. (Monster Level 98-108)',
  TID_GAME_HEAVETOWER_FLOOR05: 'Enter Floor B5. (Monster Level 110-120)',
  TID_GAME_HEAVETOWER_FLOOR06: 'Enter Floor B6. (Secret Room)',
  TID_GAME_HEAVETOWER_FLOOR07: 'Do not Enter.',
  TID_GAME_HEAVETOWER_FLOOR01_MSG: 'You need to pay %d penya to enter floor B1.',
  TID_GAME_HEAVETOWER_FLOOR03_MSG: 'You need to pay %d penya to enter floor B3.',
  TID_GAME_HEAVETOWER_FLOOR05_MSG: 'You need to pay %d penya to enter floor B5.',
  TID_GAME_HEAVETOWER_FLOOR06_MSG: 'You cannot enter a private area.',
};

afterEach(() => document.body.replaceChildren());

/** A press on a line as a finger or the mouse makes it: the press goes down on it, then its click. */
const press = (row: HTMLElement): void => {
  row.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  row.click();
};

function rig(assistPaired = false) {
  const said: string[] = [], sent: number[] = [];
  let box: { text: string; ok: () => void } | null = null;
  const host: HeavenTowerHost = {
    text: (tid) => TEXTS[tid] ?? '',
    say: (tid) => void said.push(tid),
    confirm: (text, ok) => { box = { text, ok }; },
    send: (floor) => void sent.push(floor),
    assistPaired: () => assistPaired,
  };
  const window = new HeavenTowerWindow(host, art, document);
  document.body.append(window.element);
  const rows = (): HTMLElement[] => [...window.element.querySelectorAll<HTMLElement>('[data-floor]')];
  return { window, said, sent, rows, box: () => box };
}

describe('the Forsaken Tower window (CWndHeavenTower)', () => {
  it('is APP_HEAVEN_TOWER laid out as InitWnd leaves it: 80 px wider, as tall as its nine lines (custom, 2026-12-12: EX Floor 1; 2026-12-21: EX Floor 2)', () => {
    expect(HEAVEN_TOWER.title).toBe('Enter Forsaken Tower');
    expect(HEAVEN_TOWER.width).toBe(304 + 80);
    // 9 lines of 15 px + 10 (the list), + the text's 100, + 60
    expect(HEAVEN_TOWER.height).toBe(9 * 15 + 10 + 100 + 60);
    expect(FLOOR_COSTS).toEqual([10000, 30000, 50000, 70000, 100000]);
  });

  it('opens with the description and the nine lines "%d. %s"; a second open says TID_GAME_WND_OVERLAPED', () => {
    const r = rig();
    r.window.open();
    expect(r.window.isOpen).toBe(true);
    expect(r.window.element.textContent).toContain('The Forsaken Tower');
    expect(r.rows().map((row) => row.textContent)).toEqual([
      '1. Enter Floor B1. (Monster Level 62-72)', '2. Enter Floor B2. (Monster Level 74-84)',
      '3. Enter Floor B3. (Monster Level 86-96)', '4. Enter Floor B4. (Monster Level 98-108)',
      '5. Enter Floor B5. (Monster Level 110-120)', '6. Enter Floor B6. (Secret Room)', '7. EX Floor 1 (Level 120+)',
      '8. EX Floor 2 (Level 120+)', '9. Do not Enter.',
    ]);
    r.window.open();
    expect(r.said).toEqual(['TID_GAME_WND_OVERLAPED']);
  });

  it('a floor asks with its cost; OK sends the floor and closes the window', () => {
    const r = rig();
    r.window.open();
    press(r.rows()[2]!);
    expect(r.rows()[2]!.dataset.chosen).toBe('');
    expect(r.box()!.text).toBe('You need to pay 50000 penya to enter floor B3.');
    expect(r.sent).toEqual([]);
    r.box()!.ok();
    expect(r.sent).toEqual([3]);
    expect(r.window.isOpen).toBe(false);
  });

  it('floor B5 costs 100000; B6 says it is private and OK sends nothing; "Do not Enter." closes', () => {
    const r = rig();
    r.window.open();
    press(r.rows()[4]!);
    expect(r.box()!.text).toBe('You need to pay 100000 penya to enter floor B5.');
    press(r.rows()[5]!);
    expect(r.box()!.text).toBe('You cannot enter a private area.');
    r.box()!.ok();
    expect(r.sent).toEqual([]);
    expect(r.window.isOpen).toBe(true);
    press(r.rows()[8]!);
    expect(r.window.isOpen).toBe(false);
    expect(r.sent).toEqual([]);
  });

  it('custom (owner 2026-12-12): EX Floor 1 says its level and 10,000,000 penya; OK sends floor 7', () => {
    const r = rig();
    r.window.open();
    press(r.rows()[6]!);
    expect(r.box()!.text).toBe('EX Floor 1 is for level 120 and up. Do you want to enter for 10,000,000 penya?');
    r.box()!.ok();
    expect(r.sent).toEqual([7]);
    expect(r.window.isOpen).toBe(false);
  });

  it('custom (owner 2026-12-21): EX Floor 2 says its level and 20,000,000 penya; OK sends floor 8; with an Assist paired it says the second 20,000,000', () => {
    const r = rig();
    r.window.open();
    press(r.rows()[7]!);
    expect(r.box()!.text).toBe('EX Floor 2 is for level 120 and up. Do you want to enter for 20,000,000 penya?');
    r.box()!.ok();
    expect(r.sent).toEqual([8]);
    expect(r.window.isOpen).toBe(false);
    const paired = rig(true);
    paired.window.open();
    press(paired.rows()[7]!);
    expect(paired.box()!.text).toBe('EX Floor 2 is for level 120 and up. Do you want to enter for 20,000,000 penya? Your Assist comes along for another 20,000,000 penya.');
  });

  it('custom (owner 2026-12-12): with an Assist paired, EX Floor 1 says its second 10,000,000 before it is paid; the old floors do not', () => {
    const r = rig(true);
    r.window.open();
    press(r.rows()[6]!);
    expect(r.box()!.text).toBe('EX Floor 1 is for level 120 and up. Do you want to enter for 10,000,000 penya? Your Assist comes along for another 10,000,000 penya.');
    press(r.rows()[2]!);
    expect(r.box()!.text).toBe('You need to pay 50000 penya to enter floor B3.');
  });

  it('takes no click without its own press: the opening tap of a phone lands on a line as a click alone', () => {
    const r = rig();
    r.window.open();
    r.rows()[2]!.click();
    expect(r.box()).toBeNull();
    press(r.rows()[2]!);
    expect(r.box()).not.toBeNull();
  });
});
