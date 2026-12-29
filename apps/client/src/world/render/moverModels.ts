// The model of a mover's look, assembled from the page's asset store and texture cache as Neuz assembles it: the
// skeleton with every part re-bound to it, the hair drawn unlit in its colour, or for a model with no skeleton its
// `lod0` as it is; and the models of the items in its hands. `MoverViews` puts what this gives on screen.
// 2026-12-02 (asset-cache): every model glb comes from the page's ModelCache when it has one (`loadModelCopy`), parsed
// once and shared: each model here is a copy with its own nodes and materials over the shared geometry, which its
// release leaves alone (`isSharedGeometry`) and gives back with the copy; and the motions from its MotionCache
// (`firstMotion`).

import {
  applyTextures,
  assembleCharacter,
  d3dColor,
  isSharedGeometry,
  loadGltf,
  loadModelCopy,
  loopMotion,
  modelBoxOf,
  modelEventsOf,
  noonLight,
  partSlot,
  skeletonKey,
  unionModelBoxes,
} from '@flyffweb/scene';
import type { AssembledCharacter, HeldSlot, ModelCopy, SceneServices } from '@flyffweb/scene';
import { textureExKey } from '@flyffweb/formats';
import type { AnimationClip, Material, Object3D, Texture } from 'three';
import { AnimationMixer, Color, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, SkinnedMesh } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BoardMount } from '../mount/boardMounts';
import type { CreatureMount } from '../mount/creatureMounts';
import type { WolfMotion } from '../mount/groundMount';
import type { GameData } from '../gameData';
import { heldModels } from './looks';
import type { MoverLook } from './looks';
import { applyWingFit, flapGap, idleOf, playWing, wingFit } from './wingCapes';
import type { WingMotions } from './wingCapes';
import { WingGlow } from './wingGlow';

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * How bright the hair is lit: `fblack` of `CModelObject::Render` (`ModelObject.cpp:1158-1167`), the mean of the light's
 * diffuse colour times `g_fHairLight` (1.5, `ModelGlobal.cpp:41`) times 0.6, and at least 0.3 (`__BS_FIX_HAIR_AMBIENT`).
 * With no colour given the light is the world's at noon (`noonLight`): 0.99, what a model is made with. Custom (owner
 * 2026-12-30, day and night): `sunColor` is the stage's sun colour of the hour (`hourLight`), as Neuz reads its light.
 */
export function hairLight(sunColor?: readonly [number, number, number]): number {
  if (sunColor === undefined) {
    const diffuse = noonLight().sunColor;
    return Math.max(0.3, ((diffuse * 1.5 * 3) / 3) * 0.6);
  }
  return Math.max(0.3, (((sunColor[0] + sunColor[1] + sunColor[2]) * 1.5) / 3) * 0.6);
}

/** A hair material's colour: the hair colour (`d3dColor`) times the light, at most 1, as stored numbers. */
function setHairColor(color: Color, hair: readonly number[], light: number): void {
  color.setRGB(Math.min(hair[0]! * light, 1), Math.min(hair[1]! * light, 1), Math.min(hair[2]! * light, 1), SRGBColorSpace);
}

/**
 * Custom (owner 2026-12-30, day and night; final review): the hair is unlit, so the stage's light does not dim it at
 * night as it dims the body. This sets every hair material under `root` (those `tintHair` made, which keep their hair
 * colour in `userData.hairColor`) to `light` (`hairLight`). Nothing else is touched.
 */
export function shadeHair(root: Object3D, light: number): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      const hair = (material as Material).userData.hairColor as readonly number[] | undefined;
      if (Array.isArray(hair) && material instanceof MeshBasicMaterial) setHairColor(material.color, hair, light);
    }
  });
}

/**
 * Neuz draws the hair part unlit: diffuse 0 and ambient the hair colour times `hairLight`, at most 1
 * (`CModelObject::Render`, `ModelObject.cpp:1147-1175`, after `CMover::Render` put the colour in the hair's
 * `m_fAmbient`, `MoverRender.cpp:348-360`). So its materials become unlit ones of that colour over the same texture.
 */
