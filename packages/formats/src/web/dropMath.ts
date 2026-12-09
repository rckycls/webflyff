// custom (owner 2026-11-24, the Item Directory): the World's drop rolls as exact probabilities (docs/2026-11-24-item-directory.md
// works examples by hand). Everything here copies the World build's own code:
//
//   xRandom( n )          Source/_Common/xUtil.h:14-23   `xRand() % n`, xRand a 32-bit LCG (g_next * 1103515245 + 12345,
//                                                        full period), so each of the 2^32 values comes once a period and
//                                                        the low values of `% n` come once more than the rest
//   CDropItemGenerator::GetAt   Project.cpp:169-205      `DWORD( xRandom( 3000000000 ) / fProbability ) < dwProbability`
//   CMover::DropItem            Mover.cpp:7715-8186      the Maxitem cap, the DropKind luck, RANK_SUPER's one-kind rule
//   CCommonCtrl::DropItem       CommonCtrl.cpp:677-740   a chest's four slots
//
// Every roll is taken as an independent uniform draw of the LCG's 32-bit output (the LCG's own short-range patterns are
// not modelled). A float rounding of the 3,000,000,000 roll (the C++ divides a float) moves a chance by less than 1e-7.

/** 2^32: how many values xRand gives a period. */
export const TWO_32 = 4_294_967_296;
/** The roll of every monster drop and chest slot. */
export const ROLL = 3_000_000_000;

/**
 * P( xRandom( n ) < t ): the share of the 2^32 values whose remainder by `n` is below `t` (t real; a whole number below t
 * is one up to ceil(t) - 1). `n` is at most 2^32.
 */
export function belowChance(n: number, t: number): number {
  if (!(n >= 1)) return 0;
  const k = Math.min(n, Math.max(0, Math.ceil(t)));
  const q = Math.floor(TWO_32 / n);
  const r = TWO_32 - q * n;
  return (q * k + Math.min(k, r)) / TWO_32;
}

/** P( xRandom( n ) == j ). */
export function pickChance(n: number, j: number): number {
  const q = Math.floor(TWO_32 / n);
  const r = TWO_32 - q * n;
  return (q + (j < r ? 1 : 0)) / TWO_32;
}

/** HighRateProfile::ItemChance: the item rate as a multiplier, never below 0.1. */
export const itemChanceFactor = (rate: number): number => (rate > 0.1 ? rate : 0.1);

/**
 * One DropItem roll (GetAt): `DWORD( xRandom( 3e9 ) / f ) < raw`, that is xRandom( 3e9 ) < raw * f. `raw` is the unsigned
 * DWORD the loader keeps (a written 3000000000 is atoi's 2147483647).
 */
export function dropRoll(raw: number, factor: number): number {
  return belowChance(ROLL, raw * factor);
}

/** A quest drop (`xRandom( 3000000000 ) <= dwProbability`): no rate. */
export const questDropChance = (raw: number): number => belowChance(ROLL, raw + 1);

/** One entry of a mover's drop list, in order: an item (counted unless its number is -1), or penya (a seed). */
export interface ListEntry {
  item: boolean;
  counted: boolean;
  /** The entry's own roll. */
  p: number;
  /**
   * The item's id. 2026-11-27 (server patch rates-x100): the World drops an item at most once a kill, so an entry whose
   * item already dropped in this pass is skipped and counts nothing towards the cap. Without an id the entry is its own.
   */
  id?: number;
}

/**
 * The chance each entry of a drop list drops in one pass of the loop, with the `Maxitem` cap (`m_dwMax`). On the ground
 * the loop stops once the counted drops reach the cap exactly (`nNumber == m_dwMax`, checked after every item drop); a
 * flying monster's items go to the bag and the loop stops at `nNumber >= m_dwMax` after each (so with no Maxitem, 0, its
 * first item ends it). Penya entries roll nothing and never stop it. An entry of an item already dropped (same `id`) is
 * skipped: it neither drops nor counts, so the entries of one item never drop together and their chances add up (see
 * below for how far that is exact).
 * `reach[i]` is the chance the loop is still going at entry i, `end` after the last entry, `zero` after the last entry
 * with nothing counted yet.
 */
