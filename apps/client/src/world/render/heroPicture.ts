// custom (owner 2026-12-15, the dungeon grade): a player as a hero of the share picture: the body dressed as the player was,
// with what the hands and the back hold, in a pose of its job, lit from the front with two coloured lights on its edges,
// seen from a little below. Drawn once by the page's own renderer into a render target (no second WebGL context) and read
// back as a canvas with clear surroundings, cut to its edges.
//
// Two draws: a small one to find where the hero is (a long weapon, wings), then that part alone at full size.

import { attachHeld, loopMotion } from '@flyffweb/scene';
import type { AssembledCharacter, LoopedMotion, SceneServices } from '@flyffweb/scene';
import {
  AmbientLight, Color, DirectionalLight, DoubleSide, Mesh, MeshPhongMaterial, PerspectiveCamera, SRGBColorSpace, Scene, Vector3,
  WebGLRenderTarget,
} from 'three';
import type { Material, Object3D, Texture, WebGLRenderer } from 'three';
import type { GameData } from '../gameData';
import type { MoverLook } from './looks';
import { firstMotion, loadHeldItems, loadMoverModel } from './moverModels';
import type { WingMotions } from './wingCapes';

/** A pose: a motion of the body's own set, how far into it (0 to 1), and the turn in degrees. */
export interface HeroPose { motion: number; at: number; turn: number }

/** A drawn hero: its picture, where the feet stand in it, and how many of its pixels are one world unit. */
export interface Hero { canvas: HTMLCanvasElement; footX: number; footY: number; unit: number }

const FOV = 27;
const EYE = [0, 0.45, 5.4] as const;
const LOOK_AT = [0, 1, 0] as const;
/** The whole view in pixels; only the part with the hero is drawn at this size. */
const VIEW = { width: 1840, height: 1344 } as const;
/** The first, small draw is this much smaller. */
const SMALL = 8;
/** Room around what the small draw found, in full pixels. */
const ROOM = 14;

const RUN = 5, ATTACK1 = 23, ATTACK2 = 24, SPRINT = 126;
/** By the second job (6 to 13) or the first one (0 to 5); a Master's and a Hero's are their second job's. */
const POSES: Readonly<Record<number, HeroPose>> = {
  1: { motion: RUN, at: 0.3, turn: -30 }, 7: { motion: RUN, at: 0.3, turn: -30 }, 6: { motion: ATTACK1, at: 0.45, turn: 10 },
  2: { motion: ATTACK1, at: 0.6, turn: -30 }, 8: { motion: ATTACK1, at: 0.6, turn: -30 }, 9: { motion: ATTACK1, at: 0.6, turn: -30 },
  3: { motion: ATTACK2, at: 0.45, turn: -25 }, 11: { motion: ATTACK2, at: 0.45, turn: -25 }, 10: { motion: SPRINT, at: 0.5, turn: -15 },
  4: { motion: ATTACK1, at: 0.6, turn: -10 }, 12: { motion: ATTACK1, at: 0.6, turn: -10 }, 13: { motion: ATTACK1, at: 0.6, turn: -10 },
};
const ANY_POSE: HeroPose = { motion: ATTACK1, at: 0.45, turn: -15 };

export function heroPose(job: number): HeroPose {
  const base = job >= 24 ? job - 18 : job >= 16 ? job - 10 : job;
  return POSES[base] ?? ANY_POSE;
}

/** Each part lit instead of as its own material has it: the texture, the tint (the hair's) and its see-through parts cut. */
function lit(root: Object3D): MeshPhongMaterial[] {
  const made: MeshPhongMaterial[] = [];
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.frustumCulled = false;
    const swap = (old: Material): Material => {
      const { map, color } = old as Material & { map?: Texture | null; color?: Color };
      const material = new MeshPhongMaterial({
        map: map ?? null, color: color?.getHex() ?? 0xffffff, alphaTest: Math.max(old.alphaTest, old.transparent ? 0.35 : 0),
        side: DoubleSide, shininess: 18, specular: 0x222222,
      });
      old.dispose(); // the texture is the cache's: the model's release gives it back
      made.push(material);
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material);
  });
  return made;
}

/** The longest wait for the graphics card to hand a draw back. */
const READ_WAIT_MS = 10_000;

/** Draws `scene` into a target `width` x `height` and gives its pixels, rows from the bottom up, colour times alpha. */
async function read(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, width: number, height: number): Promise<Uint8Array> {
  // a lost context draws nothing and says nothing: no empty picture is kept as a hero's
  if (renderer.getContext().isContextLost()) throw new Error('the graphics context is lost');
  const target = new WebGLRenderTarget(width, height, { samples: 4 });
  target.texture.colorSpace = SRGBColorSpace;
  const pixels = new Uint8Array(width * height * 4);
  const oldTarget = renderer.getRenderTarget();
  const oldColor = renderer.getClearColor(new Color());
  const oldAlpha = renderer.getClearAlpha();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(oldTarget);
      renderer.setClearColor(oldColor, oldAlpha);
    }
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('the graphics card did not answer')), READ_WAIT_MS);
      renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, pixels).then(resolve, reject);
    });
    return pixels;
  } finally {
    clearTimeout(timer);
    target.dispose();
  }
}

