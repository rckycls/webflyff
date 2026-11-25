import { describe, expect, it } from 'vitest';
import type { Region } from '../src/settings';
import { nearExit, objectCenters } from '../src/worlds';

const region = (world: number, at: number): Region => ({
  world, roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0, giants: 0 },
  places: {
    town: [[at + 1, 0, at + 1]], lodestar: [at, 0, at], shopSpots: [[at + 2, 0, at + 2]],
    spots: [{ id: 's', center: [at + 500, 0, at + 500], radius: 10, kinds: [1], minLevel: 1, maxLevel: 9, route: 'r', max: 2 }],
    routes: { r: [[at, 0, at], [at + 250, 0, at + 250]] },
  },
});

describe('objectCenters', () => {
  it("gives every place a world's regions use: lodestar, town, shop spots, routes and field centres", () => {
    const centers = objectCenters({ a: region(1, 1000), b: region(203, 50) }, 1);
    expect(centers).toEqual(expect.arrayContaining([[1000, 1000], [1001, 1001], [1002, 1002], [1250, 1250], [1500, 1500]]));
    expect(centers.some(([x]) => x < 1000)).toBe(false);
    expect(objectCenters({ a: region(1, 1000), b: region(203, 50) }, 203)).toEqual(expect.arrayContaining([[50, 50], [550, 550]]));
  });

  it('a world no region is in has no centres', () => {
    expect(objectCenters({ a: region(1, 1000) }, 2)).toEqual([]);
  });
});

describe('entry points', () => {
  it('objectCenters includes the world-1 entry points of a region of another world', () => {
    const r: Region = { ...region(200, 50), entry: { walk: [[7, 0, 8], [9, 0, 10]] } };
    const centers = objectCenters({ a: region(1, 1000), m: r }, 1);
    expect(centers).toEqual(expect.arrayContaining([[7, 8], [9, 10]]));
    expect(objectCenters({ a: region(1, 1000), m: r }, 200)).not.toContainEqual([7, 8]);
  });
});

describe('nearExit', () => {
  const exits = [{ minX: 10, maxX: 20, minZ: 10, maxZ: 20 }];
  it('2.9 m true, 3.1 m false', () => {
    expect(nearExit([7.1, 0, 15], exits)).toBe(true);
    expect(nearExit([6.9, 0, 15], exits)).toBe(false);
    expect(nearExit([15, 0, 15], exits)).toBe(true);
    expect(nearExit([23.1, 0, 15], exits)).toBe(false);
  });
  it('no exits: never near', () => {
    expect(nearExit([15, 0, 15], undefined)).toBe(false);
  });
});
