// custom (owner 2026-12-23): the World Boss and its minions, which only the server's Resource has (world/worldBossData.ts).
import { describe, expect, it } from 'vitest';
import type { WebMover } from '@flyffweb/formats';
import type { GameData } from '../src/world/gameData';
import { WORLD_BOSS, WORLD_BOSS_MINION, withWorldBoss, worldBossSkinStrength } from '../src/world/worldBossData';

const syliaca = {
  index: 571, name: 'Giant Syliaca', speed: 0.075, ai: 2, flying: false, level: 73, addHp: 493414, expValue: 148311, rank: 4, belligerence: 12,
  killable: 1, hideLevel: -1, element: 3, atk1: 9261, model: 'models/mvr_syliaca.glb', skeleton: 'skeletons/mvr_syliaca.glb',
  motions: { 0: 'motions/mvr_syliaca/mvr_syliaca_stand.glb' }, textureEx: 1, modelScale: 2,
} as unknown as WebMover;
const data = (...movers: WebMover[]): GameData => ({ movers: new Map(movers.map((m) => [m.index, m])) }) as unknown as GameData;

describe('withWorldBoss', () => {
  it('adds the boss and the minion as Giant Syliaca with propMover.txt\'s own name, level, rank and HP and mdlDyna.inc\'s size', () => {
    const { movers } = withWorldBoss(data(syliaca));
    expect(movers.get(WORLD_BOSS)).toEqual({ ...syliaca, index: 1348, name: 'World Boss', level: 135, rank: 4, addHp: 1_000_000_000, expValue: 0, modelScale: 10 });
    expect(movers.get(WORLD_BOSS_MINION)).toEqual({
      ...syliaca, index: 1349, name: 'World Boss Minion', level: 120, rank: 1, addHp: 10_000_000, expValue: 0, modelScale: Math.fround(1.2),
    });
    expect(movers.get(571)).toBe(syliaca);
  });

  it('keeps a converted row, and adds nothing without Giant Syliaca', () => {
    const converted = { ...syliaca, index: WORLD_BOSS, name: 'Converted' };
    expect(withWorldBoss(data(syliaca, converted)).movers.get(WORLD_BOSS)).toBe(converted);
    expect(withWorldBoss(data()).movers.size).toBe(0);
  });

  it('only they wear the boss\'s skin, the minion quieter', () => {
    expect([1348, 1349, 571].map(worldBossSkinStrength)).toEqual([1, 0.6, null]);
  });
});
