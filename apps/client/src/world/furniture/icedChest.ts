// custom (owner 2026-12-15): Frozen Kebaras. What stands round the dungeon's four iced chests, all made in code from the
// approved sample (docs/frozen-kebaras/2026-12-15-iced-chests-sample.js of the server repo): ice crystals, a light on the
// ground, a light from inside once the chest is open, and sparkles; a beam from Iced Bang's chests (slow, good, fast
// clear); and for the fast one's, the Aurora Chest, a golden snowflake on the ground, crystals floating round it and
// northern lights behind it. CtrlModels puts one under the control's own root.
//
// It is cheap to draw: everything of a kind is merged into one geometry, and all the sparkles are one point cloud, so a
// chest adds 3 to 7 draw calls closed and one more open. The textures are computed here (no canvas), a few small ones a
// chest, and go with it.
//
// custom (owner 2026-12-16): the opening is a show of a second or so (`openingShow`): the light inside flashes big, the beams
// flare and widen, the sparkles start at the mouth and fly out to their places, the crystals pulse and the light on the
// ground swells. It all moves what is drawn already (scales, opacities, one uniform), so no draw call is added. The items
// that come out of the chest are items/chestPops.ts's.

import {
  AdditiveBlending, BufferGeometry, Color, DataTexture, DoubleSide, Euler, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, Points, Quaternion, RepeatWrapping, RGBAFormat,
  ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import type { Object3D, Texture } from 'three';

/** The chest of the two mid bosses, and Iced Bang's three: after a slow, a good and a fast clear. */
export type IcedKind = 'mid' | 'slow' | 'good' | 'fast';

const KIND_OF_CTRL: ReadonlyMap<number, IcedKind> = new Map([[104, 'mid'], [105, 'slow'], [106, 'good'], [107, 'fast']]);

/** The kind of a control id (CI_FRZ_CHEST01 to 04), null for every other control. */
export const icedKindOf = (ctrl: number): IcedKind | null => KIND_OF_CTRL.get(ctrl) ?? null;

/** How high the land is at x, z beside the chest (metres, in the chest's own frame), above or below the chest's foot. */
export type LandUnder = (x: number, z: number) => number;

/** A standing crystal: x and z (m), height, radius, how far it leans (radians) and which way. */
type Crystal = readonly [number, number, number, number, number, number];

interface Look {
  /** The control's own scale (mdlDyna.inc), which is taken out again: every size here is in metres. */
  k: number;
  /** Pairs of colours: a crystal's foot and its tip. */
  colours: readonly (readonly [string, string])[];
  crystals: readonly Crystal[];
  /** Colour, opacity and width in chest sizes. */
  ground: readonly [string, number, number];
  /** Colour, width and height in chest sizes, and opacity. */
  inside: readonly [string, number, number, number];
  /** Each beam: its width in chest sizes, opacity, colour and height (m). */
  beams: readonly (readonly [number, number, string, number])[];
  /** How many, how far out (chest sizes), how high (m), the smallest size and what is added to it, and the part in gold. */
  sparkles: { count: number; far: number; high: number; size: readonly [number, number]; gold: number };
  aurora: boolean;
}

/** Pairs of crystals left and right of the chest: side and depth in chest sizes, height, radius, lean, way; side 0: one, behind. */
const pairs = (k: number, list: readonly Crystal[]): Crystal[] => list.flatMap(([side, depth, h, r, lean, way]): Crystal[] =>
  side === 0 ? [[0, depth * k, h, r, lean, way]]
    : [[-side * k, depth * k, h, r, lean, -way], [side * k, depth * k, h * 1.04, r, lean, way]]);

const LOOKS: Readonly<Record<IcedKind, Look>> = {
  mid: {
    k: 1.6, colours: [['#0a6fd0', '#8fe9ff']],
    crystals: [
      [-1.2, 0.1, 0.75, 0.15, 0.35, -1.57], [-0.984, -0.5, 1.15, 0.2, 0.22, -2.2], [1.14, -0.45, 1.3, 0.22, 0.25, 2.2],
      [1.296, 0.12, 0.7, 0.14, 0.4, 1.57], [1.14, 0.62, 0.42, 0.1, 0.45, 0.8], [-1.176, 0.62, 0.48, 0.11, 0.4, -0.7],
      [0.2, -0.714, 0.9, 0.17, 0.12, 3.1],
    ],
    ground: ['#4aa8ff', 0.35, 3.2], inside: ['#7fdcff', 1.4, 0.8, 0.6], beams: [],
    sparkles: { count: 14, far: 0.8, high: 2, size: [0.14, 0.22], gold: 0 }, aurora: false,
  },
  slow: {
    k: 2.3, colours: [['#0a5fc8', '#9aeaff']],
    crystals: pairs(2.3, [
      [0.94, -0.3, 2, 0.28, 0.32, 1.9], [0.6, -0.62, 2.7, 0.32, 0.18, 2.6], [0, -0.72, 3.2, 0.36, 0.04, 3.14],
      [1.1, 0.12, 1.1, 0.2, 0.5, 1.57], [1, 0.48, 0.6, 0.13, 0.5, 0.9],
    ]),
    ground: ['#4aa8ff', 0.45, 4.2], inside: ['#7fdcff', 1.5, 0.8, 0.7], beams: [[1.5, 0.5, '#7cc6ff', 14]],
    sparkles: { count: 26, far: 1, high: 4.5, size: [0.16, 0.34], gold: 0 }, aurora: false,
  },
  good: {
    k: 3, colours: [['#0a44c8', '#86e4ff']],
    crystals: pairs(3, [
      [0.98, -0.3, 3.4, 0.42, 0.34, 1.9], [0.62, -0.62, 4.6, 0.5, 0.2, 2.6], [0, -0.72, 5.6, 0.56, 0.04, 3.14],
      [1.15, 0.1, 1.9, 0.3, 0.5, 1.57], [1.02, 0.48, 1, 0.2, 0.5, 0.9], [0.35, -0.7, 3.6, 0.34, 0.14, 2.9],
    ]),
    ground: ['#3aa4ff', 0.5, 5.2], inside: ['#ffb938', 1.5, 0.8, 0.6],
    beams: [[2.4, 0.5, '#2f9dff', 18], [0.9, 0.5, '#ffd870', 18]],
    sparkles: { count: 46, far: 1.15, high: 7.5, size: [0.22, 0.5], gold: 0.45 }, aurora: false,
  },
  fast: {
    k: 3.5, colours: [['#4a12c8', '#f0a8ff'], ['#0a44c8', '#86f0ff'], ['#2a1ac0', '#b8b0ff']],
    crystals: pairs(3.5, [
      [0.98, -0.3, 4.2, 0.48, 0.36, 1.9], [0.64, -0.62, 6, 0.6, 0.22, 2.6], [0, -0.74, 7.6, 0.72, 0.03, 3.14],
      [1.2, 0.06, 2.6, 0.36, 0.5, 1.57], [1.3, -0.4, 3.2, 0.36, 0.5, 1.9], [1.06, 0.5, 1.3, 0.24, 0.5, 0.9],
      [0.34, -0.72, 4.9, 0.42, 0.14, 2.9], [1.36, 0.3, 1.5, 0.22, 0.6, 1.4],
    ]),
    ground: ['#9a6bff', 0.55, 6.2], inside: ['#ffc23c', 1.9, 1, 0.85],
    beams: [[3, 0.5, '#8a4bff', 22], [1.9, 0.45, '#36d0ff', 22], [0.9, 0.75, '#ffd45a', 22]],
    sparkles: { count: 90, far: 1.5, high: 9, size: [0.24, 0.62], gold: 0.55 }, aurora: true,
  },
};

/** The beam's opacity with the lid shut and open, the part it pulses by, and the seconds of a pulse. */
const BEAM_SHUT = 0.5, BEAM_OPEN = 0.75, BEAM_PULSE = 0.1, PULSE_SECONDS = 5;
/** The seconds the light takes to come out, about the lid's. */
const OPEN_SECONDS = 0.9;
/** The opening's show: the flash's seconds, the sparkles' flight out of the mouth, and the crystals' pulse. */
const FLASH_SECONDS = 0.75, BURST_SECONDS = 0.9, PULSE_AGE = 1.3;

/**
 * What the opening looks like `age` seconds after the chest was told to open (negative: shut): `flash` 0 to 1 (up in 80 ms, then
 * down), `burst` 1 to 0 (the sparkles' share of the way back to the mouth), `pulse` -1 to 1 (the crystals' swell, dying away).
 */
export function openingShow(age: number): { flash: number; burst: number; pulse: number } {
  if (!(age >= 0)) return { flash: 0, burst: 0, pulse: 0 };
  const flash = age < 0.08 ? age / 0.08 : Math.max(0, 1 - (age - 0.08) / FLASH_SECONDS) ** 2;
  const burst = Math.max(0, 1 - age / BURST_SECONDS) ** 2;
  const pulse = Math.max(0, 1 - age / PULSE_AGE) * Math.sin(age * Math.PI * 2 * 3);
  return { flash, burst, pulse };
}
/** The seconds the floating crystals take round the chest, and the curtains' texture to pass once. */
const CIRCLE_SECONDS = 48, DRIFT_SECONDS = 36;
const FLOATING = 9;
const CURTAIN_COLOURS = ['#2affa0', '#28d8ff', '#5a7cff', '#b04bff', '#ff6ad8'].map((c) => new Color(c));

/** A row of random numbers 0 to 1, always the same: two chests of a kind look alike. */
function randomRow(): () => number {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** A white texture whose opacity is `alpha( u, v )`, u to the right and v up, both 0 to 1 at the texel's middle. */
function whiteTexture(width: number, height: number, alpha: (u: number, v: number) => number): DataTexture {
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[(y * width + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, alpha((x + 0.5) / width, (y + 0.5) / height))));
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** A value between stops `[at, value]` in rising order, as a canvas gradient has it. */
function gradient(stops: readonly (readonly [number, number])[], at: number): number {
  for (let i = 1; i < stops.length; i++) {
    const [a, from] = stops[i - 1]!, [b, to] = stops[i]!;
    if (at <= b) return from + (to - from) * Math.max(0, (at - a) / (b - a));
  }
  return stops.at(-1)![1];
}

/** A soft round light. */
const softTexture = (): DataTexture => whiteTexture(64, 64, (u, v) =>
  gradient([[0, 1], [0.35, 0.45], [1, 0]], Math.hypot(u - 0.5, v - 0.5) * 2));

/** A star of four long rays and four short ones, each a thin diamond that fades to its ends. */
const starTexture = (): DataTexture => whiteTexture(64, 64, (u, v) => {
  const x = (u - 0.5) * 128, y = (v - 0.5) * 128, d = Math.SQRT1_2;
  let alpha = 0;
  for (const [along, across, length, width] of [
    [x, y, 62, 3.2], [y, x, 62, 3.2], [(x + y) * d, (y - x) * d, 30, 2], [(x - y) * d, (x + y) * d, 30, 2],
  ] as const) {
    const left = 1 - Math.abs(along) / length;
    if (left <= 0) continue;
    const part = left * Math.min(1, Math.max(0, (width * left - Math.abs(across)) / 2 + 0.5));
    alpha += part * (1 - alpha);
  }
  return alpha;
});

/** The beam: brightest at its foot, gone at its top, soft at its sides. */
const beamTexture = (): DataTexture => whiteTexture(32, 128, (u, v) =>
  gradient([[0, 0.85], [0.25, 0.4], [1, 0]], v) * gradient([[0, 0], [0.3, 1], [0.7, 1], [1, 0]], u));

/** The northern lights: folds side by side, brightest near the foot, a wavy top. It repeats to the side. */
const curtainTexture = (): DataTexture => {
  const texture = whiteTexture(256, 128, (u, v) => {
    const turn = u * Math.PI * 2, down = 1 - v;
    const fold = 0.62 + 0.38 * Math.sin(turn * 6) * Math.sin(turn * 2 + 1);
    const top = 0.08 + 0.12 * Math.sin(turn * 2);
    return down < top ? 0 : gradient([[0, 0], [0.55, 0.55 * fold], [0.9, 0.95 * fold], [1, 0]], (down - top) / (1 - top));
  });
  texture.wrapS = RepeatWrapping;
  return texture;
};

/** The snowflake in three rings. Six arms, so a sixth of it is worked out and turned round. */
const flakeTexture = (): DataTexture => {
  const toLine = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
  };
  const texture = whiteTexture(512, 512, (u, v) => {
    const px = (u - 0.5) * 512, py = (v - 0.5) * 512, r = Math.hypot(px, py);
    if (r > 254) return 0;
    const sixth = Math.PI / 3, way = Math.atan2(px, py), turned = Math.abs(way - Math.round(way / sixth) * sixth);
    const x = Math.sin(turned) * r, y = Math.cos(turned) * r; // beside its arm, which points up; the arm is the same both sides
    let edge = Infinity; // how far outside the nearest line's own width
    for (const [ring, width] of [[244, 5], [226, 2.5], [120, 2.5]] as const) edge = Math.min(edge, Math.abs(r - ring) - width / 2);
    edge = Math.min(edge, toLine(x, y, 0, 0, 0, 214) - 2.5);
    for (const [at, length] of [[70, 30], [120, 46], [168, 34]] as const) {
      edge = Math.min(edge, toLine(x, y, 0, at, length * 0.8, at + length * 0.6) - 2.5);
    }
    return edge <= 0 ? 1 : Math.max(1 - edge, 0.45 * Math.exp(-((edge / 5) ** 2))); // the line, and its glow
  });
  texture.anisotropy = 4;
  return texture;
};

/** The points and colours of one merged geometry. */
class Faces {
  readonly points: number[] = [];
  readonly colours: number[] = [];
  private readonly at = new Vector3();

  /**
   * A six-sided crystal `h` high, its foot at `matrix`' origin: dark at the foot, bright at the tip, each side in its own
   * shade; `both`: pointed at both ends.
   */
  crystal(matrix: Matrix4, h: number, r: number, [deep, tip]: readonly [string, string], both = false): void {
    const foot = new Color(deep), top = new Color(tip), colour = new Color();
    const low = both ? h * 0.34 : 0, high = both ? h * 0.6 : h * 0.68, lowRadius = both ? r : r * 0.8;
    const ring = (y: number, radius: number, i: number): [number, number, number] => {
      const a = (i / 6) * Math.PI * 2;
      return [Math.cos(a) * radius, y, Math.sin(a) * radius];
    };
    const put = (point: readonly [number, number, number], up: number, shade: number): void => {
      this.points.push(...this.at.set(...point).applyMatrix4(matrix).toArray());
      colour.copy(foot).lerp(top, up).multiplyScalar(Math.min(1.12, shade));
      this.colours.push(colour.r, colour.g, colour.b);
    };
    for (let i = 0; i < 6; i++) {
      const shade = 0.72 + 0.5 * Math.abs(Math.sin(i * 1.9 + 0.6));
      const a0 = ring(low, lowRadius, i), a1 = ring(low, lowRadius, i + 1), b0 = ring(high, r, i), b1 = ring(high, r, i + 1);
      put(a0, 0.1, shade); put(b0, 0.55, shade); put(b1, 0.55, shade);
      put(a0, 0.1, shade); put(b1, 0.55, shade); put(a1, 0.1, shade);
      put(b0, 0.6, shade * 1.18); put([r * 0.12, h, 0], 1, shade * 1.3); put(b1, 0.6, shade * 1.18);
      if (both) { put(a0, 0.1, shade * 0.8); put(a1, 0.1, shade * 0.8); put([0, 0, 0], 0, shade * 0.7); }
    }
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colours, 3));
    return geometry;
  }
}

