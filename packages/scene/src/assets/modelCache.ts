// 2026-12-02 (asset-cache): the mover models of the page (skeletons, body parts, held items, rides, mounts, drops),
// parsed once per glb and shared. Each mover gets a copy (`cloneModel`): its own nodes, bones, skeletons and materials,
// so that what a view does to its model (re-binding the parts to one skeleton, textures, fading, tinting) stays its own,
// over the template's geometry, which every copy shares and the GPU holds once. A copy's geometry is marked
// (`isSharedGeometry`): whoever lets the copy go disposes its materials and skeletons as before, never that geometry,
// and gives the copy back (`release`). A template nobody holds is kept idle, up to the page's caps (bytes of geometry
// and a count, CacheBudgets.moverModelBytes and .moverModels), the least recently used let go of first with its
// geometry. A cap of 0 entries keeps nothing (each template let go of with its last copy). A failed load is never kept.

import type { AnimationClip, Bone, BufferGeometry, Material, Mesh, Object3D } from 'three';
import { Skeleton } from 'three';
import type { SkinnedMesh } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneServices } from '../boot';
import { geometryBytes } from '../overlay/gpuMemory';
import { loadGltf } from './loaders';

/** A mover's copy of a model glb. */
export interface ModelCopy {
  scene: GLTF['scene'];
  /** The template's clips, shared (a clip is not changed by playing it). */
  animations: AnimationClip[];
  /** Gives the model back (once: a second call does nothing). The copy's materials and skeletons are the caller's. */
  release(): void;
}

type Template = Pick<GLTF, 'scene' | 'animations'>;

interface ModelEntry {
  /** Copies given out and not released. */
  refs: number;
  /** Rejects when the load failed (the entry is forgotten then). */
  template: Promise<Template>;
  loaded: Template | null;
  /** The template's geometry, in bytes. */
  bytes: number;
}

/** Whether `geometry` belongs to a shared template (ModelCache), which a copy's owner must not dispose. */
export function isSharedGeometry(geometry: BufferGeometry): boolean {
  return geometry.userData.sharedModel === true;
}

function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((object) => {
    if ((object as Mesh).isMesh) meshes.push(object as Mesh);
  });
  return meshes;
}

/**
 * A copy of `source`: its nodes cloned, every mesh's material(s) cloned, its geometry shared, and every skinned mesh
 * bound to a skeleton of its own, over the copy's bones (a bone outside `source` stays the source's), with the source's
 * inverse bind matrices (cloned) and bind matrix.
 */
export function cloneModel<T extends Object3D>(source: T): T {
  const copy = source.clone();
  const originals: Object3D[] = [];
  source.traverse((object) => originals.push(object));
  const copies: Object3D[] = [];
  copy.traverse((object) => copies.push(object));
  const copyOf = new Map<Object3D, Object3D>();
  originals.forEach((object, i) => copyOf.set(object, copies[i]!));
  for (const mesh of meshesOf(copy)) {
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    const skinned = mesh as SkinnedMesh;
    if (skinned.isSkinnedMesh !== true) continue;
    // Object3D.clone left it on the source's skeleton
    const shared = skinned.skeleton;
    const bones = shared.bones.map((bone) => (copyOf.get(bone) ?? bone) as Bone);
    skinned.bind(new Skeleton(bones, shared.boneInverses.map((m) => m.clone())), skinned.bindMatrix);
  }
  return copy;
}

export class ModelCache {
  private readonly entries = new Map<string, ModelEntry>();
  /** The loaded templates nobody holds, oldest use first. */
  private readonly idle = new Map<string, ModelEntry>();
  private idleTotal = 0;

  constructor(
    private readonly load: (key: string) => Promise<Template>,
    private readonly idleBytes = 0,
    private readonly idleEntries = 0,
  ) {}

  /** A copy of model `key`, parsed once for all; rejects when the load fails. Give it back with its `release`. */
  async acquire(key: string): Promise<ModelCopy> {
    const entry = this.hold(key);
    let template: Template;
    try {
      template = await entry.template;
    } catch (error) {
      this.giveBack(key, entry);
      throw error;
    }
    let released = false;
    return {
      scene: cloneModel(template.scene),
      animations: template.animations,
      release: () => {
        if (released) return;
        released = true;
        this.giveBack(key, entry);
      },
    };
  }

  /** Models with a copy given out. */
  heldCount(): number {
    let count = 0;
    for (const entry of this.entries.values()) if (entry.refs > 0) count++;
    return count;
  }

  /** Templates kept idle, no copy given out. */
  idleCount(): number {
    return this.idle.size;
  }

  private hold(key: string): ModelEntry {
    let entry = this.entries.get(key);
    if (entry === undefined) {
      const created: ModelEntry = { refs: 0, template: Promise.resolve(null as never), loaded: null, bytes: 0 };
      created.template = this.load(key).then(
        (template) => {
          const geometries = new Set(meshesOf(template.scene).map((mesh) => mesh.geometry));
          for (const geometry of geometries) {
            geometry.userData.sharedModel = true;
            created.bytes += geometryBytes(geometry);
          }
          created.loaded = template;
          return template;
        },
        (error: unknown) => {
          // never kept: the next acquire loads it again
          if (this.entries.get(key) === created) this.entries.delete(key);
          throw error;
        },
      );
      entry = created;
      this.entries.set(key, entry);
    } else if (this.idle.delete(key)) {
      this.idleTotal -= entry.bytes;
    }
    entry.refs++;
    return entry;
  }

  private giveBack(key: string, entry: ModelEntry): void {
    if (entry.refs === 0 || --entry.refs > 0 || entry.loaded === null) return;
    if (this.entries.get(key) !== entry) return;
    if (this.idleEntries === 0 || entry.bytes > this.idleBytes) {
      this.entries.delete(key);
      disposeTemplate(entry.loaded);
      return;
    }
    this.idle.set(key, entry);
    this.idleTotal += entry.bytes;
    for (const [oldKey, old] of this.idle) {
      if (this.idleTotal <= this.idleBytes && this.idle.size <= this.idleEntries) break;
      this.idle.delete(oldKey);
      this.entries.delete(oldKey);
      this.idleTotal -= old.bytes;
      disposeTemplate(old.loaded!);
    }
  }
}

/** Lets a template go: its geometry, its (texture-less) materials and its skeletons. */
function disposeTemplate(template: Template): void {
  const materials = new Set<Material>();
  for (const mesh of meshesOf(template.scene)) {
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    if ((mesh as SkinnedMesh).isSkinnedMesh === true) (mesh as SkinnedMesh).skeleton.dispose();
  }
  for (const material of materials) material.dispose();
}

/**
 * A copy of model `key` from the page's ModelCache (`services.models`); without one, a glb parsed for the caller alone,
 * whose geometry is the caller's to dispose as before (its `release` does nothing).
 */
export async function loadModelCopy(
  services: Pick<SceneServices, 'store' | 'loaders' | 'models'>,
  key: string,
): Promise<ModelCopy> {
  if (services.models !== undefined) return services.models.acquire(key);
  const gltf = await loadGltf(services.store, services.loaders.gltf, key);
  return { scene: gltf.scene, animations: gltf.animations, release: () => {} };
}
