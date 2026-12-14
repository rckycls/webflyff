// Custom (owner 2026-12-14): cFlyFF's butterfly wings are built round the floor (`src/models/floorPart.ts`).

import { NO_BONE } from '@flyffweb/formats';
import type { GmObject, O3dModel } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { LIFT, floorPart } from '../src/models/floorPart';
import { skeletonFor } from '../src/models/skeletonFor';

const object = (kind: 'skin' | 'normal'): GmObject =>
  ({ kind, parentType: -1, usedBones: [], positions: new Float32Array([0, 0, 0, 1, 0.5, 0.25]), skinJoints: null }) as unknown as GmObject;
const model = (kind: 'skin' | 'normal'): O3dModel =>
  ({ bbMin: [0, 0, 0], bbMax: [1, 0.5, 0.25], baseBones: null, lods: [[object(kind)]] }) as unknown as O3dModel;

describe('floorPart', () => {
  it('lifts a butterfly wing to the back, by its body', () => {
    for (const [sex, dy] of [['m', LIFT.m], ['f', LIFT.f]] as const) {
      const out = floorPart(`Part_cf_${sex}_ornaments001`, model('skin'));
      const positions = out.lods[0]![0]!.positions;
      expect(positions[1]).toBeCloseTo(dy, 5);
      expect(positions[5]).toBeCloseTo(0.25 + LIFT.back, 5);
      expect(out.bbMin[1]).toBeCloseTo(dy, 5);
    }
  });

  it('binds one with no skin to the chest bone, so it follows the body', () => {
    const out = floorPart('part_cf_m_ornaments010', model('normal'));
    const wing = out.lods[0]![0]!;
    expect(wing.kind).toBe('skin');
    expect([...wing.skinJoints!]).toEqual([4, NO_BONE, 4, NO_BONE]);
    expect([...wing.skinWeights!]).toEqual([1, 0, 1, 0]);
    expect(skeletonFor('part_cf_m_ornaments010', out, () => false)).toEqual({ kind: 'chr', chr: 'mvr_male' });
  });

  it('leaves every other model as it is', () => {
    for (const name of ['part_cf_m_beardolls001', 'part_mornaments001', 'item_cf_3074']) {
      const same = model('skin');
      expect(floorPart(name, same)).toBe(same);
    }
  });

  it('cFlyFF part names take the player skeletons', () => {
    expect(skeletonFor('Part_cf_f_wing_05', model('skin'), () => false)).toEqual({ kind: 'chr', chr: 'mvr_female' });
  });
});
