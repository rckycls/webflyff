// custom (owner 2026-12-07): the Scroll of Triple Awakening and the Scroll of Greater Smelting in the game data
// (items/newScrolls.ts).
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  GREATER_SMELT, GREATER_SMELT_PROP, TRIPLE_AWAKEN, TRIPLE_AWAKEN_PROP, withNewScrolls,
} from '../src/world/items/newScrolls';
import { upgradeKindOf } from '../src/world/items/upgradeItems';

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
