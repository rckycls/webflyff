// @vitest-environment jsdom
// custom (owner 2026-12-16): the items of an opened iced chest fly out of its mouth (items/chestPops.ts) and are drawn so by
// GroundModels; their real positions are the packet's, whatever is drawn on the way.

import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import type { GroundItem, Vec3 } from '@flyffweb/protocol';
import {
  ChestPops, POP, belongsTo, chestOf, flightSeconds, hump, popHeight, spinLeft, staggerOf,
} from '../src/world/items/chestPops';
import { GroundModels } from '../src/world/items/groundModels';
import { GroundItems } from '../src/world/items/groundItems';
import { ownGameData } from './helpers/ownState';

const CHEST: Vec3 = [100, 10, 100];
const SCALE = 2.3;
/** The mouth: 0.62 chest sizes up. */
const MOUTH_Y = 10 + 0.62 * 2.3;

describe('flight maths', () => {
  it('lasts 0.5 s for a close landing and 0.8 s for a far one, between in between', () => {
    expect(flightSeconds(1)).toBe(0.5);
    expect(flightSeconds(1.5)).toBe(0.5);
    expect(flightSeconds(2.5)).toBeCloseTo(0.65);
    expect(flightSeconds(3.5)).toBeCloseTo(0.8);
    expect(flightSeconds(9)).toBeCloseTo(0.8);
  });

  it('leaves the mouth, goes over the line by the hump at the middle and comes down on the landing', () => {
    expect(popHeight(0, 12, 10.3, 3)).toBe(12);
    expect(popHeight(1, 12, 10.3, 3)).toBe(10.3);
    expect(popHeight(0.5, 12, 10.3, 3)).toBeCloseTo((12 + 10.3) / 2 + hump(3));
    // up first: the first part of the flight is above the straight line
    expect(popHeight(0.2, 12, 10.3, 3)).toBeGreaterThan(12 + (10.3 - 12) * 0.2);
    expect(hump(3.5)).toBeGreaterThan(hump(1.5));
  });

  it('hops once after landing and is still again at the end of the hop', () => {
    const at = (after: number): number => popHeight(1, 12, 10.3, 3, after);
    expect(at(0)).toBeCloseTo(10.3);
    expect(at(POP.hopSeconds / 2)).toBeCloseTo(10.3 + POP.hopHeight);
    expect(at(POP.hopSeconds)).toBe(10.3);
    expect(at(1)).toBe(10.3);
  });

  it('spins most at the start, none at the landing, either way round', () => {
    expect(Math.abs(spinLeft(0, 1))).toBeCloseTo(POP.spinTurns * Math.PI * 2);
    expect(spinLeft(1, 1)).toBe(0);
    expect(spinLeft(0.5, -1)).toBeCloseTo(-spinLeft(0.5, 1));
    expect(Math.abs(spinLeft(0.5, 1))).toBeLessThan(Math.abs(spinLeft(0.2, 1)));
  });

  it('staggers by 80 to 120 ms, the same for an item every time', () => {
    for (let id = 1; id < 200; id++) {
      expect(staggerOf(id)).toBeGreaterThanOrEqual(0.08);
      expect(staggerOf(id)).toBeLessThanOrEqual(0.12);
      expect(staggerOf(id)).toBe(staggerOf(id));
    }
    expect(new Set(Array.from({ length: 50 }, (_, i) => staggerOf(i + 1))).size).toBeGreaterThan(10);
  });
});

describe('which items belong to which chest', () => {
  const chest = { pos: CHEST, openedAt: 100 };

  it('an item within 5 m, level with the chest, first seen at or just after its opening', () => {
    expect(belongsTo([102.5, 10, 100], 100.2, chest)).toBe(true);
    expect(belongsTo([100, 10, 103.5], 103, chest)).toBe(true);
    expect(belongsTo([102.5, 10, 100], 99.8, chest)).toBe(true); // the packets of one frame, the drops first
  });

  it('not one that is far, higher or lower than a floor away, or seen long before or after', () => {
    expect(belongsTo([106, 10, 100], 100, chest)).toBe(false);
    expect(belongsTo([102, 14, 100], 100, chest)).toBe(false);
    expect(belongsTo([102, 6, 100], 100, chest)).toBe(false);
    expect(belongsTo([102, 10, 100], 99, chest)).toBe(false);
    expect(belongsTo([102, 10, 100], 104.5, chest)).toBe(false);
  });

  it('with two chests it is the nearer one', () => {
    const near = { id: 1, pos: [100, 10, 100] as Vec3, scale: 2, openedAt: 50, nextLaunch: 50 };
    const other = { id: 2, pos: [104, 10, 100] as Vec3, scale: 2, openedAt: 50, nextLaunch: 50 };
    expect(chestOf([101.5, 10, 100], 50, [near, other])?.id).toBe(1);
    expect(chestOf([102.5, 10, 100], 50, [near, other])?.id).toBe(2);
    expect(chestOf([200, 10, 100], 50, [near, other])).toBeNull();
  });
});

