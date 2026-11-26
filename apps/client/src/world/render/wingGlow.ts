// custom (owner 2026-11-26, wing cape cards, items/wingCards.ts): a wing cape shows the cards in it, in the colour of the
// card kind it holds most of. First drawn as a glow on the wings; the owner then asked for "wisps rather than actual
// glow ... from less wisps to more wisps that follows through": no light on the wings themselves, but small glowing
// wisps that weave around and through the wings, 2, 4, 7 and 12 of them for 1/4 to 4/4. Each wisp leaves a fading tail;
// the tail is kept where the wisp was in the world, so when the wearer moves the tails stream out behind.
//
// No Neuz rule: all the wisps of a cape are one `Points` draw in the cape holder's space (a point a tail step, each with
// its own size and colour), made with three.js.

import type { BufferAttribute as BufferAttributeType, Mesh, Object3D, SkinnedMesh } from 'three';
import {
  AddEquation, Box3, BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, OneFactor,
  OneMinusSrcAlphaFactor, Points, RGBAFormat, ShaderMaterial, Vector2, Vector3,
} from 'three';
import type { WingGlowLevel } from '../items/wingCards';
import { NO_WING_GLOW, wingGlowColour } from '../items/wingCards';

/** What a card count draws. */
export interface WispKnobs {
  /** The wisps. */
  count: number;
  /** A wisp's head, in metres (the tail narrows from it). */
  size: number;
  /** The tail's points, one a 60 Hz step: its length in time. */
  trail: number;
  /** How much faster than the slowest the wisps go round. */
  speed: number;
}

/** By card count, 1/4 to 4/4. */
const WISPS: readonly WispKnobs[] = [
  { count: 2, size: 0.22, trail: 20, speed: 1 },
  { count: 4, size: 0.23, trail: 24, speed: 1.1 },
  { count: 7, size: 0.24, trail: 28, speed: 1.2 },
  { count: 12, size: 0.26, trail: 32, speed: 1.3 },
];

/** What `count` cards (0-4) draw; null for none. */
export function wispKnobs(count: number): WispKnobs | null {
  return count <= 0 ? null : WISPS[Math.min(count, WISPS.length) - 1]!;
}

/** Dots drawn a tail step: the ones between keep a fast tail one streak, not a row of dots. */
export const WISP_SUB = 3;
/** The most points a cape draws (the 4/4 wisps' heads and tails). */
export const MAX_WISP_POINTS = 12 * (1 + 31 * WISP_SUB);
/** A tail step longer than this (a teleport, a world change) starts the tail again at the head. */
const TAIL_BREAK = 2;

/** One wisp's way round: a tilted loop beside one wing, weaving through the wing's plane twice a turn. */
export interface WispPath {
  /** -1 the left wing, 1 the right. */
  side: number;
  /** Where on its loop it starts (radians), and the weave's own start. */
  phase: number;
  weave: number;
  /** Seconds a turn at speed 1, the loop's tilt (radians), and its size as parts of the wing's half span and height. */
  period: number;
  tilt: number;
  across: number;
  up: number;
}

/** The `i`th wisp's path: by turns on each wing, each a little different (fixed by `i`, so a cape always looks alike). */
export function wispPath(i: number): WispPath {
  const golden = 2.399963; // the golden angle: spreads the starts evenly however many there are
  return {
    side: i % 2 === 0 ? 1 : -1,
    phase: i * golden,
    weave: i * 1.7,
    period: 2.6 + ((i * 7) % 5) * 0.35,
    tilt: ((i % 4) - 1.5) * 0.35,
    across: 0.3 + ((i * 3) % 4) * 0.06,
    up: 0.22 + ((i * 5) % 3) * 0.07,
  };
}

/**
 * Where a wisp on `path` is at `time` seconds, in the cape holder's space, for wings whose box there is `box`: round a
 * loop centred on the middle of its wing, in and out through the wing's plane.
 */
