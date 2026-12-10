import { expect, it } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import type { GroundItem } from '@flyffweb/protocol';
import { DROP_SHINE, GroundModels, dropShine } from '../src/world/items/groundModels';
import type { DropModel } from '../src/world/items/groundModels';
import { COMMON_DROP } from '../src/world/items/commonDrops';
import { ownGameData, itemProp, WOODEN_SWORD } from './helpers/ownState';

/** `dwReferStat1` ARMOR_SET: a green set piece, a rare drop (custom 2026-12-11: the plain suit is a common one). */
const ARMOR_SET = 3;

const drop = (): GroundItem => ({ index: 502, scale: 2, pos: [0, 0, 3], angle: 20,
  item: { objectId: 0, itemId: 502, count: 1 } });
const ground = { terrainHeight: () => 0, landAttr: () => 0, objectsNear: () => [] };

it('renders the ground box, animates without changing packet state, and halves only mobile display scale', async () => {
  const data = ownGameData();
  data.itemProps.set(502, itemProp({ id: 502, model: null, dropModel: 'models/item_box.glb', reflect: 1, referStat1: ARMOR_SET }));
  const times: number[] = [], reflected: boolean[] = [];
  const keys: string[] = [], scene = new Group(), camera = new PerspectiveCamera();
  const models = new GroundModels(scene, data, async (key, reflect) => {
    reflected.push(reflect === true);
    keys.push(key); return { root: new Group(), height: .4, animate: seconds => { times.push(seconds); }, release: () => {} };
  }, () => ground);
  const item = drop(), items = new Map([[1, item]]), original = structuredClone(item);
  models.update(items, camera, 100, false); await Promise.resolve();
  models.update(items, camera, 100, false);
  const root = scene.children[0]!;
  expect(keys).toEqual(['models/item_box.glb']);
  expect(reflected).toEqual([true]);
  expect(root.position.toArray()).toEqual([0, 1.5, -3]);
  expect(root.scale.x).toBe(2);
  models.update(items, camera, 101, true);
  expect(root.scale.x).toBe(1);
  expect(root.position.y).toBeGreaterThan(1.5);
  expect(root.rotation.y).toBeCloseTo(20.5 * Math.PI / 180);
  expect(times.at(-1)).toBeCloseTo(1 / 60);
  models.update(items, camera, 200, false);
  expect(root.position.y).toBeCloseTo(.32);
  expect(root.scale.x).toBe(2);
  models.update(items, camera, 300, false);
  expect(root.position.y).toBeCloseTo(.32);
  expect(item).toEqual(original);
  models.dispose();
});

it('keeps a high received position when the native one-unit throw condition fails', async () => {
  const scene = new Group(), item = drop(); item.pos[1] = 5;
  const models = new GroundModels(scene, ownGameData(), async () => ({ root: new Group(), height: .4, release() {} }), () => ground);
  const items = new Map([[1, item]]), camera = new PerspectiveCamera();
  models.update(items, camera, 0, false); await Promise.resolve();
  models.update(items, camera, 100, false);
  expect(scene.children[0]!.position.y).toBe(5);
  models.dispose();
});

it('releases removed models and late downloads after deletion or disposal', async () => {
  const resolvers: Array<(model: DropModel) => void> = [], scene = new Group();
  let released = 0;
  const models = new GroundModels(scene, ownGameData(), () => new Promise(resolve => resolvers.push(resolve)), () => ground);
  const camera = new PerspectiveCamera(), items = new Map([[1, drop()]]);
  models.update(items, camera, 0, false);
  models.update(new Map(), camera, 0, false);
  resolvers[0]!({ root: new Group(), height: 1, release() { released++; } }); await Promise.resolve();
  expect(released).toBe(1); expect(scene.children).toHaveLength(0);
  models.update(items, camera, 0, false);
  models.dispose();
  resolvers[1]!({ root: new Group(), height: 1, release() { released++; } }); await Promise.resolve();
  expect(released).toBe(2); expect(scene.children).toHaveLength(0);
});

