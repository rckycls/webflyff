// custom (owner 2026-12-21, "Add the wisp effect for dolls ... the bear doll doesn't have this effect, or you can create a
// different effect for it" - "same category just different look"): a Bear Doll cape shows the cards in it as a wing cape
// does (wingGlow.ts), by the same rule - none with no cards, 1/4 to 4/4 more of them, each card kind in its own colour, the
// colours shared out as the cards are - but as a charm, not wisps: small hearts, bear paws, stars and sparkles that float up
// round the wearer in a slow spiral, each swelling in and fading out. At 4/4 every one also has a glint beside it.
//
// No Neuz rule: all the motes are one `Points` draw in the mover's holder (the motes are placed in its space, so they
// turn and walk with the wearer), made with three.js; the shapes are drawn in the fragment shader.

import type { Object3D } from 'three';
import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points,
  ShaderMaterial, Vector2,
} from 'three';
import type { WingGlowLevel } from '../items/wingCards';
import { NO_WING_GLOW, WING_GLOW_KINDS, wingGlowColour } from '../items/wingCards';
import { wispKinds, wispShade } from './wingGlow';

/** The motes for 1/4 to 4/4 cards. */
export const DOLL_MOTES: readonly number[] = [4, 7, 11, 16];
/** What a mote can be, by number: a heart, a bear paw, a star, a four-ray sparkle (the fragment shader's shapes). */
export const DOLL_SHAPES = ['heart', 'paw', 'star', 'sparkle'] as const;
/** At 4/4 each mote also has a glint beside it: a small sparkle (the shader's shape 3). */
export const DOLL_GLINT_SHAPE = 3;
/** The most points a doll draws: every mote and, at 4/4, its glint. */
export const MAX_DOLL_POINTS = DOLL_MOTES[DOLL_MOTES.length - 1]! * 2;

/** What `count` cards (0-4) make: the motes; 0 for none. */
export const dollMotes = (count: number): number => (count <= 0 ? 0 : DOLL_MOTES[Math.min(count, DOLL_MOTES.length) - 1]!);

/** Where a mote is, in the mover's space (metres at scale 1), and how strongly it shows. */
export interface MoteAt {
  x: number;
  y: number;
  z: number;
  /** 0 to 1: swelling in, fading out over its life. */
  fade: number;
}

/** A mote's life in seconds: a little different for each, so they do not rise in step. */
const life = (i: number): number => 3.4 + (i % 3) * 0.45;
const BASE_HEIGHT = 0.5;
const RISE = 1.6;

/**
 * The `i`th mote at `time` seconds: it begins at the wearer's hip, rises and turns in a widening spiral about the body
 * (each at its own start and its own way round), and is gone near the head, to begin again.
 */
