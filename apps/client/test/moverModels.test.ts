// 2026-11-28 (graphics-presets): the mover models' lighter levels (render/moverModels.ts) keep what lod0 is given.

import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Object3D, Skeleton, SkinnedMesh, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadMoverModel } from '../src/world/render/moverModels';
import type { MoverLook } from '../src/world/render/looks';

const NAMES = ['Bip01', 'Bip01_Pelvis'];

function skeletonScene(): Group {
  const scene = new Group();
  const root = new Object3D();
  root.name = 'skeleton';
  scene.add(root);
  let parent: Object3D = root;
  for (const name of NAMES) {
    const bone = new Bone();
    bone.name = name;
    parent.add(bone);
    parent = bone;
  }
  return scene;
}

/** A part glb with lod0..lod2, each a triangle skinned to its own copy of the joints. */
function partScene(): Group {
  const scene = skeletonScene();
  const bones: Bone[] = [];
  scene.traverse((o) => { if (o instanceof Bone) bones.push(o); });
  for (const name of ['lod0', 'lod1', 'lod2']) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4));
    geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
    const material = new MeshStandardMaterial();
    material.userData.texture = 'textures/hair.ktx2';
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.bind(new Skeleton(bones, bones.map(() => new Matrix4())), new Matrix4());
    scene.add(mesh);
  }
  return scene;
}

/** Services whose store gives each key's name as its bytes, and whose loader parses the name back into a scene. */
function services(scenes: Record<string, () => Group>) {
  const texture = new Texture();
  return {
    store: { bytes: vi.fn(async (key: string) => new TextEncoder().encode(key)), url: () => null, json: vi.fn() },
    loaders: { gltf: { parseAsync: vi.fn(async (buffer: ArrayBuffer) => ({ scene: scenes[new TextDecoder().decode(buffer)]!() })) } },
    textures: { acquire: vi.fn(async () => texture), release: vi.fn() },
  } as unknown as Parameters<typeof loadMoverModel>[0];
}

describe('mover models: the lighter levels', () => {
  it('a dyed hair keeps its colour at every level (lod1, lod2), not only lod0', async () => {
    const load = loadMoverModel(services({ 'skeletons/mvr_male.glb': skeletonScene, 'models/part_mhair01.glb': partScene }));
    const look = { skeleton: 'skeletons/mvr_male.glb', parts: ['models/part_mhair01.glb'], hairColor: 0xffff0000, motion: () => null } as unknown as MoverLook;
    const model = await load(look, () => {});
    const levels: SkinnedMesh[] = [];
    model.root.traverse((o) => { if (o instanceof SkinnedMesh) levels.push(o); });
    expect(levels.map((m) => m.name)).toEqual(['lod0', 'lod1', 'lod2']);
    for (const mesh of levels) {
      const material = mesh.material as MeshBasicMaterial;
      expect(material).toBeInstanceOf(MeshBasicMaterial);
      expect(material.color.g).toBe(0);
      expect(material.color.r).toBeGreaterThan(0);
    }
  });
});
