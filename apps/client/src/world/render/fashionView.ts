// custom (owner 2026-12-17, "Add check/uncheck on fashion to toggle display"; "Should be per part at the top right corner of
// each box"): which fashion parts (the hat, cloth, glove and boots slots of the bag) this client draws, one choice for
// each. A part switched off is as empty on every player, so the armour under it shows. It is a choice of this browser only:
// nothing is sent, and the worn items are as they were. The choices are kept in the page's storage; where that is blocked
// they last until the page closes.

const KEY = 'flyffweb.fashionHidden';

function pageStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function stored(): Set<number> {
  try {
    const value: unknown = JSON.parse(pageStorage()?.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((part): part is number => Number.isInteger(part)) : []);
  } catch { return new Set(); }
}

const hidden = stored();

/** True (the first visit's choice) while the fashion part `part` (a `Parts` slot) is drawn. */
export function fashionShown(part: number): boolean {
  return !hidden.has(part);
}

/** Takes the choice for `part` and keeps it for the next visit. */
export function setFashionShown(part: number, on: boolean): void {
  if (on) hidden.delete(part); else hidden.add(part);
  try { pageStorage()?.setItem(KEY, JSON.stringify([...hidden].sort((a, b) => a - b))); } catch { /* blocked storage: kept for this page only */ }
}