export function moteAt(i: number, time: number, out: MoteAt): MoteAt {
  const period = life(i);
  const start = ((i * 0.618034) % 1) * period; // the golden ratio: spread over the turn, however many there are
  const u = ((((time + start) % period) + period) % period) / period;
  const angle = i * 2.399963 + time * (i % 2 === 0 ? 0.9 : -0.75);
  const radius = 0.36 + 0.1 * Math.sin(time * 1.3 + i * 1.9) + 0.18 * u;
  out.x = radius * Math.cos(angle);
  out.z = radius * Math.sin(angle);
  out.y = BASE_HEIGHT + RISE * u + 0.05 * Math.sin(time * 2.1 + i);
  out.fade = Math.sin(Math.PI * u) ** 0.8;
  return out;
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
void main() {
  vColor = color;
  vShape = shape;
  vSpin = spin;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = `
varying vec3 vColor;
varying float vShape;
varying float vSpin;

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
  float body;
  if (shape == 0) { // a heart (the implicit curve (x^2+y^2-1)^3 = x^2 y^3), its edge made even with a cube root
    vec2 p = vec2(q.x * 1.2, q.y * 1.2 + 0.13);
    float f = pow(p.x * p.x + p.y * p.y - 1.0, 3.0) - p.x * p.x * p.y * p.y * p.y;
    float g = sign(f) * pow(abs(f), 0.33333);
    body = 1.0 - smoothstep(-0.1, 0.08, g);
  } else if (shape == 1) { // a bear paw: a wide pad and four toes
    float pad = length((q - vec2(0.0, -0.28)) / vec2(0.55, 0.4)) - 1.0;
    float t1 = length(q - vec2(-0.62, 0.12)) / 0.2 - 1.0;
    float t2 = length(q - vec2(-0.22, 0.5)) / 0.2 - 1.0;
    float t3 = length(q - vec2(0.22, 0.5)) / 0.2 - 1.0;
    float t4 = length(q - vec2(0.62, 0.12)) / 0.2 - 1.0;
    float d = min(min(pad * 0.4, t1 * 0.2), min(min(t2 * 0.2, t3 * 0.2), t4 * 0.2));
    body = 1.0 - smoothstep(-0.03, 0.05, d);
  } else if (shape == 2) { // a star
    body = 1.0 - smoothstep(-0.04, 0.04, star5(q, 0.9, 0.42));
  } else { // four thin rays
    vec2 d = abs(q);
    body = 1.0 - smoothstep(0.72, 0.86, sqrt(d.x) + sqrt(d.y));
  }
  float a = max(body, 0.2 * pow(max(0.0, 1.0 - r), 2.0)); // and a soft glow round it
  float hot = body * exp(-r * r * 8.0) * 0.5; // a white-hot middle
  if (a < 0.01) discard;
  float bright = max(vColor.r, max(vColor.g, vColor.b));
  vec3 colour = mix(vColor, vec3(bright), hot);
  // premultiplied, as the wing wisps: the colour added, and what is behind dimmed a little so it shows on bright ground
  gl_FragColor = vec4(colour * a, min(1.0, a * 0.55 * bright));
}`;

const drawSize = new Vector2();

interface Palette {
  shades: [Color, Color, Color];
}

/** The charm of one Bear Doll on a mover: put in the mover's holder, set the cards by `set`, moved by `step`. */
export class DollGlow {
  private level: WingGlowLevel = NO_WING_GLOW;
  private kinds: number[] = [];
  private readonly palettes: Palette[] = Array.from({ length: WING_GLOW_KINDS + 1 }, () => ({
    shades: [new Color(), new Color(), new Color()] as [Color, Color, Color],
  }));
  private time = 0;
  private points: Points | null = null;
  private released = false;

  constructor(private readonly holder: Object3D) {
    for (const [kind, palette] of this.palettes.entries()) {
      const colour = new Color(wingGlowColour(kind));
      for (let shade = 0; shade < 3; shade++) wispShade(colour, shade, palette.shades[shade]!);
    }
  }

  /** The cards shown now. */
  get current(): WingGlowLevel {
    return this.level;
  }

  /** The motes floating now (for the tests). */
  get moteCount(): number {
    return this.kinds.length;
  }

  /** The points drawn now: the motes and, at 4/4, their glints (for the tests). */
  get pointCount(): number {
    return this.points?.geometry.drawRange.count ?? 0;
  }

  /** The card kind of each mote (for the tests). */
  get moteKinds(): readonly number[] {
    return this.kinds;
  }

  set(level: WingGlowLevel): void {
    if (this.released) return;
    const mix = Array.from({ length: WING_GLOW_KINDS }, (_, k) => level.mix[k] ?? 0);
    if (level.count === this.level.count && mix.every((n, k) => n === this.level.mix[k])) return;
    this.level = { count: level.count, mix };
    this.kinds = wispKinds(mix, dollMotes(level.count));
    if (this.kinds.length === 0 && this.points !== null) this.points.geometry.setDrawRange(0, 0);
  }

  /** `dt` seconds on: the motes rise and turn. */
  step(dt: number): void {
    if (this.released || this.kinds.length === 0) return;
    this.time += Math.min(dt, 0.25);
    this.draw();
  }

  release(): void {
    this.released = true;
    if (this.points === null) return;
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as ShaderMaterial).dispose();
    this.points = null;
  }

  private draw(): void {
    if (this.points === null) {
      const geometry = new BufferGeometry();
      for (const [name, items] of [['position', 3], ['color', 3], ['size', 1], ['shape', 1], ['spin', 1]] as const) {
        geometry.setAttribute(name, new BufferAttribute(new Float32Array(MAX_DOLL_POINTS * items), items));
      }
      const material = new ShaderMaterial({
        uniforms: { uScale: { value: 400 } },
        vertexShader: VERTEX, fragmentShader: FRAGMENT,
        transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation,
        blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      });
      const points = new Points(geometry, material);
      points.name = 'bear doll charm';
      points.frustumCulled = false;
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
    const fancy = this.level.count >= DOLL_MOTES.length;
    const at: MoteAt = { x: 0, y: 0, z: 0, fade: 0 };
    let n = 0;
    const put = (x: number, y: number, z: number, c: Color, bright: number, size: number, shape: number, spin: number): void => {
      if (n >= MAX_DOLL_POINTS) return;
      positions.setXYZ(n, x, y, z);
      colours.setXYZ(n, c.r * bright, c.g * bright, c.b * bright);
      sizes.setX(n, size);
      shapes.setX(n, shape);
      spins.setX(n, spin);
      n++;
    };
    for (const [i, kind] of this.kinds.entries()) {
      moteAt(i, this.time, at);
      const shape = i % DOLL_SHAPES.length;
      const palette = this.palettes[kind]!;
      const colour = palette.shades[(i * 2) % 3]!;
      const sway = shape === 0 || shape === 1 ? 0.35 * Math.sin(this.time * 2.2 + i) : this.time * (i % 2 === 0 ? 1.1 : -1.1) + i;
      const twinkle = 0.85 + 0.15 * Math.sin(this.time * 6 + i * 2.1);
      put(at.x, at.y, at.z, colour, at.fade * twinkle, 0.5 * (0.55 + 0.45 * at.fade), shape, sway);
      if (fancy) {
        const glint = Math.max(0, Math.sin(this.time * 7 + i * 1.7)) ** 3; // bright only a moment
        put(at.x + 0.07, at.y + 0.09, at.z, palette.shades[0]!, at.fade * (0.2 + 1.1 * glint), 0.24 * (0.6 + 0.8 * glint),
          DOLL_GLINT_SHAPE, i * 0.37);
      }
    }
    geometry.setDrawRange(0, n);
    for (const attribute of [positions, colours, sizes, shapes, spins]) attribute.needsUpdate = true;
  }
}
