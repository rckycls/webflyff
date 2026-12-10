import type { Vec3 } from '@flyffweb/protocol';
import { describe, expect, it } from 'vitest';
import { ROAM_MIN_M, roamPoint } from '../../src/hunt/roam';

/** A seeded random (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIELD = { center: [100, 5, 100] as Vec3, radius: 40 };
const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe('roamPoint (2026-12-09 part 2)', () => {
  it('stays inside the field, at its height', () => {
    const random = seeded(1);
    for (let i = 0; i < 200; i++) {
      const p = roamPoint(FIELD, [100, 5, 100], [], random);
      expect(flat(p, FIELD.center)).toBeLessThanOrEqual(0.85 * FIELD.radius + 1e-9);
      expect(p[1]).toBe(5);
    }
  });

  it('goes at least 10 m when the field allows', () => {
    const random = seeded(2);
    for (let i = 0; i < 100; i++) expect(flat(roamPoint(FIELD, [120, 5, 100], [], random), [120, 5, 100])).toBeGreaterThanOrEqual(ROAM_MIN_M);
  });

  it('goes away from the other bots', () => {
    let west = 0;
    for (let seed = 1; seed <= 10; seed++) if (roamPoint(FIELD, [100, 5, 100], [[130, 5, 100]], seeded(seed))[0] < 100) west++;
    expect(west).toBeGreaterThanOrEqual(9);
  });

  it('a field too small for 10 m still gives a point inside it', () => {
    const small = { center: [0, 0, 0] as Vec3, radius: 4 };
    const p = roamPoint(small, [0, 0, 0], [], seeded(3));
    expect(flat(p, small.center)).toBeLessThanOrEqual(0.85 * 4 + 1e-9);
  });
});
