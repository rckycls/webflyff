// custom (owner 2026-12-02, "Bulk shining oricalkum creation feature"): the rules of Create Shining Oricalkum's bulk row.
// V15 makes one Shining Oricalkum a START: ULTIMATE_MAKEITEM with ten bag object ids, five Sunstone pieces then five
// Moonstone pieces, an id named once a piece (`CUltimateWeapon::MakeItem`, _Common/UltimateWeapon.cpp:421-520: each id's
// count at most its stack's, five of each kind, room for the product). The bulk row (jewelMenuWindows.ts `MixJewelWindow`)
// sends that same request once a make; these are its sums. (Owner 2026-12-14, "Make this instant create": the requests
// no longer wait for each other's answers; their ids are worked out ahead, `mixPlan`, and sent at once, `MixPace`.) (Owner,
// later on 2026-12-02: no Make button, START makes the count box's number, its empty slots filled from the bag; Shift
// fills a whole row: `mixFill`.)

/** Sunstone (II_GEN_MAT_ORICHALCUM01) and its event one, Moonstone and its event one: what MakeItem takes. */
export const SUNSTONES: ReadonlySet<number> = new Set([2035, 2082]);
export const MOONSTONES: ReadonlySet<number> = new Set([2036, 2083]);
/** The pieces of each kind one make takes (MakeItem's `nItemCount != 5`). */
export const MIX_EACH = 5;
/** The count box's longest number (four digits). */
export const MIX_COUNT_MAX = 9999;

/** A bag stack the run may take from: its pieces not held by another window. */
export interface MixStack {
  objectId: number;
  itemId: number;
  free: number;
}

const piecesOf = (stacks: readonly MixStack[], kinds: ReadonlySet<number>): number =>
  stacks.reduce((sum, stack) => sum + (kinds.has(stack.itemId) ? Math.max(0, stack.free) : 0), 0);

/** Max: how many makes the stacks allow, the fewer of the Sunstones' and the Moonstones' fives. */
export function mixMax(stacks: readonly MixStack[]): number {
  return Math.min(MIX_COUNT_MAX, Math.floor(piecesOf(stacks, SUNSTONES) / MIX_EACH), Math.floor(piecesOf(stacks, MOONSTONES) / MIX_EACH));
}

/**
 * Up to `count` ids of a kind, one a piece: the stack `first` first (custom 2026-12-02: the stone put in with Shift), then
 * the smallest stacks (so part stacks go first and free their bag slots).
 */
function pick(stacks: readonly MixStack[], kinds: ReadonlySet<number>, count: number, first?: number): number[] {
  const ids: number[] = [];
  const mine = stacks.filter((stack) => kinds.has(stack.itemId) && stack.free > 0)
    .sort((a, b) => Number(b.objectId === first) - Number(a.objectId === first) || a.free - b.free || a.objectId - b.objectId);
  for (const stack of mine) {
    for (let i = 0; i < stack.free && ids.length < count; i++) ids.push(stack.objectId);
  }
  return ids;
}

/** One make's ten ids (five Sunstone pieces, then five Moonstone pieces), or null when the stacks are short. */
export function mixPick(stacks: readonly MixStack[]): number[] | null {
  const ids = mixFill(Array<number | null>(MIX_EACH * 2).fill(null), stacks);
  return ids.every((id) => id !== null) ? ids as number[] : null;
}

/**
 * The requests of a run of `count` makes, worked out before any answer: `first` (the slots' ten ids), then each from what
 * the ones before leave of `stacks` (a stack's pieces in `first` still counted). The World takes exactly the named
 * pieces, a stack keeping its id until it is empty, so the bag need not be asked between. Short of `count` when the
 * stones run out.
 */
export function mixPlan(first: readonly number[], stacks: readonly MixStack[], count: number): number[][] {
  const left = stacks.map((stack) => ({ ...stack }));
  const byId = new Map(left.map((stack) => [stack.objectId, stack]));
  const plan: number[][] = [];
  for (let ids: number[] | null = [...first]; ids !== null && plan.length < count; ids = mixPick(left)) {
    plan.push(ids);
    for (const id of ids) {
      const stack = byId.get(id);
      if (stack !== undefined) stack.free--;
    }
  }
  return plan;
}

/**
 * How fast a run's requests go. The gateway closes a connection that sends more than its budget (400 at once, then 100 a
 * second, apps/gateway/src/limits.ts), and the game's other packets need room in it too.
 */
export const MIX_AT_ONCE = 200;
export const MIX_PER_SECOND = 50;

/** That budget, kept over the window's runs: `take` is true when one more request may go at `now` (ms). */
export class MixPace {
  private tokens = MIX_AT_ONCE;
  private at: number | null = null;

  take(now: number): boolean {
    if (this.at !== null) this.tokens = Math.min(MIX_AT_ONCE, this.tokens + (Math.max(0, now - this.at) * MIX_PER_SECOND) / 1000);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** The first slot of the Sunstones' row (0) and of the Moonstones' (5). */
export type MixRow = 0 | 5;

/**
 * custom (owner 2026-12-02, "Use shift to fill whole row"; START with empty slots): the ten slots with their empty ones
 * filled from `stacks` (their pieces in no slot yet), as far as they go: the Sunstones' row (slots 0-4) with Sunstones,
 * the Moonstones' (5-9) with Moonstones, `rows` only; `first` (the stack put in with Shift) first in its row.
 */
export function mixFill(
  slots: ReadonlyArray<number | null>, stacks: readonly MixStack[], rows: readonly MixRow[] = [0, 5], first?: number,
): Array<number | null> {
  const out = [...slots];
  for (const from of rows) {
    const empty = Array.from({ length: MIX_EACH }, (_, i) => from + i).filter((slot) => out[slot] === null);
    const ids = pick(stacks, from === 0 ? SUNSTONES : MOONSTONES, empty.length, first);
    ids.forEach((id, i) => { out[empty[i]!] = id; });
  }
  return out;
}

/** The count box's words as a number of makes: a whole number from 1 to `max`, or null. */
export function mixCount(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const count = Number(trimmed);
  return count >= 1 && count <= max ? count : null;
}

/** Why a run stopped before its count. */
export type MixStop = 'stopped' | 'bagFull' | 'refused' | 'noStones';

const STOP_WORDS: Readonly<Record<MixStop, string>> = {
  stopped: 'You stopped it.',
  bagFull: 'Your bag is full.',
  refused: 'The stones were refused.',
  noStones: 'Not enough stones left.',
};

/** The run's last line: "Made N <product>.", and why it stopped early. */
export function mixEndLine(made: number, product: string, stop: MixStop | null): string {
  const line = `Made ${made} ${product}.`;
  return stop === null ? line : `${line} ${STOP_WORDS[stop]}`;
}
