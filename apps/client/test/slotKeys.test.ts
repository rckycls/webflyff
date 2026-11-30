// Custom (owner 2026-11-30): the task bar's keys, F1-F9 (the default) or 1-9 (hud/slotKeys.ts).

import { describe, expect, it } from 'vitest';
import { DEFAULT_SLOT_KEYS, isBarFKey, slotKeyName, slotKeyUse, slotKeysOf } from '../src/world/hud/slotKeys';

const slot = (index: number) => ({ use: 'slot', index });
const bar = (index: number) => ({ use: 'bar', index });

describe('the task bar\'s keys (slotKeys.ts)', () => {
  it('default to F1-F9, as Neuz has them', () => {
    expect(DEFAULT_SLOT_KEYS).toBe('f');
  });

  it('F1-F9: F1-F9 use slots 0-8 of the bar shown, 1-8 show bars 0-7, 9 is none of the bar\'s', () => {
    for (let n = 1; n <= 9; n++) expect(slotKeyUse(`F${n}`, 'f')).toEqual(slot(n - 1));
    for (let n = 1; n <= 8; n++) expect(slotKeyUse(`Digit${n}`, 'f')).toEqual(bar(n - 1));
    expect(slotKeyUse('Digit9', 'f')).toBeNull();
  });

  it('1-9: the two swap: 1-9 use slots 0-8, F1-F8 show bars 0-7, F9 has no use (but stays the bar\'s)', () => {
    for (let n = 1; n <= 9; n++) expect(slotKeyUse(`Digit${n}`, 'digits')).toEqual(slot(n - 1));
    for (let n = 1; n <= 8; n++) expect(slotKeyUse(`F${n}`, 'digits')).toEqual(bar(n - 1));
    expect(slotKeyUse('F9', 'digits')).toEqual({ use: 'none' });
  });

  it('every other key is none of the bar\'s, in either set: 0, the number pad, F10-F12, letters', () => {
    for (const keys of ['f', 'digits'] as const) {
      for (const code of ['Digit0', 'Numpad1', 'Numpad9', 'F10', 'F11', 'F12', 'KeyH', 'KeyC', 'Escape', 'Space', '', 'F0']) {
        expect(slotKeyUse(code, keys), `${code} with ${keys}`).toBeNull();
      }
    }
  });

  it('F1-F9 are always the ones kept from the browser (F5 would reload the page)', () => {
    for (let n = 1; n <= 9; n++) expect(isBarFKey(`F${n}`)).toBe(true);
    for (const code of ['F10', 'Digit1', 'Numpad5', 'KeyF']) expect(isBarFKey(code)).toBe(false);
  });

  it('names each slot\'s key, for its label and its aria-keyshortcuts', () => {
    expect(Array.from({ length: 9 }, (_, i) => slotKeyName(i, 'f'))).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9']);
    expect(Array.from({ length: 9 }, (_, i) => slotKeyName(i, 'digits'))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });

  it('reads back only the two kept values', () => {
    expect(slotKeysOf('f')).toBe('f');
    expect(slotKeysOf('digits')).toBe('digits');
    for (const value of ['F', '1-9', 1, true, null, undefined, {}]) expect(slotKeysOf(value)).toBeUndefined();
  });
});
