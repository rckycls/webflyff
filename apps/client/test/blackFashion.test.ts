import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { BLACK_FASHION, withBlackFashion, withBlackFashionParts } from '../src/world/items/blackFashion';

describe('the jet black fashion items', () => {
  it('is fourteen items, 20885-20898, each from its V15 original', () => {
    expect(BLACK_FASHION.map((p) => p.item)).toEqual([...Array(14).keys()].map((i) => 20885 + i));
    expect(BLACK_FASHION.map((p) => p.original)).toEqual([15206, 15207, 15208, 15209, 16300, 15210, 15211, 15212, 15213, 16301,
      4702, 26354, 26384, 20101]);
    expect(BLACK_FASHION.map((p) => p.name)).toContain('Jet Black Vader Suit (F)');
    expect(BLACK_FASHION.map((p) => p.name)).toContain('Cactus Hair (M) Jet Black');
    expect(BLACK_FASHION.map((p) => p.name)).toContain('Jet Black Neko Soul Mask');
  });

  it('copies the original row under its own name and icon, with no price; a box keeps the shared box icon', () => {
    const hat = { id: 15206, name: 'Dark Vader Hat (M)', cost: 4, icon: 'ui/item/itm_mclodarkvaderhat.png' } as WebItemProp;
    const mask = { id: 20101, name: 'Neko Soul Mask', icon: 'ui/item/itm_armclomasksoul01.png' } as WebItemProp;
    const box = { id: 16300, name: 'DarkVader (M)', icon: 'ui/item/itm_syssysscrbox02.png' } as WebItemProp;
    const props = withBlackFashion(new Map([[15206, hat], [20101, mask], [16300, box]]));
    expect(props.get(20885)?.icon).toBe('ui/item/itm_mclodarthblackhat.png');
    expect(props.get(20885)?.name).toBe('Jet Black Vader Hat (M)');
    expect(props.get(20885)).not.toHaveProperty('cost');
    expect(props.get(20898)?.icon).toBe('ui/item/itm_armclomasksoulbk.png');
    expect(props.get(20889)?.icon).toBe('ui/item/itm_syssysscrbox02.png');
  });

  it('wears its own models: the Vader parts and cloak, the hair and the mask', () => {
    const suit: WebItemModel = { id: 15211, part: 27, exclusive: -1, baseIgnore: -1,
      male: null, female: 'models/part_fdarthvaderupper.glb' };
    const hair: WebItemModel = { id: 26354, part: 5, exclusive: -1, baseIgnore: -1, male: 'models/part_mclowig05s.glb', female: null };
    const cloak: WebItemModel = { id: 4702, part: 9, exclusive: -1, baseIgnore: -1,
      male: 'models/part_mdarthvadercape.glb', female: 'models/part_fdarthvadercape.glb' };
    const items = withBlackFashionParts(new Map([[15211, suit], [26354, hair], [4702, cloak]]));
    expect(items.get(20891)?.female).toBe('models/part_fdarthblackupper.glb');
    expect(items.get(20896)?.male).toBe('models/part_mclowig05k.glb');
    expect(items.get(20895)?.female).toBe('models/part_fdarthblackcape.glb');
  });
});