/** Four-cornered sheets with a texture, a colour and an opacity a corner, in one geometry. */
class Sheets {
  private readonly points: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colours: number[] = [];
  private readonly index: number[] = [];

  corner(point: readonly number[], uv: readonly [number, number], colour: Color, alpha: number): number {
    this.points.push(point[0]!, point[1]!, point[2]!);
    this.uvs.push(...uv);
    this.colours.push(colour.r, colour.g, colour.b, alpha);
    return this.points.length / 3 - 1;
  }

  /** The face of four corners: two at the foot, two above them. */
  face(a: number, b: number, aboveA: number, aboveB: number): void {
    this.index.push(a, aboveA, b, aboveA, aboveB, b);
  }

  /** A square sheet `size` wide that lies on the land, `lift` above it: in pieces, as the land's triangles are 2 m wide. */
  onLand(size: number, lift: number, land: LandUnder, colour: Color, alpha: number): void {
    const pieces = Math.ceil(size / 0.75);
    for (let j = 0; j <= pieces; j++) {
      for (let i = 0; i <= pieces; i++) {
        const u = i / pieces, v = j / pieces, x = (u - 0.5) * size, z = (v - 0.5) * size;
        const here = this.corner([x, land(x, z) + lift, z], [u, v], colour, alpha);
        if (i > 0 && j > 0) this.face(here - pieces - 2, here - pieces - 1, here - 1, here);
      }
    }
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colours, 4));
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** The beams: three sheets each, turned against each other round the middle. */
function beamGeometry(look: Look): BufferGeometry {
  const sheets = new Sheets();
  for (const [width, opacity, name, height] of look.beams) {
    const colour = new Color(name), half = width * look.k * 0.62 / 2, low = look.k * 0.5;
    for (const turn of [0, 1.05, 2.1]) {
      const x = Math.cos(turn) * half, z = -Math.sin(turn) * half;
      const corner = (side: number, up: number): number =>
        sheets.corner([x * side, low + height * up, z * side], [(side + 1) / 2, up], colour, opacity);
      sheets.face(corner(-1, 0), corner(1, 0), corner(-1, 1), corner(1, 1));
    }
  }
  return sheets.geometry();
}

