// custom (owner 2026-12-15): the Mini Mocomochi buff pet. The server's Resource has its item (II_PET_MOCOMOCHI) and mover
// (MI_PET_MOCOMOCHI), copies of Tiny Tanuki's rows; the client packs lack both, so the game data adds them here: the pet
// wears the Mocomochi monster's model, and its icon is FlyffWeb's own (src/icons/itm_petmocomochi.png, ownIcons.ts).

import type { GameData } from '../gameData';

export const MOCO_PET_ITEM = 20319;
export const MOCO_PET_MOVER = 1189;
export const MOCO_PET_ICON = 'ui/item/itm_petmocomochi.png';
/** II_PET_RACCON and MI_PET_RACCON, the rows copied; MI_MOCOMOCHI1, the model. */
const TANUKI_ITEM = 26854, TANUKI_MOVER = 1102, MOCOMOCHI = 1100;

/** The data with the pet's item and mover, each added when the rows it copies are there and it is not yet. */
export function withMocoPet(data: GameData): GameData {
  const item = data.itemProps.get(TANUKI_ITEM);
  if (item !== undefined && !data.itemProps.has(MOCO_PET_ITEM)) {
    data.itemProps.set(MOCO_PET_ITEM, {
      ...item, id: MOCO_PET_ITEM, name: 'Mini Mocomochi', cost: 1, icon: MOCO_PET_ICON,
      description: 'Mini Mocomochi follows its master around and picks up dropped items.  It also has the ability to buff its owner.',
    });
  }
  const pet = data.movers.get(TANUKI_MOVER), monster = data.movers.get(MOCOMOCHI);
  if (pet !== undefined && monster !== undefined && !data.movers.has(MOCO_PET_MOVER)) {
    data.movers.set(MOCO_PET_MOVER, {
      ...pet, index: MOCO_PET_MOVER, name: 'Mini Mocomochi',
      model: monster.model, skeleton: monster.skeleton, motions: monster.motions,
    });
  }
  return data;
}
