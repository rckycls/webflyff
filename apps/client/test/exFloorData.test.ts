// custom (owner 2026-12-12): Forsaken Tower EX Floor 1's world and monsters in the game data (world/dungeon/exFloorData.ts).

import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import {
  EX_FLOOR_2_COST, EX_FLOOR_2_MOVERS, EX_FLOOR_2_NUMBER, EX_FLOOR_2_WORLD, EX_FLOOR_COST, EX_FLOOR_MOVERS, EX_FLOOR_WORLD, EX_FLOOR_WORLDS,
  withExFloor, withExFloorAudio,
} from '../src/world/dungeon/exFloorData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import type { GameData } from '../src/world/gameData';
import { gameDataOf, webMoverOf } from './helpers/movers';

function data(noFly: number[] = []): GameData {
  return gameDataOf({
    movers: new Map([
      [923, webMoverOf({ index: 923, name: 'Harpy', level: 70, addHp: 28602, expValue: 17721, model: 'models/mvr_harpy.glb', textureEx: 1 })],
      [958, webMoverOf({ index: 958, name: 'Small Catsy', model: 'models/mvr_caitsith.glb' })],
      [930, webMoverOf({ index: 930, name: 'Small Abraxas', model: 'models/mvr_abraxas.glb' })],
      [926, webMoverOf({ index: 926, name: 'Small Gullah', model: 'models/mvr_polevik.glb' })],
    ]),
    worlds: new Map([[21, 'wdheaven01'], [22, 'wdheaven02']]),
    noFlyWorlds: new Set(noFly),
  });
}

describe('EX Floor 1 game data', () => {
  it('world 246 is the lava map once it is converted, Floor 1 until then; it flies as Floor 1 does', () => {
    expect(EX_FLOOR_WORLD).toBe(246);
    expect(withExFloor(data(), (key) => key === 'worlds/wdheavenex01/manifest.json').worlds.get(246)).toBe('wdheavenex01');
    expect(withExFloor(data()).worlds.get(246)).toBe('wdheaven01');
    expect(withExFloor(data([21])).noFlyWorlds.has(246)).toBe(true);
    expect(withExFloor(data()).noFlyWorlds.has(246)).toBe(false);
  });

  it('a monster copies its original under its own index, name, level, HP and EXP, with the ember model and the same texture set', () => {
    const d = withExFloor(data(), (key) => key.startsWith('models/mvr_ex'));
    expect(d.movers.get(1185)).toMatchObject({
      index: 1185, name: 'Ember Harpy', level: 128, addHp: 429030, expValue: 5516100, model: 'models/mvr_exharpy.glb', textureEx: 1,
    });
    expect(d.movers.get(923)).toMatchObject({ name: 'Harpy', level: 70, addHp: 28602 });
    expect(EX_FLOOR_MOVERS.map((m) => m.index)).toEqual([1181, 1182, 1183, 1184, 1185, 1186, 1187, 1188]);
    expect(EX_FLOOR_MOVERS.every((m) => m.level >= 120 && m.level <= 130)).toBe(true);
  });

  it('without the ember models the original model is used; a catalog without the originals gets nothing', () => {
    expect(withExFloor(data()).movers.get(1181)).toMatchObject({ name: 'Small Cinder Catsy', model: 'models/mvr_caitsith.glb' });
    expect(withExFloor(gameDataOf({})).movers.has(1181)).toBe(false);
  });

  it("the music is Floor 1's, and Auto Play farms there as on Floor 1", () => {
    const audio = { sounds: {}, music: {}, worlds: { 21: { bgm: 7, regions: [] } } } as unknown as WebAudio;
    expect(withExFloorAudio(audio)!.worlds[246]).toBe(audio.worlds[21]);
    expect(withExFloorAudio(null)).toBeNull();
    expect(FARM_BLOCKED_WORLDS.has(246)).toBe(FARM_BLOCKED_WORLDS.has(21));
  });
});

// custom (owner 2026-12-21): EX Floor 2
describe('EX Floor 2 game data', () => {
  it('world 251 is the white map once it is converted, the tower\'s Floor 2 until then; it flies as Floor 2 does', () => {
    expect(EX_FLOOR_2_WORLD).toBe(251);
    expect(withExFloor(data(), (key) => key === 'worlds/wdheavenex02/manifest.json').worlds.get(251)).toBe('wdheavenex02');
    expect(withExFloor(data()).worlds.get(251)).toBe('wdheaven02');
    expect(withExFloor(data([22])).noFlyWorlds.has(251)).toBe(true);
    expect(withExFloor(data()).noFlyWorlds.has(251)).toBe(false);
  });

  it('is line 8 of the tower, 20,000,000 penya; the EX worlds know their fees', () => {
    expect([EX_FLOOR_2_NUMBER, EX_FLOOR_2_COST]).toEqual([8, 20_000_000]);
    expect([...EX_FLOOR_WORLDS]).toEqual([[246, EX_FLOOR_COST], [251, EX_FLOOR_2_COST]]);
  });

  it('its monsters are the Gullah 1346 and the Abraxas 1347, EX Floor 1\'s with three times the HP and EXP, in their pearl models', () => {
    expect(EX_FLOOR_2_MOVERS.map((m) => m.index)).toEqual([1346, 1347]);
    EX_FLOOR_2_MOVERS.forEach((m, i) => {
      const one = EX_FLOOR_MOVERS[6 + i]!;
      expect([m.original, m.level, m.hp, m.exp]).toEqual([one.original, one.level, one.hp * 3, one.exp * 3]);
    });
    const d = withExFloor(data(), (key) => key.startsWith('models/mvr_ex2'));
    expect(d.movers.get(1346)).toMatchObject({
      index: 1346, name: 'Luminous Gullah', level: 130, addHp: 1_426_050, expValue: 18_334_929, model: 'models/mvr_ex2polevik.glb',
    });
    expect(d.movers.has(1340)).toBe(false);
    expect(withExFloor(data()).movers.get(1347)).toMatchObject({ name: 'Divine Abraxas', model: 'models/mvr_abraxas.glb' });
  });

  it("the music is Floor 2's", () => {
    const audio = { sounds: {}, music: {}, worlds: { 22: { bgm: 9, regions: [] } } } as unknown as WebAudio;
    expect(withExFloorAudio(audio)!.worlds[251]).toBe(audio.worlds[22]);
  });
});
