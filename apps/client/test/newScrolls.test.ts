// custom (owner 2026-12-07): the Scroll of Triple Awakening and the Scroll of Greater Smelting in the game data
// (items/newScrolls.ts).
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  GREATER_SMELT, GREATER_SMELT_PROP, TRIPLE_AWAKEN, TRIPLE_AWAKEN_PROP, UNLINK, UNLINK_PROP, withNewScrolls,
} from '../src/world/items/newScrolls';
import { upgradeKindOf, upgradeRefusal } from '../src/world/items/upgradeItems';
import type { InventoryItem } from '@flyffweb/protocol';

describe('withNewScrolls', () => {
  it('adds the Scroll of Triple Awakening as the Scroll of Awakening, aimed at an item, stacking to 9999', () => {
    const props = withNewScrolls(new Map<number, WebItemProp>());
    expect(props.get(TRIPLE_AWAKEN)).toMatchObject({
      id: 20288, name: 'Scroll of Triple Awakening', packMax: 9999, exeTarget: 21, kind1: 5, kind2: 19, kind3: 50,
      itemLevel: 190, cost: 20000000, icon: 'ui/ownitem/itm_syssysscrawake3.png',
    });
    // the bag aims it at an item as the Scroll of Awakening (exeTarget 21: DOUSEITEMTARGET)
    expect(upgradeKindOf(TRIPLE_AWAKEN_PROP)).toBe('target');
    expect(TRIPLE_AWAKEN_PROP.description).toBe(
      'Awakens an item with 3 lines every time. Use it like a Scroll of Awakening. An awakened item needs a Scroll of Reversion first.',
    );
  });

  it('adds the Scroll of Greater Smelting as the Scroll of Smelting without its buff, stacking to 9999', () => {
    const props = withNewScrolls(new Map<number, WebItemProp>());
    const greater = props.get(GREATER_SMELT);
    expect(greater).toMatchObject({
      id: 20289, name: 'Scroll of Greater Smelting', packMax: 9999, kind1: 5, kind2: 19, kind3: 50,
      icon: 'ui/ownitem/itm_syssysscrgreatersmelt.png',
    });
    expect(greater?.skillTime).toBeUndefined();
    expect(GREATER_SMELT_PROP.description).toMatch(/^\+20% upgrade success\. .* One is used per try\.$/);
  });

  it('keeps a converted row when the catalog has one', () => {
    const converted = { ...TRIPLE_AWAKEN_PROP, name: 'Converted' };
    const props = withNewScrolls(new Map([[TRIPLE_AWAKEN, converted]]));
    expect(props.get(TRIPLE_AWAKEN)?.name).toBe('Converted');
    expect(props.get(GREATER_SMELT)?.name).toBe('Scroll of Greater Smelting');
  });
});

// custom (owner 2026-12-17): the Scroll of Unlink (items/newScrolls.ts), frees worn, soul-linked gear
describe('Scroll of Unlink', () => {
  const equipGear = { id: 1, kind1: 1, kind2: 2, kind3: 5, flag: 0x04 } as unknown as WebItemProp;
  const plainGear = { id: 2, kind1: 1, kind2: 2, kind3: 5, flag: 0 } as unknown as WebItemProp;
  const bagItem = (flag: number): InventoryItem => ({ flag } as unknown as InventoryItem);

  it('is added as a scroll aimed at an item, stacking to 9999', () => {
    const props = withNewScrolls(new Map<number, WebItemProp>());
    expect(props.get(UNLINK)).toMatchObject({
      id: 20800, name: 'Scroll of Unlink', packMax: 9999, exeTarget: 21, kind1: 5, kind2: 19, kind3: 50, cost: 100000000,
      icon: 'ui/ownitem/itm_syssysscrunlink.png',
    });
    expect(upgradeKindOf(UNLINK_PROP)).toBe('target');
    expect(UNLINK_PROP.description).toBe(
      'Frees one piece of soul-linked gear you have worn, so it can be traded again. Use it, then click the item. Wearing the item again links it again.',
    );
  });

  it('accepts a soul-linked bind-on-equip item', () => {
    expect(upgradeRefusal(UNLINK_PROP, equipGear, bagItem(0x02))).toBeNull();
  });

  it('refuses an item that is not soul-linked, and one that is not bind-on-equip', () => {
    expect(upgradeRefusal(UNLINK_PROP, equipGear, bagItem(0))).toBe('TID_GAME_INVALID_TARGET_ITEM');
    expect(upgradeRefusal(UNLINK_PROP, plainGear, bagItem(0x02))).toBe('TID_GAME_INVALID_TARGET_ITEM');
  });
});
