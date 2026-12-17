// custom (owner 2026-12-16, vendor-stall): the stall keeper items, which only the server's Resource holds.
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { STALL_KEEPERS, withStallKeepers } from '../src/world/items/stallKeepers';

describe('the stall keeper items', () => {
  it('are in the catalog with their names, one to a stack, each with its picture', () => {
    const items = withStallKeepers(new Map());
    expect(STALL_KEEPERS).toEqual([20790, 20791, 20792]);
    expect(STALL_KEEPERS.map((id) => items.get(id)!.name))
      .toEqual(['Stall Keeper: Mushpang', 'Stall Keeper: Aibatt', 'Stall Keeper: Pukepuke']);
    expect(STALL_KEEPERS.map((id) => items.get(id)!.icon))
      .toEqual(['ui/item/itm_gengemforfor.png', 'ui/item/itm_petaibatt1.png', 'ui/item/itm_gengemchupim.png']);
    for (const id of STALL_KEEPERS) expect(items.get(id)).toMatchObject({ id, packMax: 1, kind1: 3, kind2: 17 });
  });

  it('keep what a converted catalog already has', () => {
    const own = { id: 20791, name: 'Converted' } as WebItemProp;
    expect(withStallKeepers(new Map([[20791, own]])).get(20791)).toBe(own);
  });
});
