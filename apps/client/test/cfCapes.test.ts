// Custom (owner 2026-12-14): cFlyFF's parts as capes (world/items/cfCapes.ts).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { CF_CAPES, isCfCapeId, withCfCapeParts, withCfCapes } from '../src/world/items/cfCapes';
import { isWingCapeId } from '../src/world/items/wingCards';
import { isWingCape } from '../src/world/render/looks';

describe('cFlyFF capes', () => {
  it('are 36 items from 20400 to 20435, each with its own name', () => {
    expect(CF_CAPES.map((c) => c.item)).toEqual(Array.from({ length: 36 }, (_, i) => 20400 + i));
    expect(new Set(CF_CAPES.map((c) => c.name)).size).toBe(36);
    expect([isCfCapeId(20399), isCfCapeId(20400), isCfCapeId(20435), isCfCapeId(20436)]).toEqual([false, true, true, false]);
  });

  it('are ordinary cloaks to draw, one part per sex, and take wing cards', () => {
    const props = withCfCapes(new Map<number, WebItemProp>());
    const parts = withCfCapeParts(new Map<number, WebItemModel>());
    for (const cape of CF_CAPES) {
      expect(isWingCape(props.get(cape.item))).toBe(false); // no flying wings of its own
      expect(isWingCapeId(cape.item)).toBe(true); // but the wing cards go in
      expect(parts.get(cape.item)).toMatchObject({
        part: 8, male: `models/part_${cape.male}.glb`, female: `models/part_${cape.female}.glb`,
      });
    }
  });

  it('keep a catalog row already there (the server data wins over the built-in one)', () => {
    const own = { id: 20400, name: 'from the server data' } as WebItemProp;
    expect(withCfCapes(new Map([[20400, own]])).get(20400)).toBe(own);
  });
});
