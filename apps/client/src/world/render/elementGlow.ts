// custom (owner 2026-12-26, "element glow revamp", option B + A): the look of a held weapon with an element. The rules
// (who, how strong) are render/elementGlowRules.ts; this file draws them. Not V15's: the web client's own, made with
// three.js as the wing cape wisps (wingGlow.ts) and the black skins' smoke (weaponSmoke.ts) are.
//
//   the sheen    a see-through copy of each of the weapon's meshes in the element's colour: a light tint over the weapon
//                and a light at its edges. It is the glow's own object in the scene, placed where the mesh is every frame: nothing
//                goes under the weapon and no material a model shares is changed. Its strength is `ElementLook.sheen`.
//   the effects  along the weapon's glow line (the model's sword-trail points, `userData.forces`, as weaponGlow.ts):
//                  all          soft puffs along the line (the halo)
//                  fire         flames that rise, embers above them
//                  water        mist that drifts up, drops that fall
//                  electricity  arcs along the line and off it, a spark at each arc's end
//                  wind         streaks that spiral round the line from hilt to tip
//                  earth        stones that circle the line, dust that falls
//                Flames, embers, mist, drops and dust are left where they were made (a swung weapon leaves them behind);
//                puffs, arcs, streaks and stones stay on the weapon. How many: `ElementLook.step`.
//
// Cost: every weapon's points are one `Points` draw and every arc and streak one ribbon mesh; a sheen is one draw a mesh.
// A weapon keeps at most `MAX_POINTS_PER_WEAPON` points and `MAX_RIBBONS_PER_WEAPON` ribbons.

import type { BufferAttribute as BufferAttributeType, Camera, Object3D, Texture } from 'three';
import {
  AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Group, Mesh, MeshBasicMaterial,
  OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector2, Vector3,
} from 'three';
import type { Vec3 } from '@flyffweb/formats';
import { toWebPosition } from '@flyffweb/formats';
import type { ElementLook } from './elementGlowRules';
import { ELEMENT_COLOURS } from './elementGlowRules';

/** The most points (puffs, sparks, stones and what it left in the world) and ribbons (arcs, streaks) of one weapon. */
export const MAX_POINTS_PER_WEAPON = 40;
export const MAX_RIBBONS_PER_WEAPON = 6;

/** A held weapon with an element: its object (the model's scene, its extras the glow line) and its look. */
export interface ElementWeapon {
  object: Object3D;
  look: ElementLook;
}

const FIRE = 1, WATER = 2, ELEC = 3, WIND = 4, EARTH = 5;
/** The longest frame counted (s): a hidden page's long frame makes no burst. */
const FRAME_MAX = 0.1;
/** Effect sizes go by the glow line's length (m), never under this: a yo-yo's line is a few centimetres. */
const LENGTH_MIN = 0.35;
/** The puffs along a weapon's line. */
const PUFFS = 6;
/** Pieces of a ribbon, and all the points and ribbons drawn at once (every weapon). */
const SEG = 10, POINTS_MAX = 1600, RIBBONS_MAX = 240;

// What is left in the world, by step 1 to 4: how many a second; and each one's life (s).
const FLAMES = [6, 12, 20, 28], FLAME_LIFE = 0.55;
const EMBERS = [0, 2, 4, 6], EMBER_LIFE = 1.2;
const MIST = [3, 5, 7, 9], MIST_LIFE = 1;
const DROPS = [2, 4, 7, 10], DROP_LIFE = 0.8;
const DUST = [2, 4, 6, 8], DUST_LIFE = 0.9;
// What stays on the weapon, by step.
const ARCS = [1, 2, 3, 5], ARC_ON = [0.14, 0.32], ARC_OFF = [0.8, 0.5, 0.3, 0.12], ARC_AGAIN = 0.06;
/** The glows along an arc that is on. */
const ARC_GLOWS = 3;
const STREAKS = [1, 2, 3, 4], STREAK_TIME = 1.1, STREAK_TAIL = 0.55;
const STONES = [2, 4, 6, 8];

const FLAME = 0, EMBER = 1, MIST_KIND = 2, DROP = 3, DUST_KIND = 4;
/** The points' shapes (the fragment shader's): a soft glow, a stone (it covers; the others add), a falling drop, a flame, the halo (a soft glow). */
const SOFT = 0, STONE = 1, STREAK = 2, TONGUE = 3, HALO = 4;
/**
 * How far (m) a glow, a drop and a flame are brought towards the eye for the depth test alone: they show over the weapon
 * they are on (a yoyo's or a knuckle's glow line is inside its body), and stay behind what is further in front. The halo
 * and the stones are tested where they are: the halo shows round the weapon, a stone goes behind it.
 */
