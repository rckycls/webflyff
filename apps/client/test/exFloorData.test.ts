// custom (owner 2026-12-12): Forsaken Tower EX Floor 1's world and monsters in the game data (world/dungeon/exFloorData.ts).

import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import { EX_FLOOR_MOVERS, EX_FLOOR_WORLD, withExFloor, withExFloorAudio } from '../src/world/dungeon/exFloorData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import type { GameData } from '../src/world/gameData';
import { gameDataOf, webMoverOf } from './helpers/movers';

function data(noFly: number[] = []): GameData {
  return gameDataOf({
    movers: new Map([
      [923, webMoverOf({ index: 923, name: 'Harpy', level: 70, addHp: 28602, expValue: 17721, model: 'models/mvr_harpy.glb', textureEx: 1 })],
      [958, webMoverOf({ index: 958, name: 'Small Catsy', model: 'models/mvr_caitsith.glb' })],
    ]),
    worlds: new Map([[21, 'wdheaven01']]),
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