function tintHair(lod: Object3D, hairColor: number): void {
  const hair = d3dColor(hairColor);
  const color = new Color();
  setHairColor(color, hair, hairLight());
  lod.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const tint = (old: Material): Material => {
      const { map } = old as Material & { map?: Texture | null };
      const unlit = new MeshBasicMaterial({
        name: old.name, map: map ?? null, color, transparent: old.transparent, opacity: old.opacity, alphaTest: old.alphaTest,
        // one draw, as the glb's own material (loadGltf, Piece 6 M5 part B)
        side: old.side, depthWrite: old.depthWrite, forceSinglePass: true,
      });
      unlit.userData.hairColor = [...hair]; // for `shadeHair`
      old.dispose(); // its texture is the cache's: the assembled character gives it back
      return unlit;
    };
    object.material = Array.isArray(object.material) ? object.material.map(tint) : tint(object.material);
  });
}

/**
 * The model of a look, from the page's asset store: the skeleton with every part re-bound to it (`assembleCharacter`),
 * the hair tinted as Neuz tints it, or for a model with no skeleton its `lod0` as it is. A part that cannot be had is
 * left out and said to `report` (the views' overlay, which says nothing once they are gone); a skeleton, or every part,
 * that cannot be had rejects.
 */
export function loadMoverModel(
  services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models'>,
): (look: MoverLook, report: (message: string) => void) => Promise<AssembledCharacter> {
  const { store, textures } = services;
  return async (look, report) => {
    // 2026-12-02 (asset-cache): the copies taken, given back with the model, or at once when it cannot be made
    const copies: ModelCopy[] = [];
    const giveBack = (): void => {
      for (const copy of copies.splice(0)) copy.release();
    };
    const glb = async (key: string): Promise<ModelCopy> => {
      const copy = await loadModelCopy(services, key);
      copies.push(copy);
      return copy;
    };
    const skeleton = look.skeleton === null ? null : glb(look.skeleton);
    // awaited below, once the parts are in; until then a failure must not count as unhandled
    skeleton?.catch(() => {});
    try {
      const parts = await Promise.all(look.parts.map(async (key) => {
        try {
          return { key, gltf: await glb(key) };
        } catch (error) {
          report(`part ${key}: ${messageOf(error)}`);
          return null;
        }
      }));
      const loaded = parts.flatMap((part) => (part === null ? [] : [part]));
      if (loaded.length === 0) throw new Error(`none of its parts could be loaded (${look.parts.join(', ')})`);
      if (look.textureEx !== undefined) useTextureSet(loaded.map((part) => part.gltf.scene), look.textureEx, store, report);
      if (skeleton === null) return withCopies(await plainModel(loaded[0]!.gltf, textures), giveBack);
      // 2026-11-28 (graphics-presets): every level of the hair (the character keeps lod1 and lod2 for the Video page's Detail)
      const hairScene = loaded.find((part) => partSlot(part.key) === 'hair')?.gltf.scene;
      const hair = ['lod0', 'lod1', 'lod2'].flatMap((name) => hairScene?.getObjectByName(name) ?? []);
      const character = await assembleCharacter(await skeleton, loaded.map((part) => part.gltf), textures);
      if (look.hairColor !== null) for (const level of hair) tintHair(level, look.hairColor);
      return withCopies(character, giveBack);
    } catch (error) {
      // the skeleton may still be on its way: its copy goes back too
      await skeleton?.catch(() => null);
      giveBack();
      throw error;
    }
  };
}

/** 2026-12-02 (asset-cache): `character`, whose release also gives back the model copies it was made of (`giveBack`). */
function withCopies(character: AssembledCharacter, giveBack: () => void): AssembledCharacter {
  const own = character.release;
  character.release = () => {
    own.call(character);
    giveBack();
  };
  return character;
}

/** 2026-12-02 (asset-cache): `release`, then gives `copy` back. */
function alsoGiveBack(release: () => void, copy: ModelCopy): () => void {
  return () => {
    release();
    copy.release();
  };
}

/**
 * 2026-12-02 (asset-cache): the first clip of motion glb `key` (null for one without), from the page's MotionCache,
 * loaded once for every mover, when it has one; rejects when it cannot be had.
 */
export async function firstMotion(
  services: Pick<SceneServices, 'store' | 'loaders' | 'motions'>, key: string,
): Promise<AnimationClip | null> {
  if (services.motions !== undefined) return services.motions.first(key);
  return (await loadGltf(services.store, services.loaders.gltf, key)).animations[0] ?? null;
}

