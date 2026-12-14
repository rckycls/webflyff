// Custom (owner 2026-12-14): Christmas Madrigal's decorations (trees, snowmen, gift boxes), drawn by the browser alone:
// no server objects and no collision. Those near each other of one model are one instanced draw, made when the camera
// first comes near and their ground is known.

import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Scene } from 'three';
import type { Vec3 } from '@flyffweb/formats';
import type { ObjectModels } from './objectModels';
import type { StageExtra } from './winter';

/** One decoration: the model file's name, the game's (D3D) x and z, its turn in degrees and its size. */
export type Decoration = readonly [model: string, x: number, z: number, angle: number, scale: number];

/** Drawn within this many metres of the camera. */
const RANGE = 220;
/** A tree's leaves reach this far from its middle, times its scale. */
const TREE_RADIUS = 3.6;
/** The side of the squares whose decorations of one model are one draw. */
const CELL = 128;

interface Group {
  model: string;
  items: Decoration[];
  /** The middle, web coordinates. */
  x: number;
  z: number;
  meshes: InstancedMesh[] | null;
  asked: boolean;
}

export function createDecorations(
  scene: Scene,
  list: readonly Decoration[],
  models: Pick<ObjectModels, 'acquire' | 'release'>,
  heightAt: (at: Vec3) => number | null,
): StageExtra {
  const groups = new Map<string, Group>();
  for (const item of list) {
    const [model, x, z] = item;
    const key = `${model} ${Math.floor(x / CELL)} ${Math.floor(z / CELL)}`;
    let group = groups.get(key);
    if (group === undefined) groups.set(key, (group = { model, items: [], x: 0, z: 0, meshes: null, asked: false }));
    group.items.push(item);
  }
  for (const group of groups.values()) {
    group.x = group.items.reduce((sum, item) => sum + item[1], 0) / group.items.length;
    group.z = -group.items.reduce((sum, item) => sum + item[2], 0) / group.items.length;
  }
  let over = false;

  const build = async (group: Group, matrices: Matrix4[]): Promise<void> => {
    const template = await models.acquire(`models/${group.model}.glb`);
    if (over || template === null) return; // `dispose` gives the hold back; a failed model is reported
    group.meshes = (template.levels[0] ?? []).map((part) => {
      const mesh = new InstancedMesh(part.geometry, part.material, matrices.length);
      const matrix = new Matrix4();
      matrices.forEach((object, i) => mesh.setMatrixAt(i, matrix.multiplyMatrices(object, part.matrix)));
      mesh.name = `decoration ${group.model}`;
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      return mesh;
    });
  };

  return {
    update(camera) {
      for (const group of groups.values()) {
        const near = Math.hypot(group.x - camera.x, group.z - camera.z) < RANGE;
        if (group.meshes !== null) {
          // a camera swung into a tree's leaves sees nothing else: that tree goes until it is out again
          const inside = group.items.some(([model, x, z, , scale]) =>
            /tree/.test(model) && Math.hypot(x - camera.x, -z - camera.z) < TREE_RADIUS * scale + 1);
          for (const mesh of group.meshes) mesh.visible = near && !inside;
          continue;
        }
        if (!near || group.asked) continue;
        const heights = group.items.map((item) => heightAt([item[1], 0, -item[2]]));
        if (heights.some((height) => height === null)) continue; // the tile is on its way
        group.asked = true;
        const up = new Vector3(0, 1, 0);
        void build(group, group.items.map(([, x, z, angle, scale], i) => new Matrix4().compose(
          new Vector3(x, heights[i]!, -z), new Quaternion().setFromAxisAngle(up, (angle * Math.PI) / 180),
          new Vector3(scale, scale, scale))));
      }
    },
    dispose() {
      over = true;
      for (const group of groups.values()) {
        for (const mesh of group.meshes ?? []) {
          scene.remove(mesh);
          mesh.dispose();
        }
        if (group.asked) models.release(`models/${group.model}.glb`);
      }
    },
  };
}
