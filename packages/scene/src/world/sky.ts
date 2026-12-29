// custom (owner 2026-12-30, day and night; "Light and sky"): Neuz's sky behind the world, by the hour. A copy of
// CSkyBox (Source/_Common/SkyBox.cpp); dayNight.ts has the hours, the convert's sky stage the eight pictures.
//
// The shapes are CSkyBox::SetVertices' (:1096-1270), all about the camera and never turned with it (Render zeroes the
// view matrix' translation, :297-301, and the depth test and write are off, :304-305), so the sky is always behind
// everything and its level 0 is the eye's height:
//   - the side: a band of 28 flat pieces, 110 out, from 150 up (see-through, the picture's top edge) down to the eye's
//     height (solid, 0.9 of the way down the picture) and on to 20 below (see-through, the picture's bottom edge). The
//     picture goes once around;
//   - the top: a fan from a point 100 straight up (solid) to a rim 110 out and 40 up (see-through), with the clouds'
//     picture laid flat over it twice each way and sliding (the source adds 0.0002 to both of its directions each
//     frame, :441-446; here 0.012 a second, which is that at 60 frames a second and does not depend on the frame rate);
//   - the sun, a square 2 wide 30 away, and the moon, 4 wide, turned about x by `bodyAngle` (:615-684).
// They are drawn in that order (:330-830). The lens flares after the sun (:707-829) and the stars are not drawn.
//
// How each is blended, as the source's render states say:
//   - the side and the top take the picture's colour as it is and the corner's see-through times a share
//     (D3DTOP_SELECTARG1 the texture; alpha the diffuse times the texture factor; SRCALPHA, INVSRCALPHA, :320-328).
//     While two pictures change places the source draws the piece twice: the old one at `1 - share`, then the new one
//     over it at `share`. One draw does the same here: the shader works out what the two draws leave (`FADE_FRAGMENT`);
//   - the sun is added to what is there (ONE, ONE, :701-702); the moon is added by its picture's own see-through
//     (SRCALPHA, ONE, :649-651).
// What is behind the see-through parts is the stage's own flat sky colour at that hour (`WorldStage.setDayNight`).
//
// The sky is drawn in three.js' opaque pass, which comes before every see-through thing, at a `renderOrder` below
// everything else's: that is the source's "first, then the world over it". Its materials still blend (a material with
// its own blend factors does, whatever `transparent` says). They leave the canvas' own alpha alone.
//
// The web frame is D3D's with z turned around, so every z below is the source's with its sign changed. The pictures'
// own directions (u, v) are the source's.
//
// The pictures come from the page's `TextureCache`, so they come back with every other texture after a lost WebGL
// context. Nothing is drawn until all eight are in, and nothing while one of them shows the checkerboard (a download
// that failed and is being tried again, `isCheckerTexture`): the flat sky colour is what is seen then.

import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  ZeroFactor,
} from 'three';
import type { Scene, Texture } from 'three';
import type { TextureCache } from '../assets/loaders';
import { isCheckerTexture } from '../assets/placeholder';
import { bodyAngle, moonShown, skyFade, sunShown } from './dayNight';
import type { DayTime, SkyPicture } from './dayNight';
import type { StageExtra } from './winter';

/** The side's pictures and the top's clouds, each for the day, the sunset and the night, then the moon and the sun. */
export const SKY_KEYS: readonly string[] = [
  'textures/sky/skybox01.dds.ktx2',
  'textures/sky/skybox02.dds.ktx2',
  'textures/sky/skybox03.dds.ktx2',
  'textures/sky/cloud01.dds.ktx2',
  'textures/sky/cloud02.dds.ktx2',
  'textures/sky/cloud03.dds.ktx2',
  'textures/sky/moon.dds.ktx2',
  'textures/sky/sundisk.bmp.ktx2',
];
const PICTURES: readonly SkyPicture[] = ['day', 'sunset', 'night'];
const CLOUDS = 3, MOON = 6, SUN = 7;

/** SetVertices' numbers (SkyBox.cpp:1099, :1109, :1114, :1139-1190). */
const RADIUS = 110;
const PIECES = 28;
const SIDE_TOP = 150, SIDE_BOTTOM = -20;
const TOP_APEX = 100, TOP_RIM = 40;
/** How far down the side's picture the eye's height is (tv1 0.9). */
const SIDE_LEVEL_V = 0.9;
/** The sun's and the moon's squares: how far away, and half their width (:619-622, :672-675). */
const BODY_DISTANCE = 30;
const SUN_HALF = 1, MOON_HALF = 2;
/** The clouds' slide, in pictures a second (see the top). */
const CLOUD_SPEED = 0.012;
/** The furthest corner, the side's top, is this share of the far plane away. */
const FAR_SHARE = Math.hypot(RADIUS, SIDE_TOP) / 220;

/** Below the terrain's see-through layers (-1000 and up) and everything else's 0, in the order the source draws. */
const ORDER = { side: -2003, top: -2002, body: -2001 } as const;

