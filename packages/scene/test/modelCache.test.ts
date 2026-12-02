// 2026-12-02 (asset-cache): the page's shared mover models (ModelCache) and motions (MotionCache).

import {
  AnimationClip,
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  VectorKeyframeTrack,
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { ModelCache, cloneModel, isSharedGeometry, loadModelCopy } from '../src/assets/modelCache';
import { MotionCache } from '../src/assets/motionCache';
import { geometryBytes } from '../src/overlay/gpuMemory';

function triangle(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  return geometry;
}

const TRIANGLE_BYTES = geometryBytes(triangle());

function material(texture: string): MeshStandardMaterial {
  const m = new MeshStandardMaterial();
  m.userData.texture = texture;
  return m;
}

/** A part glb as GLTFLoader gives it: two joints under `skeleton`, a skinned lod0 on them, and a plain mesh. */
function partGltf(): Pick<GLTF, 'scene' | 'animations'> {
  const scene = new Group();
  const joints = new Object3D();
  joints.name = 'skeleton';
  scene.add(joints);
  const hip = new Bone();
  hip.name = 'Bip01';
  const spine = new Bone();
  spine.name = 'Bip01_Spine';
  spine.position.set(0, 1, 0);
  joints.add(hip);
  hip.add(spine);
  scene.updateMatrixWorld(true);
  const skinned = new SkinnedMesh(triangle(), material('textures/body.ktx2'));
  skinned.name = 'lod0';
  skinned.bind(new Skeleton([hip, spine], [new Matrix4(), new Matrix4().makeTranslation(0, -1, 0)]), new Matrix4().makeTranslation(0, 0, 2));
  scene.add(skinned);
  const plain = new Mesh(triangle(), [material('textures/a.ktx2'), material('textures/b.ktx2')]);
  plain.name = 'lod0_1';
  scene.add(plain);
  const clip = new AnimationClip('idle', 1, [new VectorKeyframeTrack('Bip01.position', [0, 1], [0, 0, 0, 0, 1, 0])]);
  return { scene, animations: [clip] };
}

/** A skeleton glb: joints only, no geometry. */
function skeletonGltf(): Pick<GLTF, 'scene' | 'animations'> {
  const scene = new Group();
  const joints = new Object3D();
  joints.name = 'skeleton';
  scene.add(joints);
  joints.add(new Bone());
  return { scene, animations: [] };
}

function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
  return meshes;
}

function geometriesOf(root: Object3D): BufferGeometry[] {
  return meshesOf(root).map((m) => m.geometry);
}

/** A cache over fake glbs: `kinds[key]` builds key's glb ('part' by default); `failing` keys reject once each. */
function cacheOver(idleBytes: number, idleEntries: number, kinds: Record<string, () => Pick<GLTF, 'scene' | 'animations'>> = {}, failing: string[] = []) {
  const failed = new Set<string>();
  const loaded: Record<string, Pick<GLTF, 'scene' | 'animations'>> = {};
  const load = vi.fn(async (key: string) => {
    if (failing.includes(key) && !failed.has(key)) {
      failed.add(key);
      throw new Error(`could not load ${key}`);
    }
    const gltf = (kinds[key] ?? partGltf)();
    loaded[key] = gltf;
    return gltf;
  });
  return { cache: new ModelCache(load, idleBytes, idleEntries), load, loaded };
}

