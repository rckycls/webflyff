import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { SNOWY_RUDOLF, withSnowyRudolf, withSnowyRudolfParts } from '../src/world/items/snowyRudolf';

describe('the White Christmas Rudolf set', () => {
  it('is ten items, 20730-20739: a man\'s four and box, then a woman\'s', () => {
    expect(SNOWY_RUDOLF.map((p) => p.item)).toEqual([...Array(10).keys()].map((i) => 20730 + i));
    expect(SNOWY_RUDOLF.map((p) => p.original)).toEqual([15066, 15067, 15068, 15069, 30306, 15070, 15071, 15072, 15073, 30307]);
    expect(SNOWY_RUDOLF[1]!.name).toBe('Snowy Rudolf Suit (M)');
  });

  it('copies the original row under its own name and icon, with no price', () => {
    const hat = { id: 15066, name: 'Rudolph Hat (M)', cost: 4, icon: 'ui/item/itm_mclorudolf01hat.png' } as WebItemProp;
    const props = withSnowyRudolf(new Map([[15066, hat]]));
    expect(props.get(20730)?.icon).toBe('ui/item/itm_mclorudolf02hat.png');
    expect(props.get(20730)?.name).toBe('Snowy Rudolf Hat (M)');
    expect(props.get(20730)).not.toHaveProperty('cost');
  });

  it('wears its own part models', () => {
    const suit: WebItemModel = { id: 15071, part: 27, exclusive: -1, baseIgnore: -1,
      male: 'models/part_fclorudolf01suit.glb', female: 'models/part_fclorudolf01suit.glb' };
    expect(withSnowyRudolfParts(new Map([[15071, suit]])).get(20736)?.female).toBe('models/part_fclorudolf02suit.glb');
  });
});
