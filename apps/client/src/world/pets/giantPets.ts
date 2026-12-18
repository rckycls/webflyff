// custom (owner 2026-12-17): the 84 giant looter pets, one per giant, dropped by the giant at 1 in 300. The server's Resource
// has their items (II_PET_GIANT_*, 20801-20884) and movers (MI_PET_GIANT_*, 1205-1288), copies of the Tiger Cub's rows; the
// client packs lack them, so the game data adds them here (2026-12-19: the bag showed "Unknown item #20801"). Each pet wears
// its giant's model at the size of a regular Pukepuke, and all share one own icon (src/icons/itm_petgiantlooter.png).

import type { GameData } from '../gameData';
import { GIANT_PETS } from './giantPetsData';

export const GIANT_PET_ICON = 'ui/item/itm_petgiantlooter.png';
/** II_PET_WHITETIGER02 and MI_PET_WHITETIGER02, the Tiger Cub's rows the server copied. */
const TIGER_ITEM = 21088, TIGER_MOVER = 1156;

/**
 * The data with each giant pet's item and mover, added when the Tiger Cub's rows are there and it is not yet. Run it after
 * the dungeons' movers are added: two pets wear the Frozen Kebaras giants (`dungeon/frozenKebarasData.ts`).
 */
export function withGiantPets(data: GameData): GameData {
  const item = data.itemProps.get(TIGER_ITEM), pet = data.movers.get(TIGER_MOVER);
  for (const [id, index, giant, scale, name, description] of GIANT_PETS) {
    if (item !== undefined && !data.itemProps.has(id)) {
      data.itemProps.set(id, { ...item, id, name, description, cost: 1, icon: GIANT_PET_ICON });
    }
    const look = data.movers.get(giant);
    if (pet !== undefined && look !== undefined && !data.movers.has(index)) {
      data.movers.set(index, {
        ...pet, index, name, model: look.model, skeleton: look.skeleton, motions: look.motions,
        ...(look.textureEx !== undefined ? { textureEx: look.textureEx } : {}), modelScale: scale,
      });
    }
  }
  return data;
}
