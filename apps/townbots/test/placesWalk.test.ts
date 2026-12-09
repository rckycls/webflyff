// The places check's walks (scripts/placesWalk.ts): a bot's own walk with the client's rules, the walks a places file
// is checked with, and the town in one piece along the links each way a bot walks them.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { terrainGround } from '@flyffweb/client/src/world/sim/collision';
import type { CollisionObject } from '@flyffweb/client/src/world/sim/collision';
import { webMoverOf } from '../../client/test/helpers/movers';
import { MERCENARY, STARTER_EQUIPMENT, VAGRANT, ownAdded, ownGameData } from '../../client/test/helpers/ownState';
import { areaProblems, cutOff, entryWalk, exitProblems, linkWalks, routeVariantBy, routeWalks, stuckLine, variantWalks, walker } from '../scripts/placesWalk';
import type { PlannedWalk } from '../scripts/placesWalk';
import type { Spot } from '../src/settings';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** A wall: the plane x = 103 from height 0 to 10 and z 90 to 110. */
const WALL: CollisionObject = {
  triangles: new Float32Array([[103, 0, 110], [103, 10, 110], [103, 0, 90], [103, 10, 110], [103, 10, 90], [103, 0, 90]].flat()),
  matrix: IDENTITY,
};

const walk = walker(
  ownGameData({ jobs: [VAGRANT, MERCENARY], movers: new Map([[11, webMoverOf({ index: 11, name: 'Male', speed: 0.1, ai: 1 })]]) }),
  { ...terrainGround(() => 0), objectsNear: () => [WALL] },
  ownAdded(60),
  STARTER_EQUIPMENT,
);
const planned = (...points: Vec3[]): PlannedWalk => ({
  what: 'test', from: [100, 0, 100], points: points.map((pos, i) => ({ name: `p[${i}]`, pos })), settle: false,
});

describe('walker', () => {
  it('a walk into a wall is stuck short of its point, where the wall stopped it', () => {
    const stuck = walk(planned([100, 0, 103], [110, 0, 100]));
    expect(stuck?.point).toBe(1);
    expect(stuck?.at[0]).toBeLessThan(103);
    expect(stuck?.short).toBeGreaterThan(6);
  });

  it('a walk round the end of the wall gets there, each point walked from where the bot got to', () => {
    expect(walk(planned([100, 0, 115], [110, 0, 115], [110, 0, 100]))).toBeUndefined();
  });

  it('a point within 2 m is passed at once', () => {
    expect(walk(planned([101.5, 0, 100], [100, 0, 98.5]))).toBeUndefined();
  });

  it('a walk from a place settles on the ground under it first', () => {
    expect(walk({ ...planned([100, 0, 90]), settle: true })).toBeUndefined();
  });

  it('says where a walk got stuck, on the way to which point', () => {
    const w = planned([100, 0, 103], [110, 0, 100]);
    expect(stuckLine(w, { point: 1, at: [102.6, 0, 100.2], short: 7.4 })).toBe('test: stuck at 103,0,100 on the way to p[1] 110,0,100 (7 m short)');
    expect(stuckLine({ ...w, points: w.points.slice(1) }, { point: 0, at: [102.6, 0, 100.2], short: 7.4 })).toBe('test: stuck at 103,0,100 (7 m short)');
  });
});

const LODESTAR: Vec3 = [0, 0, 0], R0: Vec3 = [10, 0, 0], R1: Vec3 = [40, 0, 0], F1: Vec3 = [60, 0, 0], F2: Vec3 = [50, 0, 20];
const spot = (id: string, center: Vec3, route: string): Spot => ({ id, center, radius: 10, kinds: [1], minLevel: 1, maxLevel: 10, route, max: 2 });

describe('routeWalks', () => {
  const walks = routeWalks({ lodestar: LODESTAR, routes: { east: [R0, R1], back: [R0] }, spots: [spot('f1', F1, 'east'), spot('f2', F2, 'east')] });
  const names = (w: PlannedWalk): string[] => w.points.map((p) => p.name);

  it('walks each route out from the lodestar to each of its fields and home from there backwards', () => {
    expect(walks.map((w) => w.what)).toEqual([
      'routes.east out (spot f1)', 'routes.east home (spot f1)', 'routes.east out (spot f2)', 'routes.east home (spot f2)',
      'routes.back out', 'routes.back home',
    ]);
    expect(walks[0]).toMatchObject({ from: LODESTAR, settle: false });
    expect(names(walks[0]!)).toEqual(['routes.east[0]', 'routes.east[1]', 'spot f1']);
    expect(walks[3]).toMatchObject({ from: F2, settle: false });
    expect(names(walks[3]!)).toEqual(['routes.east[1]', 'routes.east[0]']);
  });

  it('a route with no field on it goes out to its last point and home from there', () => {
    expect(names(walks[4]!)).toEqual(['routes.back[0]']);
    expect(walks[5]!.from).toEqual(R0);
  });
});

