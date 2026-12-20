// custom (owner 2026-12-20): Coral Isle, the long weekly dungeon, in the game data. Its world and monsters live only in the
// server's Resource, so the client adds them here, as Saint Morning Circus' (saintCircusData.ts):
//
//   the world   WI_DUNGEON_RUN_CORAL 250 (defineWorld.h), a map of its own (worlds/wdcoralisle), no flying. There is no
//               other map to show instead: without its files the world stays unmapped and the world screen says so.
//   the movers  MI_CRL_* 1289-1304 (defineObj.h): the original sea monsters' models, motions and textures, ten "Small" ones
//               before each "Boss" (its Captain, twice the size), and Boss Creper with Boss Kingster (three times) at the
//               end; the names, levels, HP and EXP of propMover.txt, which are the Frozen Kebaras monsters'.
//   the skills  Boss Creper has Red Meteonyker's, Boss Kingster the Clockworks': what their swings show (`coralBossSkill`).

import type { WebAudio } from '@flyffweb/formats';
import type { Vec3 } from '@flyffweb/protocol';
import type { GameData } from '../gameData';
import { ObjSta } from '../sim/constants';
import { FROZEN_MOVERS, stompMotions } from './frozenKebarasData';

/** WI_DUNGEON_RUN_CORAL (Resource/defineWorld.h). */
export const CORAL_WORLD = 250;
/** Its map folder in the assets. */
export const CORAL_FOLDER = 'wdcoralisle';
/** MI_CRL_CREPER and MI_CRL_FINAL (Boss Kingster, who stomps as Iced Bang does). */
export const CORAL_CREPER = 1303;
export const CORAL_KINGSTER = 1304;

/** A monster: its index (MI_CRL_*), the mover it copies, how many times that one's size it is, and its row of propMover.txt. */
export interface CoralMover {
  index: number;
  original: number;
  name: string;
  size: number;
  level: number;
  /** `dwClass` (RANK_*): 2 a normal monster, 5 a giant (the boss dot, no stun). */
  rank: number;
  hp: number;
  exp: number;
  element: number;
}

/** The Frozen Kebaras monsters whose stats these have (MI_FRZ_*). */
const YETI = 1190, GIANT_YETI = 1191, MAMMOTH = 1192, GIANT_MAMMOTH = 1193, GHOST_KING = 1194, ICED = 1195;
const mover = (index: number, original: number, name: string, size: number, frozen: number): CoralMover => {
  const stats = FROZEN_MOVERS.find((m) => m.index === frozen)!;
  return { index, original, name, size, level: stats.level, rank: stats.rank, hp: stats.hp, exp: stats.exp, element: stats.element };
};

export const CORAL_MOVERS: readonly CoralMover[] = [
  mover(1289, 1017, 'Small Meral', 1, YETI), mover(1290, 1019, 'Boss Meral', 2, GIANT_YETI),
  mover(1291, 1014, 'Small Dorian', 1, YETI), mover(1292, 1016, 'Boss Dorian', 2, GIANT_YETI),
  mover(1293, 1011, 'Small Tigar', 1, MAMMOTH), mover(1294, 1013, 'Boss Tigar', 2, GIANT_YETI),
  mover(1295, 1008, 'Small Okean', 1, MAMMOTH), mover(1296, 1010, 'Boss Okean', 2, GIANT_MAMMOTH),
  mover(1297, 1005, 'Small Atrox', 1, MAMMOTH), mover(1298, 1007, 'Boss Atrox', 2, GIANT_MAMMOTH),
  mover(1299, 1002, 'Small Naga', 1, GHOST_KING), mover(1300, 1004, 'Boss Naga', 2, GIANT_MAMMOTH),
  mover(1301, 996, 'Small Kraken', 1, GHOST_KING), mover(1302, 998, 'Boss Kraken', 2, GIANT_MAMMOTH),
  mover(CORAL_CREPER, 1001, 'Boss Creper', 3, ICED), mover(CORAL_KINGSTER, 995, 'Boss Kingster', 3, ICED),
];
/** `fSpeed` and `dwBelligerence` (BELLI_MELEE) of all sixteen: the Frozen Kebaras monsters'. */
const SPEED = 0.06, BELLIGERENCE = 12;

/** The game data with the dungeon's world and monsters. `hasAsset` says whether the asset index has a key. */
export function withCoralIsle(data: GameData, hasAsset: (key: string) => boolean = () => false): GameData {
  if (hasAsset(`worlds/${CORAL_FOLDER}/manifest.json`)) data.worlds.set(CORAL_WORLD, CORAL_FOLDER);
  data.noFlyWorlds = new Set([...data.noFlyWorlds, CORAL_WORLD]);
  for (const m of CORAL_MOVERS) {
    const row = data.movers.get(m.original);
    if (row === undefined || data.movers.has(m.index)) continue;
    const finalBoss = m.index === CORAL_CREPER || m.index === CORAL_KINGSTER;
    data.movers.set(m.index, {
      ...row, index: m.index, name: m.name, level: m.level, rank: m.rank, addHp: m.hp, expValue: m.exp, element: m.element,
      speed: SPEED, belligerence: BELLIGERENCE, killable: 1, modelScale: (row.modelScale ?? 1) * m.size,
      // the fourth skill's motion is the first swing's file (mdlDyna.inc), as Iced Bang's stomp
      motions: finalBoss ? stompMotions(row.motions) : row.motions,
    });
  }
  return data;
}

