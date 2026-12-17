// Pet Rebirth (owner 2026-12-16): a reborn pet wears its S skin in new shades, one a rank: D jade, C azure, B violet,
// A crimson, S royal gold (preview: docs/superpowers/specs/2026-12-16-pet-rebirth-images/ in the outer repo). The skin's
// own texture is recoloured in its shader (no new texture files), with an aura from B up and gold sparkles at S.
// `recolorTexel` is the shader's rule in TypeScript (sRGB, 0-255): keep the two the same.

import {
  AdditiveBlending, BackSide, Box3, BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, Points, SRGBColorSpace,
  ShaderMaterial, SkinnedMesh, Vector2, Vector3,
} from 'three';
import type { Material, Object3D, Texture, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { REBORN_COLOURS } from '../pets/rebirth';

/** A reborn pet's look: its kind (`PK_*`) and rank (D 1 to S 5). */
export interface RebornLook {
  kind: number;
  level: number;
}

type Rgb = [number, number, number];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const mix = (a: readonly number[], b: readonly number[], t: number): Rgb =>
  [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb;
/** `colour` at brightness `l` (0-1): towards black below 0.62, towards white above. */
const ramp = (colour: readonly number[], l: number): Rgb =>
  colour.map((t) => (l < 0.62 ? t * (l / 0.62) : t + (255 - t) * clamp01((l - 0.62) / 0.38) * 0.75)) as Rgb;

function rankColour(level: number): readonly [number, number, number] {
  return REBORN_COLOURS[level as 1 | 2 | 3 | 4 | 5] ?? REBORN_COLOURS[1];
}

/** A texel of the skin: its hue (degrees), chroma and brightest channel (sRGB, 0-255), `l` its brightness (0-1), its place. */
interface Texel {
  h: number;
  ch: number;
  max: number;
  l: number;
  uv: readonly [number, number];
}
/** What a texel turns towards at a rank, and how far (0-1); null leaves it. */
type Rule = (texel: Texel, level: number) => readonly [colour: Rgb, weight: number] | null;

const GOLD = rankColour(5);
const gold = (lift: number): Rgb => ramp(GOLD, clamp01(lift));
/** Whether hue `h` is from `a` to `b`, through 360 when `a` is the bigger. */
const between = (h: number, a: number, b: number): boolean => (a <= b ? h >= a && h <= b : h >= a || h <= b);

/**
 * The white tiger's rule. D to A: the gold stripes (hue 27-75) take the rank's colour, and the blue eyes (in the skin's
 * top left corner); the black fur, the mouth and the claws stay. S: the dark body turns gold and the stripes dark.
 */
const tiger: Rule = ({ h, ch, max, l, uv }, level) => {
  const stripe = h >= 27 && h <= 75 ? clamp01((ch - 12) / 40) : 0;
  if (level < 5) {
    if (stripe > 0) return [ramp(rankColour(level), clamp01(l * 1.08)), stripe];
    return h >= 180 && h <= 235 && ch > 40 && uv[0] < 0.35 && uv[1] < 0.35 ? [ramp(rankColour(level), l), 1] : null;
  }
  // a faint stripe (under 0.3) on the dark body goes gold with it, as the approved preview drew it
  const dark = stripe > 0.02 ? stripe : 0;
  const body = max < 135 && ch < 34 ? clamp01((135 - max) / 40) : 0;
  if (body > dark && stripe < 0.3) return [gold(0.42 + (max / 255) * 1.15), body];
  return [[14 + l * 18, 10 + l * 18, 12 + l * 18], dark];
};

/**
 * The dark pets with a warm accent (mane, scales, wings), hue 340 to `last`: D to A the accent takes the rank's colour;
 * S the dark body turns gold and the accent dark.
 */
const darkCoat = (last: number): Rule => ({ h, ch, max, l }, level) => {
  const accent = between(h, 340, last) ? clamp01((ch - 45) / 45) : 0;
  if (level < 5) return accent > 0 ? [ramp(rankColour(level), clamp01(l * 1.08)), accent] : null;
  const body = max < 135 && ch < 55 ? clamp01((135 - max) / 40) : 0;
  if (body > accent && accent < 0.3) return [gold(0.42 + (max / 255) * 1.15), body];
  return accent > 0 ? [[14 + l * 20, 10 + l * 20, 12 + l * 20], accent] : null;
};

/** D to A: the pink patches take the colour. S: the patches turn dark brown and the white fur gold. */
const rabbit: Rule = ({ h, ch, max, l }, level) => {
  const pink = between(h, 300, 20) ? clamp01((ch - 25) / 50) : 0;
  if (level < 5) return pink > 0 ? [ramp(rankColour(level), clamp01(l * 0.66 + 0.06)), pink] : null;
  if (pink > 0.3) return [[60, 34, 20], pink];
  const fur = clamp01((max - 90) / 60);
  return fur > 0 ? [gold(0.15 + (max / 255) * 0.62), fur] : null;
};

/** The white fur is washed with the colour and the grey paws and tail marks take it whole; S: gold, with brown marks. */
const fox: Rule = ({ h, ch, max, l }, level) => {
  const light = clamp01((max - 140) / 50) * clamp01((80 - ch) / 30);
  const shade = between(h, 200, 290) && max <= 190 ? clamp01((190 - max) / 40) : 0;
  if (level < 5) {
    const colour = rankColour(level);
    if (shade > 0.2) return [ramp(colour, clamp01(l * 0.95)), shade];
    return light > 0 ? [colour.map((v) => (v * 0.55 + 255 * 0.45) * (max / 255)) as Rgb, light] : null;
  }
  if (shade > 0.2) return [[70, 44, 16].map((v) => v * (0.5 + l)) as Rgb, shade];
  return light > 0 ? [gold(0.12 + (max / 255) * 0.66), light] : null;
};

/** The brown coat takes the colour, gold at S; the white mane and the horn stay. */
const unicorn: Rule = ({ h, ch, l }, level) => {
  const coat = between(h, 340, 40) ? clamp01((ch - 30) / 40) : 0;
  if (coat === 0) return null;
  return [level < 5 ? ramp(rankColour(level), clamp01(l * 0.9)) : gold(0.2 + l * 0.75), coat];
};

/** The rules by kind (`PK_*`, `Resource/define.h:250-256`), each as on its shade sheet the owner approved 2026-12-16. */
const RULES: Readonly<Record<number, Rule>> = {
  0: tiger, 1: darkCoat(45), 2: rabbit, 3: fox, 4: darkCoat(45), 5: darkCoat(58), 6: unicorn,
};

/** A texel of kind `kind`'s S skin at `uv` as a reborn pet of rank `level` wears it. */
export function recolorTexel(rgb: readonly number[], uv: readonly [number, number], kind: number, level: number): Rgb {
  const same: Rgb = [rgb[0]!, rgb[1]!, rgb[2]!];
  const [r, g, b] = same;
  const max = Math.max(r, g, b), ch = max - Math.min(r, g, b);
  let h = 0;
  if (ch > 0) h = 60 * (max === r ? (((g - b) / ch) % 6 + 6) % 6 : max === g ? (b - r) / ch + 2 : (r - g) / ch + 4);
  const hit = RULES[kind]?.({ h, ch, max, l: clamp01((max / 255) * 1.12), uv }, level) ?? null;
  return hit === null ? same : mix(same, hit[0], hit[1]).map(Math.round) as Rgb;
}

/** `recolorTexel` on the skin's texel, in sRGB as it is (the texture reads linear: put back and forth). */
const DECLARATIONS = `
uniform vec3 uReborn;
uniform float uRebornS;
uniform int uRebornKind;
vec3 rebornToSrgb( vec3 c ) { return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - 0.055, c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) ); }
vec3 rebornToLinear( vec3 c ) { return mix( pow( c * 0.9478672986 + 0.0521327014, vec3( 2.4 ) ), c * 0.0773993808, vec3( lessThanEqual( c, vec3( 0.04045 ) ) ) ); }
vec3 rebornRamp( vec3 t, float l ) { return l < 0.62 ? t * ( l / 0.62 ) : t + ( 1.0 - t ) * clamp( ( l - 0.62 ) / 0.38, 0.0, 1.0 ) * 0.75; }
float rebornUnit( float x ) { return clamp( x, 0.0, 1.0 ); }
// RULES one for one: what a texel turns towards in rgb, how far in a; mx and ch in 0-255
vec4 rebornTiger( float h, float ch, float mx, float l, vec2 uv ) {
  float stripe = ( h >= 27.0 && h <= 75.0 ) ? rebornUnit( ( ch - 12.0 ) / 40.0 ) : 0.0;
  if ( uRebornS < 0.5 ) {
    if ( stripe > 0.0 ) return vec4( rebornRamp( uReborn, rebornUnit( l * 1.08 ) ), stripe );
    if ( h >= 180.0 && h <= 235.0 && ch > 40.0 && uv.x < 0.35 && uv.y < 0.35 ) return vec4( rebornRamp( uReborn, l ), 1.0 );
    return vec4( 0.0 );
  }
  float dark = stripe > 0.02 ? stripe : 0.0;
  float body = ( mx < 135.0 && ch < 34.0 ) ? rebornUnit( ( 135.0 - mx ) / 40.0 ) : 0.0;
  if ( body > dark && stripe < 0.3 ) return vec4( rebornRamp( uReborn, rebornUnit( 0.42 + mx / 255.0 * 1.15 ) ), body );
  return vec4( ( vec3( 14.0, 10.0, 12.0 ) + l * 18.0 ) / 255.0, dark );
}
vec4 rebornDarkCoat( float h, float ch, float mx, float l, float last ) {
  float accent = ( h >= 340.0 || h <= last ) ? rebornUnit( ( ch - 45.0 ) / 45.0 ) : 0.0;
  if ( uRebornS < 0.5 ) return vec4( rebornRamp( uReborn, rebornUnit( l * 1.08 ) ), accent );
  float body = ( mx < 135.0 && ch < 55.0 ) ? rebornUnit( ( 135.0 - mx ) / 40.0 ) : 0.0;
  if ( body > accent && accent < 0.3 ) return vec4( rebornRamp( uReborn, rebornUnit( 0.42 + mx / 255.0 * 1.15 ) ), body );
  return vec4( ( vec3( 14.0, 10.0, 12.0 ) + l * 20.0 ) / 255.0, accent );
}
vec4 rebornRabbit( float h, float ch, float mx, float l ) {
  float pink = ( h >= 300.0 || h <= 20.0 ) ? rebornUnit( ( ch - 25.0 ) / 50.0 ) : 0.0;
  if ( uRebornS < 0.5 ) return vec4( rebornRamp( uReborn, rebornUnit( l * 0.66 + 0.06 ) ), pink );
  if ( pink > 0.3 ) return vec4( vec3( 60.0, 34.0, 20.0 ) / 255.0, pink );
  return vec4( rebornRamp( uReborn, rebornUnit( 0.15 + mx / 255.0 * 0.62 ) ), rebornUnit( ( mx - 90.0 ) / 60.0 ) );
}
vec4 rebornFox( float h, float ch, float mx, float l ) {
  float light = rebornUnit( ( mx - 140.0 ) / 50.0 ) * rebornUnit( ( 80.0 - ch ) / 30.0 );
  float shade = ( h >= 200.0 && h <= 290.0 && mx <= 190.0 ) ? rebornUnit( ( 190.0 - mx ) / 40.0 ) : 0.0;
  if ( uRebornS < 0.5 ) {
    if ( shade > 0.2 ) return vec4( rebornRamp( uReborn, rebornUnit( l * 0.95 ) ), shade );
    return vec4( ( uReborn * 0.55 + 0.45 ) * mx / 255.0, light );
  }
  if ( shade > 0.2 ) return vec4( vec3( 70.0, 44.0, 16.0 ) / 255.0 * ( 0.5 + l ), shade );
  return vec4( rebornRamp( uReborn, rebornUnit( 0.12 + mx / 255.0 * 0.66 ) ), light );
}
vec4 rebornUnicorn( float h, float ch, float l ) {
  float coat = ( h >= 340.0 || h <= 40.0 ) ? rebornUnit( ( ch - 30.0 ) / 40.0 ) : 0.0;
  return vec4( rebornRamp( uReborn, rebornUnit( uRebornS < 0.5 ? l * 0.9 : 0.2 + l * 0.75 ) ), coat );
}
vec3 rebornRecolor( vec3 c, vec2 uv ) {
  float mx = max( c.r, max( c.g, c.b ) );
  float ch = mx - min( c.r, min( c.g, c.b ) );
  float h = 0.0;
  if ( ch > 0.0 ) {
    if ( mx == c.r ) h = mod( ( c.g - c.b ) / ch, 6.0 );
    else if ( mx == c.g ) h = ( c.b - c.r ) / ch + 2.0;
    else h = ( c.r - c.g ) / ch + 4.0;
    h *= 60.0;
  }
  float l = rebornUnit( mx * 1.12 );
  ch *= 255.0;
  mx *= 255.0;
  vec4 hit = vec4( 0.0 );
  if ( uRebornKind == 0 ) hit = rebornTiger( h, ch, mx, l, uv );
  else if ( uRebornKind == 1 || uRebornKind == 4 ) hit = rebornDarkCoat( h, ch, mx, l, 45.0 );
  else if ( uRebornKind == 5 ) hit = rebornDarkCoat( h, ch, mx, l, 58.0 );
  else if ( uRebornKind == 2 ) hit = rebornRabbit( h, ch, mx, l );
  else if ( uRebornKind == 3 ) hit = rebornFox( h, ch, mx, l );
  else if ( uRebornKind == 6 ) hit = rebornUnicorn( h, ch, l );
  return mix( c, hit.rgb, hit.a );
}
`;
const RECOLOUR = `#include <map_fragment>
#ifdef USE_MAP
  diffuseColor.rgb = rebornToLinear( rebornRecolor( rebornToSrgb( diffuseColor.rgb ), vMapUv ) );
#endif`;

/** A copy of `material` that recolours its texture, still compiling what `material` compiled (the hit's flash). */
function dressed(material: Material, { kind, level }: RebornLook): Material {
  const copy = material.clone();
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const [r, g, b] = rankColour(level);
  // not a Color: the shader works on the sRGB numbers as `recolorTexel` does
  const uniforms = {
    uReborn: { value: [r / 255, g / 255, b / 255] }, uRebornS: { value: level === 5 ? 1 : 0 },
    uRebornKind: { value: kind },
  };
  copy.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${DECLARATIONS}`)
      .replace('#include <map_fragment>', RECOLOUR);
  };
  copy.customProgramCacheKey = () => `${key}|reborn`;
  return copy;
}

/** The aura by rank from B up: how far out from the body (model metres) and how strong. */
const AURAS: Readonly<Record<number, { out: number; opacity: number }>> = {
  3: { out: 0.04, opacity: 0.22 }, 4: { out: 0.05, opacity: 0.34 }, 5: { out: 0.06, opacity: 0.4 },
};

/**
 * The body's far side drawn again a little larger, added to what is behind it: a rim of light round the pet, strongest at
 * the body and fading to nothing at its own edge (where its far side turns away), a glow rather than an outline.
 */
function auraMaterial(level: number, skin: Material, size: number): MeshBasicMaterial {
  const { opacity } = AURAS[level]!;
  // rounded once: the shader's text and its cache key must be the same number
  const out = (AURAS[level]!.out * size).toFixed(4);
  const [r, g, b] = rankColour(level);
  const material = new MeshBasicMaterial({
    color: new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace), transparent: true, opacity, side: BackSide,
    blending: AdditiveBlending, depthWrite: false,
  });
  // the skin's cut-outs (fur and whisker cards) stay cut out: its texture's alpha alone, not its colours
  const { map, alphaTest } = skin as Material & { map?: Texture | null };
  material.map = map ?? null;
  material.alphaTest = alphaTest * opacity;
  // out along the normal before the skinning, so the rim follows the pose
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRim;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed += normalize( normal ) * ${out};`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_SKINNING
  vRim = abs( dot( normalize( normalMatrix * objectNormal ), normalize( -mvPosition.xyz ) ) );
#else
  vRim = abs( dot( normalize( normalMatrix * normal ), normalize( -mvPosition.xyz ) ) );
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRim;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= pow( vRim, 1.6 );')
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n  diffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif');
  };
  material.customProgramCacheKey = () => `reborn-aura-${out}`;
  return material;
}

/** The twinkling gold points round an S pet. */
export const SPARKLES = 12;

/**
 * The box of `meshes` in `root`'s own space. Each mesh's own box, not `Box3.setFromObject`'s: that one lies along the
 * world's axes, so it grew with the way the pet faced.
 */
function boxOf(root: Object3D, meshes: readonly Mesh[]): Box3 {
  root.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true); // this one also sets the skinned meshes' inverse matrices, which their boxes are taken with
  const toRoot = root.matrixWorld.clone().invert(), box = new Box3(), own = new Box3(), matrix = new Matrix4();
  for (const mesh of meshes) {
    const holder = mesh instanceof SkinnedMesh ? mesh : mesh.geometry;
    if (holder.boundingBox === null) holder.computeBoundingBox();
    box.union(own.copy(holder.boundingBox!).applyMatrix4(matrix.multiplyMatrices(toRoot, mesh.matrixWorld)));
  }
  return box;
}

