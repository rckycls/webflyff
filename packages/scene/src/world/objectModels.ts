// 2026-12-02 (asset-cache): the world objects' models (trees, buildings, rocks), moved out of ObjectPool so that they
// belong to the page (SceneServices.objectModels) and not to one stage: each model glb is loaded once and shared by every
// tile that places it, in this world and the next. A model is held while a tile placing it is loaded (ref-counted by
// tile); with `idleBytes` (CacheBudgets.objectModelBytes) one nobody holds is kept idle, its geometry still on the GPU,
// up to that many bytes, the least recently used let go of first (with its geometry, materials and textures). What an
// idle model counts is its geometry and its textures (`keptBytes`: it holds them from the texture cache, so they are
// outside that cache's own idle cap). Without
// it (0), a model is let go of with its last tile, as before. A model that failed to load is never kept.
//
// Materials: the client draws models with fixed-function lighting and no specular (CWorld::SetLight, lighting.ts),
// so the glb's standard materials become Lambert ones; light objects (`extras.light`) are drawn additively and unlit,
// as CObject3D::RenderNormal does (modelGlb.ts materialState).

import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import type { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetStore } from '../assets/AssetStore';
import type { TextureCache } from '../assets/loaders';
import { applyTextures, loadGltf } from '../assets/loaders';
import type { Overlay } from '../overlay/Overlay';
import { geometryBytes, textureGpuBytes } from '../overlay/gpuMemory';

/** One mesh of a model, where it sits in the model at rest. */
export interface ObjectPart {
  geometry: BufferGeometry;
  material: Material | Material[];
  matrix: Matrix4;
}

/** A loaded model: its meshes by LOD level, and what it holds. */
export interface ObjectTemplate {
  /** `levels[k]` are the meshes of lod<k>; a level the model lacks is empty. */
  levels: ObjectPart[][];
  geometries: Set<BufferGeometry>;
  materials: Set<Material>;
  /** Texture keys acquired from the cache, one per material. */
  textures: string[];
  bytes: number;
}

interface ModelEntry {
  /** Tiles holding the model. */
  refs: number;
  /** Null when the model failed to load (reported). Never rejects. */
  template: Promise<ObjectTemplate | null>;
  /** The template once it has arrived. */
  loaded: ObjectTemplate | null;
  /** The load is over (loaded, or failed when `loaded` is null). */
  settled: boolean;
  /** 2026-12-02 (review): the bytes it counts while idle (`keptBytes`, when it was parked). */
  kept: number;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The LOD level of a mesh: the k of the nearest `lod<k>...` name at or above it, 0 when there is none. */
function levelOf(object: Object3D): number {
  for (let o: Object3D | null = object; o !== null; o = o.parent) {
    const match = /^lod(\d+)/.exec(o.name);
    if (match !== null) return Number(match[1]);
  }
  return 0;
}

/** The material a model mesh is drawn with in the world (see the top of the file). `source` is disposed. */
function worldMaterial(source: Material): Material {
  const shared = {
    name: source.name,
    transparent: source.transparent,
    opacity: source.opacity,
    alphaTest: source.alphaTest,
    side: source.side,
    // one draw, as D3D's with culling off (loadGltf): three.js draws a see-through two-sided material twice, and the
    // light objects of Flaris' houses alone re-checked their programs about 10 times a frame (Piece 6 M5, part B)
    forceSinglePass: true,
  };
  const material =
    source.userData.light === true
      ? new MeshBasicMaterial({ ...shared, side: DoubleSide, transparent: true, blending: AdditiveBlending, depthWrite: false })
      : new MeshLambertMaterial({ ...shared, depthWrite: source.depthWrite });
  material.userData = { ...source.userData };
  source.dispose();
  return material;
}

/**
 * 2026-12-02 (review): what keeping `template` idle holds on the GPU: its geometry and its materials' textures, which it
 * holds from the texture cache while it is kept (a texture another model holds too is counted for each).
 */
function keptBytes(template: ObjectTemplate): number {
  const textures = new Set<Texture>();
  for (const material of template.materials) {
    const { map } = material as Material & { map?: Texture | null };
    if (map) textures.add(map);
  }
  let bytes = template.bytes;
  for (const texture of textures) bytes += textureGpuBytes(texture);
  return bytes;
}

export class ObjectModels {
  private readonly entries = new Map<string, ModelEntry>();
  /** The loaded models nobody holds, oldest use first. */
  private readonly idle = new Map<string, ModelEntry>();
  private idleTotal = 0;
  /** Models whose template has arrived and someone holds. */
  private held = 0;

  constructor(
    private readonly store: Pick<AssetStore, 'bytes'>,
    private readonly loaders: { gltf: Pick<GLTFLoader, 'parseAsync'> },
    private readonly cache: Pick<TextureCache, 'acquire' | 'release'>,
    private readonly overlay: Pick<Overlay, 'error' | 'addGpuBytes'>,
    private readonly idleBytes = 0,
    // custom (owner 2026-12-14): a winter stage's own models, with their snowy textures (`winter.ts`)
    private readonly retexture?: (key: string) => string,
  ) {}

