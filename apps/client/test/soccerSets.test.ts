import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { SOCCER_SETS, withSoccerSetParts, withSoccerSets } from '../src/world/items/soccerSets';

describe('the soccer sets', () => {
  it('are twenty-four pieces, 20530-20553, six of each in the originals\' order', () => {
    expect(SOCCER_SETS.map((p) => p.item)).toEqual([...Array(24).keys()].map((i) => 20530 + i));
    expect(SOCCER_SETS.map((p) => p.original)).toEqual([...Array(24).keys()].map((i) => 16229 + (i % 6)));
  });

  it('copy the original row under their own name and icon, with no price', () => {
    const boots = { id: 16230, name: 'Shoes', cost: 1, icon: 'ui/item/itm_closoccer02boots.png' } as WebItemProp;
    const props = withSoccerSets(new Map([[16230, boots]]));
    expect(props.get(20531)).toEqual({ id: 20531, name: 'Barcelona Ronaldo Shoes(M)',
      description: 'Barcelona Ronaldo shoes for male characters', icon: 'ui/item/itm_clobarca007boots.png' });
    expect(props.get(20537)?.icon).toBe('ui/item/itm_clomessi010boots.png');
  });

  it('wear their own part models', () => {
    const shirt: WebItemModel = { id: 16232, part: 27, exclusive: -1, baseIgnore: -1,
      male: 'models/part_fclosoccer02upper.glb', female: 'models/part_fclosoccer02upper.glb' };
    expect(withSoccerSetParts(new Map([[16232, shirt]])).get(20539)?.female).toBe('models/part_fclomessi010upper.glb');
  });
});
