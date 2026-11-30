// Custom (owner 2026-11-30, "Add Controls option to use F1-F9 by default or 1-9 controls"): which keys use the task bar's
// slots, chosen in the Option window's Controls page (options/gameOptions.ts `slotKeys`).
//
//   'f'       F1-F9 use the slots of the bar shown, 1-8 switch the bar: Neuz's keys (`CWndTaskBar::Process`,
//             WndTaskBar.cpp:2395-2427; `CWndMgr::Process`, WndManager.cpp:3541-3582), the default.
//   'digits'  1-9 (the number row) use the slots, and F1-F8 switch the bar in their place: the two sets of keys swap, so no
//             key loses its use. F9, which then has none, is still kept from the browser, as F1-F9 always are (F5 would
//             reload the page).
//
// The number pad's digits are none of these, in either set (Neuz reads '1'-'8', the number row's virtual keys).

/** The task bar's keys: Neuz's F1-F9 (the default) or the number row's 1-9. */
export type SlotKeys = 'f' | 'digits';

export const DEFAULT_SLOT_KEYS: SlotKeys = 'f';

/** What a key does on the task bar: use a slot of the bar shown (0-8), show a bar (0-7), or nothing (but kept). */
export type SlotKeyUse = { use: 'slot'; index: number } | { use: 'bar'; index: number } | { use: 'none' };

const F_KEY = /^F([1-9])$/;
const DIGIT = /^Digit([1-9])$/;

/** Whether `code` (`KeyboardEvent.code`) is F1-F9, which the bar always keeps from the browser. */
export function isBarFKey(code: string): boolean {
  return F_KEY.test(code);
}

/**
 * What the key `code` (`KeyboardEvent.code`) does on the task bar with `keys`, or null when it is none of the bar's
 * (letters, the number pad, 9 with F1-F9, ...).
 */
export function slotKeyUse(code: string, keys: SlotKeys): SlotKeyUse | null {
  const f = F_KEY.exec(code);
  const digit = DIGIT.exec(code);
  const slotKey = keys === 'digits' ? digit : f;
  const barKey = keys === 'digits' ? f : digit;
  if (slotKey !== null) return { use: 'slot', index: Number(slotKey[1]) - 1 };
  if (barKey !== null) {
    const index = Number(barKey[1]) - 1;
    // the eight bars (MAX_SLOT_ITEM_COUNT): 9 shows none; F9 has no use then, yet stays the bar's
    if (index < 8) return { use: 'bar', index };
    return keys === 'digits' ? { use: 'none' } : null;
  }
  return null;
}

/** The key that uses slot `slot` (0-8) with `keys`: "F1"... or "1"... (the slot's label and its `aria-keyshortcuts`). */
export function slotKeyName(slot: number, keys: SlotKeys): string {
  return keys === 'digits' ? String(slot + 1) : `F${slot + 1}`;
}

/** A kept value as `SlotKeys`, or undefined when it is none. */
export function slotKeysOf(value: unknown): SlotKeys | undefined {
  return value === 'f' || value === 'digits' ? value : undefined;
}
