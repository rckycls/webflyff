// @vitest-environment jsdom
// custom (owner 2026-12-01): the dungeon chest window (world/dungeon/chestWindow.ts): 4 chests, the seconds, the reveal.
// 2026-12-08: the item's +N; the chat's "You got" line is the green loot line now (DUNGEON_LOOT), after the reveal.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DungeonChestResult } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { CHEST_SHAKE_MS, ChestWindow } from '../src/world/dungeon/chestWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const RESULT: DungeonChestResult = {
  picked: 2, kinds: ['bronze', 'silver', 'gold', 'silver'], itemId: 20283, count: 3, mailed: false, upgrade: 0, peek: [],
};
/** 2026-12-08 (VIP perks): the same result with the peek, what each chest held (slot 1 unknown). */
const PEEK: DungeonChestResult = {
  ...RESULT,
  peek: [
    { itemId: 3000, count: 1, upgrade: 7 }, { itemId: 0, count: 0, upgrade: 0 },
    { itemId: 20283, count: 3, upgrade: 0 }, { itemId: 4000, count: 5, upgrade: 0 },
  ],
};

function make(): { chest: ChestWindow; picks: number[]; peeks: number[]; said: string[] } {
  const picks: number[] = [];
  const said: string[] = [];
  const peeks: number[] = [];
  const chest = new ChestWindow(art, { pick: (slot) => picks.push(slot), peek: (slot) => peeks.push(slot) }, (id) => (id === 20283 ? 'Gacha Box' : `Item #${id}`), (t) => said.push(t));
  document.body.append(chest.element);
  return { chest, picks, peeks, said };
}
const slot = (c: ChestWindow, i: number) => c.element.querySelector<HTMLButtonElement>(`[data-chest="${i}"]`)!;
const word = (c: ChestWindow, i: number) => c.element.querySelector(`[data-chest-word="${i}"]`)!.textContent;
const seconds = (c: ChestWindow) => c.element.querySelector('[data-control="WIDC_SECONDS"]')!.textContent;

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('ChestWindow (custom, owner 2026-12-01)', () => {
  it('offer(15) shows "Choose a chest", 4 closed chests and 15', () => {
    const { chest } = make();
    chest.offer(15);
    expect(chest.isOpen).toBe(true);
    expect(chest.element.querySelector('.hud-window-title')!.textContent).toBe('Choose a chest');
    for (let i = 0; i < 4; i++) {
      expect(slot(chest, i).dataset.kind).toBe('closed');
      expect(slot(chest, i).style.backgroundImage).toContain('ui/chest_closed.png');
    }
    expect(seconds(chest)).toContain('15');
  });

  it('a click on chest 2 calls pick(2) once; a second click calls nothing', () => {
    const { chest, picks } = make();
    chest.offer(15);
    slot(chest, 2).click();
    slot(chest, 2).click();
    slot(chest, 0).click();
    expect(picks).toEqual([2]);
  });

  it('counts down, and at 0 s stays open waiting for the random pick', () => {
    vi.useFakeTimers();
    const { chest, picks } = make();
    chest.offer(3);
    vi.advanceTimersByTime(2000);
    expect(seconds(chest)).toContain('1');
    vi.advanceTimersByTime(5000);
    expect(chest.isOpen).toBe(true);
    expect(seconds(chest)).toContain('0');
    expect(picks).toEqual([]);
  });

  it('the result shows each kind picture and word, frames the picked one, and tells the item', () => {
    vi.useFakeTimers();
    const { chest, said } = make();
    chest.offer(15);
    chest.result(RESULT);
    // 2026-12-06 (dark-ivillis): the picked chest shakes for CHEST_SHAKE_MS, its word shown, before the others turn over
    expect([0, 1, 2, 3].map((i) => word(chest, i))).toEqual(['', '', 'Gold', '']);
    expect(said).toEqual([]);
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect([0, 1, 2, 3].map((i) => word(chest, i))).toEqual(['Bronze', 'Silver', 'Gold', 'Silver']);
    expect(slot(chest, 2).style.backgroundImage).toContain('ui/chest_gold.png');
    expect(slot(chest, 0).style.backgroundImage).toContain('ui/chest_bronze.png');
    expect([0, 1, 2, 3].map((i) => slot(chest, i).classList.contains('is-picked'))).toEqual([false, false, true, false]);
    expect(chest.element.textContent).toContain('You got Gacha Box x3.');
    expect(said).toEqual([]); // 2026-12-08: the chat gets the green loot line instead
  });

  it('2026-12-08: an upgraded item shows its +N', () => {
    vi.useFakeTimers();
    const { chest } = make();
    chest.result({ ...RESULT, itemId: 20211, count: 1, upgrade: 17 });
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(chest.element.textContent).toContain('You got Item #20211 +17 x1.');
  });

  it('2026-12-08: whenRevealed waits for the picked chest to open; at once when none is opening, or when the window closes', () => {
    vi.useFakeTimers();
    const { chest } = make();
    const ran: string[] = [];
    chest.whenRevealed(() => ran.push('idle'));
    expect(ran).toEqual(['idle']);
    chest.offer(15);
    chest.result(RESULT);
    chest.whenRevealed(() => ran.push('own'));
    vi.advanceTimersByTime(CHEST_SHAKE_MS - 1);
    expect(ran).toEqual(['idle']);
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['idle', 'own']);
    chest.offer(15);
    chest.result(RESULT);
    chest.whenRevealed(() => ran.push('closed'));
    chest.close();
    expect(ran).toEqual(['idle', 'own', 'closed']);
  });

  it('a mailed result adds the mail line', () => {
    vi.useFakeTimers();
    const { chest, said } = make();
    chest.result({ ...RESULT, mailed: true });
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(said).toEqual(['Your chest reward was sent by mail.']);
    expect(chest.element.textContent).toContain('Your chest reward was sent by mail.');
  });

  it('a result with no offer opens straight into the revealed state, and clicks do nothing', () => {
    const { chest, picks } = make();
    chest.result(RESULT);
    expect(chest.isOpen).toBe(true);
    expect(word(chest, 2)).toBe('Gold');
    slot(chest, 1).click();
    expect(picks).toEqual([]);
  });

  it('the result closes the window 5 s after the chest opens', () => {
    vi.useFakeTimers();
    const { chest } = make();
    chest.offer(15);
    chest.result(RESULT);
    vi.advanceTimersByTime(CHEST_SHAKE_MS + 4900);
    expect(chest.isOpen).toBe(true);
    vi.advanceTimersByTime(200);
    expect(chest.isOpen).toBe(false);
  });

  it('2026-12-08 (VIP perks): with a peek the other chests show what they held, and the window stays 8 s', () => {
    vi.useFakeTimers();
    const { chest } = make();
    chest.offer(15);
    chest.result(PEEK);
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    const cap = (i: number) => chest.element.querySelector<HTMLElement>(`[data-chest-word="${i}"]`)!;
    expect(word(chest, 0)).toBe('Item #3000 +7');
    expect(cap(0).classList.contains('is-peek')).toBe(true);
    expect(cap(0).title).toBe('Item #3000 +7');
    expect(word(chest, 3)).toBe('5 Item #4000');
    // the picked chest keeps its kind's word; an unknown item keeps the kind's word too
    expect(word(chest, 2)).toBe('Gold');
    expect(cap(2).classList.contains('is-peek')).toBe(false);
    expect(word(chest, 1)).toBe('Silver');
    expect(cap(1).classList.contains('is-peek')).toBe(false);
    vi.advanceTimersByTime(7900);
    expect(chest.isOpen).toBe(true);
    vi.advanceTimersByTime(200);
    expect(chest.isOpen).toBe(false);
  });

  it('2026-12-08 (VIP perks): a peek result with no offer before it still shows the peek', () => {
    vi.useFakeTimers();
    const { chest } = make();
    chest.result(PEEK);
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(word(chest, 0)).toBe('Item #3000 +7');
  });

  it('a new offer after a result starts clean', () => {
    const { chest, picks } = make();
    chest.result(RESULT);
    chest.offer(15);
    expect(slot(chest, 2).dataset.kind).toBe('closed');
    expect(word(chest, 2)).toBe('');
    // 2026-12-08 (VIP perks): and no peek caption is left over
    expect(chest.element.querySelectorAll('.is-peek').length).toBe(0);
    slot(chest, 3).click();
    expect(picks).toEqual([3]);
  });
});

