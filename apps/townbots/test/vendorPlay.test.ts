// 2026-12-09 (owner: "vendors vend expensive and change their position sometimes", their titles too): how a vendor
// plays its shop like a player: its own markup over its list, prices typed the way players type them, now and then
// another title, now and then another free shop spot. Made-up titles, spots and prices.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { PlaceBook } from '../src/roles/places';
import { MAX_SHOP_PRICE, nextShopSpot, nextTitle, playerPrice, pricesInNines, runPrices, vendorGreed } from '../src/roles/vendorPlay';

describe('vendor prices', () => {
  it("a vendor's markup is its own, inside the range, the same every time", () => {
    const a = vendorGreed('bot-a', [2, 3]);
    expect(a).toBeGreaterThanOrEqual(2);
    expect(a).toBeLessThanOrEqual(3);
    expect(vendorGreed('bot-a', [2, 3])).toBe(a);
    const many = Array.from({ length: 30 }, (_, i) => vendorGreed(`bot${i}`, [2, 3]));
    expect(new Set(many.map((m) => m.toFixed(2))).size).toBeGreaterThan(10);
    expect(Math.min(...many)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...many)).toBeLessThanOrEqual(3);
    expect(vendorGreed('bot-a', [1.5, 1.5])).toBe(1.5);
  });

  it('writes a price as a player types one: two leading figures, or one penya under them', () => {
    expect(playerPrice(1_234_567, false)).toBe(1_200_000);
    expect(playerPrice(1_234_567, true)).toBe(1_199_999);
    expect(playerPrice(26_400, false)).toBe(26_000);
    expect(playerPrice(26_600, false)).toBe(27_000);
    expect(playerPrice(9_960_000, false)).toBe(10_000_000);
    expect(playerPrice(87, true)).toBe(87);
    expect(playerPrice(0.4, false)).toBe(1);
    expect(playerPrice(9e12, false)).toBe(MAX_SHOP_PRICE);
  });

  it('a run prices its whole list at its markup, a little more or less each run (one factor for the run)', () => {
    const list = [{ itemId: 1, price: 10_000 }, { itemId: 2, price: 500_000 }];
    expect(runPrices(list, 2, false, () => 0.5)).toEqual([{ itemId: 1, price: 20_000 }, { itemId: 2, price: 1_000_000 }]);
    expect(runPrices(list, 2, false, () => 0)).toEqual([{ itemId: 1, price: 18_000 }, { itemId: 2, price: 920_000 }]);
    expect(runPrices(list, 2, true, () => 0.999999)).toEqual([{ itemId: 1, price: 21_999 }, { itemId: 2, price: 1_099_999 }]);
    let calls = 0;
    runPrices(list, 2, false, () => { calls++; return 0.5; });
    expect(calls).toBe(1);
  });

  it('some vendors write their prices in nines, each always the same way', () => {
    const keys = Array.from({ length: 40 }, (_, i) => `vendor${i}`);
    const nines = keys.filter((k) => pricesInNines(k)).length;
    expect(nines).toBeGreaterThan(8);
    expect(nines).toBeLessThan(32);
    expect(pricesInNines('vendor3')).toBe(pricesInNines('vendor3'));
  });
});

describe('vendor titles', () => {
  const CHOICES = ['own title', 'title two', 'title three'];

  it('opens the first time with its own title (the first choice)', () => {
    expect(nextTitle(undefined, CHOICES, 1, () => 0.9)).toBe('own title');
  });

  it('keeps its title unless the odds say change', () => {
    expect(nextTitle('title two', CHOICES, 0.3, () => 0.5)).toBe('title two');
  });

  it('changes to another of its titles, never the one it had', () => {
    const seq = [0.1, 0];
    let i = 0;
    expect(nextTitle('own title', CHOICES, 0.3, () => seq[i++]!)).toBe('title two');
    const seq2 = [0.1, 0.99];
    i = 0;
    expect(nextTitle('title two', CHOICES, 0.3, () => seq2[i++]!)).toBe('title three');
  });

  it('a vendor with one title keeps it; no titles gives none', () => {
    expect(nextTitle('own title', ['own title'], 1, () => 0)).toBe('own title');
    expect(nextTitle(undefined, [], 1, () => 0)).toBeUndefined();
  });

  it('a title no longer among its choices (the settings changed) starts again from its own', () => {
    expect(nextTitle('gone', CHOICES, 0, () => 0.9)).toBe('own title');
  });
});

describe('vendor spots', () => {
  const SPOTS: Vec3[] = [[0, 0, 0], [20, 0, 0], [40, 0, 0], [60, 0, 0]];
  const takeFor = (book: PlaceBook, bot: string) => (c: readonly Vec3[], r: () => number): Vec3 | undefined => book.take(bot, c, r);

  it('its first run: its own spot, never a move', () => {
    const book = new PlaceBook();
    const next = nextShopSpot({ current: undefined, own: SPOTS[1]!, spots: SPOTS, first: true, move: 1, free: true, random: () => 0, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[1], moved: false });
  });

  it('a later run moves to another free spot when the odds say so', () => {
    const book = new PlaceBook();
    book.take('other', [SPOTS[0]!], () => 0);
    const next = nextShopSpot({ current: SPOTS[1]!, own: SPOTS[1]!, spots: SPOTS, first: false, move: 0.5, free: true, random: () => 0, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[2], moved: true });
    expect(book.take('third', [SPOTS[2]!], () => 0)).toBeUndefined();
  });

  it('stays where it is when the odds say stay, and holds it', () => {
    const book = new PlaceBook();
    const next = nextShopSpot({ current: SPOTS[1]!, own: SPOTS[1]!, spots: SPOTS, first: false, move: 0.2, free: true, random: () => 0.5, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[1], moved: false });
    expect(book.take('other', [SPOTS[1]!], () => 0)).toBeUndefined();
  });

  it('a vendor that moved keeps its new spot on later runs (it does not walk home each time)', () => {
    const book = new PlaceBook();
    const next = nextShopSpot({ current: SPOTS[3]!, own: SPOTS[1]!, spots: SPOTS, first: false, move: 0, free: true, random: () => 0.5, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[3], moved: false });
  });

  it('its spot taken meanwhile (another vendor moved there): it opens on a free one instead', () => {
    const book = new PlaceBook();
    book.take('other', [SPOTS[1]!], () => 0);
    const next = nextShopSpot({ current: SPOTS[1]!, own: SPOTS[1]!, spots: SPOTS, first: false, move: 0, free: true, random: () => 0, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[0], moved: true });
  });

  it('every spot taken: its own place anyway, as before', () => {
    const book = new PlaceBook();
    SPOTS.forEach((s, i) => book.take(`other${i}`, [s], () => 0));
    const next = nextShopSpot({ current: SPOTS[1]!, own: SPOTS[1]!, spots: SPOTS, first: false, move: 1, free: true, random: () => 0, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[1], moved: false });
  });

  it('without the vendor play settings: its own spot, taken or not, never another (as before)', () => {
    const book = new PlaceBook();
    book.take('other', [SPOTS[1]!], () => 0);
    const next = nextShopSpot({ current: undefined, own: SPOTS[1]!, spots: SPOTS, first: false, move: 0, free: false, random: () => 0, take: takeFor(book, 'v') });
    expect(next).toEqual({ spot: SPOTS[1], moved: false });
  });
});
