// custom (owner 2026-12-15): Saint Morning Circus, the second weekly dungeon, in the game data. Its world and monsters live only
// in the server's Resource, so the client adds them here, as Frozen Kebaras' (frozenKebarasData.ts):
//
//   the world   WI_DUNGEON_RUN_CIRCUS 248 (defineWorld.h), a map of its own (worlds/wdsaintcircus), no flying. There is no
//               other map to show instead: without its files the world stays unmapped and the world screen says so.
//   the movers  MI_CIR_* 1196-1204 (defineObj.h): the real Bearnerky (circus bear), Cardpuppet, Violet Magician Troupe and
//               Popcrank models, skeletons and motions (no recolour, no model files of their own), with the names, levels,
//               HP and EXP of propMover.txt (each has the stats of the Frozen Kebaras monster of its stage).
//   the chests  the four iced chests, controls 104-107, as they are (furniture/icedChest.ts is not tied to a world)
//   no snow     winter/christmas.ts is not told about 248: the circus has a warm dusk, not snow

import type { WebAudio } from '@flyffweb/formats';
import type { GameData } from '../gameData';
import { CORAL_KINGSTER } from './coralIsleData'; // custom (owner 2026-12-20): Coral Isle
import { ICED_BANG, stompMotions } from './frozenKebarasData';

/** WI_DUNGEON_RUN_CIRCUS (Resource/defineWorld.h). */
export const CIRCUS_WORLD = 248;
/** Its map folder in the assets. */
export const CIRCUS_FOLDER = 'wdsaintcircus';

/** MI_CIR_QUEEN: the boss that does Iced Bang's stomp (its `MTI_ATK4` is the Queen's first swing, as mdlDyna.inc has it). */
export const QUEEN_POPCRANK = 1204;

/** Whether a mover's fourth swing (`OBJSTA_ATK4`) is the stomp: Iced Bang's, the Queen Popcrank's and Boss Kingster's (`STOMP`). */
export const isStomper = (index: number): boolean => index === ICED_BANG || index === QUEEN_POPCRANK || index === CORAL_KINGSTER;

/** A monster: its index (MI_CIR_*), the mover whose model, skeleton and motions it has, its row of propMover.txt and its size. */
export interface CircusMover {
  index: number;
  /** The original monster's index (MI_BEARNUCKY2 ...): its row gives the model, the skeleton and the motions. */
  original: number;
  name: string;
  level: number;
  /** `dwClass` (RANK_*): 2 a normal monster, 5 a giant (the boss dot, no stun). */
  rank: number;
  hp: number;
  exp: number;
  /** `eElementType`: 1 fire, 3 electricity, 4 wind. */
  element: number;
  /** `m_fScale` of the entry in mdlDyna.inc, which the World sends with each. */
  scale: number;
}

/**
 * The nine monsters. Levels, ranks, HP, EXP and elements are those of the Frozen monster of the stage (the server's
 * propMover.txt rows MI_CIR_* copy MI_FRZ_*), the names those of propMover.txt.txt (IDS_PROPMOVER_TXT_001640 on), the sizes
 * those of mdlDyna.inc. If the server's propMover.txt or mdlDyna.inc changes, this table must change.
 */
export const CIRCUS_MOVERS: readonly CircusMover[] = [
  { index: 1196, original: 834, name: 'Circus Bear', level: 45, rank: 2, hp: 18_100, exp: 1_692, element: 4, scale: 1 },
  { index: 1197, original: 836, name: 'Giant Circus Bear', level: 45, rank: 5, hp: 500_000, exp: 59_050, element: 1, scale: 3.2 },
  { index: 1198, original: 85, name: 'Card Puppet', level: 50, rank: 2, hp: 71_400, exp: 3_101, element: 4, scale: 1 },
  { index: 1199, original: 812, name: 'Violet Troupe Magician', level: 50, rank: 2, hp: 71_400, exp: 3_101, element: 4, scale: 1.5 },
  { index: 1200, original: 816, name: 'Arc Master of the Troupe', level: 55, rank: 5, hp: 1_000_000, exp: 182_870, element: 1, scale: 2.8 },
  { index: 1201, original: 520, name: 'Pawn Popcrank', level: 65, rank: 2, hp: 77_600, exp: 12_897, element: 3, scale: 1 },
  { index: 1202, original: 522, name: 'Rook Popcrank', level: 65, rank: 2, hp: 77_600, exp: 12_897, element: 3, scale: 1 },
  { index: 1203, original: 523, name: 'Bishop Popcrank', level: 65, rank: 2, hp: 77_600, exp: 12_897, element: 3, scale: 2 },
  { index: QUEEN_POPCRANK, original: 839, name: 'Queen Popcrank', level: 65, rank: 5, hp: 3_000_000, exp: 536_810, element: 1, scale: 4.5 },
];
/** `fSpeed` and `dwBelligerence` (BELLI_MELEE) of all nine. */
const SPEED = 0.06, BELLIGERENCE = 12;

/** The game data with the dungeon's world and monsters. `hasAsset` says whether the asset index has a key. */
export function withSaintCircus(data: GameData, hasAsset: (key: string) => boolean = () => false): GameData {
  if (hasAsset(`worlds/${CIRCUS_FOLDER}/manifest.json`)) data.worlds.set(CIRCUS_WORLD, CIRCUS_FOLDER);
  data.noFlyWorlds = new Set([...data.noFlyWorlds, CIRCUS_WORLD]);
  for (const mover of CIRCUS_MOVERS) {
    const row = data.movers.get(mover.original);
    if (row === undefined || data.movers.has(mover.index)) continue;
    data.movers.set(mover.index, {
      ...row, index: mover.index, name: mover.name, level: mover.level, rank: mover.rank, addHp: mover.hp, expValue: mover.exp,
      element: mover.element, speed: SPEED, belligerence: BELLIGERENCE, killable: 1, modelScale: mover.scale,
      motions: mover.index === QUEEN_POPCRANK ? stompMotions(row.motions) : row.motions,
    });
  }
  return data;
}

/**
 * The whole map's track: music 12, `bgmth5playground.ogg`, a playful fun-fair feel (the converted assets have no circus track;
 * the owner's choice). The alternative is music 14, `bgmth7maskball.ogg`: change this one line.
 */
const CIRCUS_MUSIC = 12;

/**
 * The audio catalog with the dungeon's music: `CIRCUS_MUSIC` for the whole map, and it stays during fights (`combatMusicOf` has no battle
 * track for 248). A catalog without that track is left as it is.
 */
export function withSaintCircusAudio(audio: WebAudio | null): WebAudio | null {
  if (audio !== null && audio.music[CIRCUS_MUSIC] !== undefined && audio.worlds[CIRCUS_WORLD] === undefined) {
    audio.worlds[CIRCUS_WORLD] = { bgm: CIRCUS_MUSIC, regions: [] };
  }
  return audio;
}
