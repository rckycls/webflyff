// custom (owner 2026-12-23): Arena 6v6's world in the game data, as Saint Morning Circus' (dungeon/saintCircusData.ts). The
// converted world list (data/worlds.json) is made from the client's own World.inc, which has no custom world, so the world is
// added here: WI_WORLD_ARENA6V6 249 (Resource/defineWorld.h), a map of its own (worlds/wdarena6v6), no flying (its .wld says
// fly 0). Without its files the world stays unmapped and the world screen says so.

import type { GameData } from '../gameData';
import { ARENA_6V6_WORLD } from './arenaModel';

/** Its map folder in the assets. */
export const ARENA_6V6_FOLDER = 'wdarena6v6';

/** The game data with the arena's world. `hasAsset` says whether the asset index has a key. */
export function withArenaWorld(data: GameData, hasAsset: (key: string) => boolean = () => false): GameData {
  if (!data.worlds.has(ARENA_6V6_WORLD) && hasAsset(`worlds/${ARENA_6V6_FOLDER}/manifest.json`)) {
    data.worlds.set(ARENA_6V6_WORLD, ARENA_6V6_FOLDER);
  }
  data.noFlyWorlds = new Set([...data.noFlyWorlds, ARENA_6V6_WORLD]);
  return data;
}
