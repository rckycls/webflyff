// 2026-11-28 (graphics-presets): the mover models' lighter levels (render/moverModels.ts) keep what lod0 is given.

import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Skeleton, SkinnedMesh, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ModelCache, MotionCache, hourLight, noonLight } from '@flyffweb/scene';
import { loadDropModel } from '../src/world/items/groundModels';
import { COMMON_DROP_GLSL } from '../src/world/items/commonDrops';
import { hairLight, loadMountModel, loadMoverModel, loadRideModel, shadeHair } from '../src/world/render/moverModels';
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

// final review of day and night (2026-12-30): the hair is unlit, so the stage's light does not dim it; it is dimmed as
// Neuz dims it, by the hour's diffuse (`fblack`, ModelObject.cpp:1158-1167)
describe('mover models: the hair by the hour', () => {
  const red = async () => {
    const load = loadMoverModel(services({ 'skeletons/mvr_male.glb': skeletonScene, 'models/part_mhair01.glb': partScene }));
    const look = { skeleton: 'skeletons/mvr_male.glb', parts: ['models/part_mhair01.glb'], hairColor: 0xffff8040, motion: () => null } as unknown as MoverLook;
    const model = await load(look, () => {});
    const hair: MeshBasicMaterial[] = [];
    model.root.traverse((o) => { if (o instanceof SkinnedMesh) hair.push(o.material as MeshBasicMaterial); });
    return { model, hair };
  };
  /** A material's colour as the numbers the screen gets (sRGB). */
  const stored = (material: MeshBasicMaterial): number[] => {
    const { r, g, b } = material.color.getRGB({ r: 0, g: 0, b: 0 }, 'srgb');
    return [r, g, b];
  };

  it('hairLight: 0.99 at noon as before, the hour\'s mean diffuse x 0.9 at night, never under 0.3', () => {
    const S = noonLight().sunColor;
    expect(hairLight()).toBeCloseTo(0.99, 6);
    expect(hairLight(hourLight({ hour: 12, minute: 0 }).sunColor)).toBe(hairLight());
    expect(hairLight(hourLight({ hour: 3, minute: 0 }).sunColor)).toBeCloseTo(((S * 0.4 * 2 + S * 0.5) / 3) * 0.9, 6);
    expect(hairLight([0, 0, 0])).toBe(0.3);
  });

  it('shadeHair dims every level of the hair to the light given, and back; a model made is noon\'s', async () => {
    const { model, hair } = await red();
    expect(hair).toHaveLength(3);
    const noon = hair.map(stored);
    expect(noon[0]![0]).toBeCloseTo(0.99, 3);
    expect(noon[0]![1]).toBeCloseTo((0x80 / 255) * 0.99, 3);
    shadeHair(model.root, 0.43);
    for (const material of hair) {
      expect(stored(material)[0]).toBeCloseTo(0.43, 3);
      expect(stored(material)[1]).toBeCloseTo((0x80 / 255) * 0.43, 3);
      expect(stored(material)[2]).toBeCloseTo((0x40 / 255) * 0.43, 3);
    }
    shadeHair(model.root, 2); // never past the colour's own white
    expect(stored(hair[0]!)[0]).toBeCloseTo(1, 9);
    shadeHair(model.root, hairLight());
    hair.map(stored).forEach((rgb, i) => rgb.forEach((c, j) => expect(c).toBeCloseTo(noon[i]![j]!, 9)));
  });

  it('shadeHair leaves every other material alone', () => {
    const root = new Group();
    const lit = new MeshStandardMaterial({ color: 0x336699 });
    const flat = new MeshBasicMaterial({ color: 0x336699 });
    root.add(new Mesh(new BufferGeometry(), lit), new Mesh(new BufferGeometry(), [flat]));
    shadeHair(root, 0.3);
    expect(lit.color.getHex()).toBe(0x336699);
    expect(flat.color.getHex()).toBe(0x336699);
  });
});

/** A plain model glb: a triangle under `lod0`, as a ride's or a drop's. */
function plainScene(): Group {
  const scene = new Group();
  const lod = new Object3D();
  lod.name = 'lod0';
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  const material = new MeshStandardMaterial();
  material.userData.texture = 'textures/item.ktx2';
  lod.add(new Mesh(geometry, material));
  scene.add(lod);
  return scene;
}

