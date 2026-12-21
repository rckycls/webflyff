// custom (owner 2026-12-21): the World Boss's skin. The boss is a copy of Giant Syliaca made big; its own texture is recoloured
// in its shader (no new texture files, like render/rebornSkin.ts) to look new: dark armour of hexagon scales, each a little dome
// that is lit (a key light, a mirror of a dusk sky tinted by an oil-slick film, a sharp highlight), body colours that flow from
// indigo to teal to violet, fine gold rings and seams, a jewel in some scales, soft glints and a faint aura. `strength` 1 is the boss, 0.6 its minions (the same look, quieter). Preview: docs/world-boss-skin-2026-12-21.png.

import { AdditiveBlending, BackSide, Box3, Color, Matrix4, Mesh, MeshBasicMaterial, SRGBColorSpace, SkinnedMesh, Vector3 } from 'three';
import type { Material, Object3D, Texture, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';

/** How many scales run across the skin's texture (u); the cells are hexagons of this size. */
export const SCALES_ACROSS = 64;

const DECLARATIONS_VERTEX = `varying vec3 vWbN;\nvarying vec3 vWbV;`;
const DECLARATIONS_FRAGMENT = `
uniform float uWbTime;
uniform float uWbStrength;
uniform float uWbPulse;
varying vec3 vWbN;
varying vec3 vWbV;
float wbHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
// the oil-slick: a smooth cosine palette running teal, blue, violet, magenta, gold as t grows
vec3 wbSlick( float t ) { return 0.5 + 0.5 * cos( 6.28318 * ( t + vec3( 0.0, 0.2, 0.45 ) ) ); }
float wbNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( wbHash( i ), wbHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( wbHash( i + vec2( 0.0, 1.0 ) ), wbHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
// a hexagon grid: xy the offset from the nearest cell's middle, zw its id
vec4 wbCell( vec2 p ) {
  vec2 r = vec2( 1.0, 1.7320508 );
  vec2 h = r * 0.5;
  vec2 a = mod( p, r ) - h;
  vec2 b = mod( p - h, r ) - h;
  vec2 g = dot( a, a ) < dot( b, b ) ? a : b;
  return vec4( g, p - g );
}
// the sky the scales mirror: a deep zenith, a teal-violet haze at the horizon, a warm low sun
vec3 wbSky( vec3 r, float t ) {
  float up = clamp( r.y * 0.5 + 0.5, 0.0, 1.0 );
  vec3 col = mix( vec3( 0.16, 0.12, 0.34 ), vec3( 0.02, 0.05, 0.16 ), smoothstep( 0.45, 1.0, up ) );
  col = mix( col, vec3( 0.05, 0.42, 0.50 ), smoothstep( 0.18, 0.46, up ) * ( 1.0 - smoothstep( 0.46, 0.62, up ) ) );
  vec3 sun = normalize( vec3( -0.5 + 0.1 * sin( t * 0.3 ), 0.35, 0.8 ) );
  col += vec3( 1.0, 0.72, 0.38 ) * pow( max( dot( r, sun ), 0.0 ), 28.0 ) * 1.4;
  return col;
}
vec3 wbSkin( vec3 c, vec2 uv ) {
  vec3 n = normalize( vWbN );
  vec3 v = normalize( vWbV );
  if ( dot( n, v ) < 0.0 ) n = -n; // the far side of a thin part
  vec2 p = vec2( uv.x * ${SCALES_ACROSS.toFixed(1)}, uv.y * ${(SCALES_ACROSS * 1.1547).toFixed(4)} );
  vec4 cell = wbCell( p );
  float fw = max( fwidth( p.x ), fwidth( p.y ) );
  float detail = 1.0 - smoothstep( 0.22, 0.65, fw ); // a far or squeezed skin fades to its average instead of shimmering
  float rnd = wbHash( cell.zw );
  float d = clamp( length( cell.xy * vec2( 1.0, 0.8660254 ) ) * 2.0, 0.0, 1.0 ); // 0 middle, 1 edge
  float dome = sqrt( 1.0 - d * d );
  // the surface frame from the screen derivatives, to tilt the normal over each scale like a little dome
  vec3 dp1 = dFdx( -vWbV ), dp2 = dFdy( -vWbV );
  vec2 duv1 = dFdx( p ), duv2 = dFdy( p );
  vec3 dp2perp = cross( dp2, n ), dp1perp = cross( n, dp1 );
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt( max( dot( T, T ), dot( B, B ) ) + 1e-12 );
  T *= invmax; B *= invmax;
  vec2 slope = cell.xy * ( 1.6 * d ) * detail;
  vec3 bn = normalize( n + ( T * slope.x + B * slope.y ) * 0.9 );
  // the light: a key from the upper left front, a cool fill from behind on the right
  vec3 L = normalize( vec3( -0.45, 0.75, 0.5 ) );
  vec3 H = normalize( L + v );
  float diff = clamp( dot( bn, L ) * 0.5 + 0.5, 0.0, 1.0 );
  float spec = pow( max( dot( bn, H ), 0.0 ), 90.0 ) + 0.25 * pow( max( dot( bn, H ), 0.0 ), 14.0 );
  float nv = clamp( dot( bn, v ), 0.0, 1.0 );
  float fres = 0.06 + 0.94 * pow( 1.0 - nv, 4.0 );
  float lum = dot( c, vec3( 0.299, 0.587, 0.114 ) );
  // the base: a deep indigo-black armour that keeps the texture's own markings
  // the body's colour flows over it in soft zones: midnight indigo, deep teal, royal violet, blended smoothly
  float zone = wbNoise( uv * vec2( 3.0, 5.0 ) + vec2( 0.0, uWbTime * 0.015 ) ) * 0.65 + wbNoise( uv * vec2( 9.0, 14.0 ) ) * 0.35;
  vec3 zoneCol = mix( mix( vec3( 0.020, 0.022, 0.095 ), vec3( 0.000, 0.105, 0.150 ), smoothstep( 0.28, 0.52, zone ) ), vec3( 0.115, 0.034, 0.190 ), smoothstep( 0.52, 0.78, zone ) );
  vec3 base = zoneCol + vec3( 0.07, 0.08, 0.12 ) * lum;
  // the film: the colour of the mirror shifts with the angle, the scale it is on and the time
  vec3 film = wbSlick( ( 1.0 - nv ) * 1.1 + rnd * 0.25 * detail + zone * 0.7 + bn.y * 0.15 + uWbTime * 0.02 );
  vec3 env = wbSky( reflect( -v, bn ), uWbTime );
  vec3 colour = base * ( 0.35 + 1.1 * diff );
  colour += env * film * ( 0.10 + 0.9 * fres ) * 0.8; // the mirror, tinted by the film, strongest at the grazing edges
  colour += vec3( 1.0, 0.95, 0.85 ) * spec * 0.55 * ( 0.4 + 0.6 * dome );
  // the seams: dark between the scales, with a thin molten-gold glow that breathes along them
  float seam = smoothstep( 0.78, 0.97, d ) * detail;
  colour *= 1.0 - 0.8 * seam;
  float breathe = 0.55 + 0.45 * sin( uWbTime * 1.1 + rnd * 6.28 + uv.y * 20.0 );
  colour += vec3( 1.0, 0.62, 0.18 ) * smoothstep( 0.7, 0.86, d ) * ( 1.0 - smoothstep( 0.86, 0.97, d ) ) * ( 0.25 + 0.45 * breathe ) * detail;
  // linings: two fine gold rings inside every scale, and a bright thin line along the silhouette
  // (a crescent lining on each scale's lit upper-left edge, like a bevel, rather than a full ring)
  float cres = ( 1.0 - smoothstep( 0.0, 0.07, abs( d - 0.62 ) ) ) * smoothstep( 0.0, 0.6, dot( normalize( cell.xy + 0.0001 ), vec2( -0.6, 0.8 ) ) );
  colour += vec3( 1.0, 0.82, 0.5 ) * cres * 0.5 * detail;
  colour += wbSlick( uWbTime * 0.05 + zone ) * pow( 1.0 - nv, 7.0 ) * 0.9;
  // a jewel in the middle of some scales, and a fine grain over all
  float jewel = smoothstep( 0.13, 0.0, d ) * step( 0.7, rnd ) * detail;
  colour += mix( vec3( 1.0, 0.85, 0.5 ), film, 0.5 ) * jewel * ( 0.45 + 0.35 * breathe );
  colour *= 0.94 + 0.12 * wbHash( floor( p * 11.0 ) );
  // a soft glint that rises and fades on a few scales at a time
  float tw = pow( max( 0.0, sin( uWbTime * 1.2 + rnd * 40.0 ) ), 30.0 ) * step( 0.75, rnd );
  colour += vec3( 1.0, 0.92, 0.7 ) * tw * dome * detail;
  // the attack cue: while the boss swings or casts, the seams and rims flare gold-white and the whole body glows from within
  colour += vec3( 1.0, 0.72, 0.30 ) * uWbPulse * ( 0.10 + 0.9 * fres + 1.4 * seam + 0.5 * smoothstep( 0.7, 0.86, d ) * ( 1.0 - smoothstep( 0.86, 0.97, d ) ) ) * detail;
  colour += wbSlick( uWbTime * 0.6 ) * uWbPulse * 0.18;
  colour = colour / ( 1.0 + colour * 0.55 ); // a gentle shoulder: no flat blown colour
  colour = pow( clamp( colour * 1.25, 0.0, 1.0 ), vec3( 2.2 ) ); // the numbers above are sRGB as the eye reads them; the diffuse is linear
  return mix( c, colour, uWbStrength );
}`;

/** A copy of `material` that wears the skin, still compiling what `material` compiled (the hit's flash). */
function dressed(material: Material, strength: number, uniforms: { uWbTime: { value: number }; uWbStrength: { value: number }; uWbPulse: { value: number } }): Material {
  const copy = material.clone();
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  copy.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${DECLARATIONS_VERTEX}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_SKINNING
  vWbN = normalize( normalMatrix * objectNormal );
#else
  vWbN = normalize( normalMatrix * normal );
#endif
  vWbV = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${DECLARATIONS_FRAGMENT}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  diffuseColor.rgb = wbSkin( diffuseColor.rgb, vMapUv );
#endif`);
  };
  copy.customProgramCacheKey = () => `${key}|worldboss`;
  void strength;
  return copy;
}

