// custom (owner 2026-12-12): Forsaken Tower EX Floor 1 in the game data. Its world and monsters live only in the server's
// Resource, so the client adds them here, as the daily dungeon's (dungeonData.ts):
//
//   the world   WI_WORLD_HEAVENEX01 246 (defineWorld.h) is Floor 1 (WI_WORLD_HEAVEN01 21) in lava: its own map folder,
//               converted with the rest (docs/2026-12-14-ex-floor-1.md), Floor 1's music, flying as on Floor 1
//   the movers  MI_EX1_* 1181-1188 (defineObj.h): each the tower monster it copies under its own name, level, HP and EXP
//               (propMover.txt), drawn with its ember model (models/mvr_ex*.glb, `npm run ex:floor` and the converter; the
//               original model when the asset index has none). The World sends their size (x1.2) with each of them.

import type { WebAudio } from '@flyffweb/formats';
import type { GameData } from '../gameData';

/** WI_WORLD_HEAVENEX01 (Resource/defineWorld.h). */
export const EX_FLOOR_WORLD = 246;
/** WI_WORLD_HEAVEN01, the floor whose music and flying rule it copies. */
export const FLOOR_1_WORLD = 21;
/** Its map folder in the assets. */
export const EX_FLOOR_FOLDER = 'wdheavenex01';
/** `EXFLOOR_NUMBER`, `EXFLOOR_COST`, `EXFLOOR_MIN_LEVEL` (WORLDSERVER/ExFloor.h): the World checks and takes them. */
export const EX_FLOOR_NUMBER = 7;
export const EX_FLOOR_COST = 10_000_000;
export const EX_FLOOR_MIN_LEVEL = 120;

// custom (owner 2026-12-21): EX Floor 2, the tower's own Floor 2 (WI_WORLD_HEAVEN02, 22) in white marble and light: world 251
// (WI_WORLD_HEAVENEX02), line 8 of the tower window, 20,000,000 penya, level 120 and up. Its two monsters (MI_EX2_POLEVIK01 1346,
// MI_EX2_ABRAXAS01 1347) are Floor 2's own Gullah and Abraxas, with three times EX Floor 1's HP, attack and EXP, in pearl and gold models (models/mvr_ex2*.glb, `npm run ex2:floor`).
/** WI_WORLD_HEAVENEX02 (Resource/defineWorld.h). */
export const EX_FLOOR_2_WORLD = 251;
/** WI_WORLD_HEAVEN02, the floor whose music and flying rule it copies. */
export const FLOOR_2_WORLD = 22;
/** Its map folder in the assets. */
export const EX_FLOOR_2_FOLDER = 'wdheavenex02';
/** `EXFLOOR2_NUMBER`, `EXFLOOR2_COST` (WORLDSERVER/ExFloor.h): the World checks and takes them; the level is EX Floor 1's. */
export const EX_FLOOR_2_NUMBER = 8;
export const EX_FLOOR_2_COST = 20_000_000;
/** The worlds that are an EX floor, and what an entry (and an Assist's way in) costs on each. */
export const EX_FLOOR_WORLDS: ReadonlyMap<number, number> = new Map([[EX_FLOOR_WORLD, EX_FLOOR_COST], [EX_FLOOR_2_WORLD, EX_FLOOR_2_COST]]);

/** A monster of the floor: its index (MI_EX1_*), the mover it copies, and what propMover.txt gives it. */
export interface ExFloorMover {
  index: number;
  original: number;
  name: string;
  level: number;
  hp: number;
  exp: number;
  model: string;
}

const CATSY = 'models/mvr_excaitsith.glb', HARPY = 'models/mvr_exharpy.glb';

