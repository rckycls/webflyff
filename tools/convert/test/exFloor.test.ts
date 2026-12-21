// custom (owner 2026-12-12): Forsaken Tower EX Floor 1: the lava colours and the ids its map is converted against.

import { describe, expect, it } from 'vitest';
import type { ModelElem, TerrainTexture } from '@flyffweb/formats';
import { CRIMSON, ORANGE, emberHarpy, encodeDds32, lavaFloor, orangeFlame } from '../src/ex/lavaTexture';
import { HALO_GOLD, HALO_SKY, divineAbraxas, marbleFloor, marbleWall, paleMap } from '../src/ex/lightTexture';
import { exFloorDrops } from '../src/ex/exFloorDrops';
import { indexesForWorld } from '../src/ex/exFloorWorld';
import type { WorldIndexes } from '../src/world/convertWorld';

const image = (...pixels: number[][]) => ({ width: pixels.length, height: 1, data: new Uint8Array(pixels.flat()) });

describe('the lava colours', () => {
  it('keep the alpha and the size, and make the floor dark', () => {
    const out = lavaFloor(image([200, 200, 200, 255], [120, 110, 100, 64]));
    expect([out.width, out.height]).toEqual([2, 1]);
    expect([out.data[3], out.data[7]]).toEqual([255, 64]);
    expect(Math.max(out.data[4]!, out.data[5]!, out.data[6]!)).toBeLessThan(255);
  });

  it('the ranks differ: the same pixel in two ember palettes is not the same colour', () => {
    const pixel = image([220, 60, 60, 255], [240, 200, 60, 255], [60, 60, 220, 255]);
    expect([...emberHarpy(pixel, ORANGE).data]).not.toEqual([...emberHarpy(pixel, CRIMSON).data]);
  });

  it('the green flame burns orange, its black stays black and its alpha stays', () => {
    const [r, g, b, a, ...dark] = orangeFlame(image([20, 220, 40, 90], [0, 0, 0, 255])).data;
    expect(r!).toBeGreaterThan(g!);
    expect(g!).toBeGreaterThan(b!);
    expect([a, ...dark]).toEqual([90, 0, 0, 0, 255]);
  });

  it('a .dds of 32 bits, B G R A', () => {
    const out = encodeDds32(image([1, 2, 3, 4]));
    expect(out.length).toBeGreaterThanOrEqual(132);
    expect([...out.slice(128, 132)]).toEqual([3, 2, 1, 4]);
  });
});

describe('the ids of the EX floor', () => {
  const tile = (file: string): TerrainTexture => ({ file }) as TerrainTexture;
  const model = (name: string): ModelElem => ({ name }) as ModelElem;
  const indexes: WorldIndexes = {
    terrain: new Map([[127, tile('Heaven_Tile01.dds')], [10, tile('grass.dds')]]),
    models: new Map([['0:899', model('HeavenWall08')], ['0:12', model('tree')], ['5:899', model('HeavenWall08')],
      ['4:1896', model('sfx_heavenfire01')]]),
  };

  it('lead to the lava copies in its own folder', () => {
    const ex = indexesForWorld('WdHeavenEX01', indexes);
    expect(ex.terrain.get(127)!.file).toBe('ex_Heaven_Tile01.dds');
    expect(ex.terrain.get(10)!.file).toBe('grass.dds');
    expect(ex.models.get('0:899')!.name).toBe('ExHeavenWall08');
    expect(ex.models.get('0:12')!.name).toBe('tree');
    expect(ex.models.get('5:899')!.name).toBe('HeavenWall08');
    expect(ex.models.get('4:1896')!.name).toBe('exf_heavenfire01');
    expect(ex.sfxObjects?.has('exf_heavenfire01')).toBe(true);
  });

  it('are unchanged for every other world', () => {
    expect(indexesForWorld('WdHeaven01', indexes)).toBe(indexes);
  });
});

