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

  it('have an icon each, drawn from their own model; the cloaks and dolls run 10% faster, the six after them 15%', () => {
    expect(new Set(CF_CAPES.map((c) => c.icon)).size).toBe(36);
    const props = withCfCapes(new Map<number, WebItemProp>());
    expect(props.get(20400)).toMatchObject({ icon: 'ui/item/itm_cfcape01.png', destParams: [10003, 11, -1], adjParams: [10, 10, -1] });
    expect([20417, 20418, 20423].map((id) => props.get(id)!.adjParams[1])).toEqual([10, 15, 15]);
    expect(props.get(20424)).toMatchObject({ destParams: [10003, -1, -1], adjParams: [10, -1, -1] });
  });

  it('keep a catalog row already there (the server data wins over the built-in one), but for its icon', () => {
    const own = { id: 20400, name: 'from the server data', icon: 'ui/item/cf_itm_cloakarena01.png' } as WebItemProp;
    expect(withCfCapes(new Map([[20400, own]])).get(20400)).toEqual({ ...own, icon: 'ui/item/itm_cfcape01.png' });
  });
});