/**
 * 2026-11-09 (pets R1): `CObject3D::SetTextureEx` (`Object3D.cpp:2511-2549`) for the look's set: every material of the
 * parts takes set `set` of its texture (`textureExKey`, as `LoadTextureEx` names it, :2477-2508) before the textures are
 * fetched. A set the asset index lacks leaves the material its own texture, and is said to `report` (Neuz would draw the
 * material with none).
 */
export function useTextureSet(
  scenes: readonly Object3D[], set: number, store: Pick<SceneServices['store'], 'url'>, report: (message: string) => void,
): void {
  const missing = new Set<string>();
  for (const scene of scenes) {
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        const key: unknown = material.userData.texture;
        if (typeof key !== 'string' || !/^textures\/[^/]+\.ktx2$/.test(key)) continue;
        const setKey = textureExKey(key, set);
        if (store.url(setKey) !== null) material.userData.texture = setKey;
        else missing.add(setKey);
      }
    });
  }
  for (const key of missing) report(`texture set ${key} is not in the asset index: the model's own texture is drawn`);
}

/**
 * A model that is not animated: its `lod0` with its textures, a mixer that has nothing to play, its own box and event
 * points (2026-11-09, pets) and no grips (it has no skeleton).
 */
async function plainModel(gltf: Pick<GLTF, 'scene'>, textures: SceneServices['textures']): Promise<AssembledCharacter> {
  const lod = gltf.scene.getObjectByName('lod0');
  if (lod === undefined) throw new Error('the model has no "lod0" node');
  const box = modelBoxOf(gltf.scene, 'the model');
  const boxes = box === null ? [] : [box];
  const events = modelEventsOf(gltf.scene, 'the model');
  const root = new Group();
  root.add(lod);
  const keys = await applyTextures(lod, textures);
  return {
    root,
    mixer: new AnimationMixer(root),
    setLevel: () => false, // 2026-11-28 (graphics-presets): a plain object keeps its lod0
    grips: null,
    events,
    box: () => unionModelBoxes(boxes),
    addBox: (added) => void boxes.push({ min: [...added.min], max: [...added.max] }),
    release: releaser(root, keys, textures),
  };
}

/** Gives `keys` back to the cache and disposes the geometry and materials of the meshes under `root`; once. */
/**
 * Piece 7 M5: a ride's model (its item's `model` key), drawn as a held item is: its lod0 with its textures. A model that
 * cannot be had rejects (the ride is then not drawn).
 */
export function loadRideModel(
  services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models' | 'motions'>,
): (key: string) => Promise<RideModel> {
  const { textures } = services;
  return async (key) => {
    const copy = await loadModelCopy(services, key);
    try {
      const scene = copy.scene;
      const lod = scene.getObjectByName('lod0');
      if (lod === undefined) throw new Error('the model has no "lod0" node');
      let skinned = false;
      lod.traverse((object) => { if (object instanceof SkinnedMesh) skinned = true; });
      if (!skinned) {
        for (const child of [...scene.children]) if (child !== lod) child.removeFromParent();
        const keys = await applyTextures(lod, textures);
        return { object: scene, release: alsoGiveBack(releaser(scene, keys, textures), copy) };
      }
      // 2026-11-05: a wing (IK3_WING), the only boned rides: the skin keeps its own skeleton (removing it froze the wings
      // in their bind pose at the world's origin), and its stand and walk motions come along (`OBJMSG_MODE_FLY`,
      // ActionMoverMsg.cpp:1092-1102; `GetMotionFileName`, ModelObject.cpp:374-386)
      const keys = await applyTextures(lod, textures);
      lod.traverse((object) => { object.frustumCulled = false; });
      const { stand, walk } = await wingClips(services, key);
      return {
        object: scene, release: alsoGiveBack(releaser(scene, keys, textures), copy), mixer: new AnimationMixer(scene),
        motions: { stand, walk },
      };
    } catch (error) {
      copy.release();
      throw error;
    }
  };
}

