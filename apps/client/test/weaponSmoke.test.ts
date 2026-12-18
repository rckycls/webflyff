// The black weapon skins' smoke strands (custom, owner 2026-12-18, render/weaponSmoke.ts): which skins smoke, and the
// strands' life.

import { describe, expect, it } from 'vitest';
import type { WornPart } from '@flyffweb/protocol';
import type { WebItemProp } from '@flyffweb/formats';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { isSmokeSkin } from '../src/world/items/weaponFashion';
import { heldModels, lookOf } from '../src/world/render/looks';
import { SMOKE_LIFE, SMOKE_RATE, WeaponSmoke } from '../src/world/render/weaponSmoke';
import { MI_MALE, addedPlayer, gameDataOf, moverFrom, webMoverOf } from './helpers/movers';

const SWORD = 21, YOYO = 381, BLACK_SWORD = 20766, BLACK_YOYO = 20770, GAUNTLET = 20761;
const R = 10, MAIN = 17;
const row = (id: number, kind3: number, part: number, model: string, over: Partial<WebItemProp> = {}): WebItemProp => ({
  id, name: `item ${id}`, kind1: 1, kind2: 2, kind3, handed: 1, part, abilityMin: 1, abilityMax: 1, weaponType: 1,
  attackSpeed: 0.1, attackRange: 1, destParams: [-1, -1, -1], adjParams: [-1, -1, -1], sfxHit: 20, model, icon: null, packMax: 1,
  ...over,
});
const skin = (id: number, type: number): WebItemProp => row(id, 150, MAIN, `models/skin${id}.glb`, { handed: -1, referTarget1: type });
const data = gameDataOf({
  movers: new Map([[MI_MALE, webMoverOf({ index: MI_MALE, name: 'Male', model: null, skeleton: 'skeletons/mvr_male.glb', motions: {} })]]),
  itemProps: new Map([row(SWORD, 2, R, 'models/sword.glb'), row(YOYO, 11, R, 'models/yoyo.glb'), skin(BLACK_SWORD, 2), skin(BLACK_YOYO, 11), skin(GAUNTLET, 2)]
    .map((r) => [r.id, r])),
});
const worn = (...parts: Array<[number, number]>): WornPart[] => parts.map(([part, itemId]) => ({ part, itemId, flag: 0 }));
const held = (...parts: Array<[number, number]>) => lookOf(moverFrom(addedPlayer(1, { worn: worn(...parts) }), data), data)!.held;

describe('which skins smoke', () => {
  it('the ten black skins, 20765 to 20774, and no other', () => {
    for (let id = 20765; id <= 20774; id++) expect(isSmokeSkin(id)).toBe(true);
    for (const id of [20764, 20775, GAUNTLET, SWORD, null, undefined]) expect(isSmokeSkin(id)).toBe(false);
  });
  it('a black skin shown over its weapon smokes, in both hands for a yo-yo; the weapon alone or another skin does not', () => {
    expect(heldModels(held([R, SWORD], [MAIN, BLACK_SWORD]), data)).toEqual([
      { model: `models/skin${BLACK_SWORD}.glb`, slot: 'right', hand: 'right', smoke: true },
    ]);
    expect(heldModels(held([R, YOYO], [MAIN, BLACK_YOYO]), data).map((m) => m.smoke)).toEqual([true, true]);
    expect(heldModels(held([R, SWORD]), data)[0]!.smoke).toBeUndefined();
    expect(heldModels(held([R, SWORD], [MAIN, GAUNTLET]), data)[0]!.smoke).toBeUndefined();
    // a black yo-yo skin over a sword is not shown, so it does not smoke
    expect(heldModels(held([R, SWORD], [MAIN, BLACK_YOYO]), data)[0]!.smoke).toBeUndefined();
  });
});

describe('the strands', () => {
  const setup = () => {
    const scene = new Scene();
    const weapon = new Group();
    weapon.add(new Mesh(new BoxGeometry(0.1, 1, 0.1), new MeshBasicMaterial()));
    weapon.position.set(5, 1, -3);
    scene.add(weapon);
    const camera = new PerspectiveCamera();
    camera.position.set(5, 1.5, 0);
    camera.updateMatrixWorld();
    return { scene, weapon, camera, smoke: new WeaponSmoke(scene) };
  };

  it('a held weapon sends out SMOKE_RATE strands a second, each starting on the weapon', () => {
    const { weapon, camera, smoke } = setup();
    for (let i = 0; i < 30; i++) smoke.update([weapon], 1 / 30, camera);
    expect(smoke.count).toBeGreaterThanOrEqual(SMOKE_RATE - 1);
    expect(smoke.count).toBeLessThanOrEqual(SMOKE_RATE + 1);
    for (const origin of smoke.origins()) {
      expect(Math.abs(origin.x - 5)).toBeLessThanOrEqual(0.051);
      expect(Math.abs(origin.y - 1)).toBeLessThanOrEqual(0.501);
      expect(Math.abs(origin.z + 3)).toBeLessThanOrEqual(0.051);
    }
    expect(smoke.drawn).toBe(true);
  });

  it('put away, the weapon sends no more, and its strands are gone SMOKE_LIFE later; the strands draw nothing then', () => {
    const { weapon, camera, smoke } = setup();
    for (let i = 0; i < 30; i++) smoke.update([weapon], 1 / 30, camera);
    smoke.update([], 0.1, camera);
    const left = smoke.count;
    expect(left).toBeGreaterThan(0);
    smoke.update([], SMOKE_LIFE, camera);
    expect(smoke.count).toBe(0);
    expect(smoke.drawn).toBe(false);
  });

  it('a weapon no longer in the scene sends none', () => {
    const { weapon, camera, smoke } = setup();
    weapon.removeFromParent();
    smoke.update([weapon], 1, camera);
    expect(smoke.count).toBe(0);
  });

  it('dispose takes the strands out of the scene', () => {
    const { scene, weapon, camera, smoke } = setup();
    smoke.update([weapon], 0.5, camera);
    const before = scene.children.length;
    smoke.dispose();
    expect(scene.children.length).toBe(before - 1);
  });
});
