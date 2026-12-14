// custom (owner 2026-12-02): the bulk Shining Oricalkum row's sums (items/mixBulk.ts).

import { describe, expect, it } from 'vitest';
import { mixCount, mixEndLine, mixFill, mixMax, mixPick, MIX_AT_ONCE, MixPace, mixPlan } from '../src/world/items/mixBulk';

const SUN = 2035, SUN_EVENT = 2082, MOON = 2036, MOON_EVENT = 2083;

describe('mixMax', () => {
  it('is the fewer of the Sunstones’ and the Moonstones’ fives, the event stones counted in', () => {
    expect(mixMax([])).toBe(0);
    expect(mixMax([{ objectId: 1, itemId: SUN, free: 12 }, { objectId: 2, itemId: MOON, free: 30 }])).toBe(2);
    expect(mixMax([
      { objectId: 1, itemId: SUN, free: 3 }, { objectId: 2, itemId: SUN_EVENT, free: 7 },
      { objectId: 3, itemId: MOON, free: 4 }, { objectId: 4, itemId: MOON_EVENT, free: 6 },
    ])).toBe(2);
    expect(mixMax([{ objectId: 1, itemId: SUN, free: 100 }, { objectId: 2, itemId: MOON, free: 4 }])).toBe(0);
  });

  it('leaves out other items and pieces held elsewhere', () => {
    expect(mixMax([{ objectId: 1, itemId: 2034, free: 50 }, { objectId: 2, itemId: SUN, free: 5 }, { objectId: 3, itemId: MOON, free: 5 }])).toBe(1);
    expect(mixMax([{ objectId: 2, itemId: SUN, free: -2 }, { objectId: 3, itemId: MOON, free: 5 }])).toBe(0);
  });

  it('stops at the count box’s four digits', () => {
    expect(mixMax([{ objectId: 1, itemId: SUN, free: 99_999 }, { objectId: 2, itemId: MOON, free: 99_999 }])).toBe(9999);
  });
});

describe('mixPick', () => {
  it('names one id a piece: five Sunstone pieces, then five Moonstone pieces', () => {
    expect(mixPick([{ objectId: 8, itemId: SUN, free: 6 }, { objectId: 9, itemId: MOON, free: 6 }])).toEqual([8, 8, 8, 8, 8, 9, 9, 9, 9, 9]);
  });

  it('takes the smallest stacks first, across stacks and the event stones', () => {
    expect(mixPick([
      { objectId: 3, itemId: SUN, free: 40 }, { objectId: 5, itemId: SUN_EVENT, free: 2 },
      { objectId: 4, itemId: MOON, free: 1 }, { objectId: 6, itemId: MOON, free: 1 }, { objectId: 7, itemId: MOON_EVENT, free: 9 },
    ])).toEqual([5, 5, 3, 3, 3, 4, 6, 7, 7, 7]);
  });

  it('is null when either kind is short of five', () => {
    expect(mixPick([{ objectId: 8, itemId: SUN, free: 4 }, { objectId: 9, itemId: MOON, free: 6 }])).toBeNull();
    expect(mixPick([{ objectId: 8, itemId: SUN, free: 5 }])).toBeNull();
    expect(mixPick([{ objectId: 8, itemId: SUN, free: 5 }, { objectId: 9, itemId: MOON, free: 0 }])).toBeNull();
  });
});

