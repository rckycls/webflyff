// custom (owner 2026-12-15): Saint Morning Circus. Its world, nine monsters and music in the game data
// (world/dungeon/saintCircusData.ts), the stomp's helper, the world lists and the Dungeons window's picture.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import { ICED_BANG } from '../src/world/dungeon/frozenKebarasData';
import {
  CIRCUS_FOLDER, CIRCUS_MOVERS, CIRCUS_WORLD, QUEEN_POPCRANK, isStomper, withSaintCircus, withSaintCircusAudio,
} from '../src/world/dungeon/saintCircusData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import { dungeonPictureKey } from '../src/world/dungeon/dungeonWindow';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import type { GameData } from '../src/world/gameData';
import { gameDataOf, webMoverOf } from './helpers/movers';

/** The originals' rows, as movers.json has them (index, model; the Popcrank's rows share one model, as the Prankster's). */
const ORIGINALS: readonly [number, string, string][] = [
  [834, 'Specialist Bearnerky', 'circusbear'], [836, 'Captian Bearnerky', 'circusbear'], [85, 'Cardpuppet', 'cardpuppet'],
  [812, 'Member of the Violet Magician Troupe', 'prankster'], [816, 'Arc Master of the Violet Magician Troupe', 'prankster'],
  [520, 'Pawn Popcrank', 'popcrank'], [522, 'Rook Popcrank', 'popcrank'], [523, 'Bishop Popcrank', 'popcrank'], [839, 'Queen Popcrank', 'popcrank'],
];
const ATK1 = (name: string): string => `motions/mvr_${name}/mvr_${name}_atk1.glb`;

function data(): GameData {
  return gameDataOf({
    movers: new Map(ORIGINALS.map(([index, name, model]) => [index, webMoverOf({
      index, name, level: 100, speed: 0.075, rank: 4, addHp: 1, expValue: 1, model: `models/mvr_${model}.glb`,
      skeleton: `skeletons/mvr_${model}.glb`, motions: { 0: `motions/mvr_${model}/mvr_${model}_stand.glb`, 23: ATK1(model) },
    })])),
    worlds: new Map([[2, 'wdkebaras'], [245, 'dukrr']]),
    noFlyWorlds: new Set([245]),
  });
}
const converted = (key: string): boolean => key === `worlds/${CIRCUS_FOLDER}/manifest.json`;

