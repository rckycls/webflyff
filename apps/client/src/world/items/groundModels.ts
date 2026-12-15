import type { GroundItem, Vec3 } from '@flyffweb/protocol';
import { toWebPosition } from '@flyffweb/formats';
import { applyTextures, isSharedGeometry, loadModelCopy, loopMotion, modelBoxOf } from '@flyffweb/scene';
import type { Ground, SceneServices } from '@flyffweb/scene';
import { AnimationMixer, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Camera, Material, Object3D } from 'three';
import type { GameData } from '../gameData';
import { slideVectorUnder, touchedBy } from '../sim/object3d';
import { COMMON_DROP, COMMON_DROP_GLSL, DROP_RANGE, isCommonDrop, isPlainWeapon } from './commonDrops';
import type { ChestPops } from './chestPops';

export interface DropModel {
  root: Object3D; height: number;
  /** 2026-12-14 (chest-open): its animation's length in seconds, to play once; 0 or none without one. */
  duration?: number;
  animate?(seconds: number): void; release(): void;
}
/** `faded`: custom (owner 2026-12-11, commonDrops.ts): a common drop's model, drawn greyer and darker, never reflecting. */
export type DropLoader = (key: string, reflect?: boolean, faded?: boolean) => Promise<DropModel>;

/**
 * 2026-12-02 (asset-cache): a drop's model is a copy from the page's ModelCache when it has one (`loadModelCopy`): its
 * release leaves the shared geometry alone and gives the copy back.
 */
export function loadDropModel(services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models'>): DropLoader {
  return async (key, reflect = false, faded = false) => {
    const gltf = await loadModelCopy(services, key);
    const root = gltf.scene;
    const mixer = new AnimationMixer(root);
    let keys: string[] = [];
    const release = (): void => {
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      for (const key of keys) services.textures.release(key);
      keys = [];
      root.traverse(obj => {
        if (!(obj instanceof Mesh)) return;
        if (!isSharedGeometry(obj.geometry)) obj.geometry.dispose();
        for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) mat.dispose();
      });
      gltf.release();
    };
    try {
      const lod = root.getObjectByName('lod0');
      if (!lod) throw new Error(`${key}: no lod0`);
      // Keep rig nodes and keyed object parents; only the other LOD groups are hidden.
      for (const child of root.children) if (/^lod\d+$/.test(child.name)) child.visible = child === lod;
      keys = await applyTextures(lod, services.textures);
      // custom (owner 2026-12-11): a common drop is part grey and darker, a colour change in its own (copied) materials
      if (faded) lod.traverse(obj => {
        if (!(obj instanceof Mesh)) return;
        for (const mat of (Array.isArray(obj.material) ? obj.material : [obj.material]) as Material[]) {
          mat.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
              COMMON_DROP_GLSL + '#include <opaque_fragment>');
          };
          mat.customProgramCacheKey = () => 'drop-faded'; mat.needsUpdate = true;
        }
      });
      if (reflect && !faded) {
        const key = 'textures/etc_reflect.tga.ktx2';
        const texture = await services.textures.acquire(key); keys.push(key);
        lod.traverse(obj => {
          if (!(obj instanceof Mesh)) return;
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
            if (!(mat instanceof MeshStandardMaterial)) continue;
            // Object3D.cpp: g_mReflect and D3DTOP_ADDSIGNED2X, using camera-space normals.
            mat.onBeforeCompile = shader => {
              shader.uniforms.dropReflect = { value: texture };
              shader.fragmentShader = 'uniform sampler2D dropReflect;\n' + shader.fragmentShader;
              shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
                'vec2 reflectUv = vec2(normal.x * 0.5 + 0.5, -normal.y * 0.5 + 0.5);\n' +
                'outgoingLight = clamp((texture2D(dropReflect, reflectUv).rgb + outgoingLight - 0.5) * 2.0, 0.0, 1.0);\n' +
                '#include <opaque_fragment>');
            };
            mat.customProgramCacheKey = () => 'drop-reflect'; mat.needsUpdate = true;
          }
        });
      }
      for (const clip of gltf.animations) mixer.clipAction(loopMotion(clip).clip).play();
      const box = modelBoxOf(root, key);
      return { root, height: box ? Math.abs(box.max[1] - box.min[1]) : 0,
        duration: Math.max(0, ...gltf.animations.map(clip => clip.duration)), animate: seconds => mixer.setTime(seconds), release };
    } catch (error) { release(); throw error; }
  };
}

