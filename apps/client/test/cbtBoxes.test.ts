// custom (owner 2026-12-09): the CBT carry-over boxes (world/items/cbtBoxes.ts), added when the converted data lacks them.
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  CBT_BOX_F, CBT_BOX_M, CBT_BOX_PROPS, CBT_FASHION_F, CBT_FASHION_M, CBT_MASK_GACHA, CBT_PET_GACHA, CBT_SCROLL_PACK,
  CBT_WING_GACHA, withCbtBoxes,
} from '../src/world/items/cbtBoxes';

const PACK = 'ui/item/itm_syssysscrbxluck.png';
const GACHA = 'ui/item/itm_evebalpbox.png';

describe('the CBT carry-over boxes', () => {
  it('has the eight ids of the server rows', () => {
    expect([CBT_BOX_M, CBT_BOX_F, CBT_WING_GACHA, CBT_PET_GACHA, CBT_MASK_GACHA, CBT_FASHION_M, CBT_FASHION_F, CBT_SCROLL_PACK])
      .toEqual([20308, 20309, 20310, 20311, 20312, 20313, 20314, 20315]);
    expect(CBT_BOX_PROPS.map((p) => p.id)).toEqual([20308, 20309, 20310, 20311, 20312, 20313, 20314, 20315]);
  });

  it('adds all eight when missing, with the names, icons and stacks of propItem.txt', () => {
    const props = withCbtBoxes(new Map<number, WebItemProp>());
    const expected: [number, string, string][] = [
      [20308, 'CBT Special Box (M)', PACK],
      [20309, 'CBT Special Box (F)', PACK],
      [20310, 'Wing Cape Gacha Box', GACHA],
      [20311, 'Looter Pet Gacha Box', GACHA],
      [20312, 'Mask & Glasses Gacha Box', GACHA],
      [20313, 'Starter Fashion Gacha Box (M)', GACHA],
      [20314, 'Starter Fashion Gacha Box (F)', GACHA],
      [20315, 'CBT Scroll Pack', PACK],
    ];
    expect(props.size).toBe(8);
    for (const [id, name, icon] of expected) {
      expect(props.get(id)).toMatchObject({ id, name, icon, packMax: 9999, kind1: 5, kind2: 19, kind3: 50 });
    }
  });

  it('carries the propItem.txt.txt descriptions (IDS_PROPITEM_TXT_012347-012361)', () => {
    const props = withCbtBoxes(new Map<number, WebItemProp>());
    expect(props.get(20308)?.description).toBe('Thank you for testing the closed beta! Opens into: wing cape, looter pet, mask and '
      + 'Starter Fashion (M) gacha boxes, a CBT Scroll Pack, Grey Wolf Mount, Air Shark Board and 100 each of 9 stones, drinks '
      + 'and foods. All tradeable. Needs 16 bag slots.');
    expect(props.get(20309)?.description).toBe(props.get(20308)?.description?.replace('(M)', '(F)'));
    expect(props.get(20308)?.description).toContain('Needs 16 bag slots.');
    expect(props.get(20310)?.description).toBe('Open it for 1 of the 11 wing capes, each with the same chance. Can be traded.');
    expect(props.get(20311)?.description).toBe('Open it for 1 of 10 looter pets, each with the same chance: Baby Blue Dragon, '
      + 'Baby Black Dragon, Tiger Cub, Baby Panda, Cheshire Cat, The White Rabbit, Lumia, Baby Tiger, Red Armored Tigar and '
      + 'Tommy Toucan. Can be traded.');
    expect(props.get(20312)?.description).toBe('Open it for 1 of 33 masks and glasses, each with the same chance. Can be traded.');
    expect(props.get(20313)?.description).toBe('Open it for 1 of 56 men\'s fashion set boxes, each with the same chance. The '
      + 'set\'s pieces can be traded.');
    expect(props.get(20314)?.description).toBe('Open it for 1 of 62 women\'s fashion set boxes, each with the same chance. The '
      + 'set\'s pieces can be traded.');
    expect(props.get(20315)?.description).toBe('Open it for 10 Scroll of SProtect, 10 Scroll of Resurrection and 1 Re-Stat. '
      + 'Everything inside can be traded. Needs 3 free bag slots.');
    for (const prop of CBT_BOX_PROPS) {
      expect(prop.description?.length ?? 0).toBeGreaterThan(0);
      expect(prop.description?.length ?? 0).toBeLessThanOrEqual(255);
    }
  });

  it('keeps a converted row when the catalog has one', () => {
    const converted = { ...CBT_BOX_PROPS[2]!, name: 'Converted' };
    const props = withCbtBoxes(new Map([[20310, converted]]));
    expect(props.get(20310)).toBe(converted);
    expect(props.size).toBe(8);
  });
});
