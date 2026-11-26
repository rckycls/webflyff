// custom (owner 2026-11-26, wing cape cards, items/wingCards.ts): the wings of a wing cape glow more with each card in it,
// in the colour of the card kind it holds most of. The owner picked "A. Mix" from the samples:
//   1/4  the wings lit faintly from inside
//   2/4  brighter, a slow pulse, and a soft glowing outline (a halo)
//   3/4  stronger again, and light specks drifting up off the feathers
//   4/4  a second, wider outline, a fast pulse and many specks
// No Neuz rule: the three parts are drawn the way three.js can.
//   - The inner light adds the glow colour to the wing's own colour, by its brightness (the material's fragment shader).
//   - A halo is a copy of the wing mesh on the same skeleton, each vertex pushed out from the mesh's middle, drawn adding
//     its colour. It is drawn in the opaque pass after the world (render order 1) and before the wings (2), so the solid
//     feathers cover it: it shows only past the wing edges and through the gaps between feathers.
//   - The specks are one Points object in the holder's space, each made at a random wing vertex.

import type { Material, Mesh, Object3D, SkinnedMesh as SkinnedMeshType, WebGLProgramParametersWithUniforms } from 'three';
import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Mesh as MeshClass,
  MeshBasicMaterial, Points, PointsMaterial, RGBAFormat, SkinnedMesh, Vector3,
} from 'three';
import type { WingGlowLevel } from '../items/wingCards';
import { NO_WING_GLOW, wingGlowColour } from '../items/wingCards';

/** What a card count draws. */
export interface WingGlowKnobs {
  /** The inner light's strength (0 none). */
  inner: number;
  /** How far the pulse swings the light (0 none, 0.3 = 70% to 130%), and how many pulses a second. */
  pulse: number;
  pulseSpeed: number;
  /** The halos: each one's push out from the wing's middle (model units) and its opacity. */
  halos: ReadonlyArray<readonly [push: number, opacity: number]>;
  /** Specks made a second, and their size. */
  sparkRate: number;
  sparkSize: number;
}

const NONE: WingGlowKnobs = { inner: 0, pulse: 0, pulseSpeed: 1, halos: [], sparkRate: 0, sparkSize: 0 };

/** "A. Mix" by card count (the samples of 2026-11-26). */
const MIX: readonly WingGlowKnobs[] = [
  { inner: 0.15, pulse: 0, pulseSpeed: 0.5, halos: [], sparkRate: 0, sparkSize: 0.24 },
  { inner: 0.25, pulse: 0.15, pulseSpeed: 0.6, halos: [[0.02, 0.45]], sparkRate: 0, sparkSize: 0.24 },
  { inner: 0.35, pulse: 0.2, pulseSpeed: 0.8, halos: [[0.025, 0.6]], sparkRate: 10, sparkSize: 0.3 },
  { inner: 0.5, pulse: 0.3, pulseSpeed: 1.2, halos: [[0.025, 0.8], [0.06, 0.4]], sparkRate: 26, sparkSize: 0.38 },
];

/** What `count` cards (0-4) draw. */
export function wingGlowKnobs(count: number): WingGlowKnobs {
  return count <= 0 ? NONE : MIX[Math.min(count, MIX.length) - 1]!;
}

/** The pulse's factor at `time` seconds: 1 - pulse to 1 + pulse, a sine at `pulseSpeed` a second. */
export function pulseAt(knobs: WingGlowKnobs, time: number): number {
  if (knobs.pulse === 0) return 1;
  return 1 + knobs.pulse * Math.sin(time * Math.PI * 2 * knobs.pulseSpeed);
}

/** The most specks a cape keeps at once. */
export const MAX_SPARKS = 64;
const SPARK_LIFE_MIN = 0.7;
const SPARK_LIFE_MORE = 0.8;
/** Render orders: the world's opaque things are 0. */
const HALO_ORDER = 1;
const WING_ORDER = 2;

let sparkTexture: DataTexture | null = null;

/** A soft round speck, white with its brightness in alpha (made once, kept for the page). */
function speckTexture(): DataTexture {
  if (sparkTexture !== null) return sparkTexture;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const a = d >= 1 ? 0 : d < 0.25 ? 1 : d < 0.6 ? 1 - ((d - 0.25) / 0.35) * 0.8 : 0.2 * (1 - (d - 0.6) / 0.4);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  sparkTexture = new DataTexture(data, size, size, RGBAFormat);
  sparkTexture.needsUpdate = true;
  return sparkTexture;
}

