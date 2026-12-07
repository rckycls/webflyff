// custom (owner 2026-12-01): the run dungeon's world and monsters in the game data (world/dungeon/dungeonData.ts).

import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import { RUN_DUNGEON_MOVERS, RUN_DUNGEON_WORLD, withRunDungeonAudio, withRunDungeonMovers, withRunDungeonWorlds } from '../src/world/dungeon/dungeonData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import type { GameData } from '../src/world/gameData';
import { gameDataOf, webMoverOf } from './helpers/movers';

function data(): GameData {
  return gameDataOf({
    movers: new Map([
      [855, webMoverOf({ index: 855, name: 'Ivillis Crasher', model: 'models/mvr_risem.glb', addHp: 15500 })],
      [861, webMoverOf({ index: 861, name: 'Ivillis Guardian', model: 'models/mvr_luia.glb' })],
      [866, webMoverOf({ index: 866, name: 'Ivillis Black Otem', model: 'models/mvr_totemia.glb', textureEx: 3 })],
      [1157, webMoverOf({ index: 1157, name: 'Mana Unicorn' })],
    ]),
    worlds: new Map([[204, 'dusatemple']]),
    noFlyWorlds: new Set([204]),
  });
}

describe('run dungeon game data', () => {
  it('world 245 is the Sa Ta temple, no flying', () => {
    const d = withRunDungeonWorlds(data());
    expect(RUN_DUNGEON_WORLD).toBe(245);
    expect(d.worlds.get(245)).toBe('dusatemple');
    expect(d.noFlyWorlds.has(245)).toBe(true);
    expect(d.worlds.get(204)).toBe('dusatemple');
  });

  it('Dark Ivillis movers 1170-1180 copy the Ivillis rows under their own index and name, with the dark model', () => {
    const d = withRunDungeonMovers(data(), (key) => key.startsWith('models/mvr_dark'));
    expect(d.movers.get(1170)).toMatchObject({ index: 1170, name: 'Dark Ivillis Crasher', model: 'models/mvr_darkrisem.glb', addHp: 15500 });
    expect(d.movers.get(1178)).toMatchObject({ name: 'Dark Ivillis Guardian', model: 'models/mvr_darkluia.glb' });
    // the Black Otem keeps its texture set (3) on the shared dark totem model
    expect(d.movers.get(1176)).toMatchObject({ name: 'Dark Ivillis Black Otem', model: 'models/mvr_darktotemia.glb', textureEx: 3 });
    expect(RUN_DUNGEON_MOVERS.map((m) => m.index)).toEqual([1170, 1171, 1172, 1173, 1174, 1175, 1176, 1177, 1178, 1179, 1180]);
    // the old copies' ids are pets in the client's catalog: left alone
    expect(d.movers.get(1157)!.name).toBe('Mana Unicorn');
  });

  it('without the dark models in the asset index the original model is used', () => {
    const d = withRunDungeonMovers(data());
    expect(d.movers.get(1178)).toMatchObject({ name: 'Dark Ivillis Guardian', model: 'models/mvr_luia.glb' });
  });

  it('a catalog without the originals gets nothing', () => {
    expect(withRunDungeonMovers(gameDataOf({})).movers.has(1170)).toBe(false);
  });

  it("the music is the Sa Ta temple's", () => {
    const audio = { sounds: {}, music: {}, worlds: { 204: { bgm: 7, regions: [] } } } as unknown as WebAudio;
    expect(withRunDungeonAudio(audio)!.worlds[245]).toBe(audio.worlds[204]);
    expect(withRunDungeonAudio(null)).toBeNull();
  });

  it('Auto Play does not farm there', () => {
    expect(FARM_BLOCKED_WORLDS.has(245)).toBe(true);
  });
});