it("settles once the models of the drops it was given have loaded or failed (Piece 6 M5, part B: the ring waits for them)", async () => {
  const resolvers: Array<(model: DropModel) => void> = [], rejecters: Array<(error: Error) => void> = [], scene = new Group();
  const models = new GroundModels(scene, ownGameData(), () => new Promise((resolve, reject) => { resolvers.push(resolve); rejecters.push(reject); }), () => ground);
  const camera = new PerspectiveCamera();
  const other = { ...drop(), index: 503, item: { objectId: 0, itemId: 503, count: 1 } };
  models.update(new Map([[1, drop()], [2, other]]), camera, 0, false);
  let settled = false;
  void models.settled().then(() => { settled = true; });
  await Promise.resolve();
  expect(settled).toBe(false);
  resolvers[0]!({ root: new Group(), height: 1, release() {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(settled).toBe(false); // the second is still coming
  rejecters[1]!(new Error('HTTP 503'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(settled).toBe(true);
  models.dispose();
});

it('2026-12-01 (CUSTOM): the dropped item sparkle is XI_GEN_ITEM_SHINE01, smaller and fainter, smaller again on a phone', async () => {
  expect(dropShine([1, 2, 3], false)).toEqual({ xi: 64, pos: [1, 2, 3], scale: DROP_SHINE.scale, fade: DROP_SHINE.fade });
  expect(dropShine([1, 2, 3], true).scale).toBe(DROP_SHINE.mobileScale);
  expect(DROP_SHINE.scale).toBeLessThan(1);
  expect(DROP_SHINE.mobileScale).toBeLessThan(DROP_SHINE.scale);
  expect(DROP_SHINE.fade).toBeLessThan(1);
  const data = ownGameData();
  data.itemProps.set(502, itemProp({ id: 502, model: null, dropModel: 'models/item_box.glb', referStat1: ARMOR_SET }));
  const shines: Array<[number[], boolean]> = [];
  const models = new GroundModels(new Group(), data, async () => ({ root: new Group(), height: .4, release: () => {} }),
    () => ground, () => {}, (pos, mobile) => { shines.push([[...pos], mobile]); }, () => 0);
  const items = new Map([[1, drop()]]), camera = new PerspectiveCamera();
  camera.position.set(0, 1, 0);
  models.update(items, camera, 0, true);
  await models.settled();
  models.update(items, camera, 1, true);
  expect(shines.at(-1)?.[1]).toBe(true);
  models.dispose();
});

it('2026-12-11 (CUSTOM): a white weapon drops as the plain box, faded, never reflecting, smaller, without the sparkle', async () => {
  const data = ownGameData();
  data.itemProps.set(21, { ...WOODEN_SWORD, dropModel: 'models/item_weasword.glb', reflect: 1 });
  const calls: Array<[string, boolean, boolean]> = [], shines: number[] = [];
  const models = new GroundModels(new Group(), data, async (key, reflect = false, faded = false) => {
    calls.push([key, reflect, faded]); return { root: new Group(), height: .4, release: () => {} };
  }, () => ground, () => {}, () => { shines.push(1); }, () => 0);
  const sword: GroundItem = { index: 21, scale: 2, pos: [0, 0, 3], angle: 0, item: { objectId: 0, itemId: 21, count: 1 } };
  const items = new Map([[1, sword]]), camera = new PerspectiveCamera();
  models.update(items, camera, 0, false);
  await models.settled();
  models.update(items, camera, 1, false);
  expect(calls).toEqual([[COMMON_DROP.weaponModel, false, true]]);
  const root = models.views.get(1)!.root;
  expect(root.scale.x).toBeCloseTo(2 * COMMON_DROP.scale);
  models.update(items, camera, 2, true);
  expect(root.scale.x).toBeCloseTo(COMMON_DROP.scale);
  expect(root.visible).toBe(true);
  expect(shines).toEqual([]);
  models.dispose();
});

it('2026-12-11 (CUSTOM): a common drop far from the own character is neither drawn nor fetched until it is near; a rare one is', async () => {
  const data = ownGameData(); // 502 is the plain Cotton Suit, a common drop
  data.itemProps.set(503, itemProp({ id: 503, referStat1: ARMOR_SET }));
  const faded: boolean[] = [];
  const models = new GroundModels(new Group(), data, async (_key, _reflect, fade = false) => {
    faded.push(fade); return { root: new Group(), height: .4, release: () => {} };
  }, () => ground);
  const far = (id: number): GroundItem => ({ index: id, scale: 1, pos: [0, 0, 30], angle: 0, item: { objectId: 0, itemId: id, count: 1 } });
  const items = new Map([[1, far(502)], [2, far(503)]]), camera = new PerspectiveCamera();
  models.update(items, camera, 0, false, [0, 0, 0]);
  await models.settled();
  models.update(items, camera, 1, false, [0, 0, 0]);
  expect(faded).toEqual([false]);
  expect(models.views.get(1)!.root.visible).toBe(false);
  expect(models.views.get(2)!.root.visible).toBe(true);
  // the character walks up to it (web z -15, the drop at -30)
  models.update(items, camera, 2, false, [0, 0, -15]);
  await models.settled();
  models.update(items, camera, 3, false, [0, 0, -15]);
  expect(faded).toEqual([false, true]);
  expect(models.views.get(1)!.root.visible).toBe(true);
  models.dispose();
});
