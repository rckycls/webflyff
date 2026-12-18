// The black weapon skins' smoke (custom, owner 2026-12-18: "small black smoke aura coming from everywhere, really subtle",
// then "strands rather than circles", "thinner and different thickness"). Not V15's: the web client's own.
//
// Each held black skin (`HeldItem.smoke`) sends out SMOKE_RATE strands a second from random points on its surface (by
// area). A strand's head rises, leans a little away from the weapon's middle and sways more and more; the last TAIL
// seconds of its path draw as a thin dark ribbon turned to the camera, thinnest and faintest at both ends, each strand
// its own thickness. A strand starts where the weapon was, so a swung weapon leaves its strands behind. All strands are
// one mesh and one draw.

import type { BufferAttribute, Camera, Object3D } from 'three';
import { BufferAttribute as Attribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Vector3 } from 'three';

/** Strands a second from each weapon. */
export const SMOKE_RATE = 10;
/** A strand's life (s). */
export const SMOKE_LIFE = 1.8;
/** How much of a strand's path is drawn (s), how fast its head rises (m/s) and leans out (m/s), its thickness (m). */
const TAIL = 0.7, RISE = 0.17, OUT = 0.05, WIDTH = 0.009;
/** How dark at most (the alpha), and the colour. */
const PEAK = 0.5, SHADE = [0.05, 0.05, 0.055] as const;
/** Pieces of a strand's ribbon, and the strands drawn at once (all weapons). */
const SEG = 14, MAX = 300;
/** Strands owed a weapon at most: a long frame (a hidden page) sends no burst. */
const OWED_MAX = 3;

interface Strand {
  origin: Vector3;
  born: number;
  out: Vector3;
  up: number;
  sway: Vector3;
  sway2: Vector3;
  freq: number;
  phase: number;
  width: number;
}

/** A weapon's triangles by area, in its meshes' own space, for picking a point on its surface. */
interface Surface {
  meshes: Mesh[];
  /** Per triangle: its mesh, its three corners' indices. */
  tris: Int32Array;
  /** The running sum of the triangles' areas. */
  sums: Float64Array;
}

const a = new Vector3(), b = new Vector3(), c = new Vector3(), head = new Vector3(), next = new Vector3();
const tangent = new Vector3(), side = new Vector3(), view = new Vector3(), eye = new Vector3(), mid = new Vector3();

function surfaceOf(weapon: Object3D): Surface {
  const meshes: Mesh[] = [];
  const tris: number[] = [];
  const sums: number[] = [];
  let sum = 0;
  weapon.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const position = mesh.geometry.getAttribute('position') as BufferAttribute | undefined;
    if (position === undefined) return;
    const m = meshes.push(mesh) - 1;
    const index = mesh.geometry.getIndex();
    const count = index === null ? position.count : index.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const [i0, i1, i2] = index === null ? [i, i + 1, i + 2] : [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      a.fromBufferAttribute(position, i0);
      b.fromBufferAttribute(position, i1).sub(a);
      c.fromBufferAttribute(position, i2).sub(a);
      sum += b.cross(c).length() / 2;
      tris.push(m, i0, i1, i2);
      sums.push(sum);
    }
  });
  return { meshes, tris: Int32Array.from(tris), sums: Float64Array.from(sums) };
}

/** A random point on the surface, in the world (the meshes' world matrices as they are). */
function pick(surface: Surface, to: Vector3): Vector3 | null {
  const { sums, tris, meshes } = surface;
  if (sums.length === 0 || sums[sums.length - 1]! <= 0) return null;
  const r = Math.random() * sums[sums.length - 1]!;
  let lo = 0, hi = sums.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sums[m]! < r) lo = m + 1; else hi = m;
  }
  const mesh = meshes[tris[lo * 4]!]!;
  const position = mesh.geometry.getAttribute('position') as BufferAttribute;
  let u = Math.random(), v = Math.random();
  if (u + v > 1) { u = 1 - u; v = 1 - v; }
  a.fromBufferAttribute(position, tris[lo * 4 + 1]!);
  b.fromBufferAttribute(position, tris[lo * 4 + 2]!);
  c.fromBufferAttribute(position, tris[lo * 4 + 3]!);
  to.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v).applyMatrix4(mesh.matrixWorld);
  // the weapon's middle, for the lean away from it
  mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
  mesh.geometry.boundingBox!.getCenter(mid).applyMatrix4(mesh.matrixWorld);
  return to;
}

export class WeaponSmoke {
  private time = 0;
  private strands: Strand[] = [];
  private readonly owed = new WeakMap<Object3D, number>();
  private readonly surfaces = new WeakMap<Object3D, Surface>();
  private readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;