describe('linkWalks', () => {
  const nodes = new Map<string, Vec3>([['lodestar', LODESTAR], ['town[0]', R0], ['revival[0]', R1]]);

  it('a town link is walked both ways, each from its place settled', () => {
    expect(linkWalks(nodes, 'lodestar', 'town[0]').map((w) => [w.what, w.from, w.settle])).toEqual([
      ['townLinks lodestar to town[0]', LODESTAR, true], ['townLinks town[0] to lodestar', R0, true],
    ]);
  });

  it("a revival point's link to a town place is walked out of the revival point only", () => {
    expect(linkWalks(nodes, 'town[0]', 'revival[0]').map((w) => w.what)).toEqual(['townLinks revival[0] to town[0]']);
  });
});

describe('cutOff', () => {
  const names = ['town[0]', 'town[1]', 'town[2]', 'lodestar', 'revival[0]'];

  it('is empty when every place gets to the lodestar and back, and a revival point only out', () => {
    expect(cutOff(names, [['lodestar', 'town[0]'], ['town[0]', 'town[1]'], ['town[1]', 'town[2]'], ['revival[0]', 'town[2]']]))
      .toEqual({ noWayHome: [], noWayThere: [] });
  });

  it('names a place joined only through a revival point (a way out, never in) and a place with no link', () => {
    expect(cutOff(names, [['lodestar', 'town[0]'], ['town[0]', 'revival[0]'], ['revival[0]', 'town[1]']]))
      .toEqual({ noWayHome: ['town[1]', 'town[2]'], noWayThere: ['town[1]', 'town[2]'] });
  });

  it('names a revival point with no way out', () => {
    expect(cutOff(names, [['lodestar', 'town[0]'], ['town[0]', 'town[1]'], ['town[1]', 'town[2]']]))
      .toEqual({ noWayHome: ['revival[0]'], noWayThere: [] });
  });
});

describe('entryWalk', () => {
  it('walks from the first point (the revival point) through the rest, settled', () => {
    const w = entryWalk('mine', [LODESTAR, R0, R1]);
    expect(w).toMatchObject({ what: 'entry mine', from: LODESTAR, settle: true });
    expect(w.points.map((p) => p.name)).toEqual(['entry.walk[1]', 'entry.walk[2]']);
  });
});

