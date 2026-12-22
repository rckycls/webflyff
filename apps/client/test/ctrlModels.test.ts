// 2026-11-15 (housing): the controls that ADD_OBJ brings (WorldState.ctrls) and their world layer (furniture/ctrlModels.ts).
import { describe, expect, it } from 'vitest';
import { Group } from 'three';
import type { AddedCtrl } from '@flyffweb/protocol';
import { ServerClock } from '../src/net/serverClock';
import { WorldState } from '../src/world/WorldState';
import { terrainGround } from '../src/world/sim/collision';
import { CtrlModels, ctrlModelOf, depthAlong, walksToCtrl } from '../src/world/furniture/ctrlModels';
import { CtrlCollision } from '../src/world/furniture/ctrlCollision';
import type { ShapeStore } from '../src/world/furniture/ctrlCollision';
import { placedMatrix } from '../src/world/furniture/placementRules';
import { encodeCollisionBin } from '@flyffweb/formats';
import type { DropLoader } from '../src/world/items/groundModels';
import { gameDataOf } from './helpers/movers';

const BED: AddedCtrl = { index: 47, scale: 0.7, pos: [253, 100, 241], angle: 90, objectId: 0x7001 };

function world(): WorldState {
  const clock = new ServerClock(() => 0);
  clock.start(0, 0n);
  return new WorldState(gameDataOf(), clock, terrainGround(() => 100));
}

describe('WorldState.ctrls', () => {
  it('keeps an ADD_OBJ control and forgets it on DEL_OBJ', () => {
    const w = world();
    w.apply(BED.objectId, { type: 'addCtrl', ctrl: BED });
    expect(w.ctrls.get(BED.objectId)).toBe(BED);
    expect(w.movers.size).toBe(0);
    w.apply(BED.objectId, { type: 'delObj' });
    expect(w.ctrls.size).toBe(0);
  });

  it('drops one with a point that is not a number', () => {
    const w = world();
    w.apply(1, { type: 'addCtrl', ctrl: { ...BED, objectId: 1, pos: [Number.NaN, 0, 0] } });
    expect(w.ctrls.size).toBe(0);
  });
});

