// custom (owner 2026-12-15): Frozen Kebaras, the weekly dungeon, in the game data. Its world, monsters and chests live only
// in the server's Resource, so the client adds them here, as the daily dungeon's (dungeonData.ts) and EX Floor 1's
// (exFloorData.ts):
//
//   the world   WI_DUNGEON_RUN_FROZEN 247 (defineWorld.h), a map of its own (worlds/wdfrozenkebaras), no flying. There is no
//               other map to show instead: without its files the world stays unmapped and the world screen says so.
//   the movers  MI_FRZ_* 1190-1195 (defineObj.h), with the names, levels, HP and EXP of propMover.txt, drawn with the frost
//               models (models/mvr_frz*.glb, `npm run frozen:kebaras` and the converter) on the original monster's skeleton
//               and motions; the original model when the asset index has no frost one. The World sends their size.
//   the chests  CI_FRZ_* 104-107 (defineObj.h), the Aminus chest (25) painted as ice; their crystals and lights are made in
//               code (furniture/icedChest.ts)

import type { WebAudio, WebMover } from '@flyffweb/formats';
import type { GameData } from '../gameData';

/** WI_DUNGEON_RUN_FROZEN (Resource/defineWorld.h). */
export const FROZEN_WORLD = 247;
/** Its map folder in the assets. */
export const FROZEN_FOLDER = 'wdfrozenkebaras';
/** WI_WORLD_KEBARAS, whose music it has. */
const KEBARAS_WORLD = 2;

/** MI_FRZ_ICEDBANG: the boss whose fourth swing is the stomp (WorldState's `onAttackMelee`). */
export const ICED_BANG = 1195;
/** What the stomp shows: the Clockworks' ring (XI_NPCSP1DIRCIRCLE) twice its size, and `SetQuake( 60, 1.5f )`. */
export const STOMP = { xi: 1614, scale: 2, quakeFrames: 60, quakeSize: 1.5 } as const;

/** A monster: its index (MI_FRZ_*), the mover whose skeleton and motions it has, and its row of propMover.txt. */
export interface FrozenMover {
  index: number;
  original: number;
  name: string;
  model: string;
  level: number;
  /** `dwClass` (RANK_*): 2 a normal monster, 5 a giant (the boss dot, no stun). */
  rank: number;
  hp: number;
  exp: number;
  /** `eElementType`: 1 fire, 3 electricity, 4 wind. */
  element: number;
}

export const FROZEN_MOVERS: readonly FrozenMover[] = [
  { index: 1190, original: 904, name: 'Frost Yetti', model: 'models/mvr_frzyeti01.glb', level: 45, rank: 2, hp: 18_100, exp: 1_692, element: 4 },
  { index: 1191, original: 905, name: 'Giant Yetti', model: 'models/mvr_frzyeti02.glb', level: 45, rank: 5, hp: 500_000, exp: 59_050, element: 1 },
  { index: 1192, original: 911, name: 'Frost Mammoth', model: 'models/mvr_frzmammoth01.glb', level: 50, rank: 2, hp: 71_400, exp: 3_101, element: 4 },
  { index: 1193, original: 912, name: 'Giant Mammoth', model: 'models/mvr_frzmammoth02.glb', level: 55, rank: 5, hp: 1_000_000, exp: 182_870, element: 1 },
  { index: 1194, original: 908, name: 'Ghost King', model: 'models/mvr_frzsadking01.glb', level: 65, rank: 2, hp: 77_600, exp: 12_897, element: 3 },
  { index: ICED_BANG, original: 47, name: 'Iced Bang', model: 'models/mvr_frzbang.glb', level: 65, rank: 5, hp: 3_000_000, exp: 536_810, element: 1 },
];
/** `fSpeed` and `dwBelligerence` (BELLI_MELEE) of all six. */
const SPEED = 0.06, BELLIGERENCE = 12;

/** The chests: control id, model, and the size the World sends with each (mdlDyna.inc). */
const FROZEN_CHESTS = [
  { id: 104, model: 'models/ctrl_frzchest01.glb', scale: 1.6 },
  { id: 105, model: 'models/ctrl_frzchest02.glb', scale: 2.3 },
  { id: 106, model: 'models/ctrl_frzchest03.glb', scale: 3 },
  { id: 107, model: 'models/ctrl_frzchest04.glb', scale: 3.5 },
] as const;
/** CI_ANIMUSCHEST, the chest they copy. */
const AMINUS_CHEST = 25;

/**
 * Iced Bang's motions: Giant Bang's, with `MTI_ATK4` (26), which mdlDyna.inc gives it alone, the first swing's file. The
 * stomp's hit frame is that motion's (a mover without the motion stands, and never hits). The Queen Popcrank's (Saint
 * Morning Circus, saintCircusData.ts) are made the same way.
 */
export const stompMotions = (motions: WebMover['motions']): WebMover['motions'] =>
  motions['23'] === undefined ? motions : { ...motions, '26': motions['23'] };

/** The game data with the dungeon's world, monsters and chests. `hasAsset` says whether the asset index has a key. */
export function withFrozenKebaras(data: GameData, hasAsset: (key: string) => boolean = () => false): GameData {
  if (hasAsset(`worlds/${FROZEN_FOLDER}/manifest.json`)) data.worlds.set(FROZEN_WORLD, FROZEN_FOLDER);
  data.noFlyWorlds = new Set([...data.noFlyWorlds, FROZEN_WORLD]);
  for (const mover of FROZEN_MOVERS) {
    const row = data.movers.get(mover.original);
    if (row === undefined || data.movers.has(mover.index)) continue;
    data.movers.set(mover.index, {
      ...row, index: mover.index, name: mover.name, level: mover.level, rank: mover.rank, addHp: mover.hp, expValue: mover.exp,
      element: mover.element, speed: SPEED, belligerence: BELLIGERENCE, killable: 1,
      motions: mover.index === ICED_BANG ? stompMotions(row.motions) : row.motions,
      model: hasAsset(mover.model) ? mover.model : row.model,
    });
  }
  const chest = data.ctrls.get(AMINUS_CHEST);
  if (chest !== undefined) {
    const ctrls = new Map(data.ctrls);
    for (const { id, model, scale } of FROZEN_CHESTS) {
      if (!ctrls.has(id)) ctrls.set(id, { id, model: hasAsset(model) ? model : chest.model, scale });
    }
    data.ctrls = ctrls;
  }
  return data;
}

/** The audio catalog with the dungeon's music: Kebaras' own (a catalog without it is left as it is). */
export function withFrozenAudio(audio: WebAudio | null): WebAudio | null {
  const music = audio?.worlds[KEBARAS_WORLD];
  if (audio !== null && music !== undefined && audio.worlds[FROZEN_WORLD] === undefined) {
    audio.worlds[FROZEN_WORLD] = { ...music, regions: [] };
  }
  return audio;
}