describe('ChestPops', () => {
  it('an item seen with no chest open is not a pop, and an old chest takes nothing', () => {
    const pops = new ChestPops();
    pops.see(1, [101, 10, 100], 10);
    expect(pops.state(1, 10, 10)).toBeNull();
    pops.open(5, CHEST, SCALE, 20);
    pops.see(2, [101, 10, 100], 30);
    expect(pops.state(2, 30, 10)).toBeNull();
    expect(pops.state(1, 20, 10)).toBeNull(); // seen 10 s before the open
  });

  it('lets the items go one after the other, 80 to 120 ms apart, the first at once', () => {
    const pops = new ChestPops();
    pops.open(5, CHEST, SCALE, 20);
    const ids = [11, 12, 13, 14];
    ids.forEach((id, i) => pops.see(id, [102 + i * 0.3, 10, 100], 20));
    const launch = (id: number): number => {
      for (let t = 20; t < 23; t += 0.005) if (pops.state(id, t, 10)?.visible === true) return t;
      return NaN;
    };
    const launches = ids.map(launch);
    expect(launches[0]).toBeCloseTo(20, 2);
    for (let i = 1; i < ids.length; i++) {
      const gap = launches[i]! - launches[i - 1]!;
      expect(gap).toBeGreaterThan(0.075);
      expect(gap).toBeLessThan(0.125);
    }
  });

  it('an item waits in the chest, flies from its mouth, lands exactly on its place with a sparkle told once, and is then no pop', () => {
    const pops = new ChestPops();
    pops.open(5, CHEST, SCALE, 20);
    pops.see(11, [102, 10, 100], 20);
    pops.see(12, [100, 10, 102], 20);
    const second = pops.state(12, 20, 10.3)!;
    expect(second.visible).toBe(false);
    expect(second.pos).toEqual([100, MOUTH_Y, 100]); // waits at the mouth
    const first = pops.state(11, 20, 10.3)!;
    expect(first.visible).toBe(true);
    expect(first.pos[0]).toBeCloseTo(100);
    expect(first.pos[1]).toBeCloseTo(MOUTH_Y);
    // 0.5 s flight for 2 m: halfway is between the mouth and the place, high over both
    const mid = pops.state(11, 20.3, 10.3)!; // 0.3 / 0.57
    expect(mid.pos[0]).toBeGreaterThan(100);
    expect(mid.pos[0]).toBeLessThan(102);
    expect(mid.pos[1]).toBeGreaterThan(Math.max(MOUTH_Y, 10.3));
    expect(mid.landed).toBe(false);
    expect(Math.abs(mid.spin)).toBeGreaterThan(0);
    // landing: exactly the packet's x and z, the height it comes to rest at, the sparkle once
    const down = pops.state(11, 20.6, 10.3)!;
    expect(down.landed).toBe(true);
    expect(down.pos[0]).toBe(102);
    expect(down.pos[2]).toBe(100);
    expect(down.spin).toBe(0);
    expect(pops.state(11, 20.62, 10.3)!.landed).toBe(false);
    expect(pops.state(11, 20.6 + POP.hopSeconds / 2, 10.3)!.pos[1]).toBeGreaterThan(10.3); // the hop
    expect(pops.state(11, 22, 10.3)).toBeNull();
    expect(pops.counts.pops).toBe(1); // the other still waits
  });

  it('a frame that skips the whole flight still tells the landing once, at the place', () => {
    const pops = new ChestPops();
    pops.open(5, CHEST, SCALE, 20);
    pops.see(11, [102, 10, 100], 20);
    const state = pops.state(11, 30, 10.3)!;
    expect(state).toMatchObject({ visible: true, landed: true, pos: [102, 10.3, 100], spin: 0 });
    expect(pops.state(11, 30.1, 10.3)).toBeNull();
  });

  it('items seen just before the chest was told to open are its too, and no launch is later than 2.5 s after the opening', () => {
    const pops = new ChestPops();
    pops.see(11, [102, 10, 100], 19.8);
    pops.open(5, CHEST, SCALE, 20);
    expect(pops.state(11, 19.8, 10)).not.toBeNull();
    for (let id = 20; id < 80; id++) pops.see(id, [101 + (id % 5) * 0.4, 10, 100], 20.5);
    expect(pops.state(79, 22.5, 10)!.visible).toBe(true);
  });

  it('forgets a chest once its time for items is long over', () => {
    const pops = new ChestPops();
    pops.open(5, CHEST, SCALE, 20);
    pops.see(1, [200, 10, 200], 40);
    expect(pops.counts.chests).toBe(0);
  });

  it('an item that is gone stops flying', () => {
    const pops = new ChestPops();
    pops.open(5, CHEST, SCALE, 20);
    pops.see(11, [102, 10, 100], 20);
    pops.drop(11);
    expect(pops.state(11, 20.1, 10)).toBeNull();
  });
});