/** The faint aura: the body's far side again, a little larger, added to what is behind it, fading to nothing at its edge. */
function auraMaterial(skin: Material, out: number, opacity: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    color: new Color().setRGB(0.42, 0.3, 1.0, SRGBColorSpace), transparent: true, opacity, side: BackSide, blending: AdditiveBlending, depthWrite: false,
  });
  const { map, alphaTest } = skin as Material & { map?: Texture | null };
  material.map = map ?? null;
  material.alphaTest = alphaTest * opacity;
  const size = out.toFixed(4);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRim;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed += normalize( normal ) * ${size};`)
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
  material.customProgramCacheKey = () => `worldboss-aura-${size}`;
  return material;
}

/** The box of `meshes` in `root`'s own space, each mesh's own box (as rebornSkin.ts does). */
function boxOf(root: Object3D, meshes: readonly Mesh[]): Box3 {
  root.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert(), box = new Box3(), own = new Box3(), matrix = new Matrix4();
  for (const mesh of meshes) {
    const holder = mesh instanceof SkinnedMesh ? mesh : mesh.geometry;
    if (holder.boundingBox === null) holder.computeBoundingBox();
    box.union(own.copy(holder.boundingBox!).applyMatrix4(matrix.multiplyMatrices(toRoot, mesh.matrixWorld)));
  }
  return box;
}

/**
 * Puts the World Boss's skin on the model under `root` (`strength` 1 the boss, 0.6 a minion) and gives back how to take it
 * off, which must be done before the model is given back. The materials worn are copies; the cache's are not changed.
 */
export function applyWorldBossSkin(root: Object3D, strength: number, pulse: { value: number } = { value: 0 }): () => void {
  const undos: Array<() => void> = [];
  const meshes: Mesh[] = [];
  root.traverse((object) => { if (object instanceof Mesh) meshes.push(object); });
  const box = boxOf(root, meshes);
  const length = box.isEmpty() ? 2 : box.getSize(new Vector3()).length();
  const uniforms = { uWbTime: { value: 0 }, uWbStrength: { value: Math.min(1, Math.max(0, strength)) }, uWbPulse: pulse };
  const auras: MeshBasicMaterial[] = [];
  for (const mesh of meshes) {
    const own = mesh.material;
    const worn = Array.isArray(own) ? own.map((m) => dressed(m, strength, uniforms)) : dressed(own, strength, uniforms);
    mesh.material = worn;
    const before = mesh.onBeforeRender;
    mesh.onBeforeRender = function (...args) { uniforms.uWbTime.value = performance.now() / 1000; before.apply(this, args); };
    undos.push(() => {
      mesh.material = own;
      mesh.onBeforeRender = before;
      for (const copy of Array.isArray(worn) ? worn : [worn]) copy.dispose();
    });
    const skin = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const aura = auraMaterial(skin, 0.03 * Math.min(1, length / 2), 0.28 * uniforms.uWbStrength.value);
    auras.push(aura);
    const shell = mesh instanceof SkinnedMesh ? new SkinnedMesh(mesh.geometry, aura) : new Mesh(mesh.geometry, aura);
    if (shell instanceof SkinnedMesh) shell.bind((mesh as SkinnedMesh).skeleton, (mesh as SkinnedMesh).bindMatrix);
    shell.frustumCulled = false;
    shell.raycast = () => {};
    mesh.add(shell);
    undos.push(() => shell.removeFromParent());
  }
  undos.push(() => { for (const aura of auras) aura.dispose(); });
  return () => { for (const undo of undos.splice(0)) undo(); };
}