/** The most repeated items one pass follows exactly at one time (2^n states per count): the shipped own lines need 5. */
const OPEN_BITS = 6;
/** A state's key: n * 2^MASK_BITS + the mask of the followed items that already dropped. */
const MASK_BITS = 10;

export function listChances(entries: readonly ListEntry[], maxItems: number, flying: boolean): {
  chances: number[];
  reach: number[];
  end: number;
  zero: number;
} {
  // An item on more than one line (own lines, or an own item again in the world-wide lines) holds a bit from its first
  // line to its last: a state knows whether it already dropped, and the bit is freed after the last line (the states
  // merge). Following every such item ran out of memory (a boss has some 15 of its items again in the world-wide
  // lines), so a pass follows first the items with a later line that counts toward the cap (they move the count), then
  // the shortest spans, OPEN_BITS at once, and takes an item left out as independent of the rest (its line rolls
  // p * (1 - the chance it already dropped)); that item's own chances then come from one more pass that follows it too.
  // Exact when the items left out count nothing after their first line, as the world-wide lines (-1): the shipped data.
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  entries.forEach((entry, k) => {
    if (!entry.item || entry.id === undefined) return;
    if (!first.has(entry.id)) first.set(entry.id, k);
    last.set(entry.id, k);
  });
  const length = (id: number, from: number): number => last.get(id)! - from;
  const counts = new Set<number>();
  entries.forEach((entry, k) => {
    if (entry.item && entry.id !== undefined && entry.counted && k > first.get(entry.id)!) counts.add(entry.id);
  });
  const spans = [...first].filter(([id, from]) => length(id, from) > 0)
    .sort(([a, from], [b, at]) => Number(counts.has(b)) - Number(counts.has(a)) || length(a, from) - length(b, at) || from - at);
  const open = new Array<number>(entries.length).fill(0);
  const followed = new Set<number>();
  for (const [id, from] of spans) {
    const to = last.get(id)!;
    let room = true;
    for (let k = from; k <= to && room; k++) room = open[k]! < OPEN_BITS;
    if (!room) continue;
    for (let k = from; k <= to; k++) open[k] = open[k]! + 1;
    followed.add(id);
  }
  const main = loopPass(entries, maxItems, flying, followed, last);
  for (const [id] of spans) {
    if (followed.has(id)) continue;
    const end = last.get(id)!;
    const own = loopPass(entries.slice(0, end + 1), maxItems, flying, new Set([...followed, id]), last);
    for (let k = 0; k <= end; k++) if (entries[k]!.item && entries[k]!.id === id) main.chances[k] = own.chances[k]!;
  }
  return main;
}