  constructor(scene: Object3D) {
    const vertices = MAX * (SEG + 1) * 2;
    this.positions = new Float32Array(vertices * 3);
    this.colors = new Float32Array(vertices * 4);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Attribute(this.positions, 3));
    geometry.setAttribute('color', new Attribute(this.colors, 4));
    const index: number[] = [];
    for (let s = 0; s < MAX; s++) {
      for (let k = 0; k < SEG; k++) {
        const v = (s * (SEG + 1) + k) * 2;
        index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
    this.mesh.name = 'weapon smoke';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** The strands alive now (for the tests). */
  get count(): number {
    return this.strands.length;
  }

  /** Whether the strands' mesh is drawn now. */
  get drawn(): boolean {
    return this.mesh.visible;
  }

  /** Where the strands alive started (for the tests). */
  origins(): Vector3[] {
    return this.strands.map((s) => s.origin.clone());
  }

  /**
   * Once a drawn frame, `dt` seconds after the last: the black skins held and drawn now (a weapon out of the scene sends
   * none), then the strands placed for `camera`.
   */
  update(weapons: Iterable<Object3D>, dt: number, camera: Camera): void {
    this.time += dt;
    for (const weapon of weapons) {
      if (weapon.parent === null) continue;
      let owed = Math.min(OWED_MAX, (this.owed.get(weapon) ?? Math.random()) + dt * SMOKE_RATE);
      if (owed >= 1) {
        let surface = this.surfaces.get(weapon);
        if (surface === undefined) this.surfaces.set(weapon, surface = surfaceOf(weapon));
        weapon.updateWorldMatrix(true, true);
        for (; owed >= 1; owed--) if (this.strands.length < MAX) this.spawn(surface, owed);
      }
      this.owed.set(weapon, owed);
    }
    this.strands = this.strands.filter((s) => this.time - s.born < SMOKE_LIFE);
    this.draw(camera);
  }

  /** A new strand, `owed - 1` strand-times ago (the frame's strands spread over it). */
  private spawn(surface: Surface, owed: number): void {
    const origin = pick(surface, new Vector3());
    if (origin === null) return;
    const out = origin.clone().sub(mid);
    out.lengthSq() > 1e-12 ? out.normalize().multiplyScalar(OUT * (0.5 + Math.random())) : out.set(0, 0, 0);
    const sway = new Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    const sway2 = new Vector3().crossVectors(sway, new Vector3(0, 1, 0));
    this.strands.push({
      origin, born: this.time - (owed - 1) / SMOKE_RATE, out, up: RISE * (0.7 + 0.6 * Math.random()), sway, sway2,
      freq: 4 + 4 * Math.random(), phase: Math.random() * Math.PI * 2, width: 0.4 + 1.4 * Math.random() ** 2,
    });
  }

  /** A strand's head `s` seconds after it started. */
  private at(strand: Strand, s: number, to: Vector3): Vector3 {
    const grown = s / SMOKE_LIFE;
    to.copy(strand.origin).addScaledVector(strand.out, s);
    to.y += strand.up * s;
    to.addScaledVector(strand.sway, 0.035 * (grown + 0.15) * Math.sin(strand.freq * s + strand.phase));
    return to.addScaledVector(strand.sway2, 0.02 * grown * Math.cos(strand.freq * 0.7 * s + strand.phase * 1.3));
  }

  private draw(camera: Camera): void {
    const count = this.strands.length;
    this.mesh.visible = count > 0;
    if (count === 0) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const positions = this.positions, colors = this.colors;
    for (let i = 0; i < count; i++) {
      const strand = this.strands[i]!;
      const age = this.time - strand.born, life = age / SMOKE_LIFE;
      const fade = PEAK * (life < 0.2 ? life / 0.2 : (1 - life) / 0.8);
      const from = Math.max(0, age - TAIL);
      for (let k = 0; k <= SEG; k++) {
        const u = k / SEG, s = from + (age - from) * u;
        this.at(strand, s, head);
        this.at(strand, Math.min(age, s + 0.02), next);
        tangent.subVectors(next, head);
        if (tangent.lengthSq() < 1e-10) tangent.set(0, 1, 0);
        side.crossVectors(tangent, view.subVectors(eye, head)).normalize();
        const ends = Math.sin(Math.PI * u);
        const half = (strand.width * WIDTH * (0.4 + 0.6 * ends) * (0.6 + life)) / 2;
        const v = (i * (SEG + 1) + k) * 2;
        for (let j = 0; j < 2; j++) {
          const sign = j === 0 ? half : -half;
          positions[(v + j) * 3] = head.x + side.x * sign;
          positions[(v + j) * 3 + 1] = head.y + side.y * sign;
          positions[(v + j) * 3 + 2] = head.z + side.z * sign;
          colors.set([SHADE[0], SHADE[1], SHADE[2], fade * ends], (v + j) * 4);
        }
      }
    }
    const geometry = this.mesh.geometry;
    geometry.setDrawRange(0, count * SEG * 6);
    const position = geometry.getAttribute('position') as BufferAttribute, color = geometry.getAttribute('color') as BufferAttribute;
    position.clearUpdateRanges(); position.addUpdateRange(0, count * (SEG + 1) * 2 * 3); position.needsUpdate = true;
    color.clearUpdateRanges(); color.addUpdateRange(0, count * (SEG + 1) * 2 * 4); color.needsUpdate = true;
  }

  /** Takes the strands out of the scene and frees their buffers. */
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.strands = [];
  }
}
