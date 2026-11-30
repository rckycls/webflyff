// 2026-11-30 (blinkpool): where Blinkpool blinks to: Neuz's rules for the point (CMD_SetUseSkill's WUI_TARGETCURSORPTZ,
// _Common/MoverMsg.cpp:251-334), the level's range (propSkillAdd.csv:1063-1082), and the phone's point ahead.

import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { HAttr, terrainGround } from '../src/world/sim/collision';
import { BLINKPOOL_RANGES, blinkAhead, blinkDestination, blinkRange } from '../src/world/skills/blinkpool';

const FROM: Vec3 = [100, 0, 100];
const plain = (): number => HAttr.NONE;

describe('blinkRange (dwSkillRange, propSkillAdd.csv:1063-1082)', () => {
  it('14 m at level 1 to 20 m at 20; level 0 is level 1, past 20 is 20', () => {
    expect(BLINKPOOL_RANGES).toHaveLength(20);
    expect([1, 3, 4, 8, 12, 15, 18, 20].map(blinkRange)).toEqual([14, 14, 15, 16, 17, 18, 19, 20]);
    expect(blinkRange(0)).toBe(14);
    expect(blinkRange(25)).toBe(20);
  });
});

describe('blinkDestination (MoverMsg.cpp:251-334)', () => {
  it('a point within the range is kept as it is', () => {
    expect(blinkDestination(FROM, [106, 2, 92], 14, plain)).toEqual([106, 2, 92]);
  });

  it('a point farther: the range along the way in 3D, at the point\'s own height', () => {
    expect(blinkDestination(FROM, [130, 0, 100], 14, plain)).toEqual([114, 0, 100]);
    // 30 up and 40 north (50 m): 0.6 up and 0.8 north a metre, so 11.2 m north, at the point's 30
    const up = blinkDestination(FROM, [100, 30, 60], 14, plain);
    expect(up[0]).toBe(100);
    expect(up[1]).toBe(30);
    expect(up[2]).toBeCloseTo(88.8, 4);
  });

  it('farther, on land that forbids walking: a metre nearer at a time until it does not, then a metre more', () => {
    const attr = (x: number): number => (x >= 110 ? HAttr.NOWALK : HAttr.NONE);
    // 114, 113 ... 110 forbid it, 109 does not; then 108
    expect(blinkDestination(FROM, [120, 0, 100], 14, attr)).toEqual([108, 0, 100]);
  });

  it('farther, no-fly land at the range: a metre nearer; there no-fly land too, the player stays', () => {
    const wide = (x: number): number => (x >= 105 ? HAttr.NOFLY : HAttr.NONE);
    expect(blinkDestination(FROM, [130, 0, 100], 14, wide)).toEqual(FROM);
    const narrow = (x: number): number => (x > 113.5 && x < 114.5 ? HAttr.NOFLY : HAttr.NONE);
    expect(blinkDestination(FROM, [130, 0, 100], 14, narrow)).toEqual([113, 0, 100]);
  });

  it('within the range, on land that forbids walking: a metre *behind* the player at a time, as Neuz', () => {
    const attr = (x: number): number => (x >= 108 ? HAttr.NOWALK : HAttr.NONE);
    expect(blinkDestination(FROM, [110, 0, 100], 14, attr)).toEqual([99, 0, 100]);
    // no-fly land is taken
    expect(blinkDestination(FROM, [110, 0, 100], 14, () => HAttr.NOFLY)).toEqual([110, 0, 100]);
  });

  it('within the range, forbidden all the way back past the range: the player stays', () => {
    expect(blinkDestination(FROM, [110, 0, 100], 14, () => HAttr.NOMOVE)).toEqual(FROM);
  });

  it('the point the player stands on: it stays (Neuz would loop for ever on forbidden land)', () => {
    expect(blinkDestination(FROM, [...FROM], 14, () => HAttr.NOWALK)).toEqual(FROM);
  });
});

describe('blinkAhead (the phone: the range ahead of the way the player faces)', () => {
  it('facing east (90) 14 m: 14 m east, on the land there, up a slope', () => {
    const ground = terrainGround((x) => Math.fround(x / 10));
    const to = blinkAhead([100, 10, 100], 90, 14, ground);
    expect(to[0]).toBeCloseTo(114, 4);
    expect(to[1]).toBeCloseTo(11.4, 4);
    expect(to[2]).toBeCloseTo(100, 4);
  });

  it('facing north (0) down a slope: the land there, below the feet', () => {
    const ground = terrainGround((_x, z) => Math.fround(z / 10));
    const to = blinkAhead([100, 10, 100], 0, 20, ground);
    expect(to[0]).toBeCloseTo(100, 4);
    expect(to[2]).toBeCloseTo(80, 4);
    expect(to[1]).toBeCloseTo(8, 4);
  });

  it('no land loaded there: the feet\'s height', () => {
    expect(blinkAhead([100, 7, 100], 180, 14, terrainGround(() => null))).toEqual([100, 7, 114]);
  });
});