export interface Sky extends StageExtra {
  /** The pictures, their mix and the sun or the moon of this time of day. */
  setTime(time: DayTime): void;
}

const VERTEX = /* glsl */ `
  attribute float alpha;
  uniform vec2 uOffset;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vUv = uv + uOffset;
    vAlpha = alpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** The sRGB encoding of a linear colour: the number D3D would have had for it (as TerrainTile's and the water's). */
const TO_STORED = /* glsl */ `
  vec3 toStored(vec3 c) {
    vec3 high = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(high, c * 12.92, step(c, vec3(0.0031308)));
  }
`;

/**
 * The source's two draws in one: `uFrom` at `(1 - share) * alpha`, then `uTo` over it at `share * alpha`, each blended
 * SRCALPHA, INVSRCALPHA. What they leave is `behind * (1 - a1) * (1 - a2) + from * a1 * (1 - a2) + to * a2`, which
 * is this colour, already multiplied, blended ONE, INVSRCALPHA. With share 0 it is the one plain draw of `uFrom`.
 */
const FADE_FRAGMENT = /* glsl */ `
  uniform sampler2D uFrom;
  uniform sampler2D uTo;
  uniform float uShare;
  varying vec2 vUv;
  varying float vAlpha;
  ${TO_STORED}
  void main() {
    float a1 = (1.0 - uShare) * vAlpha;
    float a2 = uShare * vAlpha;
    vec3 from = toStored(texture2D(uFrom, vUv).rgb);
    vec3 to = toStored(texture2D(uTo, vUv).rgb);
    gl_FragColor = vec4(from * a1 * (1.0 - a2) + to * a2, 1.0 - (1.0 - a1) * (1.0 - a2));
  }
`;

/** Added to what is there: the sun's colour as it is, the moon's times its picture's see-through. */
const BODY_FRAGMENT = /* glsl */ `
  uniform sampler2D uTexture;
  varying vec2 vUv;
  ${TO_STORED}
  void main() {
    vec4 texel = texture2D(uTexture, vUv);
    #ifdef MOON
      gl_FragColor = vec4(toStored(texel.rgb) * texel.a, 0.0);
    #else
      gl_FragColor = vec4(toStored(texel.rgb), 0.0);
    #endif
  }
