// custom (owner 2026-12-01): the run dungeon's world and monsters in the game data (world/dungeon/dungeonData.ts).

import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import { RUN_DUNGEON_WORLD, withRunDungeonAudio, withRunDungeonMovers, withRunDungeonWorlds } from '../src/world/dungeon/dungeonData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import type { GameData } from '../src/world/gameData';
import { gameDataOf, webMoverOf } from './helpers/movers';

function data(): GameData {
  return gameDataOf({
    movers: new Map([
      [861, webMoverOf({ index: 861, name: 'Ivillis Guardian', model: 'models/a.glb' })],
      [862, webMoverOf({ index: 862, name: 'Ivillis Quaker', model: 'models/b.glb' })],
      [863, webMoverOf({ index: 863, name: 'Ivillis Mucilager', model: 'models/c.glb' })],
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

  it('movers 1157-1159 are 861-863 under their own index', () => {
    const d = withRunDungeonMovers(data());
    for (const [copy, original] of [[1157, 861], [1158, 862], [1159, 863]] as const) {
      expect(d.movers.get(copy)!.index).toBe(copy);
      expect(d.movers.get(copy)!.name).toBe(d.movers.get(original)!.name);
      expect(d.movers.get(copy)!.model).toBe(d.movers.get(original)!.model);
    }
  });

  it('a catalog without the originals gets nothing', () => {
    expect(withRunDungeonMovers(gameDataOf({})).movers.has(1157)).toBe(false);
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
