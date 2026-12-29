// custom (owner 2026-12-21, 2026-12-23): the World Boss and its minions in the game data. The server's Resource has them (MI_WORLDBOSS 1348,
// MI_WORLDBOSS_MINION 1349: propMover.txt, mdlDyna.inc), copies of Giant Syliaca (MI_SYLIACA4 571); the client packs the web's files are
// converted from lack them, and a monster with no row is not drawn and has no name. As `dungeon/exFloorData.ts` adds its own.

import type { GameData } from './gameData';

export const WORLD_BOSS = 1348, WORLD_BOSS_MINION = 1349;
/** MI_SYLIACA4, the row both copy: its model, motions, element, speed and attacks. */
const GIANT_SYLIACA = 571;

/** What propMover.txt and mdlDyna.inc give them of their own. `hp` is one bar's: the World sends how many (HP_LAYER). */
const WORLD_BOSS_MOVERS = [
  { index: WORLD_BOSS, name: 'World Boss', level: 135, rank: 4, addHp: 1_000_000_000, expValue: 0, modelScale: 10 },
  { index: WORLD_BOSS_MINION, name: 'World Boss Minion', level: 120, rank: 1, addHp: 10_000_000, expValue: 0, modelScale: Math.fround(1.2) },
] as const;

/** How strong the boss's skin is on a monster (render/worldBossSkin.ts), null: none. */
export function worldBossSkinStrength(index: number): number | null {
  return index === WORLD_BOSS ? 1 : index === WORLD_BOSS_MINION ? 0.6 : null;
}

/** The game data with both, when Giant Syliaca is there and they are not yet. */
export function withWorldBoss(data: GameData): GameData {
  const row = data.movers.get(GIANT_SYLIACA);
  for (const mover of WORLD_BOSS_MOVERS) {
    if (row !== undefined && !data.movers.has(mover.index)) data.movers.set(mover.index, { ...row, ...mover });
  }
  return data;
}