export function wispAt(path: WispPath, time: number, speed: number, box: Box3, out: Vector3): Vector3 {
  const theta = path.phase + (Math.PI * 2 * time * speed) / path.period;
  const half = Math.max((box.max.x - box.min.x) / 2, 0.1);
  const height = Math.max(box.max.y - box.min.y, 0.1);
  const depth = Math.max((box.max.z - box.min.z) * 0.6, 0.08);
  const cx = (box.min.x + box.max.x) / 2 + path.side * half * 0.5;
  const cy = (box.min.y + box.max.y) / 2 + height * 0.05;
  const cz = (box.min.z + box.max.z) / 2;
  const a = half * path.across * Math.cos(theta);
  const b = height * path.up * Math.sin(theta);
  const c = Math.cos(path.tilt * path.side), s = Math.sin(path.tilt * path.side);
  return out.set(cx + a * c - b * s, cy + a * s + b * c, cz + depth * Math.sin(theta * 2 + path.weave));
}

let wispTexture: DataTexture | null = null;

/** A soft round dot, white with its brightness in alpha (made once, kept for the page). */
function dotTexture(): DataTexture {
  if (wispTexture !== null) return wispTexture;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const a = d >= 1 ? 0 : d < 0.2 ? 1 : d < 0.55 ? 1 - ((d - 0.2) / 0.35) * 0.75 : 0.25 * (1 - (d - 0.55) / 0.45);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  wispTexture = new DataTexture(data, size, size, RGBAFormat);
  wispTexture.needsUpdate = true;
  return wispTexture;
}

