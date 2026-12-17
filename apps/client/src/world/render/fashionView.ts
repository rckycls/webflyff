// custom (owner 2026-12-17, "Add check/uncheck on fashion to toggle display"): whether this client draws the fashion worn by
// other players and the own character (the hat, cloth, glove, boots and second cloak slots). Off, a player is dressed from
// its armour alone. It is a choice of this browser only: nothing is sent, and the worn items are as they were.
// The choice is kept in the page's storage; where that is blocked it lasts until the page closes.

const KEY = 'flyffweb.showFashion';

function pageStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function stored(): boolean {
  try { return pageStorage()?.getItem(KEY) !== '0'; } catch { return true; }
}

let shown = stored();

/** True (the first visit's choice) while fashion is drawn. */
export function fashionShown(): boolean {
  return shown;
}

/** Takes the choice and keeps it for the next visit. */
export function setFashionShown(on: boolean): void {
  shown = on;
  try { pageStorage()?.setItem(KEY, on ? '1' : '0'); } catch { /* blocked storage: kept for this page only */ }
}
