// custom (owner 2026-12-15): Frozen Kebaras. Its world, monsters and chests in the game data
// (world/dungeon/frozenKebarasData.ts).

import { describe, expect, it } from 'vitest';
import type { WebAudio } from '@flyffweb/formats';
import { FROZEN_FOLDER, FROZEN_MOVERS, FROZEN_WORLD, withFrozenAudio, withFrozenKebaras } from '../src/world/dungeon/frozenKebarasData';
import { FARM_BLOCKED_WORLDS } from '../src/world/autoplay/zones';
import type { GameData } from '../src/world/gameData';
import { ctrlModelOf } from '../src/world/furniture/ctrlModels';
import { gameDataOf, webMoverOf } from './helpers/movers';

const BANG_MOTIONS = { 0: 'motions/mvr_bang/mvr_bang_stand.glb', 23: 'motions/mvr_bang/mvr_bang_atk1.glb', 24: 'motions/mvr_bang/mvr_bang_atk2.glb' };

function data(): GameData {
  return gameDataOf({
    movers: new Map([
      [904, webMoverOf({
        index: 904, name: 'Yetti', level: 73, speed: 0.075, rank: 2, addHp: 31285, expValue: 29081, model: 'models/mvr_yeti01.glb',
        skeleton: 'skeletons/mvr_yeti01.glb', motions: { 0: 'motions/mvr_yeti01/mvr_yeti01_stand.glb' }, modelScale: 1.2,
      })],
      [47, webMoverOf({
        index: 47, name: 'Giant Bang', level: 23, rank: 4, model: 'models/mvr_bang.glb', skeleton: 'skeletons/mvr_bang.glb',
        motions: BANG_MOTIONS, textureEx: 1, modelScale: 2,
      })],
    ]),
    worlds: new Map([[2, 'wdkebaras'], [245, 'dukrr']]),
    noFlyWorlds: new Set([245]),
    ctrls: new Map([[25, { id: 25, model: 'models/ctrl_maflprmarseitembox-01.glb', scale: 1 }]]),
  });
}

const converted = (key: string): boolean =>
  key === 'worlds/wdfrozenkebaras/manifest.json' || key.startsWith('models/mvr_frz') || key.startsWith('models/ctrl_frzchest');

describe('Frozen Kebaras game data', () => {
  it('world 247 is its own map once it is converted; until then it is unmapped, so the screen says so', () => {
    expect([FROZEN_WORLD, FROZEN_FOLDER]).toEqual([247, 'wdfrozenkebaras']);
    expect(withFrozenKebaras(data(), converted).worlds.get(247)).toBe('wdfrozenkebaras');
    expect(withFrozenKebaras(data()).worlds.has(247)).toBe(false);
    expect(withFrozenKebaras(data(), (key) => key.startsWith('models/')).worlds.has(247)).toBe(false);
  });

  it('nobody flies there, and Auto Play does not farm there', () => {
    const noFly = withFrozenKebaras(data(), converted).noFlyWorlds;
    expect([noFly.has(245), noFly.has(247)]).toEqual([true, true]);
    expect(FARM_BLOCKED_WORLDS.has(247)).toBe(true);
  });

  it('its six monsters have their own names, levels, ranks, HP and EXP', () => {
    expect(FROZEN_MOVERS.map((m) => [m.index, m.name, m.original, m.model])).toEqual([
      [1190, 'Frost Yetti', 904, 'models/mvr_frzyeti01.glb'],
      [1191, 'Giant Yetti', 905, 'models/mvr_frzyeti02.glb'],
      [1192, 'Frost Mammoth', 911, 'models/mvr_frzmammoth01.glb'],
      [1193, 'Giant Mammoth', 912, 'models/mvr_frzmammoth02.glb'],
      [1194, 'Ghost King', 908, 'models/mvr_frzsadking01.glb'],
      [1195, 'Iced Bang', 47, 'models/mvr_frzbang.glb'],
    ]);
    const yetti = withFrozenKebaras(data(), converted).movers.get(1190);
    expect(yetti).toMatchObject({
      index: 1190, name: 'Frost Yetti', level: 45, rank: 2, speed: 0.06, addHp: 18_100, expValue: 1_692, element: 4,
      model: 'models/mvr_frzyeti01.glb',
    });
    // the frost model has no motions of its own: the skeleton and the motions are the original's
    expect(yetti).toMatchObject({ skeleton: 'skeletons/mvr_yeti01.glb', motions: { 0: 'motions/mvr_yeti01/mvr_yeti01_stand.glb' } });
    expect(withFrozenKebaras(data(), converted).movers.get(904)).toMatchObject({ name: 'Yetti', level: 73 });
  });

  it("Iced Bang is a boss with the stomp's motion (MTI_ATK4, the first swing's), which Giant Bang has not", () => {
    const d = withFrozenKebaras(data(), converted);
    expect(d.movers.get(1195)).toMatchObject({ name: 'Iced Bang', level: 65, rank: 5, addHp: 3_000_000, textureEx: 1 });
    expect(d.movers.get(1195)!.motions['26']).toBe('motions/mvr_bang/mvr_bang_atk1.glb');
    expect(d.movers.get(47)!.motions).toEqual(BANG_MOTIONS);
  });

  it('a frost model not converted is the original model; a catalog without the originals gets nothing', () => {
    expect(withFrozenKebaras(data()).movers.get(1190)).toMatchObject({ name: 'Frost Yetti', model: 'models/mvr_yeti01.glb' });
    expect(withFrozenKebaras(gameDataOf({})).movers.size).toBe(0);
  });

  it('the controls 104 to 107 are the iced chests, the plain Aminus chest until they are converted', () => {
    const d = withFrozenKebaras(data(), converted);
    expect([104, 105, 106, 107].map((id) => ctrlModelOf(d, id))).toEqual([
      { model: 'models/ctrl_frzchest01.glb', scale: 1.6 },
      { model: 'models/ctrl_frzchest02.glb', scale: 2.3 },
      { model: 'models/ctrl_frzchest03.glb', scale: 3 },
      { model: 'models/ctrl_frzchest04.glb', scale: 3.5 },
    ]);
    expect(ctrlModelOf(withFrozenKebaras(data()), 106)).toEqual({ model: 'models/ctrl_maflprmarseitembox-01.glb', scale: 3 });
    expect(ctrlModelOf(d, 25)).toEqual({ model: 'models/ctrl_maflprmarseitembox-01.glb', scale: 1 });
    expect(withFrozenKebaras(gameDataOf({})).ctrls.size).toBe(0);
  });

  it("the music is Kebaras' own; a catalog without it stays as it is", () => {
    const audio = { sounds: {}, music: {}, worlds: { 2: { bgm: 7, regions: [{ rect: [0, 0, 9, 9], music: 0, direct: false, inn: false }] } } } as unknown as WebAudio;
    expect(withFrozenAudio(audio)!.worlds[247]).toEqual({ bgm: 7, regions: [] });
    expect(withFrozenAudio(null)).toBeNull();
    const none = { sounds: {}, music: {}, worlds: {} } as unknown as WebAudio;
    expect(withFrozenAudio(none)!.worlds[247]).toBeUndefined();
  });
});