/**
 * 2026-12-02 (asset-cache): services with the page's ModelCache and MotionCache over these scenes (each load counted);
 * a key in `failing` rejects.
 */
function shared(scenes: Record<string, () => Group>, failing: string[] = []) {
  const base = services(scenes) as unknown as Record<string, unknown>;
  const load = vi.fn(async (key: string) => {
    if (failing.includes(key)) throw new Error(`could not load ${key}`);
    return { scene: scenes[key]!(), animations: [] };
  });
  const motionLoad = vi.fn(async (key: string) => ({ animations: [new AnimationClip(key, 1, [])] }));
  const models = new ModelCache(load, 1 << 20, 10);
  const motions = new MotionCache(motionLoad, 10);
  return { services: { ...base, models, motions } as unknown as Parameters<typeof loadMoverModel>[0], load, motionLoad, models };
}

const meshesOf = (root: Object3D): Mesh[] => {
  const meshes: Mesh[] = [];
  root.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
  return meshes;
};

const LOOK = {
  skeleton: 'skeletons/mvr_male.glb', parts: ['models/part_mhair01.glb'], hairColor: null, motion: () => null,
  held: { right: null, left: null },
} as unknown as MoverLook;

describe('mover models: shared through the page (2026-12-02, asset-cache)', () => {
  const scenes = { 'skeletons/mvr_male.glb': skeletonScene, 'models/part_mhair01.glb': partScene };

  it('two movers of one look parse each glb once and share geometry', async () => {
    const { services: page, load } = shared(scenes);
    const a = await loadMoverModel(page)(LOOK, () => {});
    const b = await loadMoverModel(page)(LOOK, () => {});
    expect(load.mock.calls.map(([key]) => key).sort()).toEqual(['models/part_mhair01.glb', 'skeletons/mvr_male.glb']);
    const [ma, mb] = [meshesOf(a.root), meshesOf(b.root)];
    expect(ma).toHaveLength(3);
    ma.forEach((mesh, i) => {
      expect(mesh).not.toBe(mb[i]);
      expect(mesh.geometry).toBe(mb[i]!.geometry);
      expect(mesh.material).not.toBe(mb[i]!.material);
    });
  });

  it('releasing a mover gives its copies back and leaves shared geometry', async () => {
    const { services: page, models } = shared(scenes);
    const a = await loadMoverModel(page)(LOOK, () => {});
    const b = await loadMoverModel(page)(LOOK, () => {});
    const disposed = meshesOf(b.root).map((mesh) => vi.spyOn(mesh.geometry, 'dispose'));
    expect(models.heldCount()).toBe(2);

    a.release();
    a.release();
    expect(models.heldCount()).toBe(2); // b still holds both
    for (const spy of disposed) expect(spy).not.toHaveBeenCalled();

    b.release();
    expect(models.heldCount()).toBe(0);
    expect(models.idleCount()).toBe(2);
    for (const spy of disposed) expect(spy).not.toHaveBeenCalled();
  });

  it('a hair tint stays on its own mover', async () => {
    const { services: page } = shared(scenes);
    const red = await loadMoverModel(page)({ ...LOOK, hairColor: 0xffff0000 }, () => {});
    const green = await loadMoverModel(page)({ ...LOOK, hairColor: 0xff00ff00 }, () => {});
    for (const mesh of meshesOf(red.root)) expect((mesh.material as MeshBasicMaterial).color.g).toBe(0);
    for (const mesh of meshesOf(green.root)) {
      const color = (mesh.material as MeshBasicMaterial).color;
      expect(color.r).toBe(0);
      expect(color.g).toBeGreaterThan(0);
    }
  });

  it('a look that fails part-way gives back what it took', async () => {
    const noSkeleton = shared(scenes, ['skeletons/mvr_male.glb']);
    await expect(loadMoverModel(noSkeleton.services)(LOOK, () => {})).rejects.toThrow('could not load skeletons/mvr_male.glb');
    expect(noSkeleton.load).toHaveBeenCalledWith('models/part_mhair01.glb');
    expect(noSkeleton.models.heldCount()).toBe(0);

    // a skeleton glb without its skeleton node: assembling fails after both copies were taken
    const broken = shared({ ...scenes, 'skeletons/mvr_male.glb': () => new Group() });
    await expect(loadMoverModel(broken.services)(LOOK, () => {})).rejects.toThrow('skeleton');
    expect(broken.load).toHaveBeenCalledTimes(2);
    expect(broken.models.heldCount()).toBe(0);

    // no part could be had: the skeleton's copy goes back too
    const noParts = shared(scenes, ['models/part_mhair01.glb']);
    await expect(loadMoverModel(noParts.services)(LOOK, () => {})).rejects.toThrow('none of its parts');
    expect(noParts.load).toHaveBeenCalledWith('skeletons/mvr_male.glb');
    expect(noParts.models.heldCount()).toBe(0);
  });

  it("a ride's and a drop's models are shared and given back on release", async () => {
    const { services: page, load, models } = shared({ 'models/item_broom.glb': plainScene });
    const ride = await loadRideModel(page)('models/item_broom.glb');
    const drop = await loadDropModel(page)('models/item_broom.glb');
    expect(load).toHaveBeenCalledTimes(1);
    const geometry = meshesOf(ride.object)[0]!.geometry;
    expect(meshesOf(drop.root)[0]!.geometry).toBe(geometry);
    const disposed = vi.spyOn(geometry, 'dispose');
    ride.release();
    drop.release();
    expect(models.heldCount()).toBe(0);
    expect(disposed).not.toHaveBeenCalled();
  });

  it('2026-12-11 (CUSTOM): a faded drop greys its own copied materials and never reflects', async () => {
    const { services: page } = shared({ 'models/item_broom.glb': plainScene });
    const plain = await loadDropModel(page)('models/item_broom.glb', true);
    const faded = await loadDropModel(page)('models/item_broom.glb', true, true);
    const plainMaterial = meshesOf(plain.root)[0]!.material as MeshStandardMaterial;
    const fadedMaterial = meshesOf(faded.root)[0]!.material as MeshStandardMaterial;
    expect(fadedMaterial).not.toBe(plainMaterial);
    expect(plainMaterial.customProgramCacheKey()).toBe('drop-reflect');
    expect(fadedMaterial.customProgramCacheKey()).toBe('drop-faded');
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '', fragmentShader: 'void main() {\n#include <opaque_fragment>\n}' };
    fadedMaterial.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain(COMMON_DROP_GLSL + '#include <opaque_fragment>');
    expect(shader.uniforms).not.toHaveProperty('dropReflect');
    plain.release(); faded.release();
  });

  it("a mount's motions come from the page's motions, loaded once", async () => {
    const { services: page, motionLoad } = shared({ 'skeletons/mvr_lawolf.glb': skeletonScene, 'models/mvr_lawolf.glb': partScene });
    const mount = loadMountModel(page);
    const first = await mount();
    const second = await mount();
    expect(first.motions.walk).not.toBeNull();
    expect(motionLoad.mock.calls.map(([key]) => key).sort()).toEqual([
      'motions/mvr_lawolf/mvr_lawolf_idle1.glb', 'motions/mvr_lawolf/mvr_lawolf_stand.glb', 'motions/mvr_lawolf/mvr_lawolf_walk.glb',
    ]);
    expect(first.motions.run).toBeNull(); // the wolf has none
    first.release();
    second.release();
  });

  it('2026-12-27 (CUSTOM): another animal is its own model, with its own run', async () => {
    const { services: page, motionLoad } = shared({ 'skeletons/item_cat.glb': skeletonScene, 'models/item_cat.glb': partScene });
    const mount = await loadMountModel(page, { model: 'item_cat' })();
    expect(mount.motions.run).not.toBeNull();
    expect(motionLoad.mock.calls.map(([key]) => key).sort()).toEqual(
      ['idle1', 'run', 'stand', 'walk'].map((motion) => `motions/item_cat/item_cat_${motion}.glb`));
    mount.release();
  });
});