const DEPTH_PULL = 0.25;
/** After the water and the cloud sea (0.25, packages/scene/src/world/water.ts), as the old glow's effects (0.45). */
const RENDER_ORDER = 0.45;
/** The most sheen materials kept for the next weapons. */
const SPARE_MAX = 48;

/** Something left in the world. Speeds in m/s; `size` the diameter in m. */
interface Mote {
  owner: Object3D;
  kind: number;
  at: Vector3;
  speed: Vector3;
  age: number;
  life: number;
  size: number;
  /** How fast it falls faster (m/s2). */
  fall: number;
}

/** An arc: on until `until`, then off until it; its path as (along the line 0-1, off it twice, in line lengths). */
interface Arc {
  line: number;
  on: boolean;
  until: number;
  /** When its path is struck again while it is on. */
  again: number;
  path: Float32Array;
}

/** A streak: started at `born`, its turn round the line. */
interface Streak {
  line: number;
  born: number;
  turn: number;
}

interface Stone {
  line: number;
  along: number;
  turn: number;
  way: number;
  reach: number;
  size: number;
  shade: number;
}

/** One line of a weapon in the weapon's own space, from the hilt to the tip, and a direction across it. */
interface Line {
  from: Vector3;
  to: Vector3;
  across: Vector3;
}

interface Held {
  object: Object3D;
  look: ElementLook;
  lines: Line[];
  shells: Array<{ of: Mesh; shell: Mesh<BufferGeometry, ShaderMaterial> }>;
  /** What each world stream is owed (a fraction of one). */
  owed: [number, number];
  arcs: Arc[];
  streaks: Streak[];
  stones: Stone[];
  /** Where its lines are in `placed` this frame. */
  first: number;
}

/** A weapon's line in the world this frame. */
interface Placed {
  from: Vector3;
  along: Vector3;
  length: number;
  /** The length the sizes go by. */
  size: number;
  n1: Vector3;
  n2: Vector3;
}

