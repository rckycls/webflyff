// custom (owner 2026-12-15): Frozen Kebaras. What stands round the four iced chests (world/furniture/icedChest.ts) and who
// puts it there (CtrlModels).

import { describe, expect, it } from 'vitest';
import { Box3, Group, Mesh, Points, Sprite, Vector3 } from 'three';
import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import type { AddedCtrl } from '@flyffweb/protocol';
import { IcedChest, icedKindOf, openingShow } from '../src/world/furniture/icedChest';
import type { IcedKind } from '../src/world/furniture/icedChest';
import { CtrlModels } from '../src/world/furniture/ctrlModels';
import type { DropLoader } from '../src/world/items/groundModels';
import { gameDataOf } from './helpers/movers';

const KINDS: readonly IcedKind[] = ['mid', 'slow', 'good', 'fast'];

type Drawn = Object3D & { geometry: BufferGeometry; material: Material & { map?: Texture | null; uniforms?: Record<string, { value: unknown }> } };
const isDrawn = (o: Object3D): o is Drawn => o instanceof Mesh || o instanceof Points || o instanceof Sprite;

/** The objects the renderer draws now, hidden ones left out: one call each. */
function drawn(root: Object3D): Drawn[] {
  const list: Drawn[] = [];
  root.traverseVisible((o) => { if (isDrawn(o)) list.push(o); });
  return list;
}

const names = (chest: IcedChest): string[] => drawn(chest.root).map((o) => o.name);

describe('icedKindOf', () => {
  it('the controls 104 to 107 are the four kinds, the Aminus chest is none', () => {
    expect([104, 105, 106, 107].map(icedKindOf)).toEqual(KINDS);
    expect(icedKindOf(25)).toBeNull();
    expect(icedKindOf(103)).toBeNull();
    expect(icedKindOf(108)).toBeNull();
  });
});