describe('CtrlModels', () => {
  const data = gameDataOf({ ctrls: new Map([[47, { id: 47, model: 'models/ctrl_houfurbedbasic01.glb', scale: 0.7 }]]) });
  const loads: string[] = [];
  const released: string[] = [];
  const load: DropLoader = async (key) => {
    loads.push(key);
    const root = new Group();
    root.userData = { bbMin: [-1, 0, -1], bbMax: [1, 1, 1] };
    return { root, height: 1, release: () => released.push(key) };
  };

  it('names the model and scale of a control id, none for one not converted', () => {
    expect(ctrlModelOf(data, 47)).toEqual({ model: 'models/ctrl_houfurbedbasic01.glb', scale: 0.7 });
    expect(ctrlModelOf(data, 9999)).toBeNull();
  });

  it('places each control at its point, turn and scale, keeps its box, and lets it go when it leaves', async () => {
    const scene = new Group();
    const layer = new CtrlModels(scene, data, load);
    const ctrls = new Map([[BED.objectId, BED]]);
    layer.update(ctrls);
    await layer.settled();
    expect(loads).toEqual(['models/ctrl_houfurbedbasic01.glb']);
    const root = scene.children[0]!;
    expect(root.position.toArray()).toEqual([253, 100, -241]);
    expect(root.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(root.scale.x).toBeCloseTo(0.7);
    const [box] = [...layer.boxes()];
    expect(box!.center[0]).toBeCloseTo(253);
    expect([...layer.boxes(BED.objectId)]).toEqual([]);
    layer.update(new Map());
    expect(scene.children.length).toBe(0);
    expect(released).toEqual(['models/ctrl_houfurbedbasic01.glb']);
  });
});

describe('CtrlModels.open (2026-12-14, chest-open: SetActionPlay, the lid once)', () => {
  const data = gameDataOf({ ctrls: new Map([[25, { id: 25, model: 'models/ctrl_chest.glb', scale: 1 }]]) });
  const CHEST: AddedCtrl = { index: 25, scale: 1, pos: [100, 0, 100], angle: 0, objectId: 0x7100 };
  const loader = (times: number[]): DropLoader => async () => {
    const root = new Group();
    root.userData = { bbMin: [-1, 0, -1], bbMax: [1, 1, 1] };
    return { root, height: 1, duration: 1.2, animate: (seconds: number) => times.push(seconds), release: () => {} };
  };
  const last = (times: number[]): number => Math.round(times.at(-1)! * 100) / 100;

  it('plays from the frame it is opened on and holds the last pose', async () => {
    const times: number[] = [];
    const layer = new CtrlModels(new Group(), data, loader(times));
    const ctrls = new Map([[CHEST.objectId, CHEST]]);
    layer.update(ctrls, 10);
    await layer.settled();
    layer.update(ctrls, 11);
    expect(times).toEqual([0]); // closed: nothing plays until the server says so
    layer.open(CHEST.objectId);
    layer.update(ctrls, 20);
    expect(last(times)).toBe(0);
    layer.update(ctrls, 20.5);
    expect(last(times)).toBe(0.5);
    layer.update(ctrls, 30);
    expect(last(times)).toBe(1.2);
  });

  it('is still open when it comes back into view; another control under its id is not (owner 2026-12-22)', async () => {
    const times: number[] = [];
    const layer = new CtrlModels(new Group(), data, loader(times));
    const ctrls = new Map([[CHEST.objectId, CHEST]]);
    layer.update(ctrls, 10);
    await layer.settled();
    layer.open(CHEST.objectId);
    layer.update(ctrls, 11);
    layer.update(new Map(), 12);
    const back = new Map([[CHEST.objectId, { ...CHEST }]]); // added again: a new object
    layer.update(back, 20);
    await layer.settled();
    layer.update(back, 20);
    expect(last(times)).toBe(1.2);
    const other = new Map([[CHEST.objectId, { ...CHEST, pos: [5, 0, 5] as [number, number, number] }]]);
    layer.update(other, 30);
    await layer.settled();
    times.length = 0;
    layer.update(other, 31);
    expect(times).toEqual([]);
  });

  it('an open told before the model is in plays once it is', async () => {
    const times: number[] = [];
    const layer = new CtrlModels(new Group(), data, loader(times));
    const ctrls = new Map([[CHEST.objectId, CHEST]]);
    layer.update(ctrls, 10);
    layer.open(CHEST.objectId);
    await layer.settled();
    layer.update(ctrls, 12);
    layer.update(ctrls, 12.3);
    expect(last(times)).toBe(0.3);
  });
});

describe('CtrlCollision (2026-11-15 post-merge: the movers collide with placed furniture)', () => {
  const data = gameDataOf({ ctrls: new Map([
    [47, { id: 47, model: 'models/ctrl_houfurbedbasic01.glb', scale: 0.7 }],
    [48, { id: 48, model: 'models/ctrl_nocollision.glb', scale: 1 }],
  ]) });
  const triangles = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  function store(): ShapeStore & { asked: string[] } {
    const asked: string[] = [];
    return {
      asked,
      url: (key) => (key === 'collision/ctrl_houfurbedbasic01.bin' ? 'hashed' : null),
      bytes: async (key) => { asked.push(key); return encodeCollisionBin(triangles); },
    };
  }

  it('a control with a collision mesh is an object at its matrix once the shape is in; one without has none', async () => {
    const shapes = store();
    const layer = new CtrlCollision(data, shapes);
    const other: AddedCtrl = { ...BED, index: 48, objectId: 0x7002 };
    layer.update(new Map([[BED.objectId, BED], [other.objectId, other]]));
    expect(layer.objects).toEqual([]);
    await layer.settled();
    expect(layer.objects).toHaveLength(1);
    const object = layer.objects[0]!;
    expect(object.triangles).toEqual(triangles);
    expect(object.matrix).toEqual(placedMatrix(BED.scale, BED.angle, BED.pos));
    // a second one of the same model takes the shape it already has
    const twin: AddedCtrl = { ...BED, objectId: 0x7003, pos: [260, 100, 241] };
    layer.update(new Map([[BED.objectId, BED], [other.objectId, other], [twin.objectId, twin]]));
    expect(layer.objects).toHaveLength(2);
    expect(shapes.asked).toEqual(['collision/ctrl_houfurbedbasic01.bin']);
  });

  it('a control gone, or changed (placed again), loses or remakes its object', async () => {
    const layer = new CtrlCollision(data, store());
    layer.update(new Map([[BED.objectId, BED]]));
    await layer.settled();
    const moved: AddedCtrl = { ...BED, angle: 180 };
    layer.update(new Map([[BED.objectId, moved]]));
    expect(layer.objects[0]!.matrix).toEqual(placedMatrix(moved.scale, moved.angle, moved.pos));
    layer.update(new Map());
    expect(layer.objects).toEqual([]);
  });
});

describe('which control a press is on (2026-12-16: a chest opens only on a press on the chest itself)', () => {
  const data = gameDataOf({ ctrls: new Map([[25, { id: 25, model: 'models/ctrl_chest.glb', scale: 1 }]]) });
  // a chest 2 x 1 x 2 m at (100, 0, 100): its box from y 0 to 1
  const CHEST: AddedCtrl = { index: 25, scale: 1, pos: [100, 0, 100], angle: 0, objectId: 0x7100 };
  const load: DropLoader = async () => {
    const root = new Group();
    root.userData = { bbMin: [-1, 0, -1], bbMax: [1, 1, 1] };
    return { root, height: 1, release: () => {} };
  };
  async function layer(): Promise<CtrlModels> {
    const models = new CtrlModels(new Group(), data, load);
    models.update(new Map([[CHEST.objectId, CHEST]]));
    await models.settled();
    return models;
  }
  // the camera 10 m south of the chest and 5 m up, looking at the chest's middle: one unit along the view axis is 1 m of depth
  const orig = [100, 5, 90];
  const through = (target: number[]): number[] => {
    const d = [target[0]! - orig[0]!, target[1]! - orig[1]!, target[2]! - orig[2]!];
    return d.map((v) => v / d[2]!);
  };

  it('the ray at the chest picks it; one beside it, above it or behind it picks nothing', async () => {
    const chests = await layer();
    expect(chests.pick(orig, through([100, 0.5, 100]))).toBe(CHEST.objectId);
    expect(chests.pick(orig, through([103, 0.5, 100]))).toBeNull();
    expect(chests.pick(orig, through([100, 3, 100]))).toBeNull();
  });

  it('a press on the ground behind the chest, which the ray meets after the box, is the ground and not the chest', async () => {
    const chests = await layer();
    const ray = through([100, 0.2, 100.5]); // goes through the box and on to the ground behind
    const behind = [100, 0, 108]; // the ground it lands on, 8 m behind the chest's back
    const along = depthAlong(orig, ray, [100, -1, 108]);
    expect(chests.pick(orig, ray)).toBe(CHEST.objectId); // as the box alone says
    expect(chests.pick(orig, ray, undefined, along)).toBe(CHEST.objectId); // ground past the box: a press on the chest
    // ground in front of the box, level with the camera's side of it: the ray never reaches the box
    const front = depthAlong(orig, through([100, 0, 94]), [100, 0, 94]);
    expect(front).toBeCloseTo(4);
    expect(chests.pick(orig, through([100, 0.2, 100.5]), undefined, front)).toBeNull();
    expect(behind).toHaveLength(3);
  });

  it('the depth of a point along a ray is the multiple of the direction that reaches it', () => {
    expect(depthAlong([0, 0, 0], [0, 0, 1], [3, 4, 5])).toBe(5);
    expect(depthAlong([0, 0, 0], [0, 0, 2], [0, 0, 8])).toBe(4);
    expect(depthAlong([0, 0, 0], [0, 0, 0], [1, 1, 1])).toBe(0);
  });
});

describe('walksToCtrl (2026-12-16: a press elsewhere ends the walk to a chest, and only that walk)', () => {
  const ctrls = new Map([[0x7100, { index: 25 }]]);
  it('is true for a walk to a control only', () => {
    expect(walksToCtrl({ dest: { targetId: 0x7100 } }, ctrls)).toBe(true);
    expect(walksToCtrl({ dest: { targetId: 77 } }, ctrls)).toBe(false); // a monster, a ground item
    expect(walksToCtrl({ dest: { targetId: null } }, ctrls)).toBe(false);
    expect(walksToCtrl({ dest: null }, ctrls)).toBe(false);
    expect(walksToCtrl({}, ctrls)).toBe(false);
    expect(walksToCtrl(undefined, ctrls)).toBe(false);
  });
});
