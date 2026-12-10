// 2026-12-09 (bot service part 2): the area a point is in, for the habit book (one bot per habit per area): a town part
// named in the places file, else a field (a spot's circle), else a 64 m cell of the world. Made-up places.
import { describe, expect, it } from 'vitest';
import { areaOf } from '../../src/habits/areas';
import type { Places } from '../../src/settings';

const places = {
  town: [], lodestar: [0, 0, 0], shopSpots: [], routes: { r: [[0, 0, 0]] },
  spots: [{ id: 'f1', center: [300, 0, 300], radius: 20, kinds: [], minLevel: 1, maxLevel: 10, route: 'r', max: 2 }],
  areas: [{ name: 'plaza', minX: 0, maxX: 50, minZ: 0, maxZ: 50 }, { name: 'street', minX: 50, maxX: 100, minZ: 0, maxZ: 20 }],
} as unknown as Places;

describe('areaOf', () => {
  it('names the town box, else the field, else a 64 m cell', () => {
    const r = { world: 3, places };
    expect(areaOf(r, [10, 0, 40])).toBe('w3:plaza');
    expect(areaOf(r, [80, 0, 10])).toBe('w3:street');
    // on the line between two boxes: the first named
    expect(areaOf(r, [50, 0, 10])).toBe('w3:plaza');
    expect(areaOf(r, [310, 0, 310])).toBe('w3:field:f1');
    expect(areaOf(r, [300, 0, 320])).toBe('w3:field:f1');
    expect(areaOf(r, [300, 0, 321])).toBe('w3:cell:4,5');
    expect(areaOf(r, [-1, 0, 130])).toBe('w3:cell:-1,2');
    // no areas in the file: fields and cells only
    expect(areaOf({ world: 1, places: { ...places, areas: undefined } }, [10, 0, 40])).toBe('w1:cell:0,0');
  });
});