describe('GroundModels with the chest pops', () => {
  const ground = { terrainHeight: () => 0, landAttr: () => 0, objectsNear: () => [] };
  const drop = (id: number, pos: Vec3): GroundItem => ({ index: 502, scale: 1, pos, angle: 0, item: { objectId: id, itemId: 502, count: 1 } });

  function scene() {
    const group = new Group(), shines: Vec3[] = [], camera = new PerspectiveCamera();
    camera.position.set(100, 3, -92);
    camera.updateMatrixWorld();
    const pops = new ChestPops();
    const models = new GroundModels(group, ownGameData(), async () => ({ root: new Group(), height: 0.4, release() {} }), () => ground,
      () => {}, (pos) => shines.push(pos), () => 1);
    models.pops = pops;
    return { group, shines, camera, pops, models };
  }

  it('draws an item of an opened chest on its arc and then on its real place; the packet is not touched', () => {
    const { models, pops, camera, shines } = scene();
    const item = drop(1, [102, 0.32, 100]), original = structuredClone(item);
    const items = new Map([[1, item]]);
    pops.open(5, [100, 0, 100], 2.3, 100 / 60);
    models.update(items, camera, 100, false);
    const view = models.views.get(1)!;
    // let go at once: at the mouth, in the air over the place
    expect(view.root.visible).toBe(true);
    expect(view.root.position.x).toBeCloseTo(100);
    expect(view.root.position.y).toBeCloseTo(0.62 * 2.3);
    models.update(items, camera, 118, false); // 0.3 s
    expect(view.root.position.x).toBeGreaterThan(100);
    expect(view.root.position.x).toBeLessThan(102);
    expect(view.root.position.y).toBeGreaterThan(1.4);
    models.update(items, camera, 140, false); // 0.67 s: landed, in the hop
    expect(view.root.position.x).toBeCloseTo(102);
    expect(shines).toHaveLength(1);
    expect(shines[0]![0]).toBe(102);
    models.update(items, camera, 240, false);
    expect(view.root.position.x).toBe(102);
    expect(view.root.position.y).toBeCloseTo(0.32);
    expect(shines).toHaveLength(1);
    expect(item).toEqual(original);
    models.dispose();
  });

  it('hides an item that has not been let go, and its pick-up button too; the button shows once it is', async () => {
    const { models, pops, camera, group } = scene();
    const first = drop(1, [102, 0.32, 100]), second = drop(2, [100, 0.32, 102]);
    const items = new Map([[1, first], [2, second]]);
    pops.open(5, [100, 0, 100], 2.3, 100 / 60);
    models.update(items, camera, 100, false);
    expect(models.views.get(1)!.root.visible).toBe(true);
    expect(models.views.get(2)!.root.visible).toBe(false);
    expect(models.views.get(2)!.waiting).toBe(true);
    const hud = new GroundItems(ownGameData(), { url: (key: string) => key, sheets: null }, () => {}, document, models);
    hud.update(items, camera, 100);
    const button = (id: number): HTMLElement => hud.element.querySelector(`[data-ground-item="${id}"]`) as HTMLElement;
    expect(button(1).hidden).toBe(false);
    expect(button(2).hidden).toBe(true);
    models.update(items, camera, 108, false); // 0.13 s: past the 80 to 120 ms
    expect(models.views.get(2)!.root.visible).toBe(true);
    expect(models.views.get(2)!.waiting).toBe(false);
    hud.update(items, camera, 108);
    expect(button(2).hidden).toBe(false);
    expect(group.children).toHaveLength(2);
    models.dispose();
  });

  it('an item with no chest opened is placed as before', () => {
    const { models, camera } = scene();
    const item = drop(1, [102, 0.32, 100]);
    models.update(new Map([[1, item]]), camera, 100, false);
    const view = models.views.get(1)!;
    expect(view.root.position.toArray()).toEqual([102, 0.32, -100]);
    expect(view.waiting).toBe(false);
    models.dispose();
  });
});