/** Where the hero is in a small draw, in the full view's pixels with some room; null when nothing was drawn. */
function foundIn(pixels: Uint8Array, width: number, height: number): { x: number; y: number; width: number; height: number } | null {
  let left = width, right = -1, top = height, bottom = -1;
  for (let row = 0; row < height; row++) {
    const y = height - 1 - row;
    for (let x = 0; x < width; x++) {
      if (pixels[(row * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const x = Math.max(0, left * SMALL - ROOM), y = Math.max(0, top * SMALL - ROOM);
  return {
    x, y, width: Math.min(VIEW.width, (right + 1) * SMALL + ROOM) - x, height: Math.min(VIEW.height, (bottom + 1) * SMALL + ROOM) - y,
  };
}

/** The read pixels as a canvas: rows turned over, and an edge's colour as it was before it was mixed with nothing. */
function toCanvas(pixels: Uint8Array, width: number, height: number, doc: Document): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('this browser gives no 2D canvas');
  const image = context.createImageData(width, height);
  const out = image.data;
  for (let y = 0; y < height; y++) {
    let from = (height - 1 - y) * width * 4;
    let to = y * width * 4;
    for (let x = 0; x < width; x++, from += 4, to += 4) {
      const alpha = pixels[from + 3]!;
      out[to + 3] = alpha;
      if (alpha === 0) continue;
      // the target mixes in linear light and keeps sRGB: dividing by alpha there is a power of 1/2.2 of it here
      const gain = alpha === 255 ? 1 : (255 / alpha) ** (1 / 2.2);
      out[to] = pixels[from]! * gain;
      out[to + 1] = pixels[from + 1]! * gain;
      out[to + 2] = pixels[from + 2]! * gain;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

/** `model` in `pose`, drawn. Null when there is nothing to see. The model is changed: it is for this picture alone. */
async function drawHero(
  renderer: WebGLRenderer, model: AssembledCharacter, motion: LoopedMotion | null, wings: readonly WingMotions[], pose: HeroPose,
  rims: readonly [number, number], doc: Document,
): Promise<Hero | null> {
  const { root, mixer } = model;
  const materials = lit(root);
  if (motion !== null) {
    mixer.clipAction(motion.clip).play();
    mixer.setTime(motion.clip.duration * pose.at);
  }
  for (const wing of wings) wing.mixer.setTime(0.4);
  root.scale.setScalar(1);
  root.rotation.set(0, (pose.turn * Math.PI) / 180, 0);
  root.position.set(0, 0, 0);
  const scene = new Scene();
  scene.add(root, new AmbientLight(0xffffff, 1.45));
  const light = (color: number, power: number, x: number, y: number, z: number): void => {
    const lamp = new DirectionalLight(color, power);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  };
  light(0xfff4e6, 2.5, 1.2, 2, 3);
  light(rims[0], 5.5, -3, 1.2, -2.2);
  light(rims[1], 5.5, 3, 1.2, -2.2);
  const camera = new PerspectiveCamera(FOV, VIEW.width / VIEW.height, 0.05, 100);
  camera.position.set(...EYE);
  camera.lookAt(...LOOK_AT);
  camera.updateMatrixWorld();
  try {
    const small = { width: VIEW.width / SMALL, height: VIEW.height / SMALL };
    const part = foundIn(await read(renderer, scene, camera, small.width, small.height), small.width, small.height);
    if (part === null) return null;
    const foot = new Vector3(0, 0, 0).project(camera);
    camera.setViewOffset(VIEW.width, VIEW.height, part.x, part.y, part.width, part.height);
    const pixels = await read(renderer, scene, camera, part.width, part.height);
    return {
      canvas: toCanvas(pixels, part.width, part.height, doc),
      footX: ((foot.x + 1) / 2) * VIEW.width - part.x,
      footY: ((1 - foot.y) / 2) * VIEW.height - part.y,
      unit: VIEW.height / (2 * EYE[2] * Math.tan((FOV * Math.PI) / 360)),
    };
  } finally {
    scene.remove(root);
    for (const material of materials) material.dispose();
  }
}

/** Loads `look` with what it holds, draws it as a hero and lets it go. Rejects when the body cannot be had. */
export async function heroPicture(
  renderer: WebGLRenderer, services: SceneServices, data: GameData, look: MoverLook, job: number, rims: readonly [number, number],
  doc: Document, report: (message: string) => void,
): Promise<Hero | null> {
  const pose = heroPose(job);
  const model = await loadMoverModel(services)(look, report);
  const held: Awaited<ReturnType<ReturnType<typeof loadHeldItems>>> = [];
  try {
    held.push(...await loadHeldItems(services, data)(look, report));
    for (const item of held) attachHeld(model, item.item, item.slot);
    const key = look.motion(pose.motion);
    let motion: LoopedMotion | null = null;
    if (key !== null) {
      try {
        const clip = await firstMotion(services, key);
        if (clip !== null) motion = loopMotion(clip);
      } catch (error) {
        report(`pose ${key}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const wings = held.flatMap((item) => (item.wing === undefined ? [] : [item.wing]));
    return await drawHero(renderer, model, motion, wings, pose, rims, doc);
  } finally {
    for (const item of held) { item.item.removeFromParent(); item.release(); }
    model.release();
  }
}
