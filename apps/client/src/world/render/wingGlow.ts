// custom (owner 2026-11-26, wing cape cards, items/wingCards.ts): a wing cape shows the cards in it, first in the colour
// of the card kind it held most of. First drawn as a glow on the wings; the owner then asked for "wisps rather than actual
// glow ... from less wisps to more wisps that follows through": no light on the wings themselves, but small glowing
// wisps that weave around and through the wings, 2, 4, 7 and 12 of them for 1/4 to 4/4. Each wisp leaves a fading tail;
// the tail is kept where the wisp was in the world, so when the wearer moves the tails stream out behind.
// Then "more extravagant for max upgrade like same colors different shapes and shades": at 4/4 the wisps' heads are six
// spinning shapes (orb, sparkle, diamond, ring, star, flower) in three shades of the card colour (pale, bright, deep),
// with longer tails that shed twinkling sparkle dust, drifting down where it fell.
// Then "make it more glittery with flares": at 4/4 each head also carries a starburst flare (a long thin cross with
// fainter diagonals) that turns slowly and bursts bright now and then, each wisp at its own time; the dust is twice as
// thick, scattered round the tail, some of it stars and some glinting into small flares.
// Then "combine the colors of wings if the cards are mixed": each card kind its own colour, the wisps shared out among
// the kinds by their cards (`wispKinds`), so 2 STR, 1 DEX and 1 STA at 4/4 are 6 red, 3 green and 3 blue wisps, each
// wing a mix, each wisp's shades, flare and dust in its own colour.
//
// No Neuz rule: all the wisps of a cape are one `Points` draw in the cape holder's space (a point a tail step, each with
// its own size, colour, shape and turn), made with three.js; the shapes are drawn in the fragment shader.

import type { BufferAttribute as BufferAttributeType, Mesh, Object3D, SkinnedMesh } from 'three';
import {
  AddEquation, Box3, BufferAttribute, BufferGeometry, Color, CustomBlending, Matrix4, OneFactor, OneMinusSrcAlphaFactor, Points,
  ShaderMaterial, Vector2, Vector3,
} from 'three';
import type { WingGlowLevel } from '../items/wingCards';
import { NO_WING_GLOW, WING_GLOW_KINDS, wingGlowColour } from '../items/wingCards';
import { STEPS_PER_SECOND } from '../sim/stepper';

/**
 * 2026-11-27 (owner: fps drops): the most tail points one `step` adds, however long the frame was. A 4/4 cape had cost a
 * town's frame 13 ms: each of its ~1,500 points inverted the holder's matrix again (`worldToLocal`), and the frame's
 * second pass with no time added a tail point all the same, so the work doubled with the frames drawn.
 */
const MAX_TAIL_POINTS_A_STEP = 4;
const toHolder = new Matrix4();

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
  /** The max upgrade's show: heads of six shapes in three shades, spinning, and tails shedding sparkle dust. */
  fancy: boolean;
}

/** By card count, 1/4 to 4/4. */
const WISPS: readonly WispKnobs[] = [
  { count: 2, size: 0.22, trail: 20, speed: 1, fancy: false },
  { count: 4, size: 0.23, trail: 24, speed: 1.1, fancy: false },
  { count: 7, size: 0.24, trail: 28, speed: 1.2, fancy: false },
  { count: 12, size: 0.27, trail: 36, speed: 1.3, fancy: true },
];

/** What `count` cards (0-4) draw; null for none. */
export function wispKnobs(count: number): WispKnobs | null {
  return count <= 0 ? null : WISPS[Math.min(count, WISPS.length) - 1]!;
}

/** Dots drawn a tail step: the ones between keep a fast tail one streak, not a row of dots. */
export const WISP_SUB = 3;
/** At 4/4, a speck of sparkle dust is left every this many steps of a tail. */
export const SPARKLE_EVERY = 2;
/** The most points a cape draws: every count's heads, tails, and at 4/4 flares and sparkle dust, the largest. */
export const MAX_WISP_POINTS = Math.max(...WISPS.map((k) =>
  k.count * (1 + (k.trail - 1) * WISP_SUB + (k.fancy ? 1 + Math.ceil(k.trail / SPARKLE_EVERY) : 0))));
/** The flare's shape number in the fragment shader (after the six head shapes). */
export const FLARE_SHAPE = 6;
/** A head's flare against the head's size. */
const FLARE_SCALE = 4;

/**
 * How much the `w`th wisp's flare bursts at `time` (0 to 1): a flash that fades in 0.4 s, once every 2.4 to 4.2 s, each
 * wisp at its own time.
 */