/** A boned wing model's stand and walk motions (`motions/<name>/<name>_stand.glb`), null for one it lacks. */
async function wingClips(
  services: Pick<SceneServices, 'store' | 'loaders' | 'motions'>, key: string,
): Promise<{ stand: AnimationClip | null; walk: AnimationClip | null }> {
  const name = key.replace(/^models\//, '').replace(/\.glb$/, '');
  const clip = async (motion: string): Promise<AnimationClip | null> => {
    try {
      return await firstMotion(services, `motions/${name}/${name}_${motion}.glb`);
    } catch {
      return null;
    }
  };
  const [stand, walk] = await Promise.all([clip('stand'), clip('walk')]);
  return { stand, walk };
}

/**
 * 2026-11-17 (wing capes): a wing cape's wings (`scene`, its glb's, `lod` its mesh), loaded as a flier's (`loadRideModel`):
 * the skin keeps its own skeleton, renamed so that the body's `skeleton` node is still the one found by name; the stand
 * and walk motions come along, the stand posed at its first frame (what a picture drawn once shows). The wings sit in a
 * holder with their fit for the look's body (`wingFit`), and `attachHeld` hangs the holder on the back.
 */
async function wingCape(
  services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'motions'>, scene: Object3D, lod: Object3D, model: string,
  look: MoverLook,
): Promise<HeldItem> {
  const keys = await applyTextures(lod, services.textures);
  lod.traverse((object) => { object.frustumCulled = false; });
  const skeleton = scene.getObjectByName('skeleton');
  if (skeleton !== undefined) skeleton.name = 'wing skeleton';
  const { stand, walk } = await wingClips(services, model);
  const idle = stand === null ? null : idleOf(stand); // 2026-11-20: near still while the wearer stands idle
  const wing: WingMotions = {
    mixer: new AnimationMixer(scene), stand, walk, idle, playing: null, untilFlap: flapGap(), flapLeft: 0,
  };
  playWing(wing, 'idle', 0);
  applyWingFit(scene, wingFit(model, look.skeleton === skeletonKey('female') ? 'female' : 'male'));
  const item = new Group();
  item.name = 'wing cape';
  item.add(scene);
  // 2026-11-26 (wing cape cards): the glow of the cards in it, set each frame by its view (none until then)
  const glow = new WingGlow(scene, item);
  const release = releaser(item, keys, services.textures);
  return {
    item, slot: 'back', hand: null, wing, glow,
    release: () => { glow.release(); wing.mixer.stopAllAction(); release(); },
  };
}

/**
 * 2026-11-18 (ground mount, `mount/groundMount.ts`): the mount's creature, FlyFF's Lawolf (`mvr_lawolf`), assembled on
 * its skeleton as a monster is, a new one each call, with its stand, idle1 and walk motions looped as the client loops
 * them; a motion that cannot be had is null (the wolf then holds its pose). A model that cannot be had rejects (no mount
 * is then drawn).
 */
export function loadMountModel(
  services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models' | 'motions'>, own?: Pick<CreatureMount, 'model'>,
): () => Promise<MountModel> {
  const name = own?.model ?? 'mvr_lawolf';
  const load = loadMoverModel(services);
  const clip = async (motion: string): Promise<AnimationClip | null> => {
    try {
      const raw = await firstMotion(services, `motions/${name}/${name}_${motion}.glb`);
      return raw === null ? null : loopMotion(raw).clip;
    } catch {
      return null;
    }
  };
  return async () => {
    const character = await load({
      skeleton: `skeletons/${name}.glb`, parts: [`models/${name}.glb`], motion: () => null, hairColor: null,
      held: { right: null, left: null },
    }, () => {});
    // 2026-12-27 (`mount/creatureMounts.ts`): and the run of an animal that has one of its own
    const [stand, idle, walk, run] = await Promise.all([clip('stand'), clip('idle1'), clip('walk'), own ? clip('run') : null]);
    return { object: character.root, mixer: character.mixer, motions: { stand, idle, walk, run }, release: () => character.release() };
  };
}

/**
 * 2026-12-14 (`mount/boardMounts.ts`): an extra ground mount's model, a new copy each call, with the model's own clips
 * (its spinning parts) playing. It has no mount motions: only the mixer is advanced.
 */
export function loadBoardMountModel(
  services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models' | 'motions'>, board: BoardMount,
): () => Promise<MountModel> {
  return async () => {
    const key = `models/item_cf_${board.model}.glb`;
    const copy = await loadModelCopy(services, key);
    const keys = await applyTextures(copy.scene, services.textures);
    const mixer = new AnimationMixer(copy.scene);
    const gltf = await loadGltf(services.store, services.loaders.gltf, key);
    for (const clip of gltf.animations) mixer.clipAction(loopMotion(clip).clip).play();
    return {
      object: copy.scene, mixer, motions: { stand: null, idle: null, walk: null, run: null },
      release: alsoGiveBack(releaser(copy.scene, keys, services.textures), copy),
    };
  };
}

/** 2026-11-18: the ground mount's creature: its model, its mixer and its motions. */
export interface MountModel {
  object: Object3D;
  mixer: AnimationMixer;
  motions: Record<WolfMotion, AnimationClip | null>;
  release: () => void;
}

/** A ride's model: a broom's or a board's mesh; a wing's with its skeleton, its mixer and its stand and walk motions. */
export interface RideModel {
  object: Object3D;
  release: () => void;
  mixer?: AnimationMixer;
  motions?: { stand: AnimationClip | null; walk: AnimationClip | null };
}

function releaser(root: Object3D, keys: readonly string[], textures: SceneServices['textures']): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const key of keys) textures.release(key);
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      // 2026-12-02 (asset-cache): a shared model's geometry is the ModelCache's (given back with the copy)
      if (!isSharedGeometry(object.geometry)) object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    });
  };
}