/** One pass of the drop loop over the states (count, followed items dropped) for listChances. */
function loopPass(
  entries: readonly ListEntry[], maxItems: number, flying: boolean, followed: ReadonlySet<number>,
  last: ReadonlyMap<number, number>,
): { chances: number[]; reach: number[]; end: number; zero: number } {
  const SHIFT = 2 ** MASK_BITS;
  const dropped = new Map<number, number>(); // the chance an item already dropped: its lines' chances so far
  const bits = new Map<number, number>();
  const free: number[] = [];
  let nextBit = 0;
  // the chance of being still in the loop with n counted drops so far and the followed items of the mask dropped
  let states = new Map<number, number>([[0, 1]]);
  const chances: number[] = [];
  const reach: number[] = [];
  const total = (): number => {
    let sum = 0;
    for (const mass of states.values()) sum += mass;
    return sum;
  };
  for (const [k, entry] of entries.entries()) {
    reach.push(total());
    if (!entry.item) {
      chances.push(0);
      continue;
    }
    let bit = 0;
    let p = entry.p;
    if (entry.id !== undefined && followed.has(entry.id)) {
      bit = bits.get(entry.id) ?? 0;
      if (bit === 0) {
        bit = free.pop() ?? 2 ** nextBit++;
        if (nextBit > MASK_BITS) throw new Error('listChances: too many items followed at once');
        bits.set(entry.id, bit);
      }
    } else if (entry.id !== undefined) {
      p *= 1 - Math.min(1, dropped.get(entry.id) ?? 0);
    }
    const next = new Map<number, number>();
    const add = (key: number, mass: number): void => {
      if (mass > 0) next.set(key, (next.get(key) ?? 0) + mass);
    };
    let rolling = 0;
    for (const [key, mass] of states) {
      const mask = key % SHIFT;
      if ((mask & bit) !== 0) {
        add(key, mass); // already dropped this kill: skipped
        continue;
      }
      rolling += mass;
      add(key, mass * (1 - p));
      const n = (key - mask) / SHIFT;
      const after = entry.counted ? n + 1 : n;
      const stops = flying ? after >= maxItems : after === maxItems;
      if (!stops) add(after * SHIFT + (mask | bit), mass * p);
    }
    const chance = p * rolling;
    chances.push(chance);
    if (entry.id !== undefined) dropped.set(entry.id, (dropped.get(entry.id) ?? 0) + chance);
    states = next;
    if (bit !== 0 && last.get(entry.id!) === k) {
      // the item's last line: whether it dropped no longer matters
      const merged = new Map<number, number>();
      for (const [key, mass] of states) {
        const freed = key & ~bit;
        merged.set(freed, (merged.get(freed) ?? 0) + mass);
      }
      states = merged;
      bits.delete(entry.id!);
      free.push(bit);
    }
  }
  let zero = 0;
  for (const [key, mass] of states) if (key < SHIFT) zero += mass;
  return { chances, reach, end: total(), zero };
}

/** `(DWORD)( luck * ( (float)dwCorrectionValue / 100.0f ) )`, the C float steps (Mover.cpp:8085-8086). */
export function kindThreshold(luck: number, correction: number): number {
  return Math.trunc(Math.fround(Math.fround(luck) * Math.fround(Math.fround(correction) / 100)));
}

/**
 * The luck row an item's `dwItemLV` picks (`dwItemLV > 120 ? 119 : dwItemLV - 1`, DWORD), or null for an item level of 0,
 * whose row is outside the table (the C++ reads memory before it).
 */
export function luckRowOf(itemLevel: number): number | null {
  const level = itemLevel >>> 0;
  if (level > 120) return 119;
  if (level === 0) return null;
  return level - 1;
}

/**
 * The chance a DropKind entry that picked this item drops it: the ability option `a = xRandom( 11 )`, then from k = a down
 * to 0 one roll each, `DWORD( xRandom( 3e9 ) / rate ) < threshold[k]`, the first success dropping it at +k. `row` is the
 * item's expDropLuck row (11 numbers).
 */
export function kindItemChance(row: readonly number[], correction: number, factor: number): number {
  let chance = 0;
  for (let a = 0; a <= 10; a++) {
    let miss = 1;
    for (let k = a; k >= 0; k--) miss *= 1 - belowChance(ROLL, kindThreshold(row[k] ?? 0, correction) * factor);
    chance += pickChance(11, a) * (1 - miss);
  }
  return chance;
}

/** A chest (CCommonCtrl::DropItem): its four slots' items and chances, and the item-count range. */
export interface ChestDrops {
  minItems: number;
  maxItems: number;
  items: readonly number[];
  chances: readonly number[];
}

