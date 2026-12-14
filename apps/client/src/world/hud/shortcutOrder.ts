// Custom (owner 2026-12-14, "Add option to show which icons only to show on top button shortcuts and change their order";
// then "add the other icons like awaken, party finder etc as options, only show max of 12 icons to show"): the rules of
// the shown top shortcuts (mobileTools.ts, the Option window's Top Icons page). The game options keep the shown ones, in
// their order, by their window's name; none kept, the first choice (`DEFAULT_SHORTCUTS`).

/** The most shortcuts shown: two rows of six. */
export const MAX_SHORTCUTS = 12;

/** The shown ones: the kept names `all` has, once each, at most 12; none kept (null), `initial`. */
export function shownShortcuts<T extends string>(all: readonly T[], initial: readonly T[], kept: readonly string[] | null): T[] {
  if (kept === null) return [...initial];
  return [...new Set(kept)].filter((id): id is T => (all as readonly string[]).includes(id)).slice(0, MAX_SHORTCUTS);
}

/** `shown` with `id` one place earlier (`by` -1) or later (1); as it was at either end. */
export function moveShortcut<T extends string>(shown: readonly T[], id: string, by: -1 | 1): T[] {
  const order = [...shown];
  const from = (order as string[]).indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return order;
  [order[from], order[to]] = [order[to]!, order[from]!];
  return order;
}

/** `shown` with `id` taken out, or put last if there is room for it (a new list). */
export function toggleShortcut<T extends string>(shown: readonly T[], id: T): T[] {
  if (shown.includes(id)) return shown.filter((other) => other !== id);
  return shown.length < MAX_SHORTCUTS ? [...shown, id] : [...shown];
}
