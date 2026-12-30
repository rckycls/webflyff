// custom (owner 2026-12-30): the New Year's fireworks: when, and in which worlds (world/dayNight/newYear.ts).
import { describe, expect, it } from 'vitest';
import { bangGapMs, newYearFireworks, newYearSound } from '../src/world/dayNight/newYear';

/** Philippine time is UTC+8: 23:55 on December 31 is 15:55 UTC that day. */
const at = (utc: string): number => Date.parse(`${utc}Z`);

describe('newYearFireworks', () => {
  it('nothing before 11:55 PM on December 31, 2026 in the Philippines', () => {
    expect(newYearFireworks(1, at('2026-12-31T15:54:59.999'))).toBe(0);
    expect(newYearFireworks(1, at('2026-12-31T04:00:00'))).toBe(0); // noon that day
    expect(newYearFireworks(1, at('2026-12-30T15:58:00'))).toBe(0); // 11:58 PM the night before
  });

  it('on from 11:55 PM to 12:05 AM, in Madrigal and Azria', () => {
    for (const world of [1, 2]) {
      expect(newYearFireworks(world, at('2026-12-31T15:55:00')), `world ${world}`).toBeGreaterThan(0);
      expect(newYearFireworks(world, at('2026-12-31T15:59:59.999')), `world ${world}`).toBeGreaterThan(0);
      expect(newYearFireworks(world, at('2026-12-31T16:00:00')), `world ${world}`).toBeGreaterThan(0);
      expect(newYearFireworks(world, at('2026-12-31T16:04:59.999')), `world ${world}`).toBeGreaterThan(0);
    }
  });

  it('nothing from 12:05 AM on, and not on the next night', () => {
    expect(newYearFireworks(1, at('2026-12-31T16:05:00'))).toBe(0);
    expect(newYearFireworks(1, at('2027-01-01T15:58:00'))).toBe(0); // 11:58 PM on January 1
    expect(newYearFireworks(1, at('2027-01-31T15:58:00'))).toBe(0);
  });

  it('every shell in the two minutes from midnight, six in ten of them before and after', () => {
    expect(newYearFireworks(1, at('2026-12-31T15:55:00'))).toBe(0.6);
    expect(newYearFireworks(1, at('2026-12-31T15:59:59.999'))).toBe(0.6);
    expect(newYearFireworks(1, at('2026-12-31T16:00:00'))).toBe(1);
    expect(newYearFireworks(1, at('2026-12-31T16:01:59.999'))).toBe(1);
    expect(newYearFireworks(1, at('2026-12-31T16:02:00'))).toBe(0.6);
  });

  it('every New Year, not only this one', () => {
    expect(newYearFireworks(1, at('2027-12-31T15:58:00'))).toBe(0.6);
    expect(newYearFireworks(2, at('2030-12-31T16:00:30'))).toBe(1);
  });

  it('nothing in any other world, and nothing on a clock that is not a number', () => {
    for (const world of [3, 120, 202, 207, 245, 250, 251, 252, 0, -1, NaN]) {
      expect(newYearFireworks(world, at('2026-12-31T16:00:00')), `world ${world}`).toBe(0);
    }
    expect(newYearFireworks(1, NaN)).toBe(0);
    expect(newYearFireworks(1, Infinity)).toBe(0);
  });
});

// owner 2026-12-30: "add fireworks sound effects on 11:58 to 00:05"
describe('newYearSound', () => {
  it('quiet for the first three minutes of the fireworks', () => {
    expect(newYearSound(1, at('2026-12-31T15:54:59.999'))).toBe(false);
    expect(newYearSound(1, at('2026-12-31T15:55:00'))).toBe(false);
    expect(newYearSound(1, at('2026-12-31T15:57:59.999'))).toBe(false);
  });

  it('heard from 11:58 PM to 12:05 AM, in Madrigal and Azria', () => {
    for (const world of [1, 2]) {
      expect(newYearSound(world, at('2026-12-31T15:58:00')), `world ${world}`).toBe(true);
      expect(newYearSound(world, at('2026-12-31T16:00:00')), `world ${world}`).toBe(true);
      expect(newYearSound(world, at('2026-12-31T16:04:59.999')), `world ${world}`).toBe(true);
    }
    expect(newYearSound(1, at('2026-12-31T16:05:00'))).toBe(false);
  });

  it('every New Year; never without the fireworks', () => {
    expect(newYearSound(1, at('2027-12-31T15:59:00'))).toBe(true);
    expect(newYearSound(1, at('2027-01-01T15:59:00'))).toBe(false); // 11:59 PM on January 1
    for (const world of [3, 202, 250, 0, NaN]) expect(newYearSound(world, at('2026-12-31T16:00:00')), `world ${world}`).toBe(false);
    expect(newYearSound(1, NaN)).toBe(false);
  });
});

// owner 2026-12-30 ("sound is effect is bad"): the client's own booms, closer together
describe('bangGapMs', () => {
  it('a bang every third of a second to a second and a third', () => {
    expect(bangGapMs(0.6, 0)).toBe(350);
    expect(bangGapMs(0.6, 0.5)).toBe(825);
    expect(bangGapMs(0.6, 1)).toBe(1300);
  });

  it('closer together while every shell goes up: a fifth of a second to four fifths', () => {
    expect(bangGapMs(1, 0)).toBe(200);
    expect(bangGapMs(1, 0.5)).toBe(500);
    expect(bangGapMs(1, 1)).toBe(800);
  });
});
