// custom (owner 2026-12-01): the daily dungeon's run world and monsters in the game data. They live only in the server's
// Resource, so the converted catalogs of V15 lack them and the client adds them here, as the quiz box (items/quizGacha.ts):
// no convert is needed.
//
//   the world   WI_DUNGEON_RUN_IVILLIS 245 (defineWorld.h) is a copy of the Sa Ta temple (WI_DUNGEON_SA_TA 204): its map
//               folder, its music, and no flying as in the other dungeons
//   the movers  MI_IBLGUARDER_D 1157, MI_IBLQUAKER_D 1158 and MI_IBLMUCILAGER_D 1159 (defineObj.h) are the Ivillis monsters
//               861, 862 and 863 (MI_IBLGUARDER, ...) under their own index: the run's copies keep their look and name

import type { WebAudio } from '@flyffweb/formats';
import type { GameData } from '../gameData';

/** WI_DUNGEON_RUN_IVILLIS (Resource/defineWorld.h). */
export const RUN_DUNGEON_WORLD = 245;
/** WI_DUNGEON_SA_TA, the world whose map and music the run copies. */
export const SA_TA_WORLD = 204;
/** The run's monsters and the monsters they copy. */
export const RUN_DUNGEON_MOVERS: ReadonlyArray<readonly [copy: number, original: number]> = [[1157, 861], [1158, 862], [1159, 863]];

/** The game data with world 245 in it: the Sa Ta temple's folder, no flying. */
export function withRunDungeonWorlds(data: GameData): GameData {
  const folder = data.worlds.get(SA_TA_WORLD);
  if (folder !== undefined && !data.worlds.has(RUN_DUNGEON_WORLD)) data.worlds.set(RUN_DUNGEON_WORLD, folder);
  const noFly = new Set(data.noFlyWorlds);
  noFly.add(RUN_DUNGEON_WORLD);
  data.noFlyWorlds = noFly;
  return data;
}

/** The game data with the run's three monsters, each the Ivillis row it copies under its own index. */
export function withRunDungeonMovers(data: GameData): GameData {
  for (const [copy, original] of RUN_DUNGEON_MOVERS) {
    const row = data.movers.get(original);
    if (row !== undefined && !data.movers.has(copy)) data.movers.set(copy, { ...row, index: copy });
  }
  return data;
}

/** The audio catalog with the run world's music: the Sa Ta temple's rows (a catalog without them is left as it is). */
export function withRunDungeonAudio(audio: WebAudio | null): WebAudio | null {
  if (audio === null) return null;
  const music = audio.worlds[SA_TA_WORLD];
  if (music !== undefined && audio.worlds[RUN_DUNGEON_WORLD] === undefined) audio.worlds[RUN_DUNGEON_WORLD] = music;
  return audio;
}
