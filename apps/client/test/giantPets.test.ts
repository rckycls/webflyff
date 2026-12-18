import { describe, expect, it } from 'vitest';
import type { WebItemProp, WebMover } from '@flyffweb/formats';
import type { GameData } from '../src/world/gameData';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { GIANT_PET_ICON, withGiantPets } from '../src/world/pets/giantPets';
import { GIANT_PETS } from '../src/world/pets/giantPetsData';

const tiger = { id: 21088, name: 'Tiger Cub', description: 'x', kind1: 3, kind2: 28, kind3: 100, cost: 5000, icon: 'ui/item/itm_petwhitetiger02.png' } as unknown as WebItemProp;
const tigerMover = { index: 1156, name: 'Tiger Cub', speed: 0.1, ai: 5, level: 1, rank: 1, model: 'models/tiger.glb', skeleton: 'skeletons/tiger.glb', motions: { 0: 't_stand' } } as unknown as WebMover;
const aibatt = { index: 23, name: 'Giant Aibatt', speed: 0.075, ai: 2, level: 5, rank: 4, atk1: 9009, model: 'models/mvr_aibatt.glb', skeleton: 'skeletons/mvr_aibatt.glb', motions: { 0: 'a_stand' }, modelScale: 2.5 } as unknown as WebMover;
const yeti = { index: 1191, name: 'Giant Yetti', ai: 2, model: 'models/mvr_frzyeti02.glb', skeleton: 'skeletons/mvr_frzyeti02.glb', motions: { 0: 'y_stand' } } as unknown as WebMover;
const data = (): GameData => ({
  itemProps: new Map([[21088, tiger]]), movers: new Map([[1156, tigerMover], [23, aibatt], [1191, yeti]]),
}) as unknown as GameData;

describe('the giant looter pets', () => {
  it('has the 84 pets, items 20801-20884 and movers 1205-1288, each once', () => {
    expect(GIANT_PETS).toHaveLength(84);
    expect(new Set(GIANT_PETS.map((r) => r[0]))).toEqual(new Set(Array.from({ length: 84 }, (_, i) => 20801 + i)));
    expect(new Set(GIANT_PETS.map((r) => r[1]))).toEqual(new Set(Array.from({ length: 84 }, (_, i) => 1205 + i)));
  });

  it('gives each pet item its name, text and the gold paw icon, as a looter pet like the Tiger Cub', () => {
    const item = withGiantPets(data()).itemProps.get(20801)!;
    expect(item).toMatchObject({ id: 20801, name: 'Aibatt', kind1: 3, kind2: 28, kind3: 100, icon: GIANT_PET_ICON });
    expect(item.description).toContain('Dropped by Giant Aibatt');
    expect(OWN_ICONS.has(GIANT_PET_ICON)).toBe(true);
    expect([...withGiantPets(data()).itemProps.keys()].filter((id) => id >= 20801 && id <= 20884)).toHaveLength(84);
  });

  it('follows as the Tiger Cub does, wearing its giant\'s model at the pet\'s own size', () => {
    const mover = withGiantPets(data()).movers.get(1205)!;
    expect(mover).toMatchObject({ index: 1205, name: 'Aibatt', speed: 0.1, ai: 5, level: 1, rank: 1,
      model: 'models/mvr_aibatt.glb', skeleton: 'skeletons/mvr_aibatt.glb', motions: { 0: 'a_stand' }, modelScale: 1.58 });
  });

  it('dresses a pet of a dungeon giant that only the game data adds (the Frozen Kebaras Yeti)', () => {
    const row = GIANT_PETS.find((r) => r[2] === 1191)!;
    expect(withGiantPets(data()).movers.get(row[1])).toMatchObject({ model: 'models/mvr_frzyeti02.glb', ai: 5 });
  });

  it('adds nothing to data without the Tiger Cub rows it copies', () => {
    const empty = { itemProps: new Map(), movers: new Map() } as unknown as GameData;
    expect(withGiantPets(empty).itemProps.size + withGiantPets(empty).movers.size).toBe(0);
  });
});