describe('Saint Morning Circus game data', () => {
  it('world 248 is its own map once it is converted; until then it is unmapped, so the screen says so', () => {
    expect([CIRCUS_WORLD, CIRCUS_FOLDER]).toEqual([248, 'wdsaintcircus']);
    expect(withSaintCircus(data(), converted).worlds.get(248)).toBe('wdsaintcircus');
    expect(withSaintCircus(data()).worlds.has(248)).toBe(false);
    expect(withSaintCircus(data(), (key) => key.startsWith('models/')).worlds.has(248)).toBe(false);
  });

  it('nobody flies there, and Auto Play does not farm there', () => {
    const noFly = withSaintCircus(data(), converted).noFlyWorlds;
    expect([noFly.has(245), noFly.has(248)]).toEqual([true, true]);
    expect(FARM_BLOCKED_WORLDS.has(248)).toBe(true);
    expect(FARM_BLOCKED_WORLDS.has(247)).toBe(true);
  });

  it('every one of the nine monsters has a row: its name and size, the original model, skeleton and motions', () => {
    const d = withSaintCircus(data(), converted);
    expect(CIRCUS_MOVERS.map((m) => [m.index, m.name, m.original, m.scale])).toEqual([
      [1196, 'Circus Bear', 834, 1], [1197, 'Giant Circus Bear', 836, 3.2], [1198, 'Card Puppet', 85, 1],
      [1199, 'Violet Troupe Magician', 812, 1.5], [1200, 'Arc Master of the Troupe', 816, 2.8], [1201, 'Pawn Popcrank', 520, 1],
      [1202, 'Rook Popcrank', 522, 1], [1203, 'Bishop Popcrank', 523, 2], [1204, 'Queen Popcrank', 839, 4.5],
    ]);
    for (const mover of CIRCUS_MOVERS) {
      const row = d.movers.get(mover.index);
      const original = d.movers.get(mover.original)!;
      expect(row, mover.name).toMatchObject({
        index: mover.index, name: mover.name, level: mover.level, rank: mover.rank, addHp: mover.hp, expValue: mover.exp,
        element: mover.element, speed: 0.06, belligerence: 12, killable: 1, modelScale: mover.scale,
        model: original.model, skeleton: original.skeleton,
      });
      expect(row!.motions[0]).toBe(original.motions[0]);
      expect(d.movers.get(mover.original)!.name).toBe(ORIGINALS.find(([i]) => i === mover.original)![1]); // the originals stay
    }
  });

  it("each has the stats of its stage's Frozen Kebaras monster", () => {
    const stats = CIRCUS_MOVERS.map((m) => [m.level, m.rank, m.hp, m.exp, m.element]);
    const frozen = [
      [45, 2, 18_100, 1_692, 4], [45, 5, 500_000, 59_050, 1], [50, 2, 71_400, 3_101, 4], [50, 2, 71_400, 3_101, 4],
      [55, 5, 1_000_000, 182_870, 1], [65, 2, 77_600, 12_897, 3], [65, 2, 77_600, 12_897, 3], [65, 2, 77_600, 12_897, 3],
      [65, 5, 3_000_000, 536_810, 1],
    ];
    expect(stats).toEqual(frozen);
  });

  it("the Queen Popcrank has the stomp's motion (MTI_ATK4, the first swing's), which her original has not", () => {
    const d = withSaintCircus(data(), converted);
    expect(d.movers.get(QUEEN_POPCRANK)!.motions['26']).toBe(ATK1('popcrank'));
    expect(d.movers.get(839)!.motions['26']).toBeUndefined();
    expect(d.movers.get(1201)!.motions['26']).toBeUndefined();
  });

  it('a catalog without the originals gets nothing, and a second pass changes nothing', () => {
    expect(withSaintCircus(gameDataOf({}), converted).movers.size).toBe(0);
    const once = withSaintCircus(data(), converted);
    const row = once.movers.get(1196);
    expect(withSaintCircus(once, converted).movers.get(1196)).toBe(row);
  });

  it("the stomp is Iced Bang's and the Queen Popcrank's alone", () => {
    expect([ICED_BANG, QUEEN_POPCRANK]).toEqual([1195, 1204]);
    expect(isStomper(1195)).toBe(true);
    expect(isStomper(1204)).toBe(true);
    expect([1190, 1194, 1196, 1203, 1205, 47, 839].map(isStomper)).toEqual([false, false, false, false, false, false, false]);
  });

  it('the music is bgmth5playground for the whole map; a catalog without it stays as it is', () => {
    const audio = { sounds: {}, music: { 12: { ogg: 'music/bgmth5playground.ogg', mp3: null } }, worlds: {} } as unknown as WebAudio;
    const music = withSaintCircusAudio(audio)!.worlds[248]!;
    expect(music).toEqual({ bgm: 12, regions: [] });
    expect(audio.music[music.bgm]!.ogg).toBe('music/bgmth5playground.ogg');
    expect(withSaintCircusAudio(null)).toBeNull();
    const none = { sounds: {}, music: {}, worlds: {} } as unknown as WebAudio;
    expect(withSaintCircusAudio(none)!.worlds[248]).toBeUndefined();
  });

  it("the Dungeons window's picture for world 248 is in the build, and it is a 480 x 270 PNG", () => {
    expect(dungeonPictureKey(248)).toBe('ui/dungeon_248.png');
    expect(OWN_ICONS.has('ui/dungeon_248.png')).toBe(true);
    expect(OWN_ICONS.has('ui/dungeon_247.png')).toBe(true);
    const png = readFileSync(new URL('../src/icons/dungeon_248.png', import.meta.url));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([480, 270]);
  });
});