export function flareBurst(time: number, w: number): number {
  const period = 2.4 + (w % 5) * 0.45;
  const start = ((w * 0.618034) % 1) * period; // the golden ratio: spread out over the turn, however many wisps
  const t = (((time + start) % period) + period) % period;
  return t < 0.4 ? (1 - t / 0.4) ** 2 : 0;
}

/** A steady 0-1 number for `n` (the dust's scatter and glints, the same each frame for the same speck). */
function hash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
/** A tail step longer than this (a teleport, a world change) starts the tail again at the head. */
const TAIL_BREAK = 2;

/** The heads' shapes at 4/4, as the fragment shader draws them (0 is the soft round dot of the tails and lower counts). */
export const WISP_SHAPES = ['orb', 'sparkle', 'diamond', 'ring', 'star', 'flower'] as const;
/** How big each shape is drawn against the orb: the thin ones larger so they read as well. */
const SHAPE_SCALE = [1.25, 1.9, 1.5, 1.55, 1.65, 1.55];
/** The shades of the card colour at 4/4: 0 pale, 1 bright (the colour), 2 deep. */
export const WISP_SHADES = ['pale', 'bright', 'deep'] as const;

/** The `i`th wisp's shape and shade at 4/4: each of the 12 its own pair, each wing all six shapes in all three shades. */
export function wispLook(i: number): { shape: number; shade: number } {
  return { shape: (i + Math.floor(i / 6)) % 6, shade: (i * 2 + Math.floor(i / 6)) % 3 };
}

/** `colour` in `shade` (WISP_SHADES) into `out`: pale towards white, deep with the weaker channels pressed down. */
export function wispShade(colour: Color, shade: number, out: Color): Color {
  if (shade === 0) return out.copy(colour).lerp(WHITE, 0.45);
  if (shade !== 2) return out.copy(colour);
  out.setRGB(colour.r * colour.r, colour.g * colour.g, colour.b * colour.b);
  const top = Math.max(out.r, out.g, out.b, 1e-3);
  return out.multiplyScalar(0.92 / top);
}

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

const VERTEX = `
attribute float size;
attribute vec3 color;
attribute float shape;
attribute float spin;
uniform float uScale;
varying vec3 vColor;
varying float vShape;
varying float vSpin;
varying float vPixels;
void main() {
  vColor = color;
  vShape = shape;
  vSpin = spin;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(-mv.z, 0.05);
  vPixels = gl_PointSize;
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = `
varying vec3 vColor;
varying float vShape;
varying float vSpin;
varying float vPixels;

// the soft round dot: the tails, and the heads below 4/4
float orb(float r) {
  if (r >= 1.0) return 0.0;
  if (r < 0.2) return 1.0;
  if (r < 0.55) return 1.0 - (r - 0.2) / 0.35 * 0.75;
  return 0.25 * (1.0 - (r - 0.55) / 0.45);
}

