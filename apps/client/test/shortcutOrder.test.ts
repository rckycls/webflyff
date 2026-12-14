// Custom (owner 2026-12-14, "add option to show which icons only to show on top button shortcuts and change their order";
// then "add the other icons ... as options, only show max of 12"): the rules of the shown top shortcuts and their order.
import { describe, expect, it } from 'vitest';
import { MAX_SHORTCUTS, moveShortcut, shownShortcuts, toggleShortcut } from '../src/world/hud/shortcutOrder';

const ALL = Array.from({ length: 15 }, (_, i) => `s${i}`);
const INITIAL = ['s0', 's1', 's2'];

describe('shownShortcuts', () => {
  it('shows at most 12', () => {
    expect(MAX_SHORTCUTS).toBe(12);
    expect(shownShortcuts(ALL, INITIAL, ALL)).toEqual(ALL.slice(0, 12));
  });

  it('shows the first choice with none kept, and the kept one as kept, none of it too', () => {
    expect(shownShortcuts(ALL, INITIAL, null)).toEqual(INITIAL);
    expect(shownShortcuts(ALL, INITIAL, ['s9', 's0'])).toEqual(['s9', 's0']);
    expect(shownShortcuts(ALL, INITIAL, [])).toEqual([]);
  });

  it('drops a kept name it does not know and a second of one', () => {
    expect(shownShortcuts(ALL, INITIAL, ['gone', 's4', 's4'])).toEqual(['s4']);
  });
});

describe('moveShortcut', () => {
  it('swaps one with the one before or after it', () => {
    expect(moveShortcut(INITIAL, 's1', -1)).toEqual(['s1', 's0', 's2']);
    expect(moveShortcut(INITIAL, 's1', 1)).toEqual(['s0', 's2', 's1']);
  });

  it('leaves the order at either end, or for one not shown', () => {
    expect(moveShortcut(INITIAL, 's0', -1)).toEqual(INITIAL);
    expect(moveShortcut(INITIAL, 's2', 1)).toEqual(INITIAL);
    expect(moveShortcut(INITIAL, 's9', 1)).toEqual(INITIAL);
  });
});

describe('toggleShortcut', () => {
  it('takes a shown one out, and puts another at the end, in a new list', () => {
    expect(toggleShortcut(INITIAL, 's1')).toEqual(['s0', 's2']);
    expect(toggleShortcut(INITIAL, 's7')).toEqual(['s0', 's1', 's2', 's7']);
    expect(INITIAL).toEqual(['s0', 's1', 's2']);
  });

  it('adds none to 12', () => {
    const full = ALL.slice(0, 12);
    expect(toggleShortcut(full, 's13')).toEqual(full);
    expect(toggleShortcut(full, 's0')).toEqual(full.slice(1));
  });
});