describe('route variants (2026-12-09, part 2)', () => {
  it('variantWalks plans each variant out and home', () => {
    const V0: Vec3[] = [[0, 0, 3], [50, 0, 3]], V1: Vec3[] = [[0, 0, -3], [50, 0, -3]];
    const walks = variantWalks({ lodestar: LODESTAR, routes: { east: [R0, R1] }, routeVariants: { east: [V0, V1] }, spots: [spot('f1', F1, 'east')] });
    expect(walks.map((w) => w.what)).toEqual([
      'routeVariants.east[0] out (spot f1)', 'routeVariants.east[0] home (spot f1)', 'routeVariants.east[1] out (spot f1)', 'routeVariants.east[1] home (spot f1)',
    ]);
    expect(walks[0]).toMatchObject({ from: LODESTAR, settle: false });
    expect(walks[0]!.points.map((p) => p.name)).toEqual(['routeVariants.east[0][0]', 'routeVariants.east[0][1]', 'spot f1']);
    expect(walks[3]!.from).toEqual(F1);
    expect(walks[3]!.points.map((p) => p.pos)).toEqual([V1[1], V1[0]]);
    expect(variantWalks({ lodestar: LODESTAR, routes: { east: [R0, R1] }, spots: [] })).toEqual([]);
  });

  it('a variant moves each inner point 2-5 m aside, keeps the ends, and puts a point 2-4 m aside mid-way on legs over 25 m', () => {
    const route: Vec3[] = [[0, 0, 0], [10, 0, 0], [50, 0, 0], [60, 0, 0]];
    for (let seed = 0.05; seed < 1; seed += 0.1) {
      const v = routeVariantBy(route, () => seed, (p) => p, () => true);
      expect(v[0]).toEqual(route[0]);
      expect(v.at(-1)).toEqual(route.at(-1));
      // 4 points and one mid point on the leg of 40 m (from 10 to 50)
      expect(v).toHaveLength(5);
      const moved = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
      expect(moved(v[1]!, route[1]!)).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(moved(v[1]!, route[1]!)).toBeLessThanOrEqual(5 + 1e-9);
      expect(moved(v[3]!, route[2]!)).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(moved(v[3]!, route[2]!)).toBeLessThanOrEqual(5 + 1e-9);
      // the mid point: 2-4 m off the middle of the moved leg
      const m: Vec3 = [(v[1]![0] + v[3]![0]) / 2, 0, (v[1]![2] + v[3]![2]) / 2];
      expect(moved(v[2]!, m)).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(moved(v[2]!, m)).toBeLessThanOrEqual(4 + 1e-9);
    }
  });

  // 2026-12-09 (task 14): moving every point at once found no variant for most town routes (a wall somewhere on a long
  // route), so each point moves only where its legs stay clear, else it stays
  const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const lcg = (seed: number): (() => number) => {
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  };

  it('keeps a point whose moved places are not clear, and moves the others', () => {
    const route: Vec3[] = [[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 0, 0]];
    // nothing gets to or from a place near the third point that is off the route
    const blocked = (p: Vec3): boolean => Math.abs(p[0] - 20) < 6 && Math.abs(p[2]) > 0.5;
    const v = routeVariantBy(route, lcg(7), (p) => p, (a, b) => !blocked(a) && !blocked(b));
    expect(v).toHaveLength(4);
    expect(v[0]).toEqual(route[0]);
    expect(v[2]).toEqual(route[2]);
    expect(v[3]).toEqual(route[3]);
    expect(flat(v[1]!, route[1]!)).toBeGreaterThanOrEqual(2 - 1e-9);
    expect(flat(v[1]!, route[1]!)).toBeLessThanOrEqual(5 + 1e-9);
  });

  it('keeps a point where its moved places have no ground', () => {
    const route: Vec3[] = [[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 0, 0]];
    expect(routeVariantBy(route, lcg(3), () => undefined, () => true)).toEqual(route);
  });

  it('every leg it makes is clear both ways', () => {
    const route: Vec3[] = [[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 0, 0], [70, 0, 0], [80, 0, 0]];
    // walking west, no place north of the route (z above 1) is reached
    const clear = (from: Vec3, to: Vec3): boolean => !(to[0] < from[0] && to[2] > 1);
    for (let seed = 1; seed < 40; seed++) {
      const v = routeVariantBy(route, lcg(seed), (p) => p, clear);
      for (let i = 1; i < v.length; i++) {
        expect(clear(v[i - 1]!, v[i]!)).toBe(true);
        expect(clear(v[i]!, v[i - 1]!)).toBe(true);
      }
    }
  });

  it('puts a point mid-way on a long leg only where it is clear', () => {
    const route: Vec3[] = [[0, 0, 0], [60, 0, 0]];
    const free = routeVariantBy(route, lcg(5), (p) => p, () => true);
    expect(free).toHaveLength(3);
    expect(flat(free[1]!, [30, 0, 0])).toBeGreaterThanOrEqual(2 - 1e-9);
    expect(flat(free[1]!, [30, 0, 0])).toBeLessThanOrEqual(4 + 1e-9);
    const walled = routeVariantBy(route, lcg(5), (p) => p, (a, b) => !(a[0] > 20 && a[0] < 40) && !(b[0] > 20 && b[0] < 40));
    expect(walled).toEqual(route);
  });
});

describe('areaProblems (2026-12-09, part 2)', () => {
  it('names each town point in no area, and nothing when the file has no areas', () => {
    const town: Vec3[] = [[5, 0, 5], [60.4, 0, 70.6], [10, 0, 10]];
    expect(areaProblems({ town, areas: [{ name: 'a', minX: 0, maxX: 20, minZ: 0, maxZ: 20 }] })).toEqual(['town point 1 at 60,71 is in no area']);
    expect(areaProblems({ town })).toEqual([]);
  });
});

describe('exitProblems', () => {
  const exits = [{ minX: 100, maxX: 110, minZ: 0, maxZ: 10 }];
  it('lists town, route and spot points within 3 m of an exit', () => {
    const out = exitProblems({ town: [[97.5, 0, 5], [50, 0, 5]], routes: { r: [[112.9, 0, 5], [113.1, 0, 5]] }, spots: [spot('s', [105, 0, 5], 'r')], exits });
    expect(out).toEqual([
      'town[0] 98,0,5 is within 3 m of an exit', 'routes.r[0] 113,0,5 is within 3 m of an exit', 'spot s 105,0,5 is within 3 m of an exit',
    ]);
  });
  it('is empty without exits', () => {
    expect(exitProblems({ town: [[105, 0, 5]], routes: {}, spots: [], exits: undefined })).toEqual([]);
  });
});