const SHEEN_VERTEX = `
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalMatrix * normal;
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const SHEEN_FRAGMENT = `
uniform vec3 uColor;
uniform float uStrength;
uniform sampler2D uMap;
uniform float uCut;
uniform float uFlat;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
void main() {
  if (uCut > 0.0 && texture2D(uMap, vUv).a < uCut) discard;
  float facing = abs(dot(normalize(vNormal), normalize(vView)));
  float rim = mix(pow(1.0 - facing, 2.0), 0.35, uFlat);
  float tint = 0.3 * uStrength;
  float edge = rim * uStrength;
  gl_FragColor = vec4(uColor * (tint + 0.95 * edge), min(1.0, tint + 0.6 * edge));
}`;

const POINT_VERTEX = `
attribute vec3 color;
attribute float alpha;
attribute float size;
attribute float shape;
uniform float uScale;
uniform float uPull;
varying vec3 vColor;
varying float vAlpha;
varying float vShape;
void main() {
  vColor = color;
  vAlpha = alpha;
  vShape = shape;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale * projectionMatrix[1][1] / max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
  if (shape < 0.5 || (shape > 1.5 && shape < 3.5)) {
    vec4 near = projectionMatrix * vec4(mv.xyz * max(0.0, 1.0 - uPull / max(length(mv.xyz), 0.001)), 1.0);
    if (near.w > 0.0) gl_Position.z = max(near.z / near.w, -0.999) * gl_Position.w; // not past the near plane
  }
}`;

// premultiplied: a stone gives its colour and its whole cover; a glow its colour and a share of cover, so that on a bright
// background (the town by day) it stays its element's colour, where a glow that only adds turns white
const POINT_FRAGMENT = `
varying vec3 vColor;
varying float vAlpha;
varying float vShape;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  if (vShape < 0.5 || vShape > 3.5) {
    float g = max(0.0, 1.0 - r);
    float k = min(1.0, vAlpha * g * g);
    gl_FragColor = vec4(vColor * k, k * (vShape > 3.5 ? 0.9 : 0.45));
  } else if (vShape < 1.5) {
    float edge = 0.78 + 0.12 * cos(atan(q.y, q.x) * 5.0 + 1.3);
    float cover = vAlpha * (1.0 - smoothstep(edge - 0.14, edge, r));
    if (cover < 0.02) discard;
    float lit = mix(1.15, 0.55, smoothstep(-0.5, 0.6, q.y));
    gl_FragColor = vec4(vColor * lit * cover, cover);
  } else if (vShape < 2.5) {
    float d = length(vec2(q.x * 2.6, q.y));
    float g = max(0.0, 1.0 - d);
    float k = min(1.0, vAlpha * (g * g + 0.6 * pow(g, 6.0)));
    gl_FragColor = vec4(vColor * k, k * 0.45);
  } else {
    // a flame
    float up = 0.5 - 0.5 * q.y;
    float wide = mix(0.62, 0.04, pow(up, 0.8));
    float g = max(0.0, 1.0 - abs(q.x) / wide) * smoothstep(0.0, 0.22, up) * (1.0 - smoothstep(0.75, 1.0, up));
    vec3 core = mix(vColor, vec3(1.0, 0.95, 0.75), g * g * (1.0 - up));
    float k = min(1.0, vAlpha * pow(g, 1.3));
    gl_FragColor = vec4(core * k, k * 0.7);
  }
}`;

const a = new Vector3(), at = new Vector3(), head = new Vector3(), next = new Vector3();
const tangent = new Vector3(), side = new Vector3(), view = new Vector3(), eye = new Vector3(), drawSize = new Vector2();
const rand = (from: number, to: number): number => from + (to - from) * Math.random();

/**
 * Whether an object is drawn: it and everything above it shown, and in the scene `top` is the top of. A held weapon
 * keeps its parent (the hand) when its player is taken out of the scene for the frame (`MoverViews.cull`) or its
 * model is swapped, so its own parent says nothing.
 */
function shown(object: Object3D, top: Object3D): boolean {
  let o = object;
  for (;;) {
    if (!o.visible) return false;
    if (o.parent === null) return o === top;
    o = o.parent;
  }
}

/** The top of the tree an object is in. */
function topOf(object: Object3D): Object3D {
  let o = object;
  while (o.parent !== null) o = o.parent;
  return o;
}

/** The weapon's glow lines in its own space (`forces`: the tip then the hilt, and a second pair for a two-ended weapon). */
function linesOf(object: Object3D): Line[] {
  const forces = object.userData.forces as Vec3[] | undefined;
  if (forces === undefined || forces.length < 2) return [];
  const pairs = [[forces[1]!, forces[0]!]];
  if (forces.length >= 4 && forces[2]![0] !== 0 && forces[3]![0] !== 0) pairs.push([forces[3]!, forces[2]!]);
  const lines: Line[] = [];
  for (const [hilt, tip] of pairs) {
    const from = new Vector3(...toWebPosition(hilt!)), to = new Vector3(...toWebPosition(tip!));
    const along = to.clone().sub(from);
    if (along.lengthSq() < 1e-10) continue;
    // any direction across the line: off the axis the line leans on least
    const axis = Math.abs(along.x) <= Math.abs(along.y) && Math.abs(along.x) <= Math.abs(along.z) ? new Vector3(1, 0, 0)
      : Math.abs(along.y) <= Math.abs(along.z) ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
    lines.push({ from, to, across: new Vector3().crossVectors(along, axis).normalize() });
  }
  return lines;
}

export class ElementGlows {
  private time = 0;
  private readonly held = new Map<Object3D, Held>();
  private motes: Mote[] = [];
  /** How many motes each weapon has left in the world. */
  private readonly left = new Map<Object3D, number>();
  private readonly root = new Group();
  /** The scene the glow is in, as of the last `update`. */
  private top: Object3D = this.root;
  /** The sheen materials of weapons gone, for the next: with none left in use the shader would be built again. */
  private readonly spare: ShaderMaterial[] = [];
  private readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly ribbons: Mesh<BufferGeometry, MeshBasicMaterial>;
  private pointCount = 0;
  private ribbonCount = 0;
  private readonly placed: Placed[] = [];

  constructor(scene: Object3D) {
    this.root.name = 'element glow';
    const geometry = new BufferGeometry();
    for (const [name, items] of [['position', 3], ['color', 3], ['alpha', 1], ['size', 1], ['shape', 1]] as const) {
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(POINTS_MAX * items), items));
    }
    const material = new ShaderMaterial({
      uniforms: { uScale: { value: 400 }, uPull: { value: DEPTH_PULL } },
      vertexShader: POINT_VERTEX, fragmentShader: POINT_FRAGMENT,
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation,
      blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    });
    this.points = new Points(geometry, material);
    this.points.name = 'element glow points';
    this.points.frustumCulled = false;
    this.points.renderOrder = RENDER_ORDER;
    this.points.visible = false;
    this.points.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(drawSize);
      material.uniforms.uScale!.value = drawSize.y / 2;
    };

    const vertices = RIBBONS_MAX * (SEG + 1) * 2;
    const strips = new BufferGeometry();
    strips.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3));
    strips.setAttribute('color', new BufferAttribute(new Float32Array(vertices * 4), 4));
    const index: number[] = [];
    for (let s = 0; s < RIBBONS_MAX; s++) {
      for (let k = 0; k < SEG; k++) {
        const v = (s * (SEG + 1) + k) * 2;
        index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    strips.setIndex(index);
    this.ribbons = new Mesh(strips, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
    this.ribbons.name = 'element glow ribbons';
    this.ribbons.frustumCulled = false;
    this.ribbons.renderOrder = RENDER_ORDER;
    this.ribbons.visible = false;
    this.root.add(this.points, this.ribbons);
    scene.add(this.root);
  }

  /** The weapons glowing now. */
  get glowing(): number {
    return this.held.size;
  }

  /** The weapons with a sheen now (for the tests). */
  get sheens(): number {
    let count = 0;
    for (const held of this.held.values()) if (held.shells.length > 0) count++;
    return count;
  }

  /** A weapon's points now: its puffs, sparks and stones, and what it left in the world (for the tests). */
  pointsOf(weapon: Object3D): number {
    const held = this.held.get(weapon);
    return (this.left.get(weapon) ?? 0) + (held === undefined ? 0 : this.attached(held));
  }

  /** A weapon's ribbons now: its arcs that are on and its streaks (for the tests). */
  ribbonsOf(weapon: Object3D): number {
    const held = this.held.get(weapon);
    return held === undefined ? 0 : held.arcs.filter((arc) => arc.on).length + held.streaks.length;
  }

  /**
   * Once a drawn frame, `dt` seconds after the last: the element weapons held and drawn now. A weapon out of the scene, or
   * hidden, or
   * not among them any more, loses its sheen and what stays on it at once; what it left in the world fades on its own.
   */
  update(weapons: Iterable<ElementWeapon>, dt: number, camera: Camera): void {
    const step = Math.min(Math.max(dt, 0), FRAME_MAX);
    this.time += step;
    const seen = new Set<Object3D>();
    const top = this.top = topOf(this.root);
    this.placed.length = 0;
    for (const { object, look } of weapons) {
      if (!shown(object, top) || seen.has(object)) continue;
      seen.add(object);
      let held = this.held.get(object);
      if (held !== undefined && held.look.element !== look.element) { this.drop(held); held = undefined; }
      if (held === undefined) this.held.set(object, held = this.take(object, look));
      if (held.look.step !== look.step) this.staff(held, look);
      held.look = look;
      object.updateWorldMatrix(true, true);
      this.sheen(held);
    }
    for (const held of [...this.held.values()]) if (!seen.has(held.object)) this.drop(held);
    for (const held of this.held.values()) this.tend(held, step);
    this.age(step);
    this.draw(camera);
  }

  /** A weapon's first frame with this element: its lines, its sheen's shells, what stays on it. */
  private take(object: Object3D, look: ElementLook): Held {
    const held: Held = { object, look, lines: linesOf(object), shells: [], owed: [Math.random(), Math.random()], arcs: [], streaks: [], stones: [], first: 0 };
    const colour = ELEMENT_COLOURS[look.element]!;
    object.traverse((child) => {
      const mesh = child as Mesh & { isSkinnedMesh?: boolean };
      if (!mesh.isMesh || mesh.isSkinnedMesh === true || mesh.geometry.getAttribute('position') === undefined) return;
      const source = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as { map?: Texture | null; alphaTest?: number } | undefined;
      const map = source?.map ?? null;
      const material = this.spare.pop() ?? new ShaderMaterial({
        uniforms: { uColor: { value: new Vector3() }, uStrength: { value: 0 }, uMap: { value: null }, uCut: { value: 0 }, uFlat: { value: 0 } },
        vertexShader: SHEEN_VERTEX, fragmentShader: SHEEN_FRAGMENT,
        transparent: true, depthWrite: false, side: DoubleSide,
        blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      (material.uniforms.uColor!.value as Vector3).set(colour[0], colour[1], colour[2]);
      material.uniforms.uStrength!.value = 0;
      material.uniforms.uMap!.value = map;
      material.uniforms.uCut!.value = map === null ? 0 : source?.alphaTest ?? 0;
      material.uniforms.uFlat!.value = mesh.geometry.getAttribute('normal') === undefined ? 1 : 0;
      const shell = new Mesh(mesh.geometry, material);
      shell.name = 'element sheen';
      shell.renderOrder = RENDER_ORDER;
      shell.matrixAutoUpdate = false;
      shell.matrixWorldAutoUpdate = false;
      shell.frustumCulled = false;
      this.root.add(shell);
      held.shells.push({ of: mesh, shell });
    });
    this.staff(held, look);
    return held;
  }

  /** What stays on the weapon for its step: the arcs' places, the streaks, the stones. */
  private staff(held: Held, look: ElementLook): void {
    const lines = held.lines.length, s = look.step - 1;
    held.arcs = [];
    held.streaks = [];
    held.stones = [];
    if (lines === 0) return;
    if (look.element === ELEC) {
      for (let i = 0; i < ARCS[s]!; i++) held.arcs.push({ line: i % lines, on: false, until: this.time + rand(0, ARC_OFF[s]!), again: 0, path: new Float32Array((SEG + 1) * 3) });
    }
    if (look.element === WIND) {
      for (let i = 0; i < STREAKS[s]!; i++) held.streaks.push({ line: i % lines, born: this.time - (i / STREAKS[s]!) * STREAK_TIME * (1 + STREAK_TAIL), turn: rand(0, 6.28) });
    }
    if (look.element === EARTH) {
      const count = STONES[s]!;
      for (let i = 0; i < count; i++) {
        held.stones.push({
          line: i % lines, along: (i + Math.random()) / count, turn: rand(0, 6.28), way: Math.random() < 0.5 ? -1 : 1,
          reach: rand(0.08, 0.13), size: rand(0.06, 0.1), shade: rand(0.75, 1.1),
        });
      }
    }
  }

  /** The points that stay on the weapon now. */
  private attached(held: Held): number {
    if (held.lines.length === 0) return 0;
    return PUFFS + held.stones.length + held.arcs.filter((arc) => arc.on).length * (1 + ARC_GLOWS) + held.streaks.length;
  }

  /** Takes a weapon's sheen and what stays on it away; what it left in the world stays. */
  private drop(held: Held): void {
    for (const { shell } of held.shells) {
      shell.removeFromParent(); // the geometry is the weapon's own
      shell.material.uniforms.uMap!.value = null; // the weapon's texture is not held on to
      if (this.spare.length < SPARE_MAX) this.spare.push(shell.material);
      else shell.material.dispose();
    }
    this.held.delete(held.object);
  }

  /** The sheen's shells where their meshes are now, at the look's strength. */
  private sheen(held: Held): void {
    const strength = held.look.sheen * (held.look.pulse ? 0.85 + 0.15 * Math.sin(this.time * 2.2) : 1);
    for (const { of, shell } of held.shells) {
      shell.visible = shown(of, this.top);
      shell.matrixWorld.copy(of.matrixWorld);
      shell.material.uniforms.uStrength!.value = strength;
    }
  }

  /** A line of the weapon in the world now. */
  private place(held: Held, line: Line): Placed {
    const world = held.object.matrixWorld;
    const from = new Vector3().copy(line.from).applyMatrix4(world);
    const along = new Vector3().copy(line.to).applyMatrix4(world).sub(from);
    const length = along.length();
    if (length > 1e-9) along.divideScalar(length);
    const n1 = new Vector3().copy(line.across).transformDirection(world);
    const n2 = new Vector3().crossVectors(along, n1).normalize();
    n1.crossVectors(n2, along).normalize();
    return { from, along, length, size: Math.max(LENGTH_MIN, length), n1, n2 };
  }

  /** A point of a placed line: `u` along it (0 the hilt, 1 the tip), `o1` and `o2` off it (m). */
  private on(placed: Placed, u: number, o1: number, o2: number, to: Vector3): Vector3 {
    return to.copy(placed.from).addScaledVector(placed.along, u * placed.length).addScaledVector(placed.n1, o1).addScaledVector(placed.n2, o2);
  }

  /** A frame of a held weapon: what it leaves in the world, and its arcs' turns on and off. */
  private tend(held: Held, step: number): void {
    if (held.lines.length === 0) return;
    const first = this.placed.length;
    for (const line of held.lines) this.placed.push(this.place(held, line));
    held.first = first;
    const { element } = held.look, s = held.look.step - 1;
    const room = (): boolean => (this.left.get(held.object) ?? 0) + this.attached(held) < MAX_POINTS_PER_WEAPON && this.motes.length < POINTS_MAX;
    const make = (stream: 0 | 1, rate: number, kind: number): void => {
      let owed = held.owed[stream] + step * rate;
      for (; owed >= 1; owed--) {
        if (!room()) continue;
        this.leave(held.object, kind, this.placed[first + Math.floor(Math.random() * held.lines.length)]!);
      }
      held.owed[stream] = owed;
    };
    if (element === FIRE) { make(0, FLAMES[s]!, FLAME); make(1, EMBERS[s]!, EMBER); }
    if (element === WATER) { make(0, MIST[s]!, MIST_KIND); make(1, DROPS[s]!, DROP); }
    if (element === EARTH) make(0, DUST[s]!, DUST_KIND);
    for (const arc of held.arcs) {
      if (this.time >= arc.until) {
        arc.on = !arc.on;
        arc.until = this.time + (arc.on ? rand(ARC_ON[0]!, ARC_ON[1]!) : rand(0.04, ARC_OFF[s]!));
        arc.again = 0;
      }
      if (arc.on && this.time >= arc.again) {
        this.strike(arc, arc === held.arcs[0]);
        arc.again = this.time + ARC_AGAIN;
      }
    }
    for (const streak of held.streaks) {
      if (this.time - streak.born > STREAK_TIME * (1 + STREAK_TAIL)) { streak.born = this.time; streak.turn = rand(0, 6.28); }
    }
  }

  /** A new path for an arc: the first runs along the line, the others branch off it. In line lengths. */
  private strike(arc: Arc, main: boolean): void {
    const path = arc.path;
    if (main) {
      for (let k = 0; k <= SEG; k++) {
        const ends = k === 0 || k === SEG ? 0 : 1;
        path.set([0.04 + 0.96 * (k / SEG), ends * rand(-0.075, 0.075), ends * rand(-0.075, 0.075)], k * 3);
      }
      return;
    }
    const from = rand(0.12, 0.85), turn = rand(0, 6.28), reach = rand(0.12, 0.24), run = rand(-0.1, 0.18);
    for (let k = 0; k <= SEG; k++) {
      const f = k / SEG, out = reach * f, bend = k === 0 ? 0 : 0.035;
      path.set([from + run * f, Math.cos(turn) * out + rand(-bend, bend), Math.sin(turn) * out + rand(-bend, bend)], k * 3);
    }
  }

  /** Something new left in the world at a point of the line. */
  private leave(owner: Object3D, kind: number, placed: Placed): void {
    const L = placed.size;
    const where = this.on(placed, rand(0.04, 1), 0, 0, new Vector3());
    const jitter = (reach: number): void => { where.x += rand(-reach, reach) * L; where.y += rand(-reach, reach) * L; where.z += rand(-reach, reach) * L; };
    let speed: Vector3, life: number, size: number, fall = 0;
    if (kind === FLAME) {
      jitter(0.025);
      speed = new Vector3(rand(-0.05, 0.05) * L, rand(0.2, 0.42) * L, rand(-0.05, 0.05) * L);
      life = FLAME_LIFE * rand(0.75, 1.2); size = rand(0.24, 0.4) * L;
    } else if (kind === EMBER) {
      jitter(0.03);
      speed = new Vector3(rand(-0.12, 0.12) * L, rand(0.3, 0.6) * L, rand(-0.12, 0.12) * L);
      life = EMBER_LIFE * rand(0.7, 1); size = rand(0.035, 0.06) * L;
    } else if (kind === MIST_KIND) {
      jitter(0.03);
      speed = new Vector3(rand(-0.03, 0.03) * L, rand(0.03, 0.09) * L, rand(-0.03, 0.03) * L);
      life = MIST_LIFE * rand(0.8, 1.1); size = rand(0.3, 0.46) * L;
    } else if (kind === DROP) {
      jitter(0.05);
      speed = new Vector3(0, -rand(0.1, 0.25) * L, 0);
      life = DROP_LIFE * rand(0.8, 1.1); size = rand(0.16, 0.23) * L; fall = 1.8 * L;
    } else {
      jitter(0.07);
      speed = new Vector3(rand(-0.04, 0.04) * L, -rand(0.1, 0.22) * L, rand(-0.04, 0.04) * L);
      life = DUST_LIFE * rand(0.8, 1.1); size = rand(0.09, 0.15) * L;
    }
    this.motes.push({ owner, kind, at: where, speed, age: 0, life, size, fall });
    this.left.set(owner, (this.left.get(owner) ?? 0) + 1);
  }

  /** The world's motes a frame older; the ones past their life go. */
  private age(step: number): void {
    let kept = 0;
    for (const mote of this.motes) {
      mote.age += step;
      if (mote.age >= mote.life) {
        const count = (this.left.get(mote.owner) ?? 1) - 1;
        count <= 0 ? this.left.delete(mote.owner) : this.left.set(mote.owner, count);
        continue;
      }
      mote.speed.y -= mote.fall * step;
      mote.at.addScaledVector(mote.speed, step);
      this.motes[kept++] = mote;
    }
    this.motes.length = kept;
  }

  private draw(camera: Camera): void {
    const geometry = this.points.geometry;
    const position = geometry.getAttribute('position') as BufferAttributeType, colour = geometry.getAttribute('color') as BufferAttributeType;
    const alpha = geometry.getAttribute('alpha') as BufferAttributeType, size = geometry.getAttribute('size') as BufferAttributeType;
    const shape = geometry.getAttribute('shape') as BufferAttributeType;
    let n = 0;
    const point = (p: Vector3, r: number, g: number, bl: number, al: number, sz: number, sh: number): void => {
      if (n >= POINTS_MAX || al <= 0 || sz <= 0) return;
      position.setXYZ(n, p.x, p.y, p.z); colour.setXYZ(n, r, g, bl); alpha.setX(n, al); size.setX(n, sz); shape.setX(n, sh);
      n++;
    };

    for (const mote of this.motes) {
      const f = mote.age / mote.life, c = ELEMENT_COLOURS[mote.kind === FLAME || mote.kind === EMBER ? FIRE : mote.kind === DUST_KIND ? EARTH : WATER]!;
      if (mote.kind === FLAME) point(mote.at, 1, 0.62 - 0.4 * f, 0.16 - 0.1 * f, Math.min(1, 6 * f) * (1 - f) * 1.15, mote.size * (1 - 0.35 * f), TONGUE);
      else if (mote.kind === EMBER) point(mote.at, 1, 0.82, 0.5, 1 - f, mote.size, SOFT);
      else if (mote.kind === MIST_KIND) point(mote.at, c[0], c[1], c[2], 0.5 * Math.sin(Math.PI * f), mote.size * (0.8 + 0.4 * f), SOFT);
      else if (mote.kind === DROP) point(mote.at, 0.78, 0.9, 1, 1 - 0.6 * f, mote.size, STREAK);
      else point(mote.at, c[0], c[1], c[2], 0.65 * (1 - f), mote.size, SOFT);
    }

    const strips = this.ribbons.geometry;
    const stripAt = strips.getAttribute('position') as BufferAttributeType, stripColour = strips.getAttribute('color') as BufferAttributeType;
    eye.setFromMatrixPosition(camera.matrixWorld);
    let ribbons = 0;
    /** One ribbon: `where(k)` its k-th point (into `head`), `look(k)` its half width (m) and alpha there. */
    const ribbon = (where: (k: number, to: Vector3) => void, r: number, g: number, bl: number, look: (k: number) => [half: number, alpha: number]): void => {
      if (ribbons >= RIBBONS_MAX) return;
      for (let k = 0; k <= SEG; k++) {
        where(k, head);
        where(Math.min(SEG, k + 1), next);
        if (k === SEG) { where(k - 1, a); tangent.subVectors(head, a); } else tangent.subVectors(next, head);
        if (tangent.lengthSq() < 1e-12) tangent.set(0, 1, 0);
        side.crossVectors(tangent, view.subVectors(eye, head));
        side.lengthSq() < 1e-12 ? side.set(1, 0, 0) : side.normalize();
        const [half, al] = look(k);
        const v = (ribbons * (SEG + 1) + k) * 2;
        stripAt.setXYZ(v, head.x + side.x * half, head.y + side.y * half, head.z + side.z * half);
        stripAt.setXYZ(v + 1, head.x - side.x * half, head.y - side.y * half, head.z - side.z * half);
        stripColour.setXYZW(v, r, g, bl, al);
        stripColour.setXYZW(v + 1, r, g, bl, al);
      }
      ribbons++;
    };

    for (const held of this.held.values()) {
      if (held.lines.length === 0) continue;
      const first = held.first;
      const c = ELEMENT_COLOURS[held.look.element]!;
      const sheen = held.look.sheen;
      // the puffs: the halo along the line, biggest at its middle
      for (let i = 0; i < PUFFS; i++) {
        const placed = this.placed[first + (i % held.lines.length)]!;
        const u = (i + 0.5) / PUFFS, band = 0.75 + 0.5 * Math.sin(Math.PI * u);
        this.on(placed, u, 0, 0, at);
        at.addScaledVector(view.subVectors(at, eye).normalize(), 0.08 * placed.size); // behind the weapon: the halo shows round it
        point(at, c[0], c[1], c[2], (0.05 + 0.6 * sheen) * (0.85 + 0.15 * Math.sin(this.time * 3 + i * 1.7)), 0.56 * band * placed.size, HALO);
      }
      for (const stone of held.stones) {
        const placed = this.placed[first + stone.line]!;
        const turn = stone.turn + stone.way * this.time * 1.5, reach = stone.reach * placed.size;
        this.on(placed, (stone.along + this.time * 0.03) % 1, Math.cos(turn) * reach, Math.sin(turn) * reach, at);
        point(at, 0.62 * stone.shade, 0.47 * stone.shade, 0.27 * stone.shade, 1, stone.size * placed.size, STONE);
      }
      for (const arc of held.arcs) {
        if (!arc.on) continue;
        const placed = this.placed[first + arc.line]!, L = placed.size, path = arc.path;
        const where = (k: number, to: Vector3): void => {
          this.on(placed, path[k * 3]!, path[k * 3 + 1]! * L, path[k * 3 + 2]! * L, to);
          to.addScaledVector(view.subVectors(eye, to).normalize(), 0.06 * L); // over the weapon: the line itself is inside it
        };
        ribbon(where, 0.7 + 0.3 * c[0], 0.7 + 0.3 * c[1], 0.55 + 0.3 * c[2], (k) => [(k === 0 || k === SEG ? 0.004 : 0.012) * L, 1]);
        where(SEG, at);
        point(at, c[0], c[1], c[2], 0.9, 0.16 * L, SOFT);
        for (let g = 1; g <= ARC_GLOWS; g++) {
          where(Math.round((g * SEG) / (ARC_GLOWS + 1)), at);
          point(at, c[0], c[1], c[2], 0.45, 0.24 * L, SOFT);
        }
      }
      for (const streak of held.streaks) {
        const placed = this.placed[first + streak.line]!, L = placed.size;
        const lead = (this.time - streak.born) / STREAK_TIME;
        const where = (k: number, to: Vector3): void => {
          const u = Math.min(1, Math.max(0, lead - (k / SEG) * STREAK_TAIL)), turn = u * 13 + streak.turn, reach = 0.1 * L;
          this.on(placed, u, Math.cos(turn) * reach, Math.sin(turn) * reach, to);
        };
        ribbon(where, 0.3 + 0.7 * c[0], 0.3 + 0.7 * c[1], 0.3 + 0.7 * c[2], (k) => {
          const u = lead - (k / SEG) * STREAK_TAIL, tail = 1 - k / SEG;
          return [(0.002 + 0.007 * tail) * L, u < 0 || u > 1 ? 0 : 0.9 * tail];
        });
        where(0, at);
        if (lead >= 0 && lead <= 1) point(at, c[0], c[1], c[2], 0.7, 0.13 * L, SOFT);
      }
    }

    this.pointCount = n;
    this.points.visible = n > 0;
    geometry.setDrawRange(0, n);
    for (const [attribute, items] of [[position, 3], [colour, 3], [alpha, 1], [size, 1], [shape, 1]] as const) {
      attribute.clearUpdateRanges(); attribute.addUpdateRange(0, n * items); attribute.needsUpdate = true;
    }
    this.ribbonCount = ribbons;
    this.ribbons.visible = ribbons > 0;
    strips.setDrawRange(0, ribbons * SEG * 6);
    stripAt.clearUpdateRanges(); stripAt.addUpdateRange(0, ribbons * (SEG + 1) * 2 * 3); stripAt.needsUpdate = true;
    stripColour.clearUpdateRanges(); stripColour.addUpdateRange(0, ribbons * (SEG + 1) * 2 * 4); stripColour.needsUpdate = true;
  }

  /** The points and ribbons drawn in the last frame, every weapon's (for the tests and the preview). */
  get drawn(): { points: number; ribbons: number } {
    return { points: this.pointCount, ribbons: this.ribbonCount };
  }

  /** Takes the glow out of the scene and frees what is its own. */
  dispose(): void {
    for (const held of [...this.held.values()]) this.drop(held);
    this.motes = [];
    this.left.clear();
    this.root.removeFromParent();
    for (const material of this.spare) material.dispose();
    this.spare.length = 0;
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.ribbons.geometry.dispose();
    this.ribbons.material.dispose();
  }
}
