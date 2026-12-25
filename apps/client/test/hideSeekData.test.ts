// custom (owner 2026-12-07): Hide and Seek's game data: Openg the NPC (world/hideSeek/hideSeekData.ts) and the four prize
// boxes (world/items/hideSeekBoxes.ts), added when the converted data lacks them.
import { describe, expect, it } from 'vitest';
import type { WebItemProp, WebNpc } from '@flyffweb/formats';
import {
  OPENG_KEY, OPENG_NPC, OPENG_TAG_RANGE, isOpengKey, opengTagShown, withHideSeekNpc,
} from '../src/world/hideSeek/hideSeekData';
import { HIDE_SEEK_BOXES, HIDE_SEEK_BOX_PROPS, withHideSeekBoxes } from '../src/world/items/hideSeekBoxes';

describe('Openg', () => {
  it('adds Openg when missing, keeps an existing entry', () => {
    const npcs = withHideSeekNpc(new Map<string, WebNpc>());
    expect(OPENG_KEY).toBe('mafl_openg');
    expect(npcs.get(OPENG_KEY)).toEqual({ key: 'MaFl_Openg', name: 'Openg', menus: [] });
    expect(OPENG_NPC).toEqual({ key: 'MaFl_Openg', name: 'Openg', menus: [] });
    const converted: WebNpc = { key: 'MaFl_Openg', name: 'Converted', menus: [1] };
    expect(withHideSeekNpc(new Map([[OPENG_KEY, converted]])).get(OPENG_KEY)).toBe(converted);
  });

  it('isOpengKey, in any case', () => {
    expect(isOpengKey('MaFl_Openg')).toBe(true);
    expect(isOpengKey('mafl_openg')).toBe(true);
    expect(isOpengKey('MaFl_Lui')).toBe(false);
    expect(isOpengKey('')).toBe(false);
    expect(isOpengKey(undefined)).toBe(false);
  });

  it('his name shows within 10 m only', () => {
    expect(OPENG_TAG_RANGE).toBe(10);
    expect(opengTagShown(100)).toBe(true);
    expect(opengTagShown(0)).toBe(true);
    expect(opengTagShown(100.1)).toBe(false);
  });
});

describe('the prize boxes', () => {
  it('adds the four boxes when missing', () => {
    const props = withHideSeekBoxes(new Map<number, WebItemProp>());
    expect(HIDE_SEEK_BOXES).toEqual([20284, 20285, 20286, 20287]);
    expect(props.get(20284)).toMatchObject({
      id: 20284, name: 'Hide and Seek Box (Tier 1)', icon: 'ui/item/itm_syssysscrbxluck.png', packMax: 9999,
      kind1: 5, kind2: 19, kind3: 50,
    });
    expect(props.get(20285)).toMatchObject({ name: 'Hide and Seek Box (Tier 2)', icon: 'ui/item/itm_syssysscrbxluck.png' });
    expect(props.get(20286)).toMatchObject({ name: 'Hide and Seek Box (Tier 3)', icon: 'ui/item/itm_syssysscrbxluck.png' });
    expect(props.get(20287)).toMatchObject({
      name: 'OSF Premium Gacha Box (Bound)', icon: 'ui/item/itm_evebalpbox.png', packMax: 9999,
    });
    expect(props.get(20284)?.description).toBe('A Hide and Seek prize for 5 points. Open it for 6 Scroll of Amplification ES (2h), '
      + '6 Scroll of Acquisition Low (2h), 3 OSF Premium Gacha Box (Bound), 1 Scroll of Awakening and 1 APT Capsule (1h). Everything inside is bound '
      + 'to your character. Needs 5 free bag slots.');
    expect(props.get(20285)?.description).toBe('A Hide and Seek prize for 4 points. Open it for 4 Scroll of Amplification ES (2h), '
      + '4 Scroll of Acquisition Low (2h), 1 OSF Premium Gacha Box (Bound) and 1 APT Capsule (1h). Everything inside is bound to your character. '
      + 'Needs 4 free bag slots.');
    expect(props.get(20286)?.description).toBe('A Hide and Seek prize for 3 points. Open it for 2 Scroll of Amplification ES (2h), '
      + '2 Scroll of Acquisition Low (2h) and 1 APT Capsule (1h). Everything inside is bound to your character. Needs 3 free bag slots.');
    expect(props.get(20287)?.description).toMatch(/^A Quiz Event prize\. .* Everything inside is bound to your character\.$/);
    expect(HIDE_SEEK_BOX_PROPS.map((p) => p.id)).toEqual(HIDE_SEEK_BOXES);
  });

  it('keeps a converted row when the catalog has one', () => {
    const converted = { ...HIDE_SEEK_BOX_PROPS[0]!, name: 'Converted' };
    expect(withHideSeekBoxes(new Map([[20284, converted]])).get(20284)?.name).toBe('Converted');
  });
});
