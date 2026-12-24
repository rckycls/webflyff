// custom (owner 2026-12-25): the Scrolls of Pet Revival for D and C Class pets (pets/revivalScrolls.ts).

import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { upgradeKindOf, upgradeSend } from '../src/world/items/upgradeItems';
import { REVIVAL_C, REVIVAL_D, withRevivalScrolls } from '../src/world/pets/revivalScrolls';

const B: WebItemProp = {
  id: 26524, name: 'Scroll of Pet Revival (B Class)', description: 'Revives a dead B Class Pet.', cost: 20000000, packMax: 9999,
  kind1: 5, kind2: 19, kind3: 50, icon: 'ui/item/item_syssysquepetresurrection02_b.png', exeTarget: 21, permanence: 1,
} as WebItemProp;

describe('the D and C Class Scrolls of Pet Revival', () => {
  it('are items 20783 (D) and 20784 (C), as Resource/defineItem.h', () => {
    expect([REVIVAL_D, REVIVAL_C]).toEqual([20783, 20784]);
  });

  it('are the B scroll\'s row with their own name, text, price and icon', () => {
    const props = withRevivalScrolls(new Map([[26524, B]]));
    expect(props.get(REVIVAL_D)).toEqual({
      ...B, id: 20783, name: 'Scroll of Pet Revival (D Class)', description: 'Revives a dead D Class pet.',
      cost: 100000000, icon: 'ui/ownitem/revival_d.png',
    });
    expect(props.get(REVIVAL_C)).toEqual({
      ...B, id: 20784, name: 'Scroll of Pet Revival (C Class)', description: 'Revives a dead C Class pet.',
      cost: 100000000, icon: 'ui/ownitem/revival_c.png',
    });
    expect(props.get(26524)).toBe(B);
  });

  it('are added to a catalog without the B scroll too, and stack and trade as it does', () => {
    const props = withRevivalScrolls(new Map());
    expect(props.size).toBe(2);
    for (const id of [REVIVAL_D, REVIVAL_C]) {
      const prop = props.get(id)!;
      expect([prop.packMax, prop.kind3, prop.exeTarget, prop.permanence]).toEqual([9999, 50, 21, 1]);
    }
  });

  it('keep the row the data sync made from Resource, with their own icon', () => {
    const synced = { ...B, id: 20783, name: 'From Resource', cost: 5, icon: 'ui/item/item_syssysquepetresurrection02_b.png' };
    const props = withRevivalScrolls(new Map([[20783, synced]]));
    expect(props.get(20783)).toEqual({ ...synced, icon: 'ui/ownitem/revival_d.png' });
  });

  it('are aimed at an item in the bag, the scroll first in the packet, as the B scroll', () => {
    const props = withRevivalScrolls(new Map([[26524, B]]));
    for (const id of [REVIVAL_D, REVIVAL_C]) expect(upgradeKindOf(props.get(id)!)).toBe('target');
    expect(upgradeSend('target', 7, 9)).toEqual({ packet: 'doUseItemTarget', first: 7, second: 9 });
  });

  it('have pictures the client has', () => {
    for (const letter of ['d', 'c']) expect(OWN_ICONS.get(`ui/ownitem/revival_${letter}.png`)).toMatch(/items\/revival_[dc]\.png$/);
  });
});