/** WorldIntersect.cpp:GetItemHeight: highest object hit in a three-unit down segment, else terrain. */
export function itemHeight(pos: Vec3, ground: Ground): number | null {
  const from: Vec3 = [pos[0], pos[1] + 1.5, pos[2]], end: Vec3 = [pos[0], pos[1] - 1.5, pos[2]];
  let highest: number | null = null;
  for (const obj of ground.objectsNear(pos[0], pos[2], 0)) {
    const inv = touchedBy(obj, from, end);
    if (inv === null) continue;
    const y = slideVectorUnder([0, 0, 0], obj, inv, from, end);
    if (y !== null && (highest === null || y > highest)) highest = y;
  }
  return highest ?? ground.terrainHeight(pos[0], pos[2]);
}

/**
 * `common`: custom (owner 2026-12-11, commonDrops.ts): a common kind. `requested`: its model was asked for (a common drop's
 * only once it is near the own character).
 */
interface View {
  drop: GroundItem; root: Group; born: number; model?: DropModel; y: number; floor: number | null; velocity: number; age: number;
  common: boolean; requested: boolean;
  /** custom (owner 2026-12-16): it is still in an opened chest, waiting to be let go (chestPops.ts); its pick-up button waits too. */
  waiting?: boolean;
}

/**
 * 2026-12-01 (owner: "make item drops glitter smaller and maybe fade it a little", CUSTOM): the XI_GEN_ITEM_SHINE01
 * sparkle over a dropped item (`CItem::Render`), drawn at this scale (its index scale is 1) and alpha. A phone draws the
 * item at half size (`update`), so its sparkle is smaller again.
 */
export const DROP_SHINE = { scale: 0.6, mobileScale: 0.45, fade: 0.7 } as const;
/** The sparkle request for a dropped item at `pos` (D3D). */
export const dropShine = (pos: Vec3, mobile: boolean): { xi: number; pos: Vec3; scale: number; fade: number } =>
  ({ xi: 64, pos, scale: mobile ? DROP_SHINE.mobileScale : DROP_SHINE.scale, fade: DROP_SHINE.fade });

/** CItem's visual state stays separate from authoritative packet positions and pickup logic. */
export class GroundModels {
  readonly views = new Map<number, View>();
  private dead = false;
  private failed = new Set<string>();
  /** The model loads not ended yet (`settled`). */
  private readonly pending = new Set<Promise<void>>();
  /** Scratch: the own character (or the camera) and a drop, in web space. */
  private readonly center = new Vector3();
  private readonly spot = new Vector3();
  /** custom (owner 2026-12-16): the items of an opened iced chest fly out of it first (chestPops.ts); set by the world screen. */
  pops: ChestPops | undefined;
  constructor(private scene: Object3D, private data: GameData, private load: DropLoader,
    private ground: () => Ground | undefined, private report: (message: string) => void = () => {},
    private shine: (pos: Vec3, mobile: boolean) => void = () => {}, private random: () => number = Math.random) {}

