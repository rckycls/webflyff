// custom (owner 2026-12-30, "a lot of fire works up on the sky"): the New Year's fireworks. Not Neuz's: its firework
// items play an effect at a player's feet; these are up in the sky, all around.
//
// One draw: every spark of every shell is a small streak that faces the camera, from where the spark was a moment ago
// to where it is, and the vertex shader puts it there, so a frame costs two uniforms (as the snowfall's). A shell goes
// round and round: it climbs for a second as one streak, bursts with a wide soft glow, and its sparks fly out, slow
// down, sink and fade; then it waits for its next turn, which is somewhere else in the sky and another colour. Each shell has its own length of turn, so they never
// fall into step.
//
// The bursts are about the camera, as the sky is: a ring of directions all around, 5 to 50 degrees up
// (the low ones are what a camera that looks down on the player still sees, over the roofs), most of the way
// to the far plane. They are tested against the world's depth, so hills and houses in front hide them, and they are
// drawn first of the see-through things, so water and name tags nearer by go over them. Their light is added to what
// is behind (the canvas' own alpha left alone) and the fog does not touch them.
//
// Three kinds of burst: a ball (one colour, or two), a flat ring, and a golden willow whose sparks hang and sink.

import {
  BufferAttribute,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  ShaderMaterial,
  Vector3,
  ZeroFactor,
} from 'three';
import type { Scene } from 'three';
import type { StageExtra } from './winter';

/** How many shells there are when all of them go up, and the sparks of each. */
export const FIREWORK_SHELLS = 128;
export const FIREWORK_SPARKS = 110;

/** How far away a burst's middle is at most, as a share of the far plane. Its sparks reach under a fifth of that further. */
const RADIUS_SHARE = 0.62;

/** Before the sky's own things in the see-through pass: the terrain's layers are -1000 and up (sky.ts has the rest). */
const ORDER = -1500;

export interface Fireworks extends StageExtra {
  /** How many of the shells go up, as a share of them all (0: none, 1: all). Any share above 0 is at least one shell. */
  setShare(share: number): void;
}