// custom (owner 2026-12-02): START's empty slots and Shift's whole row
describe('mixFill', () => {
  const empty = (): Array<number | null> => Array(10).fill(null);

  it('fills each row\'s empty slots with its kind, the smallest stacks first, keeping the filled ones', () => {
    const stacks = [{ objectId: 3, itemId: SUN, free: 40 }, { objectId: 5, itemId: SUN_EVENT, free: 2 }, { objectId: 9, itemId: MOON, free: 9 }];
    expect(mixFill(empty(), stacks)).toEqual([5, 5, 3, 3, 3, 9, 9, 9, 9, 9]);
    expect(mixFill([7, null, 7, null, null, 9, null, null, null, 6], stacks)).toEqual([7, 5, 7, 5, 3, 9, 9, 9, 9, 6]);
  });

  it('goes as far as the stacks go; one row only when asked', () => {
    const stacks = [{ objectId: 3, itemId: SUN, free: 2 }, { objectId: 9, itemId: MOON, free: 9 }];
    expect(mixFill(empty(), stacks)).toEqual([3, 3, null, null, null, 9, 9, 9, 9, 9]);
    expect(mixFill(empty(), stacks, [5])).toEqual([null, null, null, null, null, 9, 9, 9, 9, 9]);
  });

  it('puts the stack put in with Shift first in its row, then the others', () => {
    const stacks = [{ objectId: 3, itemId: SUN, free: 1 }, { objectId: 4, itemId: SUN, free: 3 }, { objectId: 5, itemId: SUN_EVENT, free: 9 }];
    expect(mixFill(empty(), stacks, [0], 5)).toEqual([5, 5, 5, 5, 5, null, null, null, null, null]);
    expect(mixFill(empty(), stacks, [0], 4)).toEqual([4, 4, 4, 3, 5, null, null, null, null, null]);
  });
});

describe('mixCount', () => {
  it('is a whole number from 1 to the max', () => {
    expect(mixCount('3', 5)).toBe(3);
    expect(mixCount(' 5 ', 5)).toBe(5);
    expect(mixCount('6', 5)).toBeNull();
    expect(mixCount('0', 5)).toBeNull();
    expect(mixCount('', 5)).toBeNull();
    expect(mixCount('2.5', 5)).toBeNull();
    expect(mixCount('-1', 5)).toBeNull();
    expect(mixCount('1', 0)).toBeNull();
  });
});

describe('mixEndLine', () => {
  it('says how many were made, and why the run stopped early', () => {
    expect(mixEndLine(10, 'Shining Oricalkum', null)).toBe('Made 10 Shining Oricalkum.');
    expect(mixEndLine(3, 'Shining Oricalkum', 'bagFull')).toBe('Made 3 Shining Oricalkum. Your bag is full.');
    expect(mixEndLine(0, 'Shining Oricalkum', 'refused')).toBe('Made 0 Shining Oricalkum. The stones were refused.');
    expect(mixEndLine(2, 'Shining Oricalkum', 'stopped')).toBe('Made 2 Shining Oricalkum. You stopped it.');
    expect(mixEndLine(4, 'Shining Oricalkum', 'noStones')).toBe('Made 4 Shining Oricalkum. Not enough stones left.');
  });
});

describe('mixPlan (custom 2026-12-14: a whole run\'s requests, ahead of their answers)', () => {
  const stacks = () => [{ objectId: 3, itemId: 2035, free: 11 }, { objectId: 4, itemId: 2082, free: 4 }, { objectId: 9, itemId: 2036, free: 15 }];

  it('takes the first from the slots, then from what each leaves, smallest stacks first', () => {
    expect(mixPlan([3, 3, 3, 3, 3, 9, 9, 9, 9, 9], stacks(), 3)).toEqual([
      [3, 3, 3, 3, 3, 9, 9, 9, 9, 9],
      [4, 4, 4, 4, 3, 9, 9, 9, 9, 9],
      [3, 3, 3, 3, 3, 9, 9, 9, 9, 9],
    ]);
  });

  it('goes as far as the stacks go, and leaves them as they were', () => {
    const own = stacks();
    expect(mixPlan([3, 3, 3, 3, 3, 9, 9, 9, 9, 9], own, 9)).toHaveLength(3);
    expect(own).toEqual(stacks());
  });
});

describe('MixPace (the gateway\'s packet budget, 400 at once and 100 a second, kept under)', () => {
  it('lets 200 go at once, then 50 a second, never saving up more than 200', () => {
    const pace = new MixPace();
    let n = 0;
    while (pace.take(1000)) n++;
    expect(n).toBe(MIX_AT_ONCE);
    expect(MIX_AT_ONCE).toBe(200);
    expect(pace.take(1010)).toBe(false);
    expect(pace.take(1020)).toBe(true);
    n = 0;
    while (pace.take(2020)) n++;
    expect(n).toBe(50);
    n = 0;
    while (pace.take(1_000_000)) n++;
    expect(n).toBe(200);
  });
});