export const EX_FLOOR_MOVERS: readonly ExFloorMover[] = [
  { index: 1181, original: 958, name: 'Small Cinder Catsy', level: 120, hp: 186_075, exp: 2_392_393, model: CATSY },
  { index: 1182, original: 959, name: 'Cinder Catsy', level: 122, hp: 191_595, exp: 2_463_364, model: CATSY },
  { index: 1183, original: 960, name: 'Captain Cinder Catsy', level: 124, hp: 204_315, exp: 2_626_907, model: CATSY },
  { index: 1184, original: 922, name: 'Small Ember Harpy', level: 126, hp: 210_075, exp: 2_700_964, model: HARPY },
  { index: 1185, original: 923, name: 'Ember Harpy', level: 128, hp: 429_030, exp: 5_516_100, model: HARPY },
  { index: 1186, original: 924, name: 'Captain Ember Harpy', level: 130, hp: 434_715, exp: 5_589_193, model: HARPY },
  { index: 1187, original: 926, name: 'Magma Gullah', level: 130, hp: 475_350, exp: 6_111_643, model: 'models/mvr_expolevik.glb' },
  { index: 1188, original: 930, name: 'Blazing Abraxas', level: 130, hp: 558_465, exp: 7_180_264, model: 'models/mvr_exabraxas.glb' },
];

/** EX Floor 2's monsters: Floor 2's own Gullah and Abraxas, as EX Floor 1 has them, with what propMover.txt gives them (HP, attack and EXP three times as much). */
export const EX_FLOOR_2_MOVERS: readonly ExFloorMover[] = [
  { index: 1346, original: 926, name: 'Luminous Gullah', level: 130, hp: 1_426_050, exp: 18_334_929, model: 'models/mvr_ex2polevik.glb' },
  { index: 1347, original: 930, name: 'Divine Abraxas', level: 130, hp: 1_675_395, exp: 21_540_792, model: 'models/mvr_ex2abraxas.glb' },
];

/**
 * The game data with the floor's world and monsters. `hasAsset` says whether the asset index has a key: without the
 * lava map the world is Floor 1's own (the same ground and doors), without an ember model the monster is the original's.
 */
export function withExFloor(data: GameData, hasAsset: (key: string) => boolean = () => false): GameData {
  const floor1 = data.worlds.get(FLOOR_1_WORLD);
  if (floor1 !== undefined && !data.worlds.has(EX_FLOOR_WORLD)) {
    data.worlds.set(EX_FLOOR_WORLD, hasAsset(`worlds/${EX_FLOOR_FOLDER}/manifest.json`) ? EX_FLOOR_FOLDER : floor1);
  }
  if (data.noFlyWorlds.has(FLOOR_1_WORLD)) data.noFlyWorlds = new Set([...data.noFlyWorlds, EX_FLOOR_WORLD]);
  // custom (owner 2026-12-21): EX Floor 2, the tower's Floor 2 in light
  const floor2 = data.worlds.get(FLOOR_2_WORLD);
  if (floor2 !== undefined && !data.worlds.has(EX_FLOOR_2_WORLD)) {
    data.worlds.set(EX_FLOOR_2_WORLD, hasAsset(`worlds/${EX_FLOOR_2_FOLDER}/manifest.json`) ? EX_FLOOR_2_FOLDER : floor2);
  }
  if (data.noFlyWorlds.has(FLOOR_2_WORLD)) data.noFlyWorlds = new Set([...data.noFlyWorlds, EX_FLOOR_2_WORLD]);
  for (const mover of [...EX_FLOOR_MOVERS, ...EX_FLOOR_2_MOVERS]) {
    const row = data.movers.get(mover.original);
    if (row === undefined || data.movers.has(mover.index)) continue;
    data.movers.set(mover.index, {
      ...row, index: mover.index, name: mover.name, level: mover.level, addHp: mover.hp, expValue: mover.exp,
      model: hasAsset(mover.model) ? mover.model : row.model,
    });
  }
  return data;
}

/** The audio catalog with the floor's music: Floor 1's rows (a catalog without them is left as it is). */
export function withExFloorAudio(audio: WebAudio | null): WebAudio | null {
  const music = audio?.worlds[FLOOR_1_WORLD];
  if (audio !== null && music !== undefined && audio.worlds[EX_FLOOR_WORLD] === undefined) audio.worlds[EX_FLOOR_WORLD] = music;
  const music2 = audio?.worlds[FLOOR_2_WORLD];
  if (audio !== null && music2 !== undefined && audio.worlds[EX_FLOOR_2_WORLD] === undefined) audio.worlds[EX_FLOOR_2_WORLD] = music2;
  return audio;
}