  /**
   * Holds the model `key` for one tile: its template once it is in (with its textures), or null when it failed to load
   * (reported once a load). Give it back with `release`.
   */
  acquire(key: string): Promise<ObjectTemplate | null> {
    let entry = this.entries.get(key);
    if (entry === undefined) {
      const created: ModelEntry = { refs: 0, template: Promise.resolve(null), loaded: null, settled: false, kept: 0 };
      created.template = this.load(key).then((template) => {
        const kept = this.entries.get(key) === created;
        created.settled = true;
        if (template === null) {
          // never kept: the next acquire loads it again
          if (kept && created.refs === 0) this.entries.delete(key);
          return null;
        }
        // let go of a model nobody held any more by the time it arrived (with no idle cap)
        if (!kept) {
          this.disposeTemplate(template);
          return null;
        }
        created.loaded = template;
        if (created.refs > 0) this.held++;
        else this.park(key, created);
        return template;
      });
      entry = created;
      this.entries.set(key, entry);
    } else if (this.idle.delete(key)) {
      this.idleTotal -= entry.kept;
    }
    if (entry.refs++ === 0 && entry.loaded !== null) this.held++;
    return entry.template;
  }

  /** Gives back one tile's hold on `key`. A key not held is ignored. */
  release(key: string): void {
    const entry = this.entries.get(key);
    if (entry === undefined || entry.refs === 0 || --entry.refs > 0) return;
    if (entry.loaded !== null) {
      this.held--;
      if (this.idleBytes > 0) this.park(key, entry);
      else {
        this.entries.delete(key);
        this.disposeTemplate(entry.loaded);
      }
      return;
    }
    // still loading with an idle cap: kept idle once it arrives (acquire's callback), unless it fails
    if (!entry.settled && this.idleBytes > 0) return;
    // failed (never kept), or still loading with no cap: let go of on arrival (acquire's callback)
    this.entries.delete(key);
  }

  /** Models loaded and held by a tile. */
  heldCount(): number {
    return this.held;
  }

  /** Models kept idle, no tile placing them. */
  idleCount(): number {
    return this.idle.size;
  }

  /**
   * 2026-12-07 (render-fixes): lets go of every idle model (with its geometry, materials and its hold on its textures).
   * After a lost WebGL context came back, so that only what is drawn is uploaded again; a model is loaded again when a
   * tile places it.
   */
  dropIdle(): void {
    for (const [key, entry] of this.idle) {
      this.idle.delete(key);
      this.entries.delete(key);
      this.idleTotal -= entry.kept;
      this.disposeTemplate(entry.loaded!);
    }
  }

  /**
   * `entry` (loaded, nobody holding it) becomes the most recently used idle model, and the oldest idle ones go while
   * they are over the cap; one bigger than the whole cap goes at once.
   */
  private park(key: string, entry: ModelEntry): void {
    const template = entry.loaded!;
    entry.kept = keptBytes(template);
    if (entry.kept > this.idleBytes) {
      this.entries.delete(key);
      this.disposeTemplate(template);
      return;
    }
    this.idle.set(key, entry);
    this.idleTotal += entry.kept;
    for (const [oldKey, old] of this.idle) {
      if (this.idleTotal <= this.idleBytes) break;
      this.idle.delete(oldKey);
      this.entries.delete(oldKey);
      this.idleTotal -= old.kept;
      this.disposeTemplate(old.loaded!);
    }
  }

  private async load(model: string): Promise<ObjectTemplate | null> {
    let gltf: Pick<GLTF, 'scene'>;
    try {
      gltf = await loadGltf(this.store, this.loaders.gltf, model);
    } catch (error) {
      this.overlay.error(`model ${model}: ${messageOf(error)}`);
      return null;
    }

    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const template: ObjectTemplate = { levels: [], geometries: new Set(), materials: new Set(), textures: [], bytes: 0 };
    const converted = new Map<Material, Material>();
    const convert = (material: Material): Material => {
      let world = converted.get(material);
      if (world === undefined) {
        world = worldMaterial(material);
        converted.set(material, world);
        template.materials.add(world);
      }
      return world;
    };
    const meshes: Mesh[] = [];
    root.traverse((object) => {
      if ((object as Mesh).isMesh) meshes.push(object as Mesh);
    });
    for (const mesh of meshes) {
      const geometry = mesh.geometry;
      // drawn in the bind pose, where skinning changes nothing: the weights are not needed on the GPU
      if (geometry.hasAttribute('skinIndex')) geometry.deleteAttribute('skinIndex');
      if (geometry.hasAttribute('skinWeight')) geometry.deleteAttribute('skinWeight');
      template.geometries.add(geometry);
      const material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
      const level = levelOf(mesh);
      (template.levels[level] ??= []).push({ geometry, material, matrix: mesh.matrixWorld.clone() });
    }
    for (let k = 0; k < template.levels.length; k++) template.levels[k] ??= [];

    // applyTextures resolves the materials' texture keys once each through the shared cache
    const holder = new Group();
    for (const parts of template.levels) for (const part of parts) holder.add(new Mesh(part.geometry, part.material));
    const retexture = this.retexture;
    if (retexture !== undefined) {
      for (const material of template.materials) {
        const named: unknown = material.userData.texture;
        if (typeof named === 'string') material.userData.texture = retexture(named);
      }
    }
    template.textures = await applyTextures(holder, this.cache);
    for (const geometry of template.geometries) template.bytes += geometryBytes(geometry);
    this.overlay.addGpuBytes(template.bytes);
    return template;
  }

  private disposeTemplate(template: ObjectTemplate): void {
    for (const geometry of template.geometries) geometry.dispose();
    // a material's map belongs to the texture cache: dispose() leaves it alone
    for (const material of template.materials) material.dispose();
    for (const key of template.textures) this.cache.release(key);
    this.overlay.addGpuBytes(-template.bytes);
  }
}
