// custom (owner 2026-12-15): Saint Morning Circus. The pure parts of the map's file lister (src/circus/circusAssets.ts).

import { describe, expect, it } from 'vitest';
import type { ModelElem } from '@flyffweb/formats';
import { CIRCUS_FOLDER, onlyList, placedIds, placedModels, stemOf } from '../src/circus/circusAssets';

const elem = (type: number, name: string, modelType = 0): ModelElem => ({ type, name, modelType }) as ModelElem;
const obj = (objType: number, index: number, scale: [number, number, number] = [1, 1, 1]) => ({ objType, index, scale });

describe('placedIds', () => {
  it('lists each distinct placed object once over all the tiles, and not one scaled to nothing', () => {
    const tiles = [[obj(0, 1), obj(0, 2), obj(0, 1)], [obj(0, 2), obj(5, 3), obj(0, 9, [0, 0, 0]), obj(0, 8, [0, 1, 0])]];
    expect([...placedIds(tiles)]).toEqual(['0:1', '0:2', '5:3', '0:8']);
    expect(placedIds([]).size).toBe(0);
  });
});

describe('placedModels', () => {
  const models = new Map<string, ModelElem>([
    ['0:1', elem(0, 'MaSaHouse01')], ['0:2', elem(0, 'MaSaFlag01')], ['0:3', elem(0, 'masahouse01')],
    ['0:4', elem(0, 'Flame', 4)], ['5:1', elem(5, 'Prop01')],
  ]);

  it('gives every placed mesh model once by its file, and reports an id the index does not know', () => {
    const { models: found, unknown } = placedModels(['0:1', '0:2', '0:3', '0:4', '5:1', '0:99'], models);
    expect(found.map((e) => e.name)).toEqual(['MaSaHouse01', 'MaSaFlag01', 'Prop01']);
    expect(unknown).toEqual(['0:99']);
  });
});

describe('the convert line', () => {
  it('names the world folder first, then every stem once, sorted, lower case', () => {
    expect(CIRCUS_FOLDER).toBe('wdsaintcircus');
    expect(stemOf('Obj_MaSaHouse01.o3d')).toBe('obj_masahouse01');
    expect(stemOf('Grass-ET01.DDS')).toBe('grass-et01');
    expect(onlyList(['obj_b', 'a', 'obj_b', 'c'])).toBe('wdsaintcircus*,a,c,obj_b');
    // custom (owner 2026-12-20): Coral Isle's run of the same command (`--world WdCoralIsle`)
    expect(onlyList(['a'], 'wdcoralisle')).toBe('wdcoralisle*,a');
  });
});