/** The whole map's track: music 120, `bgmfi1flaris.ogg`, Flaris' open-air field theme (the game has no beach track). */
const CORAL_MUSIC = 120;

/** The audio catalog with the dungeon's music. A catalog without that track is left as it is. */
export function withCoralIsleAudio(audio: WebAudio | null): WebAudio | null {
  if (audio !== null && audio.music[CORAL_MUSIC] !== undefined && audio.worlds[CORAL_WORLD] === undefined) {
    audio.worlds[CORAL_WORLD] = { bgm: CORAL_MUSIC, regions: [] };
  }
  return audio;
}

/** `XI_NPCSP1*` (the Clockworks') and `XI_NPCMETEONYKER` (Resource/defineObj.h). */
const XI_AMP = 1611, XI_CANNON = 1613, XI_SLASH = 1615, XI_BALL = 1616, XI_BOOM = 1617, XI_SPARK = 1618, XI_BURN = 1863;
/** The shells are drawn four times their size (`SetScale( 4, 4, 4 )`). */
const BALL_SCALE = 4;

/** What a boss' swing shows: effects at places, the camera's quake, and a shell flying to the target. */
export interface BossSkillShow {
  effects: { xi: number; pos: Vec3; angle?: number; scale?: number; follow?: boolean }[];
  quake: { frames: number; size: number } | null;
  shot: { from: Vec3; flightXi: number; hitXi: number; scale: number } | null;
}

/** `AngleToVectorXZ( angle, reach )` from `pos`, `up` metres above it. */
function ahead(pos: Vec3, angle: number, reach: number, up: number): Vec3 {
  const theta = (angle * Math.PI) / 180;
  return [pos[0] + Math.sin(theta) * reach, pos[1] + up, pos[2] - Math.cos(theta) * reach];
}

/**
 * The two final bosses' swings, after `CMover::OnAttackMelee_ClockWorks` and `_Meteonyker` (`MoverActEvent.cpp`); the
 * damage is the World's. Neuz places some at bone points of the originals' models; here they are before the boss. Null:
 * show the ordinary blow (any other monster, and the Creper's bite). The Kingster's fourth, the stomp, is `isStomper`'s.
 */
export function coralBossSkill(index: number, state: number, boss: { pos: Vec3; angle: number }, target: Vec3): BossSkillShow | null {
  const { pos, angle } = boss;
  const nothing: BossSkillShow = { effects: [], quake: null, shot: null };
  const shell = (from: Vec3): BossSkillShow['shot'] => ({ from, flightXi: XI_BALL, hitXi: XI_BOOM, scale: BALL_SCALE });
  if (index === CORAL_KINGSTER) {
    if (state === ObjSta.ATK1) { // the slash, 6 m before it
      return { effects: [{ xi: XI_SLASH, pos: ahead(pos, angle, 6, 0.5), angle: -angle }], quake: { frames: 15, size: 0.5 }, shot: null };
    }
    if (state === ObjSta.ATK2) { // the cannon
      const muzzle = ahead(pos, angle, 4, 3);
      return { effects: [{ xi: XI_CANNON, pos: muzzle, angle: -angle, scale: BALL_SCALE }], quake: null, shot: shell(muzzle) };
    }
    if (state === ObjSta.ATK3) { // the laser: the charge on it, sparks along the line to the target
      const from = ahead(pos, angle, 3, 3);
      const sparks = [1, 2, 3, 4, 5, 6].map((n) => ({
        xi: XI_SPARK,
        pos: [from[0] + ((target[0] - from[0]) * n) / 6, from[1] + ((target[1] + 1 - from[1]) * n) / 6, from[2] + ((target[2] - from[2]) * n) / 6] as Vec3,
      }));
      return { effects: [{ xi: XI_AMP, pos, follow: true }, ...sparks], quake: { frames: 30, size: 0.7 }, shot: null };
    }
    return null;
  }
  if (index === CORAL_CREPER) {
    if (state === ObjSta.ATK2) return nothing; // the pull: the World moves the players
    if (state === ObjSta.ATK3) return { effects: [], quake: null, shot: shell(ahead(pos, angle, 5, 3.5)) }; // the fireball
    if (state === ObjSta.ATK4) return { effects: [{ xi: XI_BURN, pos }], quake: null, shot: null }; // the burn
  }
  return null;
}