const VERTEX = /* glsl */ `
  attribute float aShell;
  attribute vec3 aDir;
  // x: how fast and how long, y: where its twinkle starts, z: its number in its shell (0 the glow, 1 the climb's streak)
  attribute vec3 aRand;
  uniform float uTime;
  uniform vec3 uCamera;
  uniform float uShells;
  uniform float uRadius;
  // x: across the streak, -1 to 1; y: along it from the head's middle, in widths (above 0: the round end past the head)
  varying vec2 vAt;
  // how long the streak is, in widths
  varying float vLength;
  varying vec3 vColor;

  const float RISE = 1.0;

  float hash(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  vec3 palette(float pick) {
    if (pick < 1.0) return vec3(1.0, 0.80, 0.30); // gold
    if (pick < 2.0) return vec3(1.0, 0.22, 0.18); // red
    if (pick < 3.0) return vec3(0.30, 1.0, 0.35); // green
    if (pick < 4.0) return vec3(0.30, 0.55, 1.0); // blue
    if (pick < 5.0) return vec3(0.85, 0.35, 1.0); // purple
    if (pick < 6.0) return vec3(1.0, 0.45, 0.75); // pink
    if (pick < 7.0) return vec3(0.35, 0.95, 1.0); // cyan
    return vec3(1.0, 0.95, 0.85);                 // white
  }

  // where a spark is "age" seconds after the burst: out along "dir", slowing, and sinking
  vec3 sparkAt(float age, vec3 middle, vec3 dir, float speed, float drag, float sink) {
    return middle + dir * (speed * (1.0 - exp(-drag * age)) / drag) - vec3(0.0, sink * age * age, 0.0);
  }

  void main() {
    vAt = vec2(0.0);
    vLength = 0.0;
    vColor = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // out of sight, unless the spark is alight below
    if (aShell >= uShells) return;

    // the shell's turn: where in it this moment is, and which turn it is
    float period = 3.8 + hash(aShell * 12.9898 + 1.0) * 2.4;
    float local = uTime + hash(aShell * 78.233 + 2.0) * period;
    float turn = floor(local / period);
    float t = local - turn * period;
    float seed = aShell * 31.0 + turn * 7.0;

    float around = hash(seed + 0.13) * 6.2831853;
    float up = radians(mix(5.0, 50.0, hash(seed + 0.29)));
    float away = uRadius * mix(0.8, 1.0, hash(seed + 0.41));
    vec3 middle = uCamera + away * vec3(cos(up) * sin(around), sin(up), cos(up) * cos(around));

    float kind = hash(seed + 0.57);
    float ring = step(0.6, kind) * (1.0 - step(0.8, kind));
    float willow = step(0.8, kind);
    // a ball of two colours: every other spark the second one
    float two = step(0.3, kind) * (1.0 - step(0.6, kind)) * step(1.0, mod(aRand.z, 2.0));
    vec3 tint = palette(floor(hash(seed + mix(0.71, 0.83, two)) * 8.0));
    tint = mix(tint, vec3(1.0, 0.78, 0.4), willow);

    // the streak's two ends in the world, and how wide it is
    vec3 head;
    vec3 tail;
    float size;
    if (t < RISE) {
      // the climb: one streak, fast at first
      if (aRand.z != 1.0) return;
      float left = 1.0 - t / RISE;
      float before = min(left + 0.16, 1.0);
      head = middle - vec3(0.0, uRadius * 0.3 * left * left, 0.0);
      tail = middle - vec3(0.0, uRadius * 0.3 * before * before, 0.0);
      vColor = vec3(1.0, 0.85, 0.6) * 0.8;
      size = uRadius * 0.004;
    } else if (aRand.z == 0.0) {
      // the burst's glow: one wide soft dot in its colour, gone in half a second
      float age = (t - RISE) / 0.55;
      if (age > 1.0) return;
      head = middle;
      tail = middle;
      vColor = mix(vec3(1.0), tint, 0.6) * (1.0 - age) * (1.0 - age) * 0.5;
      size = uRadius * (0.05 + 0.07 * age);
    } else {
      float age = t - RISE;
      float life = mix(1.7, 2.6, willow) * (0.8 + 0.2 * aRand.x);
      if (age > life) return;

      vec3 dir = aDir;
      if (ring > 0.5) {
        // pressed onto a plane that faces the camera, more or less: a ring seen edge on is only a line
        vec3 tilt = vec3(hash(seed + 0.91), hash(seed + 0.94), hash(seed + 0.97)) - 0.5;
        vec3 axis = normalize(normalize(middle - uCamera) + tilt * 1.2);
        dir = normalize(dir - axis * dot(dir, axis) + vec3(0.0001));
      }
      float speed = uRadius * mix(0.34, 0.26, willow) * mix(0.55 + 0.45 * aRand.x, 1.0, ring);
      float drag = mix(2.2, 1.5, willow);
      float sink = uRadius * mix(0.008, 0.02, willow);
      head = sparkAt(age, middle, dir, speed, drag, sink);
      tail = sparkAt(max(age - mix(0.16, 0.4, willow), 0.0), middle, dir, speed, drag, sink);

      float left = 1.0 - age / life;
      float twinkle = 0.6 + 0.4 * sin(uTime * 37.0 + aRand.y * 6.2831853);
      float light = left * left * mix(1.0, twinkle, smoothstep(0.3, 0.8, 1.0 - left));
      // white hot at the burst, then its colour
      vColor = mix(vec3(1.0), tint, smoothstep(0.0, 0.15, age)) * light * 1.6;
      size = uRadius * 0.0065 * (0.65 + 0.35 * left);
    }

    // a square from the tail to the head, facing the camera, with half a width to spare all around
    vec3 headView = (viewMatrix * vec4(head, 1.0)).xyz;
    vec3 tailView = (viewMatrix * vec4(tail, 1.0)).xyz;
    vec2 along = headView.xy - tailView.xy;
    float reach = length(along);
    vec2 forward = reach > 0.0001 ? along / reach : vec2(0.0, 1.0);
    vec3 at = mix(tailView, headView, position.y * 0.5 + 0.5);
    at.xy += forward * position.y * size + vec2(forward.y, -forward.x) * position.x * size;
    vLength = reach / size;
    vAt = vec2(position.x, mix(-(vLength + 1.0), 1.0, position.y * 0.5 + 0.5));
    gl_Position = projectionMatrix * vec4(at, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vAt;
  varying float vLength;
  varying vec3 vColor;
  void main() {
    // round at the head, a soft line behind it that thins out to nothing at the tail
    float past = max(vAt.y, 0.0);
    float glow = max(exp(-(vAt.x * vAt.x + past * past) * 5.0) - 0.0067, 0.0);
    float behind = clamp(1.0 + min(vAt.y, 0.0) / (vLength + 1.0), 0.0, 1.0);
    gl_FragColor = vec4(vColor * glow * behind * sqrt(behind), 0.0);
  }
`;

/**
 * The fireworks in `scene`. `far` is the camera's far plane: the bursts are made to fit inside it. None goes up until
 * `setShare` says how many.
 */
export function createFireworks(scene: Scene, far: number): Fireworks {
  let seed = 20270101;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const count = FIREWORK_SHELLS * FIREWORK_SPARKS;
  const shells = new Float32Array(count), dirs = new Float32Array(count * 3), rands = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    shells[i] = Math.floor(i / FIREWORK_SPARKS);
    // even over the ball
    const y = random() * 2 - 1, turn = random() * 2 * Math.PI, flat = Math.sqrt(1 - y * y);
    dirs.set([flat * Math.cos(turn), y, flat * Math.sin(turn)], i * 3);
    rands.set([random(), random(), i % FIREWORK_SPARKS], i * 3);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aShell', new InstancedBufferAttribute(shells, 1));
  geometry.setAttribute('aDir', new InstancedBufferAttribute(dirs, 3));
  geometry.setAttribute('aRand', new InstancedBufferAttribute(rands, 3));
  geometry.instanceCount = count;

  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCamera: { value: new Vector3() },
      uShells: { value: 0 },
      uRadius: { value: far * RADIUS_SHARE },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: DoubleSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'fireworks';
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDER;
  scene.add(mesh);

  return {
    setShare(share) {
      material.uniforms.uShells!.value =
        share > 0 ? Math.min(FIREWORK_SHELLS, Math.max(1, Math.round(FIREWORK_SHELLS * share))) : 0;
    },
    update(camera, seconds) {
      // within the hour, so the time stays fine-grained in a world left open for days
      material.uniforms.uTime!.value = seconds % 3600;
      (material.uniforms.uCamera!.value as Vector3).set(camera.x, camera.y, camera.z);
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