  /**
   * `center`: the own character in web space (custom 2026-12-11: how near a common drop must be to be drawn and fetched);
   * the camera when not given.
   */
  update(items: ReadonlyMap<number, GroundItem>, camera: Camera, tick: number, mobile: boolean, center?: Vec3): void {
    for (const [id, view] of this.views) if (items.get(id) !== view.drop) {
      view.root.removeFromParent(); view.model?.release(); this.views.delete(id); this.pops?.drop(id);
    }
    if (center) this.center.set(...center); else this.center.copy(camera.position);
    for (const [id, drop] of items) {
      let view = this.views.get(id);
      if (!view) {
        const common = isCommonDrop(this.data.itemProps.get(drop.item.itemId));
        view = { drop, root: new Group(), born: tick, y: drop.pos[1], floor: null, velocity: .15, age: 0, common, requested: false };
        this.views.set(id, view); this.scene.add(view.root);
        this.pops?.see(id, drop.pos, tick / 60); // custom (owner 2026-12-16): out of a chest it flies
      }
      // custom (owner 2026-12-11, commonDrops.ts): a common drop is drawn, and its model fetched, only near the own character
      const close = !view.common || this.spot.set(...toWebPosition(drop.pos)).distanceTo(this.center) < COMMON_DROP.range;
      if (!view.requested && close) this.request(id, view);
      const age = Math.max(0, tick - view.born);
      view.model?.animate?.(age / 60);
      // The initial throw settles in fewer than 100 ticks. Advance late assets to their current visual age.
      if (view.model) for (; view.age < age; view.age++) {
        if (view.floor === null || view.floor === 0) break;
        if (view.y > view.floor) { view.velocity = Math.fround(view.velocity - .0075); view.y = Math.fround(view.y + view.velocity); }
        else { view.y = view.floor; view.velocity = 0; break; }
      }
      // custom (owner 2026-12-16): an item out of an opened chest is drawn on its arc first; where it lands is its real place
      const pop = this.pops?.state(id, tick / 60, view.floor !== null && view.floor !== 0 ? view.floor : drop.pos[1]) ?? null;
      view.waiting = pop !== null && !pop.visible;
      if (pop === null) view.root.position.set(...toWebPosition([drop.pos[0], view.y, drop.pos[2]]));
      else view.root.position.set(...toWebPosition(pop.pos));
      // Reflecting D3D z reverses its negative-Y rotation into a positive web rotation.
      view.root.rotation.y = (drop.angle + age * .5) * Math.PI / 180 + (pop?.spin ?? 0);
      if (pop?.landed === true && close) this.shine(pop.pos, mobile); // the small sparkle where it comes down
      // custom (owner 2026-12-11): a common drop smaller, and without the sparkle
      view.root.scale.setScalar(drop.scale * (mobile ? .5 : 1) * (view.common ? COMMON_DROP.scale : 1));
      view.root.visible = close && view.waiting !== true && view.root.position.distanceTo(camera.position) < DROP_RANGE;
      if (view.model && view.root.visible && !view.common && this.random() < 1 / 50) this.shine([drop.pos[0], view.y, drop.pos[2]], mobile);
    }
  }
  /** Fetches the drop's model: a common plain weapon's is the suit box (custom 2026-12-11), faded and never reflecting. */
  private request(id: number, view: View): void {
    view.requested = true;
    const drop = view.drop, prop = this.data.itemProps.get(drop.index), item = this.data.itemProps.get(drop.item.itemId);
    const key = view.common && isPlainWeapon(item) ? COMMON_DROP.weaponModel
      : prop?.dropModel === undefined ? prop?.model ?? 'models/item_genmatsuitbox.glb' : prop.dropModel;
    if (!key || this.failed.has(key)) return;
    this.track(this.load(key, !view.common && (item?.reflect ?? 0) > 0, view.common).then(model => {
      if (this.dead || this.views.get(id) !== view) { model.release(); return; }
      view.model = model; view.root.add(model.root);
      const ground = this.ground();
      const h = ground ? itemHeight(drop.pos, ground) : null;
      const floor = h === null ? null : h + model.height / 2 + .12;
      if (floor !== null && Math.abs(floor - drop.pos[1]) < 1) {
        view.floor = floor; view.y = drop.pos[1] + 1.5;
      }
    }).catch(error => { if (!this.dead && !this.failed.has(key)) { this.failed.add(key); this.report(`ground item ${key}: ${String(error)}`); } }));
  }
  /** Resolves once the models asked for so far have loaded or failed (and those asked for meanwhile). Never rejects. */
  async settled(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }
  dispose(): void {
    this.dead = true;
    for (const view of this.views.values()) { view.root.removeFromParent(); view.model?.release(); }
    this.views.clear();
  }
  /** Keeps `work` (which never rejects) among the loads `settled` waits for until it ends. */
  private track(work: Promise<void>): void {
    this.pending.add(work);
    void work.finally(() => this.pending.delete(work));
  }
}