interface Speck {
  pos: Vector3;
  vel: Vector3;
  age: number;
  life: number;
}

const point = new Vector3();

/**
 * One wing cape's glow. `wings` is the cape's glb scene (its meshes are patched for the inner light and get their halos
 * beside them); `holder` is the item hung on the back, which holds the specks. `set` the card count and kind as often as
 * wanted (a change rebuilds only what it must), `step` once a frame while the wings are drawn, `release` with the cape.
 */
export class WingGlow {
  private readonly meshes: Mesh[] = [];
  private readonly colour = new Color();
  private readonly inner = { value: 0 };
  private readonly tint = { value: this.colour };
  private readonly pulse = { value: 1 };
  private halos: MeshClass[] = [];
  private haloKey = '';
  private level: WingGlowLevel = NO_WING_GLOW;
  private knobs: WingGlowKnobs = NONE;
  private time = 0;
  private due = 0;
  private readonly specks: Speck[] = [];
  private points: Points | null = null;
  private released = false;

  constructor(wings: Object3D, private readonly holder: Object3D, private readonly random: () => number = Math.random) {
    wings.traverse((object) => {
      if (!(object as Mesh).isMesh) return;
      const mesh = object as Mesh;
      this.meshes.push(mesh);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) this.patchInner(material);
    });
  }

  /** The glow now: `level.count` cards, in `level.kind`'s colour. */
  get current(): WingGlowLevel {
    return this.level;
  }

  /** The halos drawn now (for the tests). */
  get haloMeshes(): readonly MeshClass[] {
    return this.halos;
  }

  /** The specks alive now (for the tests). */
  get speckCount(): number {
    return this.specks.length;
  }

  set(level: WingGlowLevel): void {
    if (this.released) return;
    if (level.count === this.level.count && level.kind === this.level.kind) return;
    this.level = { count: level.count, kind: level.kind };
    this.knobs = wingGlowKnobs(level.count);
    this.colour.setHex(wingGlowColour(level.kind));
    for (const halo of this.halos) (halo.material as MeshBasicMaterial).color.copy(this.colour);
    if (JSON.stringify(this.knobs.halos) !== this.haloKey) this.buildHalos();
    if (this.knobs.sparkRate === 0) this.specks.length = 0;
    for (const mesh of this.meshes) mesh.renderOrder = this.halos.length > 0 ? WING_ORDER : 0;
    this.update();
  }

  /** One frame of `dt` seconds: the pulse, and the specks made, moved and faded. */
  step(dt: number): void {
    if (this.released) return;
    this.time += dt;
    this.update();
    if (this.knobs.sparkRate === 0 && this.specks.length === 0) return;
    this.due += this.knobs.sparkRate * dt;
    while (this.due >= 1) {
      this.due -= 1;
      if (this.specks.length >= MAX_SPARKS) continue;
      const pos = this.wingPoint();
      if (pos === null) break;
      const r = this.random;
      this.specks.push({
        pos, vel: new Vector3((r() - 0.5) * 0.15, 0.18 + r() * 0.22, (r() - 0.5) * 0.15),
        age: 0, life: SPARK_LIFE_MIN + r() * SPARK_LIFE_MORE,
      });
    }
    for (let i = this.specks.length - 1; i >= 0; i--) {
      const speck = this.specks[i]!;
      speck.age += dt;
      if (speck.age >= speck.life) this.specks.splice(i, 1);
      else speck.pos.addScaledVector(speck.vel, dt);
    }
    this.drawSpecks();
  }

  release(): void {
    if (this.released) return;
    this.released = true;
    for (const halo of this.halos) {
      halo.removeFromParent();
      (halo.material as Material).dispose();
    }
    this.halos = [];
    if (this.points !== null) {
      this.points.removeFromParent();
      this.points.geometry.dispose();
      (this.points.material as Material).dispose();
      this.points = null;
    }
  }

  private update(): void {
    const pulse = pulseAt(this.knobs, this.time);
    this.inner.value = this.knobs.inner * pulse;
    this.pulse.value = pulse;
  }

  /** The wing's own colour plus the glow colour by the texture's brightness: the wings lit from inside. */
  private patchInner(material: Material): void {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.uWingGlow = this.tint;
      shader.uniforms.uWingGlowInner = this.inner;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uWingGlow;\nuniform float uWingGlowInner;\nvoid main() {')
        .replace('#include <dithering_fragment>', [
          '#include <dithering_fragment>',
          'gl_FragColor.rgb += uWingGlow * uWingGlowInner * (0.35 + 0.9 * dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114)));',
        ].join('\n'));
    };
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}|wing-glow`;
    material.needsUpdate = true;
  }

  private buildHalos(): void {
    for (const halo of this.halos) {
      halo.removeFromParent();
      (halo.material as Material).dispose();
    }
    this.halos = [];
    this.haloKey = JSON.stringify(this.knobs.halos);
    for (const mesh of this.meshes) {
      if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox();
      const centre = (mesh.geometry.boundingBox ?? new Box3()).getCenter(new Vector3());
      const map = (mesh.material as MeshBasicMaterial).map ?? null;
      for (const [push, opacity] of this.knobs.halos) {
        const material = new MeshBasicMaterial({
          map, color: this.colour.clone(), opacity, transparent: false, depthWrite: false, blending: AdditiveBlending,
          side: DoubleSide,
        });
        material.onBeforeCompile = (shader) => {
          shader.uniforms.uCentre = { value: centre };
          shader.uniforms.uPush = { value: push };
          shader.uniforms.uPulse = this.pulse;
          shader.vertexShader = shader.vertexShader
            .replace('void main() {', 'uniform vec3 uCentre;\nuniform float uPush;\nvoid main() {')
            .replace('#include <begin_vertex>', [
              '#include <begin_vertex>',
              '{ vec3 out_ = transformed - uCentre; float n_ = length(out_); if (n_ > 1e-4) transformed += out_ / n_ * uPush; }',
            ].join('\n'));
          shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', 'uniform float uPulse;\nvoid main() {')
            .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = diffuse; diffuseColor.a *= uPulse;');
        };
        material.customProgramCacheKey = () => `wing-halo-${push}`;
        let halo: MeshClass;
        if ((mesh as SkinnedMeshType).isSkinnedMesh) {
          const skinned = new SkinnedMesh(mesh.geometry, material);
          skinned.bind((mesh as SkinnedMeshType).skeleton, (mesh as SkinnedMeshType).bindMatrix);
          halo = skinned;
        } else {
          halo = new MeshClass(mesh.geometry, material);
        }
        halo.name = 'wing glow halo';
        halo.position.copy(mesh.position);
        halo.quaternion.copy(mesh.quaternion);
        halo.scale.copy(mesh.scale);
        halo.frustumCulled = false;
        halo.renderOrder = HALO_ORDER;
        mesh.parent?.add(halo);
        this.halos.push(halo);
      }
    }
  }

  /** A random wing vertex where it is drawn now, in the holder's space; null without wings. */
  private wingPoint(): Vector3 | null {
    const mesh = this.meshes[Math.floor(this.random() * this.meshes.length)];
    if (mesh === undefined) return null;
    const positions = mesh.geometry.getAttribute('position');
    if (positions === undefined || positions.count === 0) return null;
    const index = Math.floor(this.random() * positions.count);
    if ((mesh as SkinnedMeshType).isSkinnedMesh) (mesh as SkinnedMeshType).getVertexPosition(index, point);
    else point.fromBufferAttribute(positions, index);
    mesh.localToWorld(point);
    return this.holder.worldToLocal(point.clone());
  }

  private drawSpecks(): void {
    if (this.points === null) {
      if (this.specks.length === 0) return;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
      this.points = new Points(geometry, new PointsMaterial({
        size: this.knobs.sparkSize, map: speckTexture(), vertexColors: true, transparent: true, depthWrite: false,
        blending: AdditiveBlending, sizeAttenuation: true,
      }));
      this.points.name = 'wing glow specks';
      this.points.frustumCulled = false;
      this.holder.add(this.points);
    }
    const positions = this.points.geometry.getAttribute('position') as BufferAttribute;
    const colours = this.points.geometry.getAttribute('color') as BufferAttribute;
    let n = 0;
    for (const speck of this.specks) {
      const t = speck.age / speck.life;
      const a = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
      positions.setXYZ(n, speck.pos.x, speck.pos.y, speck.pos.z);
      colours.setXYZ(n, this.colour.r * a, this.colour.g * a, this.colour.b * a);
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    positions.needsUpdate = true;
    colours.needsUpdate = true;
    (this.points.material as PointsMaterial).size = this.knobs.sparkSize;
  }
}