describe('ModelCache (2026-12-02, asset-cache)', () => {
  it('parses a key once for two copies that share geometry and have their own nodes, bones and materials', async () => {
    const { cache, load } = cacheOver(1 << 20, 10);
    const [a, b] = await Promise.all([cache.acquire('part.glb'), cache.acquire('part.glb')]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a.scene).not.toBe(b.scene);
    const [ma, mb] = [meshesOf(a.scene), meshesOf(b.scene)];
    expect(ma).toHaveLength(2);
    ma.forEach((mesh, i) => {
      expect(mesh).not.toBe(mb[i]);
      expect(mesh.geometry).toBe(mb[i]!.geometry);
      expect(isSharedGeometry(mesh.geometry)).toBe(true);
      const own = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const other = Array.isArray(mb[i]!.material) ? mb[i]!.material : [mb[i]!.material];
      own.forEach((m, k) => expect(m).not.toBe(other[k]));
    });
    expect(a.scene.getObjectByName('Bip01')).not.toBe(b.scene.getObjectByName('Bip01'));
    expect(a.animations).toEqual(b.animations);
    expect(cache.heldCount()).toBe(1);
  });

  it("a change to one copy's material (opacity, onBeforeCompile, userData.texture) does not reach the other", async () => {
    const { cache } = cacheOver(1 << 20, 10);
    const a = await cache.acquire('part.glb');
    const b = await cache.acquire('part.glb');
    const ma = meshesOf(a.scene)[0]!.material as MeshStandardMaterial;
    const mb = meshesOf(b.scene)[0]!.material as MeshStandardMaterial;
    ma.opacity = 0.25;
    ma.transparent = true;
    ma.onBeforeCompile = () => {};
    ma.userData.texture = 'textures/other.ktx2';
    expect(mb.opacity).toBe(1);
    expect(mb.transparent).toBe(false);
    expect(mb.onBeforeCompile).not.toBe(ma.onBeforeCompile);
    expect(mb.userData.texture).toBe('textures/body.ktx2');
    // and a copy made after the change starts from the template, not from copy a
    a.release();
    b.release();
    const c = await cache.acquire('part.glb');
    expect((meshesOf(c.scene)[0]!.material as MeshStandardMaterial).userData.texture).toBe('textures/body.ktx2');
  });

  it("binds a copy's skinned mesh to the copy's own bones", async () => {
    const { cache } = cacheOver(1 << 20, 10);
    const a = await cache.acquire('part.glb');
    const b = await cache.acquire('part.glb');
    const sa = meshesOf(a.scene)[0] as SkinnedMesh;
    const sb = meshesOf(b.scene)[0] as SkinnedMesh;
    expect(sa.skeleton).not.toBe(sb.skeleton);
    expect(sa.skeleton.bones[1]).toBe(a.scene.getObjectByName('Bip01_Spine'));
    expect(sb.skeleton.bones[1]).toBe(b.scene.getObjectByName('Bip01_Spine'));
    expect(sa.skeleton.boneInverses[1]).not.toBe(sb.skeleton.boneInverses[1]);
    expect(sa.skeleton.boneInverses[1]!.elements).toEqual(new Matrix4().makeTranslation(0, -1, 0).elements);
    expect(sa.bindMatrix.elements).toEqual(new Matrix4().makeTranslation(0, 0, 2).elements);

    a.scene.getObjectByName('Bip01_Spine')!.position.set(5, 5, 5);
    a.scene.updateMatrixWorld(true);
    b.scene.updateMatrixWorld(true);
    expect(sb.skeleton.bones[1]!.matrixWorld.elements[12]).toBe(0);
  });

  it('keeps a released template idle and disposes its geometry only when evicted (bytes cap, LRU)', async () => {
    const part = 2 * TRIANGLE_BYTES;
    const { cache, load } = cacheOver(2 * part, 10);
    const a = await cache.acquire('a.glb');
    const geometry = meshesOf(a.scene)[0]!.geometry;
    const disposed = vi.spyOn(geometry, 'dispose');
    a.release();
    expect(cache.idleCount()).toBe(1);
    expect(disposed).not.toHaveBeenCalled();

    const again = await cache.acquire('a.glb');
    expect(load).toHaveBeenCalledTimes(1);
    expect(meshesOf(again.scene)[0]!.geometry).toBe(geometry);
    again.release();

    (await cache.acquire('b.glb')).release();
    expect(disposed).not.toHaveBeenCalled();
    (await cache.acquire('c.glb')).release(); // three parts over a two-part cap: a, the oldest, goes
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(cache.idleCount()).toBe(2);
  });

  it('keeps at most the entry cap idle, oldest out first', async () => {
    const { cache, load } = cacheOver(1 << 20, 2);
    const a = await cache.acquire('a.glb');
    const disposedA = geometriesOf(a.scene).map((g) => vi.spyOn(g, 'dispose'));
    a.release();
    (await cache.acquire('b.glb')).release();
    for (const spy of disposedA) expect(spy).not.toHaveBeenCalled();
    (await cache.acquire('c.glb')).release();
    expect(cache.idleCount()).toBe(2);
    for (const spy of disposedA) expect(spy).toHaveBeenCalledTimes(1);
    (await cache.acquire('a.glb')).release();
    expect(load.mock.calls.map(([key]) => key)).toEqual(['a.glb', 'b.glb', 'c.glb', 'a.glb']);
  });

  it('gives the key back when a copy is released before the caller used it, and counts a second release once', async () => {
    const { cache } = cacheOver(0, 0);
    const a = await cache.acquire('part.glb');
    const b = await cache.acquire('part.glb');
    const geometry = meshesOf(a.scene)[0]!.geometry;
    const disposed = vi.spyOn(geometry, 'dispose');
    a.release();
    a.release();
    expect(cache.heldCount()).toBe(1);
    expect(disposed).not.toHaveBeenCalled();
    b.release();
    expect(cache.heldCount()).toBe(0);
    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it('a template with no geometry (a skeleton glb) is still evicted by the entry cap', async () => {
    const { cache, load } = cacheOver(1 << 20, 1, { 's1.glb': skeletonGltf, 's2.glb': skeletonGltf });
    (await cache.acquire('s1.glb')).release();
    (await cache.acquire('s2.glb')).release();
    expect(cache.idleCount()).toBe(1);
    (await cache.acquire('s1.glb')).release();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('loads again after eviction and after a failure', async () => {
    const { cache, load } = cacheOver(1 << 20, 1, {}, ['bad.glb']);
    await expect(cache.acquire('bad.glb')).rejects.toThrow('could not load bad.glb');
    expect(cache.heldCount()).toBe(0);
    expect(cache.idleCount()).toBe(0);
    const good = await cache.acquire('bad.glb');
    expect(meshesOf(good.scene)).toHaveLength(2);
    good.release();
    (await cache.acquire('other.glb')).release(); // evicts bad.glb (entry cap 1)
    (await cache.acquire('bad.glb')).release();
    expect(load.mock.calls.map(([key]) => key)).toEqual(['bad.glb', 'bad.glb', 'other.glb', 'bad.glb']);
  });

  it('cloneModel shares geometry and copies nodes, skeletons and materials', () => {
    const { scene } = partGltf();
    const copy = cloneModel(scene);
    const [src, dst] = [meshesOf(scene)[0] as SkinnedMesh, meshesOf(copy)[0] as SkinnedMesh];
    expect(dst.geometry).toBe(src.geometry);
    expect(dst.material).not.toBe(src.material);
    expect(dst.skeleton.bones[0]).toBe(copy.getObjectByName('Bip01'));
    expect(src.skeleton.bones[0]).toBe(scene.getObjectByName('Bip01'));
  });

  it('loadModelCopy loads unshared without a ModelCache, and through it with one', async () => {
    const bytes = vi.fn(async () => new Uint8Array(4));
    const gltf = { parseAsync: vi.fn(async () => ({ ...partGltf() }) as unknown as GLTF) };
    const unshared = await loadModelCopy({ store: { bytes } as never, loaders: { gltf } as never }, 'part.glb');
    expect(isSharedGeometry(meshesOf(unshared.scene)[0]!.geometry)).toBe(false);
    unshared.release();

    const { cache } = cacheOver(1 << 20, 10);
    const shared = await loadModelCopy({ store: { bytes } as never, loaders: { gltf } as never, models: cache }, 'part.glb');
    expect(isSharedGeometry(meshesOf(shared.scene)[0]!.geometry)).toBe(true);
    expect(cache.heldCount()).toBe(1);
    shared.release();
    expect(cache.heldCount()).toBe(0);
  });
});

describe('MotionCache (2026-12-02, asset-cache)', () => {
  const clipOf = (name: string) => new AnimationClip(name, 1, []);

  it('loads a motion once for two asks and gives its first clip', async () => {
    const load = vi.fn(async (key: string) => ({ animations: [clipOf(key), clipOf('second')] }));
    const motions = new MotionCache(load, 10);
    const [a, b] = await Promise.all([motions.first('walk.glb'), motions.first('walk.glb')]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a!.name).toBe('walk.glb');
  });

  it('drops the least recently used past its limit', async () => {
    const load = vi.fn(async (key: string) => ({ animations: [clipOf(key)] }));
    const motions = new MotionCache(load, 2);
    await motions.first('a');
    await motions.first('b');
    await motions.first('a'); // a is the most recent now
    await motions.first('c'); // b goes
    await motions.first('a');
    expect(load.mock.calls.map(([key]) => key)).toEqual(['a', 'b', 'c']);
    await motions.first('b');
    expect(load.mock.calls.map(([key]) => key)).toEqual(['a', 'b', 'c', 'b']);
  });

  it('gives null for a glb without animations', async () => {
    const motions = new MotionCache(async () => ({ animations: [] }), 10);
    expect(await motions.first('empty.glb')).toBeNull();
  });

  it('forgets a failed load and tries again', async () => {
    let fail = true;
    const load = vi.fn(async (key: string) => {
      if (fail) {
        fail = false;
        throw new Error('HTTP 503');
      }
      return { animations: [clipOf(key)] };
    });
    const motions = new MotionCache(load, 10);
    await expect(motions.first('run.glb')).rejects.toThrow('HTTP 503');
    expect((await motions.first('run.glb'))!.name).toBe('run.glb');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps nothing with no limit', async () => {
    const load = vi.fn(async (key: string) => ({ animations: [clipOf(key)] }));
    const motions = new MotionCache(load);
    await motions.first('a');
    await motions.first('a');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
