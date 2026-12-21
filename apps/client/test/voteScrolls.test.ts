// custom (owner 2026-11-27): the vote reward's two 2-hour scrolls in the game data (items/voteScrolls.ts).
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  ACQUISITION_LOW_2H, AMPLIFICATION_ES_2H, VOTE_SCROLL_MS, VOTE_SCROLL_PROPS, withVoteScrolls,
} from '../src/world/items/voteScrolls';
import { VOTE_REWARD_SHOWN } from '../src/world/vote/voteFlow';

describe('withVoteScrolls', () => {
  it('adds both scrolls, named as the 2-hour ones, with the originals\' pictures and a 2-hour buff', () => {
    const props = withVoteScrolls(new Map<number, WebItemProp>());
    expect(props.get(AMPLIFICATION_ES_2H)).toMatchObject({
      id: 20281, name: 'Scroll of Amplification ES (2h)', icon: 'ui/item/itm_syssysscrampes.png', skillTime: 7_200_000,
      kind1: 5, kind2: 19, kind3: 50, packMax: 9999,
    });
    expect(props.get(ACQUISITION_LOW_2H)).toMatchObject({
      id: 20282, name: 'Scroll of Acquisition Low (2h)', icon: 'ui/item/itm_syssysscrampdrop.png', skillTime: 7_200_000,
      kind1: 5, kind2: 19, kind3: 50, packMax: 9999,
    });
    expect(VOTE_SCROLL_MS).toBe(2 * 3_600_000);
    for (const prop of VOTE_SCROLL_PROPS) expect(prop.description).toMatch(/2 hours/);
  });

  it('keeps a converted row when the catalog has one', () => {
    const converted = { ...VOTE_SCROLL_PROPS[0]!, name: 'Converted' };
    expect(withVoteScrolls(new Map([[AMPLIFICATION_ES_2H, converted]])).get(AMPLIFICATION_ES_2H)?.name).toBe('Converted');
  });

  it('is what the Vote window shows: the four items of before, both scrolls and the 1-hour Auto Play capsule (2026-12-22)', () => {
    expect(VOTE_REWARD_SHOWN.map((r) => [r.itemId, r.count])).toEqual([
      [10270, 1], [10218, 1], [10207, 1], [10208, 1], [AMPLIFICATION_ES_2H, 1], [ACQUISITION_LOW_2H, 1], [20992, 1],
    ]);
  });
});