/** The snowflake twice on the ground: a violet glow, the golden one over it. */
function flakeGeometry(k: number, land: LandUnder): BufferGeometry {
  const sheets = new Sheets();
  sheets.onLand(k * 3.5, 0.1, land, new Color('#6a3cff'), 0.5);
  sheets.onLand(k * 3.5, 0.12, land, new Color('#ffe08a'), 0.95);
  return sheets.geometry();
}

/** The light on the ground round the chest. */
function groundGeometry({ k, ground: [name, opacity, width] }: Look, land: LandUnder): BufferGeometry {
  const sheets = new Sheets();
  sheets.onLand(k * width, 0.06, land, new Color(name), opacity);
  return sheets.geometry();
}

/** Two waving curtains behind the chest, one over the other, green to blue to violet. */
function curtainGeometry(k: number): BufferGeometry {
  const sheets = new Sheets(), steps = 60, colour = new Color();
  for (const [radius, height, foot, opacity, phase] of [[2.1 * k, 7.5, 2.2, 0.8, 0], [2.6 * k, 9.5, 3.4, 0.6, 1.3]] as const) {
    let before: [number, number] | null = null;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, a = Math.PI * (0.5 - 1.15 / 2) + Math.PI * 1.15 * f;
      const r = radius * (1 + 0.1 * Math.sin(f * 13 + phase));
      const x = Math.cos(a) * r, z = -Math.sin(a) * r * 0.75, y = foot + 0.45 * Math.sin(f * 9 + phase);
      const part = f * 4, first = Math.min(3, Math.floor(part));
      colour.copy(CURTAIN_COLOURS[first]!).lerp(CURTAIN_COLOURS[first + 1]!, part - first);
      const alpha = opacity * Math.min(1, Math.sin(f * Math.PI) * 2.2); // it fades out at its two ends
      const here: [number, number] = [
        sheets.corner([x, y, z], [f * 2, 0], colour, alpha), sheets.corner([x * 1.05, y + height, z * 1.05], [f * 2, 1], colour, alpha),
      ];
      if (before !== null) sheets.face(before[0], here[0], before[1], here[1]);
      before = here;
    }
  }
  return sheets.geometry();
}

