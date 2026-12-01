// custom (owner 2026-12-02, "Bulk shining oricalkum creation feature"): the rules of Create Shining Oricalkum's bulk row.
// V15 makes one Shining Oricalkum a START: ULTIMATE_MAKEITEM with ten bag object ids, five Sunstone pieces then five
// Moonstone pieces, an id named once a piece (`CUltimateWeapon::MakeItem`, _Common/UltimateWeapon.cpp:421-520: each id's
// count at most its stack's, five of each kind, room for the product). The bulk row (jewelMenuWindows.ts `MixJewelWindow`)
// sends that same request again after each answer, picking the ids from the bag each time; these are its sums.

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

/** Five ids of a kind, one a piece, the smallest stacks first (so part stacks go first and free their bag slots). */
function pick(stacks: readonly MixStack[], kinds: ReadonlySet<number>): number[] | null {
  const ids: number[] = [];
  const mine = stacks.filter((stack) => kinds.has(stack.itemId) && stack.free > 0)
    .sort((a, b) => a.free - b.free || a.objectId - b.objectId);
  for (const stack of mine) {
    for (let i = 0; i < stack.free && ids.length < MIX_EACH; i++) ids.push(stack.objectId);
    if (ids.length === MIX_EACH) return ids;
  }
  return null;
}

/** One make's ten ids (five Sunstone pieces, then five Moonstone pieces), or null when the stacks are short. */
export function mixPick(stacks: readonly MixStack[]): number[] | null {
  const sun = pick(stacks, SUNSTONES), moon = pick(stacks, MOONSTONES);
  return sun === null || moon === null ? null : [...sun, ...moon];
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
