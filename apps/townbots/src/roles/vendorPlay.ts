// 2026-12-09 (owner: "vendors vend expensive and change their position sometimes", their titles too): a vendor plays
// its shop as a player does. Its prices are its list's times its own markup (the same vendor always about as greedy),
// a little more or less each run, typed the way players type prices (1,200,000 or 1,199,999). It opens first with its
// own title and now and then picks another of its titles; now and then a new run opens on another free shop spot, and
// a vendor that moved stays there until it moves again. The odds and the markup range come from the settings
// (`items.vendorPlay`); without them a vendor sells at its list's prices, under its own title, on its own spot.
import type { Vec3 } from '@flyffweb/protocol';

/** How the vendors play their shops (`items.vendorPlay`). */
export interface VendorPlay {
  /** Each vendor's markup over its list's prices: its own, somewhere from the first to the second (1: the list's). */
  markup: readonly [number, number];
  /** At each opening after the first, the odds (0-1) it changes its title. */
  retitle: number;
  /** At each run after its first, the odds (0-1) it opens on another free shop spot. */
  move: number;
}

/** The highest price a shop item gets (the game's price is a 32-bit whole number). */
export const MAX_SHOP_PRICE = 2_000_000_000;

/** A run's prices are its markup times this much less to this much more (one factor for the run). */
const RUN_SPREAD = 0.08;

/** A whole number from the bot's key, the same every time (FNV-1a). */
function keyHash(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The vendor's own markup over its list: the same for the bot every time, somewhere in `range`. */
export function vendorGreed(key: string, range: readonly [number, number]): number {
  const t = (keyHash(key) % 10_007) / 10_006;
  return range[0] + t * (range[1] - range[0]);
}

/** Whether the vendor types its prices one penya under a round number (1,199,999), always the same way. */
export function pricesInNines(key: string): boolean {
  return (keyHash(`${key}:nines`) & 1) === 1;
}

/**
 * A price as a player types one: its two leading figures (1,234,567 is 1,200,000; under 100 as it is), or with
 * `nines` one penya under that (from 1,000 up). At least 1, at most `MAX_SHOP_PRICE`.
 */
export function playerPrice(raw: number, nines: boolean): number {
  if (!(raw >= 1)) return 1;
  const digits = Math.floor(Math.log10(raw)) + 1;
  const unit = digits <= 2 ? 1 : 10 ** (digits - 2);
  let price = Math.round(raw / unit) * unit;
  if (nines && price >= 1000) price -= 1;
  return Math.min(MAX_SHOP_PRICE, Math.max(1, price));
}

/** A run's prices: each of the list's times `markup`, the run's own bit more or less, typed as a player types them. */
export function runPrices(list: ReadonlyArray<{ itemId: number; price: number }>, markup: number, nines: boolean, random: () => number): Array<{ itemId: number; price: number }> {
  const factor = markup * (1 - RUN_SPREAD + 2 * RUN_SPREAD * random());
  return list.map(({ itemId, price }) => ({ itemId, price: playerPrice(price * factor, nines) }));
}

/**
 * The title for an opening: the first time (or when its title is no longer among `choices`) the first choice, its own;
 * later, with the odds `retitle`, another of `choices` than the one it had; else the one it had. None without choices.
 */
export function nextTitle(current: string | undefined, choices: readonly string[], retitle: number, random: () => number): string | undefined {
  if (choices.length === 0) return undefined;
  if (current === undefined || !choices.includes(current)) return choices[0];
  if (choices.length === 1 || !(random() < retitle)) return current;
  const others = choices.filter((c) => c !== current);
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))];
}

export interface ShopSpotChoice {
  /** Where it opened last (none before its first run). */
  current: Vec3 | undefined;
  /** Its own spot (the roster's). */
  own: Vec3;
  /** Its region's shop spots. */
  spots: readonly Vec3[];
  /** Its first run since the program started: it opens on its own spot. */
  first: boolean;
  /** The odds it moves to another free spot this run. */
  move: number;
  /** Whether it may open on a free spot when its own is taken (the vendor play settings are on). */
  free: boolean;
  random: () => number;
  /** The region's place book for this bot: a free one of the candidates, now its own; none when none is free. */
  take: (candidates: readonly Vec3[], random: () => number) => Vec3 | undefined;
}

/**
 * Where a vendor opens its next run, and whether it moved: now and then (`move`, never on its first run) a free spot
 * other than where it was; else where it was (its own spot the first time), held for it; that taken meanwhile (another
 * vendor moved there), a free one (with `free`); nothing free, where it was anyway (as before).
 */
export function nextShopSpot(o: ShopSpotChoice): { spot: Vec3; moved: boolean } {
  const want = o.first || o.current === undefined ? o.own : o.current;
  if (!o.first && o.move > 0 && o.random() < o.move) {
    const moved = o.take(o.spots.filter((s) => s !== want), o.random);
    if (moved !== undefined) return { spot: moved, moved: true };
  }
  const kept = o.take([want], () => 0);
  if (kept !== undefined) return { spot: kept, moved: false };
  if (o.free) {
    const other = o.take(o.spots, o.random);
    if (other !== undefined) return { spot: other, moved: true };
  }
  return { spot: want, moved: false };
}