// a five-point star's signed distance (Inigo Quilez's sdStar5)
float star5(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-0.809016994375, -0.587785252292);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  q.y = -q.y;
  float c = cos(vSpin), s = sin(vSpin);
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  float r = length(q);
  int shape = int(vShape + 0.5);
  float a;
  float hot = 0.0;
  if (shape == 0) {
    a = orb(r);
  } else {
    vec2 d = abs(q);
    float body;
    if (shape == 1) body = 1.0 - smoothstep(0.72, 0.86, sqrt(d.x) + sqrt(d.y)); // four thin rays
    else if (shape == 2) body = 1.0 - smoothstep(0.86, 1.0, d.x / 0.5 + d.y / 0.9); // a tall diamond
    else if (shape == 3) body = exp(-pow((r - 0.6) / 0.14, 2.0)); // a ring
    else if (shape == 4) body = 1.0 - smoothstep(-0.04, 0.04, star5(q, 0.9, 0.42)); // a star
    else if (shape == 5) { // a flower of six petals
      float t = atan(q.y, q.x + 1e-5);
      float edge = 0.38 + 0.52 * abs(cos(3.0 * t));
      body = 1.0 - smoothstep(edge - 0.12, edge, r);
    } else { // a flare: a long thin cross, fainter diagonals, a small soft halo (rays about 2-3 pixels wide)
      float k = clamp(vPixels * 0.15, 6.0, 30.0);
      float cross = exp(-d.y * k) * pow(max(0.0, 1.0 - d.x), 1.2) + exp(-d.x * k) * pow(max(0.0, 1.0 - d.y), 1.2);
      vec2 e = abs(vec2(q.x + q.y, q.x - q.y)) * 0.70710678;
      float diag = exp(-e.y * k * 1.5) * pow(max(0.0, 1.0 - e.x * 1.6), 1.5)
        + exp(-e.x * k * 1.5) * pow(max(0.0, 1.0 - e.y * 1.6), 1.5);
      body = min(1.0, cross + 0.45 * diag + 0.4 * exp(-r * r * 14.0));
    }
    a = shape == 6 ? body : max(body, 0.22 * pow(max(0.0, 1.0 - r), 2.0)); // and a soft glow round a head
    hot = body * exp(-r * r * 10.0) * 0.55; // a white-hot middle
  }
  if (a < 0.01) discard;
  float bright = max(vColor.r, max(vColor.g, vColor.b));
  vec3 colour = mix(vColor, vec3(bright), hot);
  // premultiplied: the colour added, and what is behind dimmed a little by the dot's brightness, so a wisp still shows
  // on bright daylight ground (adding alone washes out there) and glows on dark
  gl_FragColor = vec4(colour * a, min(1.0, a * 0.55 * bright));
}`;

/**
 * Which card kind (1 STR, 2 DEX, 3 INT, 4 STA, 5 golden) each of `wisps` wisps shows for a cape holding `mix` (how many of each):
 * shared out by the cards, each kind coming round by turns, the first half for the right wing and the rest for the left
 * (the wisps go by turns on each wing, `wispPath`), so each wing has the mix. Gold (0) for every one when no cards.
 */
export function wispKinds(mix: readonly number[], wisps: number): number[] {
  const total = mix.reduce((sum, n) => sum + n, 0);
  if (total === 0) return new Array<number>(wisps).fill(0);
  // the order the colours come round: each next the kind most owed its share so far
  const given = new Array<number>(WING_GLOW_KINDS).fill(0);
  const order: number[] = [];
  for (let i = 0; i < wisps; i++) {
    let best = 0, owed = -Infinity;
    for (let k = 0; k < WING_GLOW_KINDS; k++) {
      const n = mix[k] ?? 0;
      if (n === 0) continue;
      const due = (n * (i + 1)) / total - given[k]!;
      if (due > owed + 1e-9) {
        owed = due;
        best = k;
      }
    }
    given[best]!++;
    order.push(best + 1);
  }
  const right = Math.ceil(wisps / 2);
  return order.map((_, i) => order[i % 2 === 0 ? i / 2 : right + (i - 1) / 2]!);
}

/** A kind's colours: the tails' of each shade, the heads' (each paler), and the dust's. */
interface Palette {
  shades: [Color, Color, Color];
  cores: [Color, Color, Color];
  dust: Color;
}

interface Wisp {
  path: WispPath;
  /** Its card kind (1-4; 0 gold): its colour. */
  kind: number;
  /** Where it was in the world, newest first (at most the knobs' `trail`). */
  tail: Vector3[];
  /** Its head's shape and shade (shape 0, bright, below 4/4), and how fast its head turns (radians a second). */
  shape: number;
  shade: number;
  turn: number;
}

const WHITE = new Color(0xffffff);
const head = new Vector3();
const drawSize = new Vector2();

/**
 * One wing cape's wisps. `wings` is the cape's glb scene (where the wisps go round); `holder` the item hung on the back,
 * which holds them. `set` the cards as often as wanted (a change adds or drops wisps), `step` once a frame
 * while the wings are drawn, `release` with the cape.
 */
export class WingGlow {
  private readonly meshes: Mesh[] = [];
  /** By card kind, 0 (none, gold) to `WING_GLOW_KINDS`. */
  private readonly palettes: Palette[] = Array.from({ length: WING_GLOW_KINDS + 1 }, () => ({
    shades: [new Color(), new Color(), new Color()], cores: [new Color(), new Color(), new Color()], dust: new Color(),
  }));
  private box: Box3 | null = null;
  private level: WingGlowLevel = NO_WING_GLOW;
  private knobs: WispKnobs | null = null;
  private wisps: Wisp[] = [];
  private time = 0;
  /** Steps taken: a tail point's own number is `steps - k`, so the dust stays where it fell. */
  private steps = 0;
  /** 2026-11-27: the part of a 60th of a second `step` was given and has not made a tail point of yet. */
  private carry = 0;
  private sparkles = 0;
  private flares = 0;
  private points: Points | null = null;
  private released = false;

  constructor(wings: Object3D, private readonly holder: Object3D) {
    wings.traverse((object) => {
      if ((object as Mesh).isMesh) this.meshes.push(object as Mesh);
    });
  }

  /** The cards shown now. */
  get current(): WingGlowLevel {
    return this.level;
  }

  /** The wisps going round now (for the tests). */
  get wispCount(): number {
    return this.wisps.length;
  }

  /** The points drawn now: the wisps' heads and tails and the sparkle dust (for the tests). */
  get pointCount(): number {
    return this.points?.geometry.drawRange.count ?? 0;
  }

  /** The specks of sparkle dust drawn now (4/4 only; for the tests). */
  get sparkleCount(): number {
    return this.sparkles;
  }

  /** The heads' flares drawn now (4/4 only; for the tests). */
  get flareCount(): number {
    return this.flares;
  }

  set(level: WingGlowLevel): void {
    if (this.released) return;
    const mix = Array.from({ length: WING_GLOW_KINDS }, (_, k) => level.mix[k] ?? 0);
    if (level.count === this.level.count && mix.every((n, k) => n === this.level.mix[k])) return;
    this.level = { count: level.count, mix };
    this.knobs = wispKnobs(level.count);
    const fancy = this.knobs?.fancy === true;
    for (const [kind, palette] of this.palettes.entries()) {
      const colour = new Color(wingGlowColour(kind));
      for (let shade = 0; shade < 3; shade++) {
        wispShade(colour, shade, palette.shades[shade]!);
        palette.cores[shade]!.copy(palette.shades[shade]!).lerp(WHITE, fancy ? 0.3 : 0.55);
      }
      palette.dust.copy(colour).lerp(WHITE, 0.6);
    }
    const count = this.knobs?.count ?? 0;
    if (this.wisps.length > count) this.wisps.length = count;
    for (let i = this.wisps.length; i < count; i++) {
      this.wisps.push({ path: wispPath(i), kind: 0, tail: [], shape: 0, shade: 1, turn: 0 });
    }
    const kinds = wispKinds(mix, count);
    for (const [i, wisp] of this.wisps.entries()) {
      wisp.kind = kinds[i]!;
      const look = fancy ? wispLook(i) : { shape: 0, shade: 1 };
      wisp.shape = look.shape;
      wisp.shade = look.shade;
      wisp.turn = fancy ? (i % 2 === 0 ? 1 : -1) * (0.9 + (i % 3) * 0.7) : 0;
    }
    if (count === 0 && this.points !== null) this.points.geometry.setDrawRange(0, 0);
  }

  /**
   * One frame of `dt` seconds: each wisp moves on round its loop, its tail kept where it was in the world, a tail point
   * every 60th of a second (2026-11-27: whatever the frame rate, and none for a frame with no time, at most
   * `MAX_TAIL_POINTS_A_STEP`); then the points are drawn anew, once.
   */
  step(dt: number): void {
    if (this.released || this.knobs === null || !(dt > 0)) return;
    this.carry = Math.min(this.carry + dt * STEPS_PER_SECOND, MAX_TAIL_POINTS_A_STEP);
    if (this.carry < 1 - 1e-6) return;
    const box = this.wingBox();
    const { speed, trail } = this.knobs;
    while (this.carry >= 1 - 1e-6) {
      this.carry = Math.max(0, this.carry - 1);
      this.time += 1 / STEPS_PER_SECOND;
      this.steps++;
      for (const wisp of this.wisps) {
        wispAt(wisp.path, this.time, speed, box, head);
        // the tail's last point is used again for the new one (no new object a wisp a step)
        const world = (wisp.tail.length >= trail ? wisp.tail.pop()! : new Vector3()).copy(head);
        this.holder.localToWorld(world);
        if (wisp.tail.length > 0 && wisp.tail[0]!.distanceTo(world) > TAIL_BREAK) wisp.tail.length = 0;
        wisp.tail.unshift(world);
      }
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
      geometry.setAttribute('shape', new BufferAttribute(new Float32Array(MAX_WISP_POINTS), 1));
      geometry.setAttribute('spin', new BufferAttribute(new Float32Array(MAX_WISP_POINTS), 1));
      const material = new ShaderMaterial({
        uniforms: { uScale: { value: 400 } },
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
    const shapes = geometry.getAttribute('shape') as BufferAttribute;
    const spins = geometry.getAttribute('spin') as BufferAttribute;
    const knobs = this.knobs!;
    const local = new Vector3();
    // 2026-11-27: the world-to-holder matrix once a draw (`worldToLocal` inverted it again for every point)
    toHolder.copy(this.holder.matrixWorld).invert();
    let n = 0;
    const put = (at: Vector3, c: Color, bright: number, size: number, shape = 0, spin = 0): void => {
      if (n >= MAX_WISP_POINTS) return;
      local.copy(at).applyMatrix4(toHolder);
      positions.setXYZ(n, local.x, local.y, local.z);
      colours.setXYZ(n, c.r * bright, c.g * bright, c.b * bright);
      sizes.setX(n, size);
      shapes.setX(n, shape);
      spins.setX(n, spin);
      n++;
    };
    const between = new Vector3();
    for (const [w, wisp] of this.wisps.entries()) {
      const tail = wisp.tail;
      if (tail.length === 0) continue;
      // the head: a paler, twinkling dot (at 4/4 a spinning shape, swelling as its flare bursts)
      const pulse = 1 + 0.15 * Math.sin(this.time * 7 + w * 1.3);
      const scale = knobs.fancy ? SHAPE_SCALE[wisp.shape]! * (1 + 0.35 * flareBurst(this.time, w)) : 1;
      put(tail[0]!, this.palettes[wisp.kind]!.cores[wisp.shade]!, 1, knobs.size * scale * pulse, wisp.shape, wisp.turn * this.time + w);
      // the tail: WISP_SUB dots a step back to where it was, narrowing and fading to its end
      for (let k = 0; k + 1 < tail.length; k++) {
        for (let j = 1; j <= WISP_SUB; j++) {
          const t = k + j / WISP_SUB;
          const f = 1 - t / knobs.trail; // near 1 by the head, 0 at the tail's end
          between.lerpVectors(tail[k]!, tail[k + 1]!, j / WISP_SUB);
          put(between, this.palettes[wisp.kind]!.shades[wisp.shade]!, 0.6 * f * f, knobs.size * (0.22 + 0.55 * f));
        }
      }
    }
    let flares = 0;
    let sparkles = 0;
    if (knobs.fancy) {
      // 4/4: a starburst flare on each head, turning slowly, bursting bright now and then
      for (const [w, wisp] of this.wisps.entries()) {
        if (wisp.tail.length === 0) continue;
        const burst = flareBurst(this.time, w);
        put(wisp.tail[0]!, this.palettes[wisp.kind]!.cores[wisp.shade]!, 0.75 + 1.1 * burst, knobs.size * FLARE_SCALE * (1 + 0.7 * burst),
          FLARE_SHAPE, (w % 2 === 0 ? 0.35 : -0.35) * this.time + w * 0.4);
        flares++;
      }
      // and the tails shed sparkle dust, a speck every SPARKLE_EVERY steps where the wisp was, scattered round it,
      // twinkling as it drifts down: most four-ray sparkles, some stars, some glinting into small flares
      for (const [w, wisp] of this.wisps.entries()) {
        const tail = wisp.tail;
        for (let k = 1; k < tail.length; k++) {
          const born = this.steps - k;
          if (born % SPARKLE_EVERY !== 0) continue;
          const seed = born * 31 + w * 7;
          const f = Math.min(1, (1 - k / knobs.trail) * 1.6);
          const twinkle = 0.5 + 0.5 * Math.sin(this.time * 13 + born * 1.7 + w * 2.3);
          const sharp = twinkle ** 3; // bright only a moment: a glint
          between.copy(tail[k]!);
          between.x += (hash(seed + 1) - 0.5) * 0.16;
          between.z += (hash(seed + 2) - 0.5) * 0.16;
          between.y -= (0.25 + 0.25 * hash(seed + 3)) * (k / knobs.trail);
          const roll = hash(seed);
          const dust = this.palettes[wisp.kind]!.dust;
          if (roll < 0.15) put(between, dust, (0.25 + 1.2 * sharp) * f, 0.36 * (0.45 + 0.9 * sharp), FLARE_SHAPE, born * 0.37);
          else put(between, dust, (0.3 + 0.8 * sharp) * f, 0.13 * (0.55 + 0.8 * twinkle), roll < 0.4 ? 4 : 1, born * 0.37);
          sparkles++;
        }
      }
    }
    this.flares = flares;
    this.sparkles = sparkles;
    geometry.setDrawRange(0, n);
    positions.needsUpdate = true;
    colours.needsUpdate = true;
    sizes.needsUpdate = true;
    shapes.needsUpdate = true;
    spins.needsUpdate = true;
  }
}
