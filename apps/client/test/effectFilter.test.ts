// 2026-11-28 (graphics-presets): the Video page's Effects (fx/effectFilter.ts).

import { describe, expect, it } from 'vitest';
import { EFFECT_NEAR_M, effectShown } from '../src/world/fx/effectFilter';

const SELF = 1, PET = 2, PARTY = 3, OTHER = 50, MONSTER = 60, MONSTER2 = 61;
const own = { ids: new Set([SELF, PET, PARTY]), at: [100, 0, 100] as [number, number, number] };
/** A place `m` metres east of the own character. */
const east = (m: number): [number, number, number] => [100 + m, 0, 100];

describe('Effects: which combat effects are drawn', () => {
  it('High draws every effect', () => {
    expect(effectShown(0, { by: OTHER, on: MONSTER }, east(500), own)).toBe(true);
  });

  it('Middle draws others\' effects within 25 m of the own character, not past it', () => {
    expect(EFFECT_NEAR_M).toBe(25);
    expect(effectShown(1, { by: OTHER, on: MONSTER }, east(24.9), own)).toBe(true);
    expect(effectShown(1, { by: OTHER, on: MONSTER }, east(25.1), own)).toBe(false);
    // the height counts as Neuz's distances do not: only the ground plane
    expect(effectShown(1, { by: OTHER, on: MONSTER }, [110, 40, 100], own)).toBe(true);
  });

  it('Middle and Low draw an effect from or onto the own character, pet or party wherever it is', () => {
    for (const level of [1, 2] as const) {
      expect(effectShown(level, { by: SELF, on: MONSTER }, east(80), own)).toBe(true);
      expect(effectShown(level, { by: MONSTER, on: SELF }, east(80), own)).toBe(true);
      expect(effectShown(level, { by: PARTY, on: MONSTER }, east(80), own)).toBe(true);
      expect(effectShown(level, { by: MONSTER, on: PARTY }, east(80), own)).toBe(true);
    }
  });

  it('Low draws a far monster\'s effect onto the own pet', () => {
    expect(effectShown(2, { by: MONSTER, on: PET }, east(60), own)).toBe(true);
  });

  it('Low does not draw another player\'s effect onto a monster next to you', () => {
    expect(effectShown(2, { by: OTHER, on: MONSTER2 }, east(1), own)).toBe(false);
  });

  it('a request with no source and no target (world, Awaken, teleport) is always drawn', () => {
    for (const level of [0, 1, 2] as const) expect(effectShown(level, { by: null, on: null }, east(300), own)).toBe(true);
  });
});
