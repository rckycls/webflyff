import { describe, expect, it } from 'vitest';
import type { WebItemProp, WebMover } from '@flyffweb/formats';
import type { GameData } from '../src/world/gameData';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { MOCO_PET_ITEM, MOCO_PET_MOVER, withMocoPet } from '../src/world/pets/mocoPet';

const tanuki = { id: 26854, name: 'Tiny Tanuki', description: 'x', kind3: 100, referStat1: 1, cost: 5000, icon: 'ui/item/itm_petdaringraccon.png' } as unknown as WebItemProp;
const tanukiMover = { index: 1102, name: 'Tiny Tanuki', speed: 0.1, ai: 5, model: 'models/raccoon.glb', skeleton: 'skeletons/raccoon.glb', motions: { 0: 'r_stand' } } as unknown as WebMover;
const monster = { index: 1100, name: 'Mocomochi', speed: 0.03, ai: 2, model: 'models/moco.glb', skeleton: 'skeletons/moco.glb', motions: { 0: 'm_stand' } } as unknown as WebMover;
const data = (): GameData => ({
  itemProps: new Map([[26854, tanuki]]), movers: new Map([[1100, monster], [1102, tanukiMover]]),
}) as unknown as GameData;

describe('the Mocomochi buff pet', () => {
  it('is a buff pet like the Tanuki, with its own name and icon', () => {
    const item = withMocoPet(data()).itemProps.get(MOCO_PET_ITEM)!;
    expect(item).toMatchObject({ id: 20319, name: 'Mini Mocomochi', kind3: 100, referStat1: 1, cost: 1, icon: 'ui/item/itm_petmocomochi.png' });
    expect(OWN_ICONS.has(item.icon!)).toBe(true);
  });

  it('follows as the Tanuki does, wearing the monster\'s model', () => {
    const mover = withMocoPet(data()).movers.get(MOCO_PET_MOVER)!;
    expect(mover).toMatchObject({ index: 1189, name: 'Mini Mocomochi', speed: 0.1, ai: 5, model: 'models/moco.glb', skeleton: 'skeletons/moco.glb', motions: { 0: 'm_stand' } });
  });

  it('adds nothing to data without the rows it copies', () => {
    const empty = { itemProps: new Map(), movers: new Map() } as unknown as GameData;
    expect(withMocoPet(empty).itemProps.size + withMocoPet(empty).movers.size).toBe(0);
  });
});
