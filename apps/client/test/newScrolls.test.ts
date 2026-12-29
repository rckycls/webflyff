// custom (owner 2026-12-07): the Scroll of Triple Awakening and the Scroll of Greater Smelting in the game data
// (items/newScrolls.ts).
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  COMBINE_STONE, COMBINE_STONE_PROP, EX_PROTECT, EX_PROTECT_PROP, GREATER_SMELT, GREATER_SMELT_PROP, TRANSFER_AWAKEN, TRANSFER_AWAKEN_PROP, TRANSFER_PIERCE, TRANSFER_PIERCE_PROP, TRIPLE_AWAKEN,
  TRIPLE_AWAKEN_PROP, UNLINK, UNLINK_PROP, withNewScrolls,
} from '../src/world/items/newScrolls';
import { upgradeKindOf, upgradeRefusal } from '../src/world/items/upgradeItems';
import { useOf } from '../src/world/items/premiumItems';
import { windowOf } from '../src/world/items/itemWindows';
import { usableFromBag } from '../src/world/items/travelItems';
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

  it('custom (owner 2026-12-23): adds the EX Protection Scroll, a scroll with its own icon and no use of its own', () => {
    expect(withNewScrolls(new Map<number, WebItemProp>()).get(EX_PROTECT)).toMatchObject({
      id: 26971, name: 'EX Protection Scroll', packMax: 9999, kind1: 5, kind2: 19, kind3: 50, icon: 'ui/ownitem/itm_syssysscrexprot.png',
    });
    expect(upgradeKindOf(EX_PROTECT_PROP)).toBeNull();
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

// custom (owner 2026-12-21): the Transfer Stone (Piercing) and the Transfer Stone (Awakening, Same Kind)
describe('Combine Stone (owner 2026-12-29)', () => {
  it('is added, 20787, stacking to 9999, with its own icon and its words', () => {
    const props = withNewScrolls(new Map<number, WebItemProp>());
    expect(props.get(COMBINE_STONE)).toMatchObject({
      id: 20787, name: 'Combine Stone', packMax: 9999, icon: 'ui/ownitem/itm_syssysscrcombinebless.png',
    });
    expect(COMBINE_STONE_PROP.description).toBe(
      'Double-click to open the Combine window. Joins the blessings of two fashion pieces of the same kind (suit with suit, hat with hat) on the first piece. The second piece and one stone are used up.',
    );
    expect(COMBINE_STONE_PROP.icon).not.toBe(TRANSFER_PIERCE_PROP.icon);
    expect(COMBINE_STONE_PROP.icon).not.toBe(TRANSFER_AWAKEN_PROP.icon);
  });

  it('keeps a catalog row the converted data already has', () => {
    const own = { ...COMBINE_STONE_PROP, name: 'Own' };
    expect(withNewScrolls(new Map([[COMBINE_STONE, own]])).get(COMBINE_STONE)?.name).toBe('Own');
  });
});

describe('transfer scrolls', () => {
  it('are added, 20998 and 20999, stacking to 9999, each with its own icon and its words', () => {
    const props = withNewScrolls(new Map<number, WebItemProp>());
    expect(props.get(TRANSFER_PIERCE)).toMatchObject({
      id: 20998, name: 'Transfer Stone (Piercing)', packMax: 9999, icon: 'ui/ownitem/itm_syssysscrtransferpierce.png',
    });
    expect(props.get(TRANSFER_AWAKEN)).toMatchObject({
      id: 20999, name: 'Transfer Stone (Awakening, Same Kind)', packMax: 9999, icon: 'ui/ownitem/itm_syssysscrtransferawake.png',
    });
    expect(TRANSFER_PIERCE_PROP.description).toBe(
      'Double-click to open the Transfer Piercing window. Moves the piercing slots and cards of one item to another item of the same kind (weapon to weapon, suit to suit, wings to wings).',
    );
    expect(TRANSFER_AWAKEN_PROP.description).toBe(
      'Double-click to open the Transfer Awakening window. Moves the awakening of one item to another item of the same kind (sword to sword, axe to axe, helmet to helmet, suit to suit, shield to shield, and so on).',
    );
    expect(TRANSFER_PIERCE_PROP.icon).not.toBe(TRANSFER_AWAKEN_PROP.icon);
  });

  it('are not aimed at an item: a use opens their window, and they are not an upgrade material', () => {
    for (const prop of [TRANSFER_PIERCE_PROP, TRANSFER_AWAKEN_PROP]) {
      expect(upgradeKindOf(prop)).toBeNull();
      expect(windowOf(prop)).toBe('transfer');
      expect(useOf(prop)).toBe('window');
      expect(usableFromBag(prop)).toBe(true);
    }
  });

  it('keep a catalog row the converted data already has', () => {
    const own = { ...TRANSFER_PIERCE_PROP, name: 'Own' };
    expect(withNewScrolls(new Map([[TRANSFER_PIERCE, own]])).get(TRANSFER_PIERCE)?.name).toBe('Own');
  });
});