/**
 * How big the aura and the sparkles are on this model: 1 for a pet of the tiger's size (2 metres corner to corner) or
 * bigger, less for a smaller one (the rabbit, under 1 metre, is drowned by a tiger's glow).
 */
const sizeOf = (box: Box3): number => (box.isEmpty() ? 1 : Math.min(1, box.getSize(new Vector3()).length() / 2));

function sparkles(box: Box3, scale: number): Points {
  const position = new Float32Array(SPARKLES * 3), phase = new Float32Array(SPARKLES);
  const half = box.isEmpty() ? [0.4, 0.4, 0.6] : [(box.max.x - box.min.x) / 2, (box.max.y - box.min.y) / 2, (box.max.z - box.min.z) / 2];
  const middle = box.isEmpty() ? [0, 0.4, 0] : [(box.max.x + box.min.x) / 2, (box.max.y + box.min.y) / 2, (box.max.z + box.min.z) / 2];
  for (let i = 0; i < SPARKLES; i++) {
    const angle = i * 2.399963; // the golden angle: spread evenly
    const up = ((i * 0.618034) % 1) * 1.6 - 0.6;
    position.set([
      middle[0]! + Math.cos(angle) * half[0]! * 1.05, middle[1]! + up * half[1]!, middle[2]! + Math.sin(angle) * half[2]! * 1.05,
    ], i * 3);
    phase[i] = i * 1.7;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aPhase', new BufferAttribute(phase, 1));
  const size = new Vector2();
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixels: { value: 300 }, uSize: { value: 0.24 * scale } },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixels;
      uniform float uSize;
      varying float vGlow;
      void main() {
        vGlow = pow( 0.5 + 0.5 * sin( uTime * 2.6 + aPhase ), 3.0 );
        vec4 seen = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * seen;
        gl_PointSize = uSize * uPixels * projectionMatrix[1][1] / max( -seen.z, 0.1 ) * ( 0.5 + 0.5 * vGlow );
      }`,
    fragmentShader: `
      varying float vGlow;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float core = max( 0.0, 1.0 - 4.0 * length( d ) );
        float rays = max( 0.0, 1.0 - 2.0 * length( d ) ) * max( 0.0, 1.0 - 90.0 * abs( d.x * d.y ) );
        // the brightness goes in the alpha: an alpha of 1 painted black squares on a see-through picture (the portrait)
        float lit = min( 1.0, core + rays ) * vGlow;
        if ( lit < 0.01 ) discard;
        gl_FragColor = vec4( 1.0, 0.84, 0.38, lit );
      }`,
    transparent: true, blending: AdditiveBlending, depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.raycast = () => {};
  points.onBeforeRender = (renderer) => {
    material.uniforms.uTime!.value = performance.now() / 1000;
    material.uniforms.uPixels!.value = renderer.getCurrentViewport !== undefined
      ? renderer.getDrawingBufferSize(size).y / 2 : 300;
  };
  return points;
}

/**
 * Puts `look` on the pet's model under `root` and gives back how to take it off, which must be done before the model is
 * given back (its parts are shared with the next pet loaded). The materials worn are copies; the cache's are not changed.
 */
export function applyRebornSkin(root: Object3D, look: RebornLook): () => void {
  const undos: Array<() => void> = [];
  const meshes: Mesh[] = [];
  root.traverse((object) => { if (object instanceof Mesh) meshes.push(object); });
  const box = boxOf(root, meshes), size = sizeOf(box);
  const glint = look.level === 5 ? sparkles(box, size) : null;
  const auras: MeshBasicMaterial[] = [];
  for (const mesh of meshes) {
    if (RULES[look.kind] !== undefined) {
      const own = mesh.material;
      const worn = Array.isArray(own) ? own.map((m) => dressed(m, look)) : dressed(own, look);
      mesh.material = worn;
      undos.push(() => {
        mesh.material = own;
        for (const copy of Array.isArray(worn) ? worn : [worn]) copy.dispose();
      });
    }
    if (AURAS[look.level] === undefined) continue;
    const skin = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const aura = auraMaterial(look.level, skin, size);
    auras.push(aura);
    const shell = mesh instanceof SkinnedMesh ? new SkinnedMesh(mesh.geometry, aura) : new Mesh(mesh.geometry, aura);
    if (shell instanceof SkinnedMesh) shell.bind((mesh as SkinnedMesh).skeleton, (mesh as SkinnedMesh).bindMatrix);
    shell.frustumCulled = false;
    shell.raycast = () => {};
    // under the mesh, not beside it: a detail level may be the mesh itself (the nine-tail fox's), hidden or taken off alone
    mesh.add(shell);
    undos.push(() => shell.removeFromParent());
  }
  undos.push(() => { for (const aura of auras) aura.dispose(); });
  if (glint !== null) {
    root.add(glint);
    undos.push(() => {
      glint.removeFromParent();
      glint.geometry.dispose();
      (glint.material as ShaderMaterial).dispose();
    });
  }
  return () => { for (const undo of undos.splice(0)) undo(); };
}
