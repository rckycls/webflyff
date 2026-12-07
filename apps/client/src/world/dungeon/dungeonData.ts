// custom (owner 2026-12-01): the daily dungeon's run world and monsters in the game data. They live only in the server's
// Resource, so the converted catalogs of V15 lack them and the client adds them here, as the quiz box (items/quizGacha.ts):
// no convert is needed.
//
//   the world   WI_DUNGEON_RUN_IVILLIS 245 (defineWorld.h) is a copy of the Sa Ta temple (WI_DUNGEON_SA_TA 204): its map
//               folder, its music, and no flying as in the other dungeons
//   the movers  custom (owner 2026-12-06): Dark Ivillis. MI_DARKIBL_* 1170-1180 (defineObj.h) are the run's monsters: each
//               the Ivillis monster it copies (855-867) under its own index and name, drawn with its darker model
//               (models/mvr_dark*.glb, made by `npm run dark:ivillis` and the converter; the original model when the
//               asset index has none). The old copies 1157-1159 are gone: the client's catalog has pets under those ids.

import type { WebAudio } from '@flyffweb/formats';
import type { GameData } from '../gameData';

/** WI_DUNGEON_RUN_IVILLIS (Resource/defineWorld.h). */
export const RUN_DUNGEON_WORLD = 245;
/** WI_DUNGEON_SA_TA, the world whose map and music the run copies. */
export const SA_TA_WORLD = 204;
/**
 * custom (owner 2026-12-08): Dark Ivillis is drawn darker than the Sa Ta temple whose map it shows: the stage's light
 * (ground, objects, monsters and players) and its sky and fog at this share of the usual. 1 = as bright as the temple.
 */
export const RUN_DUNGEON_LIGHT = 0.7;
/** A run monster: its index (MI_DARKIBL_*), the Ivillis monster it copies, its name and its darker model's key. */
export interface RunDungeonMover {
  index: number;
  original: number;
  name: string;
  model: string;
}

/** custom (owner 2026-12-06): the Dark Ivillis monsters (Resource/defineObj.h, propMover.txt.txt). */
export const RUN_DUNGEON_MOVERS: readonly RunDungeonMover[] = [
  { index: 1170, original: 855, name: 'Dark Ivillis Crasher', model: 'models/mvr_darkrisem.glb' },
  { index: 1171, original: 856, name: 'Dark Ivillis Poisoner', model: 'models/mvr_darkscopicon.glb' },
  { index: 1172, original: 857, name: 'Dark Ivillis Wrecker', model: 'models/mvr_darkrockmuscle.glb' },
  { index: 1173, original: 859, name: 'Dark Ivillis Puppet', model: 'models/mvr_darkcardpuppet.glb' },
  { index: 1174, original: 860, name: 'Dark Ivillis Thief', model: 'models/mvr_darktombstonebearer.glb' },
  { index: 1175, original: 865, name: 'Dark Ivillis Red Otem', model: 'models/mvr_darktotemia.glb' },
  { index: 1176, original: 866, name: 'Dark Ivillis Black Otem', model: 'models/mvr_darktotemia.glb' },
  { index: 1177, original: 867, name: 'Dark Ivillis Boxter', model: 'models/mvr_darkgigglebox.glb' },
  { index: 1178, original: 861, name: 'Dark Ivillis Guardian', model: 'models/mvr_darkluia.glb' },
  { index: 1179, original: 862, name: 'Dark Ivillis Quaker', model: 'models/mvr_darkkern.glb' },
  { index: 1180, original: 863, name: 'Dark Ivillis Mushellizer', model: 'models/mvr_darkgreemong.glb' },
];

/** The game data with world 245 in it: the Sa Ta temple's folder, no flying. */
export function withRunDungeonWorlds(data: GameData): GameData {
  const folder = data.worlds.get(SA_TA_WORLD);
  if (folder !== undefined && !data.worlds.has(RUN_DUNGEON_WORLD)) data.worlds.set(RUN_DUNGEON_WORLD, folder);
  const noFly = new Set(data.noFlyWorlds);
  noFly.add(RUN_DUNGEON_WORLD);
  data.noFlyWorlds = noFly;
  return data;
}

/**
 * The game data with the run's monsters, each the Ivillis row it copies under its own index and name, with its dark
 * model when `hasAsset` says the asset index has it (the skeleton, motions and texture set stay the original's: the
 * dark model is the same mesh). Their max HP comes from the World (HP_LAYER, sent with every run monster).
 */
export function withRunDungeonMovers(data: GameData, hasAsset: (key: string) => boolean = () => false): GameData {
  for (const mover of RUN_DUNGEON_MOVERS) {
    const row = data.movers.get(mover.original);
    if (row === undefined || data.movers.has(mover.index)) continue;
    const model = hasAsset(mover.model) ? mover.model : row.model;
    data.movers.set(mover.index, { ...row, index: mover.index, name: mover.name, model });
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
