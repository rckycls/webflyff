// custom (owner 2026-12-20): Coral Isle. Its world, sixteen monsters and music in the game data
// (world/dungeon/coralIsleData.ts), the final bosses' swings, the world lists and the Dungeons window's picture.

import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import {
  CORAL_CREPER, CORAL_FOLDER, CORAL_KINGSTER, CORAL_MOVERS, CORAL_WORLD, coralBossSkill, withCoralIsle, withCoralIsleAudio,
} from '../src/world/dungeon/coralIsleData';
import { isStomper } from '../src/world/dungeon/saintCircusData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import { dungeonPictureKey } from '../src/world/dungeon/dungeonWindow';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { ObjSta } from '../src/world/sim/constants';
import type { GameData } from '../src/world/gameData';
import { gameDataOf, webMoverOf } from './helpers/movers';

const nameOf = (index: number): string => `original${index}`;
const ATK = (index: number, n: number): string => `motions/${nameOf(index)}/atk${n}.glb`;
/** The originals as movers.json has them: the Merals are drawn 1.2 times, the others as they are. */
const ORIGINALS = [...new Set(CORAL_MOVERS.map((m) => m.original))];
const sizeOf = (index: number): number | undefined => (index === 1017 || index === 1019 ? 1.2 : undefined);

function data(): GameData {
  return gameDataOf({
    movers: new Map(ORIGINALS.map((index) => [index, webMoverOf({
      index, name: nameOf(index), model: `models/${nameOf(index)}.glb`, skeleton: `skeletons/${nameOf(index)}.glb`,
      motions: { 23: ATK(index, 1), 24: ATK(index, 2), 25: ATK(index, 2) }, textureEx: 2,
      ...(sizeOf(index) === undefined ? {} : { modelScale: sizeOf(index) }),
    })])),
    worlds: new Map([[245, 'dukrr']]),
    noFlyWorlds: new Set([245]),
  });
}
const converted = (key: string): boolean => key === `worlds/${CORAL_FOLDER}/manifest.json`;

describe('Coral Isle game data', () => {
  it('world 250 is its own map once it is converted; nobody flies or farms there', () => {
    expect([CORAL_WORLD, CORAL_FOLDER]).toEqual([250, 'wdcoralisle']);
    expect(withCoralIsle(data(), converted).worlds.get(250)).toBe('wdcoralisle');
    expect(withCoralIsle(data()).worlds.has(250)).toBe(false);
    expect(withCoralIsle(data(), converted).noFlyWorlds.has(250)).toBe(true);
    expect(FARM_BLOCKED_WORLDS.has(250)).toBe(true);
  });

  it('sixteen monsters: the originals, the bosses twice their size and the last two three times', () => {
    const d = withCoralIsle(data(), converted);
    expect(CORAL_MOVERS.map((m) => m.index)).toEqual(Array.from({ length: 16 }, (_, i) => 1289 + i));
    expect(CORAL_MOVERS.map((m) => m.size)).toEqual([1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 3, 3]);
    for (const m of CORAL_MOVERS) {
      const row = d.movers.get(m.index)!;
      expect(row, m.name).toMatchObject({
        name: m.name, level: m.level, rank: m.rank, addHp: m.hp, expValue: m.exp, speed: 0.06, textureEx: 2,
        model: `models/${nameOf(m.original)}.glb`,
      });
      expect(row.modelScale).toBeCloseTo((sizeOf(m.original) ?? 1) * m.size);
      expect(d.movers.get(m.original)!.name).toBe(nameOf(m.original)); // the originals stay
    }
  });

  it('the last two have a fourth swing, and only Boss Kingster stomps with it', () => {
    const d = withCoralIsle(data(), converted);
    for (const [index, original] of [[CORAL_CREPER, 1001], [CORAL_KINGSTER, 995]] as const) {
      const motions = d.movers.get(index)!.motions;
      expect([motions[23], motions[24], motions[25], motions[26]]).toEqual([ATK(original, 1), ATK(original, 2), ATK(original, 2), ATK(original, 1)]);
    }
    expect([isStomper(CORAL_KINGSTER), isStomper(CORAL_CREPER)]).toEqual([true, false]);
  });

  it('plays its field theme where the catalog has it', () => {
    const audio = { music: { 120: { ogg: 'a', mp3: 'b' } }, worlds: {} } as unknown as WebAudio;
    expect(withCoralIsleAudio(audio)!.worlds[250]).toEqual({ bgm: 120, regions: [] });
    expect(withCoralIsleAudio({ music: {}, worlds: {} } as unknown as WebAudio)!.worlds).toEqual({});
  });

  it('has a picture in the Dungeons window', () => {
    expect(OWN_ICONS.has(dungeonPictureKey(250))).toBe(true);
  });
});

describe('Coral Isle boss skills', () => {
  const boss = { pos: [10, 100, -10] as [number, number, number], angle: 90 };
  const target: [number, number, number] = [30, 100, -10];
  const xis = (index: number, state: number): number[] => coralBossSkill(index, state, boss, target)!.effects.map((e) => e.xi);

  it('Boss Kingster slashes 6 m ahead, fires a shell and a laser; the stomp is the stomper path', () => {
    const slash = coralBossSkill(CORAL_KINGSTER, ObjSta.ATK1, boss, target)!;
    expect(slash.effects[0]).toMatchObject({ xi: 1615, angle: -90 });
    expect([slash.effects[0]!.pos[0], slash.effects[0]!.pos[2]].map((v) => Math.round(v))).toEqual([16, -10]);
    expect(coralBossSkill(CORAL_KINGSTER, ObjSta.ATK2, boss, target)!.shot).toMatchObject({ flightXi: 1616, hitXi: 1617 });
    expect(xis(CORAL_KINGSTER, ObjSta.ATK3)).toEqual([1611, 1618, 1618, 1618, 1618, 1618, 1618]);
    expect(coralBossSkill(CORAL_KINGSTER, ObjSta.ATK4, boss, target)).toBeNull();
  });

  it('Boss Creper bites as any monster, pulls unseen, throws a fireball and burns', () => {
    expect(coralBossSkill(CORAL_CREPER, ObjSta.ATK1, boss, target)).toBeNull();
    expect(coralBossSkill(CORAL_CREPER, ObjSta.ATK2, boss, target)).toEqual({ effects: [], quake: null, shot: null });
    expect(coralBossSkill(CORAL_CREPER, ObjSta.ATK3, boss, target)!.shot).toMatchObject({ flightXi: 1616, hitXi: 1617 });
    expect(xis(CORAL_CREPER, ObjSta.ATK4)).toEqual([1863]);
    expect(coralBossSkill(1289, ObjSta.ATK1, boss, target)).toBeNull();
  });
});
