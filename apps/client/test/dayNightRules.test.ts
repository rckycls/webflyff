// custom (owner 2026-12-30): which worlds have a day and night, and when (world/dayNight/dayNightRules.ts).
import { describe, expect, it } from 'vitest';
import { DAY_NIGHT_WORLDS, dayNightTime, minuteOf } from '../src/world/dayNight/dayNightRules';

const NIGHT = Date.parse('2027-01-01T13:00:00Z'); // 21:00 in Manila

describe('dayNightTime', () => {
  it('a time for Madrigal and Azria with the option on', () => {
    expect([...DAY_NIGHT_WORLDS]).toEqual([1, 2]);
    expect(dayNightTime(true, 1, NIGHT)).toEqual({ hour: 21, minute: 0 });
    expect(dayNightTime(true, 2, NIGHT)).toEqual({ hour: 21, minute: 0 });
  });

  it('null with the option off, and for every world off the list', () => {
    expect(dayNightTime(false, 1, NIGHT)).toBeNull();
    expect(dayNightTime(false, 2, NIGHT)).toBeNull();
    for (const world of [3, 120, 124, 125, 202, 207, 208, 211, 213, 214, 245, 246, 247, 248, 249, 250, 251, 252, 209, 0, -1, NaN]) {
      expect(dayNightTime(true, world, NIGHT), `world ${world}`).toBeNull();
    }
  });

  it('a clock that is not a number is noon, so the world looks as it always did', () => {
    expect(dayNightTime(true, 1, NaN)).toEqual({ hour: 12, minute: 0 });
  });
});

describe('minuteOf', () => {
  it('follows the wall clock, so a tab asleep for hours is seen as changed', () => {
    expect(minuteOf(NIGHT)).toBe(minuteOf(NIGHT + 59_999));
    expect(minuteOf(NIGHT + 60_000)).toBe(minuteOf(NIGHT) + 1);
    expect(minuteOf(NIGHT + 5 * 3_600_000)).not.toBe(minuteOf(NIGHT));
  });
});