describe('the ids of Frozen Kebaras (owner 2026-12-15)', () => {
  const model = (name: string): ModelElem => ({ name }) as ModelElem;
  const indexes: WorldIndexes = {
    terrain: new Map([[10, { file: 'grass.dds' } as TerrainTexture]]),
    models: new Map([['0:1', model('MaTaPrRock02')], ['0:2', model('tree')], ['5:1', model('MaTaPrRock02')], ['0:3', model('Azriaice02')]]),
  };

  it('lead to the frost copies of the objects it uses, in its own folder', () => {
    const frz = indexesForWorld('WdFrozenKebaras', indexes);
    expect(frz.models.get('0:1')!.name).toBe('FrzMaTaPrRock02');
    expect(frz.models.get('0:3')!.name).toBe('FrzAzriaice02');
    expect(frz.models.get('0:2')!.name).toBe('tree');
    expect(frz.models.get('5:1')!.name).toBe('MaTaPrRock02');
    expect(frz.terrain.get(10)!.file).toBe('grass.dds');
  });

  it('leave every other folder alone', () => {
    expect(indexesForWorld('WdHeaven01', indexes)).toBe(indexes);
  });
});

describe('the ids of EX Floor 2 (owner 2026-12-21)', () => {
  const tile = (file: string): TerrainTexture => ({ file }) as TerrainTexture;
  const model = (name: string): ModelElem => ({ name }) as ModelElem;
  const indexes: WorldIndexes = {
    terrain: new Map([[127, tile('Heaven_Tile01.dds')], [128, tile('Heaven_Tile08.dds')], [10, tile('grass.dds')]]),
    models: new Map([['0:899', model('HeavenWall08')], ['0:900', model('HeavenWall09')], ['0:863', model('HeavenColumn01')],
      ['0:12', model('tree')], ['5:899', model('HeavenWall08')]]),
  };

  it('lead to the white copies in its own folder, and EX Floor 1 keeps its lava ones', () => {
    const ex = indexesForWorld('WdHeavenEX02', indexes);
    expect(ex.terrain.get(127)!.file).toBe('ex2_Heaven_Tile01.dds');
    expect(ex.terrain.get(128)!.file).toBe('ex2_Heaven_Tile08.dds');
    expect(ex.terrain.get(10)!.file).toBe('grass.dds');
    expect([ex.models.get('0:899')!.name, ex.models.get('0:900')!.name, ex.models.get('0:863')!.name])
      .toEqual(['Ex2HeavenWall08', 'Ex2HeavenWall09', 'Ex2HeavenColumn01']);
    expect(ex.models.get('0:12')!.name).toBe('tree');
    expect(ex.models.get('5:899')!.name).toBe('HeavenWall08');
    expect(indexesForWorld('WdHeavenEX01', indexes).models.get('0:899')!.name).toBe('ExHeavenWall08');
  });
});

describe('the light colours (owner 2026-12-21)', () => {
  it('make the floor and the walls bright, keep the alpha, and make a monster pale in both glows', () => {
    const dark = image([20, 20, 20, 255], [40, 60, 30, 64]);
    for (const paint of [marbleFloor, marbleWall, paleMap]) {
      const out = paint(dark);
      expect([out.data[3], out.data[7]]).toEqual([255, 64]);
      expect(Math.min(out.data[0]!, out.data[1]!, out.data[2]!)).toBeGreaterThan(100);
    }
    const scales = image([130, 150, 255, 255]);
    const gold = divineAbraxas(scales, HALO_GOLD).data, sky = divineAbraxas(scales, HALO_SKY).data;
    expect(Math.min(gold[0]!, gold[1]!, gold[2]!)).toBeGreaterThan(100);
    expect([...gold]).not.toEqual([...sky]);
  });
});

describe('the drops of the EX floor (owner 2026-12-15: no accessories, no pet egg)', () => {
  it('leaves them out for its monsters, and keeps the rest', () => {
    const rule = exFloorDrops(new Map([
      ['MI_EX1_A', 900], ['MI_B', 901], ['MI_EX2_A', 902], ['IK2_JEWELRY', 22], ['IK2_FOOD', 10], ['IK2_MATERIAL', 17],
      ['II_PET_EGG', 21029], ['II_GEN_MAT_ELE_CANDLE', 3200],
    ]));
    expect([rule.isMonster(900), rule.isMonster(901), rule.isMonster(902)]).toEqual([true, false, true]);
    expect([rule.removed(5000, 22), rule.removed(21029, 17), rule.removed(3200, 17), rule.removed(1, 10)]).toEqual([true, true, true, true]);
    expect(rule.removed(5001, 17)).toBe(false);
  });
});