/** An item for a hand, loaded: its model, where it is held (`attachHeld`), and how to let it go. */
export interface HeldItem {
  /** The glb's scene with its `lod0` alone, textured; the scene's userData has the item's box (`ModelBoxExtras`). */
  item: Object3D;
  slot: HeldSlot;
  /** 2026-11-09: the weapon part it is, for its glow (`HeldModel.hand`). */
  hand?: 'right' | 'left' | null;
  /** custom (owner 2026-12-26, element glow revamp): a yoyo's copy in the left hand (`HeldModel.twin`). */
  twin?: true;
  /** 2026-12-18 (weapon fashion, custom): a black skin's smoke strands (`HeldModel.smoke`). */
  smoke?: true;
  /** 2026-11-17: a wing cape's (slot `back`) motions, posed at its idle's first frame (the stand's); `playWing` flaps it. */
  wing?: WingMotions;
  /** 2026-11-26 (wing cape cards): a wing cape's glow, by the cards in it (`render/wingGlow.ts`). */
  glow?: WingGlow;
  /** Gives the textures back to the cache and disposes the geometry and materials. Safe to call twice. */
  release(): void;
}

/**
 * The items the hands of a look hold (`heldModels`), each from the page's asset store with its textures; a yoyo's model
 * is loaded once for each hand, as UpdateParts loads it twice (`MoverEquip.cpp:395`). A model that cannot be had leaves
 * its hand empty and is said to `report` once: it is not asked for again. Never rejects.
 */
export function loadHeldItems(
  services: Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models' | 'motions'>,
  data: GameData,
): (look: MoverLook, report: (message: string) => void) => Promise<HeldItem[]> {
  const { textures } = services;
  const failed = new Set<string>();
  return async (look, report) => {
    const items = await Promise.all(heldModels(look.held, data).map(async ({ model, slot, hand, smoke, twin }): Promise<HeldItem[]> => {
      if (failed.has(model)) return [];
      let copy: ModelCopy | undefined;
      try {
        copy = await loadModelCopy(services, model);
        const taken = copy;
        const scene = taken.scene;
        const lod = scene.getObjectByName('lod0');
        if (lod === undefined) throw new Error('the model has no "lod0" node');
        if (slot === 'back') {
          const cape = await wingCape(services, scene, lod, model, look);
          return [{ ...cape, release: alsoGiveBack(cape.release, taken) }];
        }
        // the character view draws lod0 (assemble.ts), and so does the hand
        for (const child of [...scene.children]) if (child !== lod) child.removeFromParent();
        const keys = await applyTextures(lod, textures);
        return [{ item: scene, slot, hand: hand ?? null, ...(smoke ? { smoke } : {}), ...(twin ? { twin } : {}), release: alsoGiveBack(releaser(scene, keys, textures), taken) }];
      } catch (error) {
        copy?.release(); // 2026-12-02 (asset-cache)
        if (!failed.has(model)) report(`held item ${model}: ${messageOf(error)}`);
        failed.add(model);
        return [];
      }
    }));
    return items.flat();
  };
}