describe('chest peek (custom, owner 2026-12-16)', () => {
  const eye = (c: ChestWindow, i: number) => c.element.querySelector<HTMLButtonElement>(`[data-peek="${i}"]`);
  const seen = { slot: 1, kind: 'gold' as const };

  it('has no "Peek" without peeks', () => {
    const { chest } = make();
    chest.offer(15);
    expect(chest.element.querySelector('[data-peek]')).toBeNull();
  });

  it('an eye asks for that chest without picking it; the chest then shows its tier, not an item', () => {
    const { chest, picks, peeks } = make();
    chest.offer(15);
    chest.peeks({ left: 1, chests: [] });
    expect(seconds(chest)).toContain('1 peek left');
    eye(chest, 1)!.click();
    expect(peeks).toEqual([1]);
    expect(picks).toEqual([]);
    chest.peeks({ left: 0, chests: [seen] });
    expect(slot(chest, 1).dataset.kind).toBe('gold');
    expect(word(chest, 1)).toBe('Gold');
    expect(slot(chest, 1).dataset.tier).toBe('gold');
    expect(chest.element.querySelector('[data-peek]')).toBeNull();
    expect(seconds(chest)).not.toContain('peek');
    slot(chest, 3).click();
    expect(picks).toEqual([3]);
  });

  it('the pick takes the unused "Peek" buttons away', () => {
    const { chest } = make();
    chest.offer(15);
    chest.peeks({ left: 2, chests: [] });
    slot(chest, 0).click();
    expect(chest.element.querySelector('[data-peek]')).toBeNull();
  });

  it('a looked-into chest keeps its tier through the opening, its glow gone; the next offer starts clean', () => {
    vi.useFakeTimers();
    const { chest } = make();
    chest.offer(15);
    chest.peeks({ left: 1, chests: [seen] });
    expect(eye(chest, 0)).not.toBeNull();
    chest.result({ ...RESULT, picked: 2 });
    expect(word(chest, 1)).toBe('Gold');
    expect(slot(chest, 1).dataset.tier).toBeUndefined();
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(slot(chest, 1).dataset.tier).toBeUndefined();
    expect(word(chest, 0)).toBe('Bronze');
    expect(chest.element.querySelector('[data-peek]')).toBeNull();
    chest.offer(15);
    expect(slot(chest, 1).dataset.kind).toBe('closed');
    expect(word(chest, 1)).toBe('');
  });
});
