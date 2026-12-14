import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { DODGERS_SET, withDodgersSet, withDodgersSetParts } from '../src/world/items/dodgersSet';

const prop = (id: number, icon: string): WebItemProp => ({ id, name: 'Baseball', cost: 1, icon }) as WebItemProp;
const part = (id: number, model: string): WebItemModel =>
  ({ id, part: 27, exclusive: -1, baseIgnore: -1, male: model, female: model });

describe('the Dodgers set', () => {
  it('is ten pieces, 20520-20529', () => {
    expect(DODGERS_SET.map((p) => p.item)).toEqual([...Array(10).keys()].map((i) => 20520 + i));
  });

  it('copies the original row under its own name and icon, with no price', () => {
    const props = withDodgersSet(new Map([[16657, prop(16657, 'ui/item/itm_mclobaseball01upper.png')]]));
    expect(props.get(20521)).toEqual(
      { id: 20521, name: 'Dodgers Ohtani Jersey(M)', icon: 'ui/item/itm_mclododgers017upper.png',
        description: 'Dodger blue jersey with number 17 for male characters' });
    expect(props.has(20520)).toBe(false);
  });

  it('wears its own part models, and the original male hands', () => {
    const parts = withDodgersSetParts(new Map([
      [16658, part(16658, 'models/part_mclobaseball01hand.glb')],
      [16662, part(16662, 'models/part_fclobaseball01upper.glb')],
    ]));
    expect(parts.get(20522)?.male).toBe('models/part_mclobaseball01hand.glb');
    expect(parts.get(20526)?.female).toBe('models/part_fclododgers017upper.glb');
  });
});
