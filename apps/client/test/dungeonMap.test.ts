// @vitest-environment jsdom
// custom (owner 2026-12-02, "show the navigation inside dungeon"): the run's own Navigator map (world/dungeon/dungeonMap.ts):
// the route's floor found from where the player stands, shut off by the walls, and its picture's square.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DungeonWall } from '@flyffweb/protocol';
import type { WorldManifest } from '@flyffweb/formats';
import { FLOOR_CELL, drawDungeonMap, routeFloor } from '../src/world/dungeon/dungeonMap';
import type { RouteFloor } from '../src/world/dungeon/dungeonMap';
import { HAttr } from '../src/world/sim/collision';
import { Minimap } from '../src/world/hud/minimap';

/** A 60 x 40 m world: walkable, but a NOWALK square at x 40-50, z 0-10. */
const land = (x: number, z: number): number => (x >= 40 && x < 50 && z < 10 ? HAttr.NOWALK : HAttr.NONE);
const on = (floor: RouteFloor, x: number, z: number): boolean => {
  const i = Math.floor((x - floor.x0) / floor.cell), j = Math.floor((z - floor.z0) / floor.cell);
  return i >= 0 && j >= 0 && i < floor.cols && j < floor.rows && floor.cells[j * floor.cols + i] === 1;
};
/** A wall across the whole world at x 30. */
const SPLIT: DungeonWall = [30, -5, 30, 45];

describe('the route floor (custom, owner 2026-12-02)', () => {
  it('fills the land a walker stands on, never the NOWALK land', () => {
    const floor = routeFloor(land, [], [10, 10], 60, 40)!;
    expect(floor.cell).toBe(FLOOR_CELL);
    expect(on(floor, 10, 10)).toBe(true);
    expect(on(floor, 55, 5)).toBe(true);
    expect(on(floor, 45, 5)).toBe(false);
    expect(floor.count).toBe(30 * 20 - 5 * 5);
    expect([floor.x0, floor.z0, floor.cols, floor.rows]).toEqual([0, 0, 30, 20]);
  });

  it('stops at a wall: the far side is left out and the box is cut to the near side', () => {
    const floor = routeFloor(land, [SPLIT], [10, 10], 60, 40)!;
    expect(on(floor, 10, 10)).toBe(true);
    expect(on(floor, 35, 10)).toBe(false);
    expect(on(floor, 55, 30)).toBe(false);
    expect(floor.x0 + floor.cols * floor.cell).toBeLessThanOrEqual(30);
  });

  it('goes round a wall with a gap', () => {
    const floor = routeFloor(land, [[30, -5, 30, 25]], [10, 10], 60, 40)!;
    expect(on(floor, 35, 10)).toBe(true);
    expect(on(floor, 55, 30)).toBe(true);
    expect(on(floor, 30, 10)).toBe(false); // the wall's own line
  });

  it('starts from the nearest floor within 8 m, none further', () => {
    expect(routeFloor(land, [], [45, 5], 60, 40)).not.toBeNull(); // in the NOWALK square, 5 m from its edge
    const walled = (x: number, z: number): number => (x < 30 ? HAttr.NOWALK : HAttr.NONE);
    expect(routeFloor(walled, [], [10, 10], 60, 40)).toBeNull(); // 20 m from any floor
  });

  it('gives no map for an open world (too much floor)', () => {
    expect(routeFloor(() => HAttr.NONE, [], [500, 500], 1100, 1100)).toBeNull();
  });
});

describe('the dungeon picture (custom, owner 2026-12-02)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('covers the floor and 12 m round it, 1 px a metre', () => {
    // jsdom draws nothing: the picture's square and size alone
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const floor = routeFloor(land, [SPLIT], [10, 10], 60, 40)!;
    const picture = drawDungeonMap(floor, [SPLIT]);
    expect([picture.x0, picture.z0]).toEqual([floor.x0 - 12, floor.z0 - 12]);
    expect([picture.x1, picture.z1]).toEqual([floor.x0 + floor.cols * floor.cell + 12, floor.z0 + floor.rows * floor.cell + 12]);
    expect([picture.element.width, picture.element.height]).toEqual([picture.x1 - picture.x0, picture.z1 - picture.z0]);
  });
});

describe('the Navigator with a dungeon map (custom, owner 2026-12-02)', () => {
  const indoor = { name: 'WdTest', size: [4, 4], mapSize: 128, mpu: 4, indoor: true } as WorldManifest;

  it('places the map as a landscape picture, draws the dots over it indoors and marks the goal monsters', () => {
    const ui = new Minimap({ url: (key) => key, sheets: null }, indoor, 'dusatemple', () => null);
    document.body.append(ui.frame.element); ui.open();
    const markers = [
      { id: 2, kind: 'monster' as const, name: 'Crasher', pos: [101, 0, 100] as [number, number, number], goal: true },
      { id: 3, kind: 'monster' as const, name: 'Bat', pos: [99, 0, 101] as [number, number, number] },
    ];
    const filter = () => ui.frame.element.querySelector<HTMLButtonElement>('[data-nav=filter]')!;
    ui.update([100, 0, 100], 0, markers);
    expect(ui.frame.element.querySelectorAll('[data-marker]')).toHaveLength(0); // indoor, no map: V15's empty navigator
    expect(filter().disabled).toBe(true);

    const picture = document.createElement('canvas');
    ui.setDungeonMap({ element: picture, x0: 50, z0: 50, x1: 150, z1: 150 });
    ui.update([100, 0, 100], 0, markers);
    expect(ui.hasDungeonMap).toBe(true);
    expect(picture.classList.contains('navigator-dungeon-map')).toBe(true);
    expect(ui.frame.element.hasAttribute('data-dungeon')).toBe(true);
    // 132 x 128 px at 256 px for 512 m: the square 50-150 is 50 px, its north-west corner 50 m west and north of the middle
    expect([picture.style.left, picture.style.top, picture.style.width, picture.style.height]).toEqual(['41px', '39px', '50px', '50px']);
    expect(ui.frame.element.querySelectorAll('[data-marker]')).toHaveLength(2);
    expect(ui.frame.element.querySelector('[data-marker="2"]')!.hasAttribute('data-goal')).toBe(true);
    expect(ui.frame.element.querySelector('[data-marker="3"]')!.hasAttribute('data-goal')).toBe(false);
    expect(filter().disabled).toBe(false);

    // the goal's kills done: the dot is a plain one again
    ui.update([100, 0, 100], 0, [{ ...markers[0]!, goal: false }, markers[1]!]);
    expect(ui.frame.element.querySelector('[data-marker="2"]')!.hasAttribute('data-goal')).toBe(false);

    // out of the run: back to the empty indoor navigator
    ui.setDungeonMap(null);
    ui.update([100, 0, 100], 0, markers);
    expect(picture.isConnected).toBe(false);
    expect(ui.frame.element.hasAttribute('data-dungeon')).toBe(false);
    expect(ui.frame.element.querySelectorAll('[data-marker]')).toHaveLength(0);
    expect(filter().disabled).toBe(true);
    ui.dispose();
  });
});