`;

function geometryOf(positions: number[], uvs: number[], alphas: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('alpha', new BufferAttribute(new Float32Array(alphas), 1));
  return geometry;
}

/** The corner `i` of the 28 around, in the source's x and z. */
const around = (i: number): [number, number] => [
  Math.sin(((2 * Math.PI) / PIECES) * i) * RADIUS,
  Math.cos(((2 * Math.PI) / PIECES) * i) * RADIUS,
];

function sideGeometry(): BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], alphas: number[] = [];
  const corner = (x: number, y: number, z: number, u: number, v: number, alpha: number): void => {
    positions.push(x, y, -z);
    uvs.push(u, v);
    alphas.push(alpha);
  };
  for (let i = 0; i < PIECES; i++) {
    const [x1, z1] = around(i), [x2, z2] = around(i + 1);
    const u1 = i / PIECES, u2 = (i + 1) / PIECES;
    // from the top edge down to the eye's height, then on down to the bottom edge
    for (const [high, low, vHigh, vLow, aHigh, aLow] of [
      [SIDE_TOP, 0, 0, SIDE_LEVEL_V, 0, 1],
      [0, SIDE_BOTTOM, SIDE_LEVEL_V, 1, 1, 0],
    ] as const) {
      corner(x1, high, z1, u1, vHigh, aHigh);
      corner(x1, low, z1, u1, vLow, aLow);
      corner(x2, high, z2, u2, vHigh, aHigh);
      corner(x2, high, z2, u2, vHigh, aHigh);
      corner(x1, low, z1, u1, vLow, aLow);
      corner(x2, low, z2, u2, vLow, aLow);
    }
  }
  return geometryOf(positions, uvs, alphas);
}

function topGeometry(): BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], alphas: number[] = [];
  const rim = (i: number): void => {
    const [x, z] = around(i);
    positions.push(x, TOP_RIM, -z);
    uvs.push((x + RADIUS) / RADIUS, (z + RADIUS) / RADIUS);
    alphas.push(0);
  };
  for (let i = 1; i <= PIECES; i++) {
    positions.push(0, TOP_APEX, 0);
    uvs.push(1, 1);
    alphas.push(1);
    rim(i);
    rim(i + 1);
  }
  return geometryOf(positions, uvs, alphas);
}

/** The four corners of a body's square in the source's order (its picture's top left, top right, bottom right, bottom left). */
const BODY_CORNERS: ReadonlyArray<readonly [number, number]> = [[-1, 1], [1, 1], [1, -1], [-1, -1]];

function bodyGeometry(): BufferGeometry {
  const geometry = geometryOf(new Array<number>(12).fill(0), [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1, 1]);
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** Puts a body's square where the source's D3DXMatrixRotationX(angle) puts it: (x, y, z) to (x, y cos - z sin, y sin + z cos). */
function placeBody(geometry: BufferGeometry, half: number, angle: number): void {
  const position = geometry.getAttribute('position') as BufferAttribute;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  BODY_CORNERS.forEach(([x, y], i) => {
    position.setXYZ(i, x * half, y * half * cos - BODY_DISTANCE * sin, -(y * half * sin + BODY_DISTANCE * cos));
  });
  position.needsUpdate = true;
}

/** A material of the sky: drawn in the opaque pass, blended by its own factors, the canvas' alpha left alone. */
function skyMaterial(
  fragmentShader: string,
  uniforms: ShaderMaterial['uniforms'],
  blendDst: typeof OneFactor | typeof OneMinusSrcAlphaFactor,
  defines: Record<string, string> = {},
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uOffset: { value: new Vector2() }, ...uniforms },
    defines,
    vertexShader: VERTEX,
    fragmentShader,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    transparent: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
}

/**
 * The sky in `scene`, or null when the package lacks one of its eight pictures (`has`), which leaves the stage's flat
 * sky colour. `far` is the camera's far plane: the whole sky is made to fit inside it (its size does not show: it is
 * about the camera and nothing hides it). It shows noon until `setTime` says otherwise.
 */
export function createSky(
  scene: Scene,
  textures: Pick<TextureCache, 'acquire' | 'release'>,
  has: (key: string) => boolean,
  far: number,
): Sky | null {
  if (!SKY_KEYS.every(has)) return null;

  const fadeUniforms = () => ({ uFrom: { value: null as Texture | null }, uTo: { value: null as Texture | null }, uShare: { value: 0 } });
  const bodyUniforms = () => ({ uTexture: { value: null as Texture | null } });
  const materials = {
    side: skyMaterial(FADE_FRAGMENT, fadeUniforms(), OneMinusSrcAlphaFactor),
    top: skyMaterial(FADE_FRAGMENT, fadeUniforms(), OneMinusSrcAlphaFactor),
    sun: skyMaterial(BODY_FRAGMENT, bodyUniforms(), OneFactor),
    moon: skyMaterial(BODY_FRAGMENT, bodyUniforms(), OneFactor, { MOON: '' }),
  };
  const part = (name: string, geometry: BufferGeometry, material: ShaderMaterial, order: number): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const sun = part('sky sun', bodyGeometry(), materials.sun, ORDER.body);
  const moon = part('sky moon', bodyGeometry(), materials.moon, ORDER.body);
  const root = new Group();
  root.name = 'sky';
  root.add(part('sky side', sideGeometry(), materials.side, ORDER.side), part('sky top', topGeometry(), materials.top, ORDER.top), sun, moon);
  root.scale.setScalar((far * FAR_SHARE) / Math.hypot(RADIUS, SIDE_TOP));
  root.visible = false;
  scene.add(root);

  let pictures: Texture[] | null = null;
  let disposed = false;
  let now: DayTime = { hour: 12, minute: 0 };

  const show = (): void => {
    sun.visible = sunShown(now.hour);
    moon.visible = moonShown(now.hour);
    if (sun.visible) placeBody(sun.geometry, SUN_HALF, bodyAngle('sun', now));
    if (moon.visible) placeBody(moon.geometry, MOON_HALF, bodyAngle('moon', now));
    if (pictures === null) return;
    const fade = skyFade(now);
    const from = PICTURES.indexOf(fade.from), to = PICTURES.indexOf(fade.to);
    for (const [material, first] of [[materials.side, 0], [materials.top, CLOUDS]] as const) {
      material.uniforms.uFrom!.value = pictures[first + from]!;
      material.uniforms.uTo!.value = pictures[first + to]!;
      material.uniforms.uShare!.value = fade.share;
    }
  };
  show();

  Promise.all(SKY_KEYS.map((key) => textures.acquire(key))).then(
    (loaded) => {
      if (disposed) return;
      pictures = loaded;
      materials.moon.uniforms.uTexture!.value = loaded[MOON]!;
      materials.sun.uniforms.uTexture!.value = loaded[SUN]!;
      show();
    },
    () => undefined, // the cache gives the checkerboard for a picture that fails; either way there is no sky to draw
  );

  return {
    setTime(time) {
      now = time;
      show();
    },
    update(camera, seconds) {
      root.position.set(camera.x, camera.y, camera.z);
      const slide = (seconds * CLOUD_SPEED) % 1;
      (materials.top.uniforms.uOffset!.value as Vector2).set(slide, slide);
      root.visible = !disposed && pictures !== null && !pictures.some(isCheckerTexture);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.visible = false;
      scene.remove(root);
      for (const child of root.children) (child as Mesh).geometry.dispose();
      for (const material of Object.values(materials)) material.dispose();
      for (const key of SKY_KEYS) textures.release(key);
    },
  };
}
