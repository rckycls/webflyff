// The places check's walks (scripts/placesWalk.ts): a bot's own walk with the client's rules, the walks a places file
// is checked with, and the town in one piece along the links each way a bot walks them.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { terrainGround } from '@flyffweb/client/src/world/sim/collision';
import type { CollisionObject } from '@flyffweb/client/src/world/sim/collision';
import { webMoverOf } from '../../client/test/helpers/movers';
import { MERCENARY, STARTER_EQUIPMENT, VAGRANT, ownAdded, ownGameData } from '../../client/test/helpers/ownState';
import { areaProblems, cutOff, entryWalk, exitProblems, linkWalks, routeWalks, stuckLine, walker } from '../scripts/placesWalk';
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
