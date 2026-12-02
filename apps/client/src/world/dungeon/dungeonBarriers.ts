// custom (owner 2026-12-02, the daily dungeon's walls; docs/2026-12-02-dungeon-goals.md): the walls the World sends in
// DUNGEON_GOAL drawn as glowing barriers (the owner's choice: "a visible glowing barrier"). No Neuz rule.
//
// Each wall is a see-through curtain standing on its line: its foot follows the land along the line (sampled every half
// metre, a little under it), its top is flat, `HEIGHT` over the lowest land of the line, so it fills the passage and stops
// where the rock rises over it. Purple at the floor fading to blue and to nothing at the top, with slow bands running along
// it and a bright seam on the floor; added light (additive), both sides, never written to the depth buffer. All walls are
// one material; the land's height is read again while any part of it was not loaded yet.

import type { DungeonWall } from '@flyffweb/protocol';
import type { Scene } from 'three';
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial } from 'three';

/** How high the curtain stands over the lowest land of its line. */
export const BARRIER_HEIGHT = 8;
/** The foot's depth under the land, so that no seam of floor shows under it. */
const SINK = 0.3;
/** The land is sampled this often along the line (metres). */
const STEP = 0.5;
const LOW = new Color(0xb040ff);
const HIGH = new Color(0x4080ff);

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// vUv.x: metres along the wall; vUv.y: 0 at the lowest land of the line, 1 at the top
const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  varying vec2 vUv;
  void main() {
    float h = clamp(vUv.y, 0.0, 1.0);
    float fade = pow(1.0 - h, 1.4);
    float bands = 0.5 + 0.5 * sin(vUv.x * 0.9 - uTime * 1.6 + h * 5.0);
    float ripple = 0.5 + 0.5 * sin(vUv.x * 2.7 + uTime * 2.2 - h * 11.0);
    float seam = smoothstep(0.08, 0.0, h);
    float alpha = fade * (0.22 + 0.28 * bands + 0.16 * ripple) + seam * 0.55;
    vec3 colour = mix(uLow, uHigh, clamp(h * 1.2 + 0.2 * (bands - 0.5), 0.0, 1.0));
    gl_FragColor = vec4(colour, alpha);
  }
`;

/** A curtain's points: per sample along the line its foot and top (D3D x, y, z), and the lowest land, or null. */
export interface CurtainShape {
  /** [x, footY, z, topY] per sample, D3D. */
  samples: Array<[number, number, number, number]>;
  floor: number;
  length: number;
}

/**
 * The curtain of `wall` over the land `heightAt` (D3D x/z to y; null where not loaded): null while a sample of the line has
 * no land yet.
 */
export function curtainShape(wall: DungeonWall, heightAt: (x: number, z: number) => number | null): CurtainShape | null {
  const [x1, z1, x2, z2] = wall;
  const length = Math.hypot(x2 - x1, z2 - z1);
  const count = Math.max(1, Math.ceil(length / STEP));
  const points: Array<[number, number, number]> = [];
  let floor = Infinity;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
    const y = heightAt(x, z);
    if (y === null) return null;
    points.push([x, y, z]);
    floor = Math.min(floor, y);
  }
  const top = floor + BARRIER_HEIGHT;
  // where the land rises over the top the curtain closes up (foot = top: nothing drawn there)
  const samples = points.map(([x, y, z]): [number, number, number, number] => [x, Math.min(y - SINK, top), z, top]);
  return { samples, floor, length };
}

function curtainGeometry(shape: CurtainShape): BufferGeometry {
  const { samples, floor, length } = shape;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const last = samples.length - 1;
  samples.forEach(([x, foot, z, top], i) => {
    const along = last === 0 ? 0 : (length * i) / last;
    // the web frame negates D3D's z
    positions.push(x, foot, -z, x, top, -z);
    uvs.push(along, (foot - floor) / BARRIER_HEIGHT, along, (top - floor) / BARRIER_HEIGHT);
    if (i < last) {
      const a = 2 * i;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export class DungeonBarriers {
  readonly group = new Group();
  private readonly material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTime: { value: 0 }, uLow: { value: LOW.clone() }, uHigh: { value: HIGH.clone() } },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    // one draw: three.js draws a see-through two-sided material twice (as the move mark)
    forceSinglePass: true,
  });
  private walls: readonly DungeonWall[] = [];
  private key = '';
  /** The walls whose land was not all loaded yet, by their index. */
  private pending = new Set<number>();
  private readonly meshes = new Map<number, Mesh>();

  constructor(private readonly scene: Scene) {
    this.group.name = 'dungeon barriers';
  }

  /** The walls to draw (none: nothing). The land's height is `heightAt` (D3D). */
  set(walls: readonly DungeonWall[], heightAt: (x: number, z: number) => number | null): void {
    const key = JSON.stringify(walls);
    if (key === this.key) return;
    this.clearMeshes();
    this.key = key;
    this.walls = walls;
    this.pending = new Set(walls.map((_, i) => i));
    if (walls.length === 0) {
      this.group.removeFromParent();
      return;
    }
    this.scene.add(this.group);
    this.build(heightAt);
  }

  /** Each frame: the shimmer's clock (seconds), and the walls whose land came since. */
  update(seconds: number, heightAt: (x: number, z: number) => number | null): void {
    if (this.walls.length === 0) return;
    this.material.uniforms.uTime!.value = seconds % 1000;
    if (this.pending.size > 0) this.build(heightAt);
  }

  /** How many walls are drawn (for the tests). */
  get drawn(): number {
    return this.meshes.size;
  }

  dispose(): void {
    this.clearMeshes();
    this.group.removeFromParent();
    this.material.dispose();
    this.walls = [];
    this.key = '';
  }

  private build(heightAt: (x: number, z: number) => number | null): void {
    for (const i of [...this.pending]) {
      const shape = curtainShape(this.walls[i]!, heightAt);
      if (shape === null) continue;
      this.pending.delete(i);
      const mesh = new Mesh(curtainGeometry(shape), this.material);
      mesh.name = `dungeon barrier ${i + 1}`;
      mesh.renderOrder = 2;
      this.meshes.set(i, mesh);
      this.group.add(mesh);
    }
  }

  private clearMeshes(): void {
    for (const mesh of this.meshes.values()) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.meshes.clear();
    this.pending.clear();
  }
}