/**
 * The chance a chest gives each slot's item when opened: the count `xRandom( max - min ) + min + 1`; then slot by slot,
 * `per >= xRandom( 3e9 )` while some count is left, each drop taking one. A slot whose item is not an item (`valid` false)
 * ends the loop there (`return`). Null for a chest the World never opens this way (DropItem runs only when min > 0 and
 * max > min).
 */
export function chestChances(chest: ChestDrops, valid: (item: number) => boolean): Array<number> | null {
  const { minItems, maxItems } = chest;
  if (!(minItems > 0 && maxItems > minItems)) return null;
  const span = maxItems - minItems;
  // the remaining count's distribution
  let states = new Map<number, number>();
  for (let j = 0; j < span; j++) {
    const count = j + minItems + 1;
    states.set(count, (states.get(count) ?? 0) + pickChance(span, j));
  }
  const out: number[] = [];
  for (let i = 0; i < chest.items.length; i++) {
    if (!valid(chest.items[i]!)) {
      while (out.length < chest.items.length) out.push(0);
      break;
    }
    const p = belowChance(ROLL, chest.chances[i]! + 1);
    let chance = 0;
    const next = new Map<number, number>();
    for (const [left, mass] of states) {
      if (left > 0) {
        chance += mass * p;
        next.set(left - 1, (next.get(left - 1) ?? 0) + mass * p);
        next.set(left, (next.get(left) ?? 0) + mass * (1 - p));
      } else {
        next.set(left, (next.get(left) ?? 0) + mass);
      }
    }
    states = next;
    out.push(chance);
  }
  return out;
}

/**
 * A gift box's entry j (CGiftboxMan::Open): `xRandom( 1000000 )` below its running total and not below the one before,
 * the first such entry winning.
 */
export function giftboxChance(cumulative: readonly number[], j: number): number {
  const cap = (value: number): number => Math.min(1_000_000, value);
  const below = j === 0 ? 0 : cap(Math.max(...cumulative.slice(0, j)));
  const upTo = cap(cumulative[j]!);
  return upTo > below ? belowChance(1_000_000, upTo) - belowChance(1_000_000, below) : 0;
}

/**
 * An exchange's pay list (CExchange::GetPayItemList): `payNum` of the entries, weighted by their probability out of
 * 1,000,000 and drawn without putting back. The chance each entry is given, worked out over every order of draws; null
 * when the list is too long to work out (more than 16 entries) and only some of it is given.
 */
export function exchangePayChances(weights: readonly number[], payNum: number): Array<number> | null {
  const n = weights.length;
  if (payNum <= 0) return weights.map(() => 0);
  if (n > 16) return payNum >= n && weights.every((w) => w > 0) ? weights.map(() => 1) : null;
  payNum = Math.min(payNum, n);
  const out = new Array<number>(n).fill(0);
  // the chance of each set of entries drawn so far, the draws left
  let level = new Map<number, number>([[0, 1]]);
  for (let draw = 0; draw < payNum; draw++) {
    const next = new Map<number, number>();
    for (const [taken, mass] of level) {
      // nProb: what is left of 1,000,000 after the drawn entries' probabilities; the next xRandom( nProb ) walks the rest
      let left = 1_000_000;
      for (let i = 0; i < n; i++) if (taken & (1 << i)) left -= weights[i]!;
      if (left <= 0) {
        next.set(taken, (next.get(taken) ?? 0) + mass);
        continue;
      }
      let sum = 0;
      for (let i = 0; i < n; i++) {
        if (taken & (1 << i)) continue;
        const lower = sum;
        sum += weights[i]!;
        const p = belowChance(left, sum) - belowChance(left, lower);
        if (p <= 0) continue;
        out[i]! += mass * p;
        const key = taken | (1 << i);
        next.set(key, (next.get(key) ?? 0) + mass * p);
      }
    }
    level = next;
  }
  return out;
}

/** A chance rounded to 6 significant figures, for the catalog. */
export function round6(p: number): number {
  return p === 0 ? 0 : Number(p.toPrecision(6));
}