describe('IcedChest', () => {
  it('each kind has its own parts: the beam from slow on, the northern lights, floating crystals and snowflake for fast only', () => {
    const parts = Object.fromEntries(KINDS.map((kind) => [kind, names(new IcedChest(kind)).sort()]));
    expect(parts.mid).toEqual(['crystals', 'ground', 'sparkles']);
    expect(parts.slow).toEqual(['beam', 'crystals', 'ground', 'sparkles']);
    expect(parts.good).toEqual(['beam', 'crystals', 'ground', 'sparkles']);
    expect(parts.fast).toEqual(['beam', 'crystals', 'curtains', 'flake', 'floating', 'ground', 'sparkles']);
  });

  it('the light from inside comes only once it is opened, and the beam is brighter then', () => {
    for (const kind of KINDS) {
      const chest = new IcedChest(kind);
      chest.update(1, false);
      expect(names(chest)).not.toContain('inside');
      const beam = chest.root.getObjectByName('beam') as Drawn | undefined;
      const closed = beam?.material.opacity ?? 0;
      for (let t = 1; t < 4; t += 0.1) chest.update(t, true);
      expect(names(chest)).toContain('inside');
      if (beam !== undefined) expect(beam.material.opacity).toBeGreaterThan(closed);
    }
  });

  it('draws at most 6 objects more, the fast one 9, and each in one pass', () => {
    for (const kind of KINDS) {
      const chest = new IcedChest(kind);
      chest.update(1, true);
      const list = drawn(chest.root);
      expect(list.length).toBeLessThanOrEqual(kind === 'fast' ? 9 : 6);
      for (const o of list) if (o instanceof Mesh && o.material.side === 2) expect((o.material as { forceSinglePass: boolean }).forceSinglePass).toBe(true);
    }
  });

  it('the sparkles are one cloud of 14, 26, 46 and 90', () => {
    expect(KINDS.map((kind) => {
      const cloud = new IcedChest(kind).root.getObjectByName('sparkles') as Points;
      return cloud.geometry.getAttribute('position').count;
    })).toEqual([14, 26, 46, 90]);
  });

  it("is drawn in metres: the control's own scale (1.6 to 3.5) is taken out again", () => {
    const heights = KINDS.map((kind, i) => {
      const chest = new IcedChest(kind);
      const control = new Group();
      control.scale.setScalar([1.6, 2.3, 3, 3.5][i]!);
      control.add(chest.root);
      control.updateMatrixWorld(true);
      return new Box3().setFromObject(chest.root.getObjectByName('crystals')!).getSize(new Vector3()).y;
    });
    // the tallest crystal behind the chest: 1.3, 3.2, 5.6 and 7.6 m, their feet a little below the ground
    expect(heights[0]!).toBeGreaterThan(1.1);
    expect(heights[0]!).toBeLessThan(1.6);
    expect(heights[1]!).toBeCloseTo(3.2, 0);
    expect(heights[2]!).toBeCloseTo(5.7, 0);
    expect(heights[3]!).toBeCloseTo(7.7, 0);
  });

  it('moves: the floating crystals circle, the curtains drift, the sparkles twinkle; nothing is random between two chests', () => {
    const chest = new IcedChest('fast');
    const floating = chest.root.getObjectByName('floating')!;
    const curtains = chest.root.getObjectByName('curtains') as Drawn;
    const sparkles = chest.root.getObjectByName('sparkles') as Drawn;
    const state = (): unknown[] => [floating.rotation.y, curtains.material.map!.offset.x, sparkles.material.uniforms!.time!.value];
    chest.update(10, false);
    const before = state();
    chest.update(11, false);
    state().forEach((value, i) => expect(value).not.toBe(before[i]));
    const points = (c: IcedChest): number[] => [...(c.root.getObjectByName('crystals') as Mesh).geometry.getAttribute('position').array];
    expect(points(new IcedChest('fast'))).toEqual(points(chest));
  });

  it('on a slope the snowflake and the light lie on the land, and each crystal grows out of it', () => {
    const slope = (x: number, z: number): number => 0.12 * x - 0.05 * z;
    const chest = new IcedChest('fast', slope);
    for (const name of ['flake', 'ground']) {
      const points = (chest.root.getObjectByName(name) as Mesh).geometry.getAttribute('position');
      for (let i = 0; i < points.count; i++) {
        const above = points.getY(i) - slope(points.getX(i), points.getZ(i));
        expect(above).toBeGreaterThan(0.05);
        expect(above).toBeLessThan(0.13);
      }
    }
    const flat = (new IcedChest('fast').root.getObjectByName('crystals') as Mesh).geometry.getAttribute('position');
    const crystals = (chest.root.getObjectByName('crystals') as Mesh).geometry.getAttribute('position');
    for (let i = 0; i < flat.count; i++) { // moved up or down whole, by the land under its foot
      expect(crystals.getX(i)).toBe(flat.getX(i));
      expect(Math.abs(crystals.getY(i) - flat.getY(i))).toBeLessThan(0.12 * 5 + 0.05 * 3);
    }
    expect(crystals.getY(0)).not.toBe(flat.getY(0));
  });

  it('gives back every geometry, material and texture it made', () => {
    for (const kind of KINDS) {
      const chest = new IcedChest(kind);
      const freed = new Set<unknown>();
      const made = new Set<unknown>();
      const watch = (resource: { addEventListener(type: 'dispose', listener: () => void): void }): void => {
        made.add(resource);
        resource.addEventListener('dispose', () => freed.add(resource));
      };
      chest.root.traverse((o) => {
        if (!isDrawn(o)) return;
        if (!(o instanceof Sprite)) watch(o.geometry); // three's sprites share one geometry of their own
        watch(o.material);
        if (o.material.map) watch(o.material.map);
        const uniforms = (o.material as { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {};
        for (const { value } of Object.values(uniforms)) if ((value as Texture | null)?.isTexture) watch(value as Texture);
      });
      expect(made.size).toBeGreaterThan(8);
      chest.dispose();
      expect(freed.size).toBe(made.size);
      expect(chest.root.parent).toBeNull();
    }
  });
});

describe('CtrlModels with the iced chests', () => {
  const data = gameDataOf({ ctrls: new Map([
    [25, { id: 25, model: 'models/ctrl_chest.glb', scale: 1 }], [107, { id: 107, model: 'models/ctrl_frzchest04.glb', scale: 3.5 }],
  ]) });
  const load: DropLoader = async () => {
    const root = new Group();
    root.userData = { bbMin: [-1, 0, -1], bbMax: [1, 1, 1] };
    return { root, height: 1, duration: 1, animate: () => {}, release: () => {} };
  };
  const AURORA: AddedCtrl = { index: 107, scale: 3.5, pos: [100, 0, 100], angle: 0, objectId: 0x7200 };
  const PLAIN: AddedCtrl = { index: 25, scale: 1, pos: [110, 0, 100], angle: 0, objectId: 0x7201 };

  it('its snowflake lies on the land of the world, whichever way the chest looks', async () => {
    const land = (x: number, z: number): number => 50 + 0.1 * (x - 100) + 0.03 * (z - 100); // D3D, as the server's positions
    const scene = new Group();
    const layer = new CtrlModels(scene, data, load, undefined, land);
    const turned: AddedCtrl = { ...AURORA, pos: [100, 50, 100], angle: 130 };
    const ctrls = new Map([[turned.objectId, turned]]);
    layer.update(ctrls, 1);
    await layer.settled();
    scene.updateMatrixWorld(true);
    const flake = scene.getObjectByName('flake') as Mesh, points = flake.geometry.getAttribute('position'), at = new Vector3();
    for (let i = 0; i < points.count; i += 7) {
      at.fromBufferAttribute(points, i).applyMatrix4(flake.matrixWorld);
      expect(at.y - land(at.x, -at.z)).toBeCloseTo(0.11, 1);
    }
  });

  it('an iced chest gets its crystals and lights, and they go with it; another control gets none', async () => {
    const scene = new Group();
    const layer = new CtrlModels(scene, data, load);
    const ctrls = new Map([[AURORA.objectId, AURORA], [PLAIN.objectId, PLAIN]]);
    layer.update(ctrls, 1);
    await layer.settled();
    layer.update(ctrls, 2);
    const [aurora, plain] = scene.children as [Object3D, Object3D];
    expect(aurora.getObjectByName('crystals')).toBeDefined();
    expect(aurora.getObjectByName('inside')!.visible).toBe(false);
    expect(plain.getObjectByName('crystals')).toBeUndefined();
    layer.open(AURORA.objectId);
    layer.update(ctrls, 3);
    layer.update(ctrls, 4);
    expect(aurora.getObjectByName('inside')!.visible).toBe(true);
    let freed = 0;
    (aurora.getObjectByName('crystals') as Mesh).geometry.addEventListener('dispose', () => freed++);
    layer.update(new Map([[PLAIN.objectId, PLAIN]]), 5);
    expect(freed).toBe(1);
    expect(scene.children).toEqual([plain]);
  });
});

describe('the opening show (2026-12-16): a flash, a burst of sparkles out of the mouth, the crystals pulsing', () => {
  it('is nothing while shut; the flash comes up in 80 ms and is gone in under a second, the burst ends in 0.9 s', () => {
    expect(openingShow(-1)).toEqual({ flash: 0, burst: 0, pulse: 0 });
    expect(openingShow(Number.NaN)).toEqual({ flash: 0, burst: 0, pulse: 0 });
    expect(openingShow(0).flash).toBe(0);
    expect(openingShow(0.08).flash).toBe(1);
    expect(openingShow(0.3).flash).toBeLessThan(1);
    expect(openingShow(0.3).flash).toBeGreaterThan(0.2);
    expect(openingShow(1).flash).toBe(0);
    expect(openingShow(0).burst).toBe(1);
    expect(openingShow(0.45).burst).toBeCloseTo(0.25);
    expect(openingShow(0.9).burst).toBe(0);
    expect(Math.abs(openingShow(0.2).pulse)).toBeGreaterThan(0.1);
    expect(openingShow(1.3).pulse).toBeCloseTo(0);
  });

  it('opened: the sparkles start at the mouth and are in their places after the burst, the light inside swells and settles, no object is added', () => {
    for (const kind of KINDS) {
      const chest = new IcedChest(kind);
      const sparkles = chest.root.getObjectByName('sparkles') as Drawn;
      const inside = chest.root.getObjectByName('inside') as Sprite;
      const count = drawn(chest.root).length;
      chest.update(10, false);
      expect(sparkles.material.uniforms!.burst!.value).toBe(0);
      chest.update(11, true); // the first frame it is drawn open
      expect(sparkles.material.uniforms!.burst!.value).toBe(1);
      expect(inside.scale.x).toBeGreaterThan(0);
      chest.update(11.08, true);
      const flashed = inside.scale.x;
      chest.update(13, true);
      expect(sparkles.material.uniforms!.burst!.value).toBe(0);
      expect(inside.scale.x).toBeLessThan(flashed);
      expect(drawn(chest.root).length).toBe(count + 1); // the light inside, which shows once open, as before
      const beam = chest.root.getObjectByName('beam');
      if (beam !== undefined) { expect(beam.scale.x).toBe(1); chest.update(14, false); expect(sparkles.material.uniforms!.burst!.value).toBe(0); }
    }
  });

  it('the beam widens and flares with the flash and is back to its size after', () => {
    const chest = new IcedChest('fast');
    const beam = chest.root.getObjectByName('beam')!;
    chest.update(5, true);
    chest.update(5.08, true);
    expect(beam.scale.x).toBeGreaterThan(1.3);
    chest.update(8, true);
    expect(beam.scale.x).toBe(1);
  });
});