/** The sparkles: where each is, how big, its colour and where in its twinkle it starts. */
function sparkleGeometry(look: Look, kind: IcedKind, random: () => number): BufferGeometry {
  const { count, far, high, size, gold } = look.sparkles;
  const points: number[] = [], colours: number[] = [], sizes: number[] = [], phases: number[] = [];
  const golden = new Color('#ffe08a'), icy = new Color('#dff8ff');
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2, d = (0.35 + random() * far) * look.k;
    const y = kind === 'mid' ? random() * high + 0.2 : random() * random() * high + 0.3;
    points.push(Math.cos(a) * d, y, -Math.sin(a) * d * 0.8);
    sizes.push(size[0] + random() * size[1]);
    colours.push(...(random() < gold ? golden : icy).toArray());
    phases.push(random() * Math.PI * 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  geometry.setAttribute('size', new Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('phase', new Float32BufferAttribute(phases, 1));
  return geometry;
}

/** A sparkle is `size` metres wide wherever it is; it swells and fades at its own pace, never quite out. */
const SPARKLE_VERTEX = /* glsl */ `
attribute float size;
attribute float phase;
attribute vec3 color;
uniform float time;
uniform float height;
uniform float burst;
uniform vec3 mouth;
varying vec3 vColour;
varying float vLight;
void main() {
  float turn = 0.5 + 0.5 * sin(time * (1.3 + 0.9 * fract(phase * 1.7)) + phase);
  vLight = 0.25 + 0.75 * turn * turn;
  vColour = color;
  vec3 at = mix(position, mouth, burst);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
  float scale = length(modelMatrix[0].xyz);
  gl_PointSize = size * scale * (0.7 + 0.3 * turn) * (1.0 + 1.6 * burst) * projectionMatrix[1][1] * height * 0.5 / gl_Position.w;
}`;
const SPARKLE_FRAGMENT = /* glsl */ `
uniform sampler2D star;
varying vec3 vColour;
varying float vLight;
void main() {
  gl_FragColor = vec4(vColour, texture2D(star, gl_PointCoord).a * vLight * 0.9);
  #include <colorspace_fragment>
}`;

const buffer = new Vector2();

export class IcedChest {
  readonly root: Object3D = new Group();
  private readonly beam: MeshBasicMaterial | null = null;
  private beamMesh: Mesh | null = null;
  private groundMesh: Mesh | null = null;
  private crystalMesh: Mesh | null = null;
  private readonly inside: Sprite;
  private readonly insideOpacity: number;
  private readonly insideSize: readonly [number, number];
  private readonly floating: Mesh | null = null;
  private readonly curtains: Texture | null = null;
  private readonly sparkles: ShaderMaterial;
  private readonly owned: Array<{ dispose(): void }> = [];
  /** When it was first drawn open; null while it is shut. */
  private openedAt: number | null = null;

  /** `land`: flat unless given. The light and the snowflake lie on it, and the crystals stand in it. */
  constructor(kind: IcedKind, land: LandUnder = () => 0) {
    const look = LOOKS[kind], { k } = look;
    const random = randomRow();
    this.root.name = `iced chest ${kind}`;
    this.root.scale.setScalar(1 / k); // the control's root is k times as big: everything in here is in metres

    this.crystalMesh = this.add('crystals', this.crystals(look, random, land), this.ice(0.95), 0);

    const soft = this.own(softTexture());
    const glow = this.sheet(soft, 1);
    glow.blending = AdditiveBlending;
    this.groundMesh = this.add('ground', groundGeometry(look, land), glow, 0);

    const [colour, width, height, opacity] = look.inside;
    this.insideOpacity = opacity;
    this.insideSize = [k * width, k * height];
    this.inside = new Sprite(this.own(new SpriteMaterial({
      map: soft, color: colour, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false,
    })));
    this.inside.name = 'inside';
    this.inside.position.y = k * 0.62;
    this.inside.scale.set(k * width, k * height, 1);
    this.inside.renderOrder = 20;
    this.inside.visible = false;
    this.root.add(this.inside);

    if (look.beams.length > 0) {
      this.beam = this.sheet(this.own(beamTexture()), BEAM_SHUT);
      this.beamMesh = this.add('beam', beamGeometry(look), this.beam, 10);
    }
    if (look.aurora) {
      this.add('flake', flakeGeometry(k, land), this.sheet(this.own(flakeTexture()), 1), 5);
      this.floating = this.add('floating', this.floatingCrystals(look, random), this.ice(0.97), 12);
      this.curtains = this.own(curtainTexture());
      this.add('curtains', curtainGeometry(k), this.sheet(this.curtains, 1), 3);
    }

    this.sparkles = this.own(new ShaderMaterial({
      uniforms: {
        time: { value: 0 }, height: { value: 1 }, star: { value: this.own(starTexture()) }, burst: { value: 0 },
        mouth: { value: new Vector3(0, k * 0.62, 0) },
      },
      vertexShader: SPARKLE_VERTEX, fragmentShader: SPARKLE_FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    const cloud = new Points(this.own(sparkleGeometry(look, kind, random)), this.sparkles);
    cloud.name = 'sparkles';
    cloud.renderOrder = 20;
    cloud.onBeforeRender = (renderer) => { // a point's size is in pixels of what it is drawn on
      this.sparkles.uniforms.height!.value = renderer.getDrawingBufferSize(buffer).y;
    };
    this.root.add(cloud);
    this.update(0, false);
  }

  /** Moves it on to `seconds` (a clock that only runs forward); `opened`: the chest was told to open. */
  update(seconds: number, opened: boolean): void {
    if (!opened) this.openedAt = null;
    else this.openedAt ??= seconds;
    const light = this.openedAt === null ? 0 : Math.min(1, (seconds - this.openedAt) / OPEN_SECONDS);
    const show = openingShow(this.openedAt === null ? -1 : seconds - this.openedAt);
    this.inside.visible = light > 0;
    this.inside.material.opacity = Math.min(1, this.insideOpacity * light + 0.55 * show.flash);
    this.inside.scale.set(this.insideSize[0] * (1 + 1.2 * show.flash), this.insideSize[1] * (1 + 1.6 * show.flash), 1);
    if (this.beam !== null) {
      const pulse = 1 + BEAM_PULSE * Math.sin(seconds * Math.PI * 2 / PULSE_SECONDS);
      this.beam.opacity = Math.min(1, (BEAM_SHUT + (BEAM_OPEN - BEAM_SHUT) * light) * pulse * (1 + 0.8 * show.flash));
    }
    this.beamMesh?.scale.set(1 + 0.6 * show.flash, 1 + 0.25 * show.flash, 1 + 0.6 * show.flash);
    this.groundMesh?.scale.set(1 + 0.35 * show.flash, 1, 1 + 0.35 * show.flash);
    this.crystalMesh?.scale.set(1, 1 + 0.07 * show.pulse, 1);
    this.sparkles.uniforms.burst!.value = show.burst;
    if (this.floating !== null) {
      this.floating.rotation.y = (seconds / CIRCLE_SECONDS % 1) * Math.PI * 2;
      this.floating.position.y = 0.18 * Math.sin(seconds * 1.1);
    }
    if (this.curtains !== null) this.curtains.offset.x = seconds / DRIFT_SECONDS % 1;
    this.sparkles.uniforms.time!.value = seconds % 3600;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const resource of this.owned.splice(0)) resource.dispose();
  }

  private own<T extends { dispose(): void }>(resource: T): T {
    this.owned.push(resource);
    return resource;
  }

  private add(name: string, geometry: BufferGeometry, material: MeshBasicMaterial, order: number): Mesh {
    const mesh = new Mesh(this.own(geometry), this.own(material));
    mesh.name = name;
    mesh.renderOrder = order;
    this.root.add(mesh);
    return mesh;
  }

  /** The crystals' ice: each corner's own colour, hardly see-through. */
  private ice(opacity: number): MeshBasicMaterial {
    return new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, side: DoubleSide, forceSinglePass: true, fog: false });
  }

  /** A see-through sheet with a texture, each corner its own colour and opacity. */
  private sheet(map: Texture, opacity: number): MeshBasicMaterial {
    return new MeshBasicMaterial({
      map, vertexColors: true, transparent: true, opacity, depthWrite: false, side: DoubleSide, forceSinglePass: true, fog: false,
    });
  }

  private crystals(look: Look, random: () => number, land: LandUnder): BufferGeometry {
    const faces = new Faces();
    look.crystals.forEach(([x, z, h, r, lean, way], i) => {
      const turn = new Quaternion().setFromEuler(new Euler(Math.cos(way) * lean, 0, -Math.sin(way) * lean))
        .multiply(new Quaternion().setFromEuler(new Euler(0, random() * 3, 0)));
      const foot = land(x, z) - 0.08 - r * 0.8 * Math.sin(lean); // in the ground, the lifted edge of a leaning one too
      faces.crystal(new Matrix4().compose(new Vector3(x, foot, z), turn, new Vector3(1, 1, 1)), h, r, look.colours[i % look.colours.length]!);
    });
    return faces.geometry();
  }

  private floatingCrystals(look: Look, random: () => number): BufferGeometry {
    const faces = new Faces();
    for (let i = 0; i < FLOATING; i++) {
      const a = i / FLOATING * Math.PI * 2 + 0.3, h = 1 + 0.5 * random();
      const at = new Vector3(Math.cos(a) * look.k * 1.32, 3.1 + 1.1 * Math.sin(i * 2.3), -Math.sin(a) * look.k * 1.05);
      const turn = new Quaternion().setFromEuler(new Euler(0.25, random() * 3, 0.22));
      faces.crystal(new Matrix4().compose(at, turn, new Vector3(1, 1, 1)), h, 0.2, look.colours[i % look.colours.length]!, true);
    }
    return faces.geometry();
  }
}