const VERTEX = `
attribute float size;
attribute vec3 color;
uniform float uScale;
varying vec3 vColor;
void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = `
uniform sampler2D uMap;
varying vec3 vColor;
void main() {
  float a = texture2D(uMap, gl_PointCoord).a;
  if (a < 0.01) discard;
  // premultiplied: the colour added, and what is behind dimmed a little by the dot's brightness, so a wisp still shows
  // on bright daylight ground (adding alone washes out there) and glows on dark
  gl_FragColor = vec4(vColor * a, a * 0.55 * max(vColor.r, max(vColor.g, vColor.b)));
}`;

interface Wisp {
  path: WispPath;
  /** Where it was in the world, newest first (at most the knobs' `trail`). */
  tail: Vector3[];
}

const head = new Vector3();
const drawSize = new Vector2();

/**
 * One wing cape's wisps. `wings` is the cape's glb scene (where the wisps go round); `holder` the item hung on the back,
 * which holds them. `set` the card count and kind as often as wanted (a change adds or drops wisps), `step` once a frame
 * while the wings are drawn, `release` with the cape.
 */
export class WingGlow {
  private readonly meshes: Mesh[] = [];
  private readonly colour = new Color();
  private readonly core = new Color();
  private box: Box3 | null = null;
  private level: WingGlowLevel = NO_WING_GLOW;
  private knobs: WispKnobs | null = null;
  private wisps: Wisp[] = [];
  private time = 0;
  private points: Points | null = null;
  private released = false;

  constructor(wings: Object3D, private readonly holder: Object3D) {
    wings.traverse((object) => {
      if ((object as Mesh).isMesh) this.meshes.push(object as Mesh);
    });
  }

  /** The cards and kind shown now. */
  get current(): WingGlowLevel {
    return this.level;
  }

  /** The wisps going round now (for the tests). */
  get wispCount(): number {
    return this.wisps.length;
  }

  /** The points drawn now: the wisps' heads and tails (for the tests). */
  get pointCount(): number {
    return this.points?.geometry.drawRange.count ?? 0;
  }

  set(level: WingGlowLevel): void {
    if (this.released) return;
    if (level.count === this.level.count && level.kind === this.level.kind) return;
    this.level = { count: level.count, kind: level.kind };
    this.knobs = wispKnobs(level.count);
    this.colour.setHex(wingGlowColour(level.kind));
    this.core.copy(this.colour).lerp(new Color(0xffffff), 0.55);
    const count = this.knobs?.count ?? 0;
    if (this.wisps.length > count) this.wisps.length = count;
    for (let i = this.wisps.length; i < count; i++) this.wisps.push({ path: wispPath(i), tail: [] });
    if (count === 0 && this.points !== null) this.points.geometry.setDrawRange(0, 0);
  }

  /** One frame of `dt` seconds: each wisp moves on round its loop, its tail kept where it was in the world. */
  step(dt: number): void {
    if (this.released || this.knobs === null) return;
    this.time += dt;
    const box = this.wingBox();
    const { speed, trail } = this.knobs;
    for (const wisp of this.wisps) {
      wispAt(wisp.path, this.time, speed, box, head);
      const world = this.holder.localToWorld(head.clone());
      if (wisp.tail.length > 0 && wisp.tail[0]!.distanceTo(world) > TAIL_BREAK) wisp.tail.length = 0;
      wisp.tail.unshift(world);
      if (wisp.tail.length > trail) wisp.tail.length = trail;
    }
    this.draw();
  }

  release(): void {
    if (this.released) return;
    this.released = true;
    this.wisps = [];
    if (this.points !== null) {
      this.points.removeFromParent();
      this.points.geometry.dispose();
      (this.points.material as ShaderMaterial).dispose();
      this.points = null;
    }
  }

  /** The wings' box in the holder's space, from where their vertices are drawn now (once: the loops stay put). */
  private wingBox(): Box3 {
    if (this.box !== null) return this.box;
    const box = new Box3();
    const at = new Vector3();
    this.holder.updateWorldMatrix(true, true);
    for (const mesh of this.meshes) {
      const positions = mesh.geometry.getAttribute('position') as BufferAttributeType | undefined;
      if (positions === undefined) continue;
      const step = Math.max(1, Math.floor(positions.count / 200));
      for (let i = 0; i < positions.count; i += step) {
        if ((mesh as SkinnedMesh).isSkinnedMesh) (mesh as SkinnedMesh).getVertexPosition(i, at);
        else at.fromBufferAttribute(positions, i);
        mesh.localToWorld(at);
        box.expandByPoint(this.holder.worldToLocal(at));
      }
    }
    if (box.isEmpty()) box.set(new Vector3(-0.5, -0.4, -0.05), new Vector3(0.5, 0.4, 0.05));
    this.box = box;
    return box;
  }

  private draw(): void {
    if (this.points === null) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_WISP_POINTS * 3), 3));
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(MAX_WISP_POINTS * 3), 3));
      geometry.setAttribute('size', new BufferAttribute(new Float32Array(MAX_WISP_POINTS), 1));
      const material = new ShaderMaterial({
        uniforms: { uMap: { value: dotTexture() }, uScale: { value: 400 } },
        vertexShader: VERTEX, fragmentShader: FRAGMENT,
        transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation,
        blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      });
      const points = new Points(geometry, material);
      points.name = 'wing cape wisps';
      points.frustumCulled = false;
      // gl_PointSize in pixels: the drawing buffer's half height, as PointsMaterial's size attenuation
      points.onBeforeRender = (renderer) => {
        renderer.getDrawingBufferSize(drawSize);
        material.uniforms.uScale!.value = drawSize.y / 2;
      };
      this.points = points;
      this.holder.add(points);
    }
    const geometry = this.points.geometry;
    const positions = geometry.getAttribute('position') as BufferAttribute;
    const colours = geometry.getAttribute('color') as BufferAttribute;
    const sizes = geometry.getAttribute('size') as BufferAttribute;
    const knobs = this.knobs!;
    const local = new Vector3();
    let n = 0;
    const put = (at: Vector3, c: Color, bright: number, size: number): void => {
      local.copy(at);
      this.holder.worldToLocal(local);
      positions.setXYZ(n, local.x, local.y, local.z);
      colours.setXYZ(n, c.r * bright, c.g * bright, c.b * bright);
      sizes.setX(n, size);
      n++;
    };
    const between = new Vector3();
    for (const [w, wisp] of this.wisps.entries()) {
      const tail = wisp.tail;
      if (tail.length === 0) continue;
      // the head: a paler, twinkling dot
      put(tail[0]!, this.core, 1, knobs.size * (1 + 0.15 * Math.sin(this.time * 7 + w * 1.3)));
      // the tail: WISP_SUB dots a step back to where it was, narrowing and fading to its end
      for (let k = 0; k + 1 < tail.length; k++) {
        for (let j = 1; j <= WISP_SUB && n < MAX_WISP_POINTS; j++) {
          const t = k + j / WISP_SUB;
          const f = 1 - t / knobs.trail; // near 1 by the head, 0 at the tail's end
          between.lerpVectors(tail[k]!, tail[k + 1]!, j / WISP_SUB);
          put(between, this.colour, 0.6 * f * f, knobs.size * (0.22 + 0.55 * f));
        }
      }
    }
    geometry.setDrawRange(0, n);
    positions.needsUpdate = true;
    colours.needsUpdate = true;
    sizes.needsUpdate = true;
  }
}
