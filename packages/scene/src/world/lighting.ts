// The world's light. Noon is what Piece 1 drew, and what every screen but the game world still draws. Copies the
// outdoor branch of CWorld::SetLight
// (Source/_Common/World3D.cpp:1778-2010), which is the one Madrigal takes: its .wld says `indoor 0`, and none of the
// continents around the start (WdMadrigal.wld.cnt) has `C_useEnvir 1`, so the __BS_CHANGING_ENVIR branch (:1793-1834)
// is skipped. The .wld's own `ambient`, `diffuse` and `lightDir` are read only by the indoor branch (:1837-1893).
//
//   :1903-1917  the colours come from the 24-hour table m_k24Light, which is gs_kLight (WorldEnvironment.cpp:15-42)
//               unless the .wld says `use24light` (Madrigal's does not, so InitWorldEnvir copies the default, :173).
//               nHour is the game hour minus one (:1907), so at 12:00 the entry is [10]: diffuse 1.0, ambient 0.5.
//   :1937-1939  bloom is off (HwOption.cpp:747 forces m_nBloom = 0), so nothing is scaled down there.
//   :1960-1972  (no __YENV, VersionCommon.h:272) diffuse *= 1.1, ambient *= 0.9: 1.1 and 0.45.
//   :1982-1988  the sun: (0, 0, 1) turned about x by m_fSunAngle + 180 degrees, where m_fSunAngle is
//               -(minutes from noon)^2 / 2500 + 45 (SkyBox.cpp:590-591), 45 at noon: the light points along
//               (0, sin 45, -cos 45) in D3D, i.e. up and toward -z.
//   :1997-2004  D3DRS_AMBIENT = (DWORD)(ambient * 255) = 114 as a colour.
//
// Fixed-function D3D lights a vertex with `material.ambient * (D3DRS_AMBIENT + light.ambient) + material.diffuse *
// light.diffuse * max(N . L, 0)`, with L pointing at the light (minus the light's direction). The terrain and the
// static models have material ambient and diffuse 1 (World3D.cpp:2050-2058, Material.cpp:151-156), so their ambient is
// 114/255 + 0.45 and their sun 1.1. (The skinning shader of animated models uses ambient + 0.4 instead,
// World3D.cpp:779 and the IDR_DATA1 vertex shader: 0.85, which the viewer does not tell apart.) At noon the sun is
// below the horizon for the lighting (L points down), so flat ground gets the ambient alone, as in the client.
//
// custom (owner 2026-12-30): day and night. The light is no longer always noon: `hourLight` gives it for any time of
// day, for the worlds the game client picks (dayNight.ts has the hours). It takes the COLOURS of the 24-hour table and
// nothing else. The sun's direction stays noon's at every hour, on purpose: Neuz's own cannot be copied as it stands.
// With the formula above (SkyBox.cpp:590-591) the light shines up from the ground at night, so flat ground at 3:00
// would be brighter (about 0.96) than at noon (0.90). And CSkyBox::Render writes `m_fSunAngle` again whenever it draws
// the sun or the moon (SkyBox.cpp:633 and :684) before SetLight reads it, which lights noon's flat ground fully (1.0):
// not the day this client has shown since Piece 1. So noon is the anchor and the table only tints and dims it.

import type { Vec3, WorldManifest } from '@flyffweb/formats';
import type { DayTime } from './dayNight';

export interface WorldLight {
  /** The light every surface gets whatever its normal, a grey level as D3D stores it (0 to 1, no colour management). */
  ambient: number;
  /** The sun's colour, the same way. */
  sunColor: number;
  /** Unit vector from the surface toward the sun, in the web frame. */
  sunDirection: Vec3;
}

/** gs_kLight[10] (WorldEnvironment.cpp:26): the entry CWorld::SetLight reads at 12:00. */
const NOON_DIFFUSE = 1.0;
const NOON_AMBIENT = 0.5;
/** World3D.cpp:1960-1972. */
const DIFFUSE_SCALE = 1.1;
const AMBIENT_SCALE = 0.9;
/** SkyBox.cpp:591 at noon. */
const NOON_SUN_ANGLE_DEGREES = 45;

export function noonLight(): WorldLight {
  const ambient = NOON_AMBIENT * AMBIENT_SCALE;
  // D3DRS_AMBIENT is a D3DCOLOR: the float is truncated to a byte (World3D.cpp:1997-2000)
  const globalAmbient = Math.trunc(ambient * 255) / 255;

  // D3DXMatrixRotationX(a) turns the row vector (0, 0, 1) into (0, -sin a, cos a)
  const a = ((NOON_SUN_ANGLE_DEGREES + 180) * Math.PI) / 180;
  const lightDirection: Vec3 = [0, -Math.sin(a), Math.cos(a)];
  // toward the light is minus the direction it shines in; the web frame negates z
  const towardSun: Vec3 = [0 - lightDirection[0], 0 - lightDirection[1], lightDirection[2]];

  return { ambient: globalAmbient + ambient, sunColor: NOON_DIFFUSE * DIFFUSE_SCALE, sunDirection: towardSun };
}

/** The red, green and blue of a D3DCOLOR (0xAARRGGBB) as 0 to 1; alpha is ignored. */
export function d3dColor(argb: number): [number, number, number] {
  return [((argb >>> 16) & 0xff) / 255, ((argb >>> 8) & 0xff) / 255, (argb & 0xff) / 255];
}

/** A light in colour: red, green and blue of each part, as D3D stores them (0 to 1). */
export interface WorldLightRgb {
  ambient: [number, number, number];
  sunColor: [number, number, number];
  /** Unit vector from the surface toward the light, in the web frame. */
  sunDirection: Vec3;
}

const f32 = Math.fround;

/** A grey `WorldLight` as a `WorldLightRgb`. */
export function rgbLight(light: WorldLight): WorldLightRgb {
  return { ambient: [light.ambient, light.ambient, light.ambient], sunColor: [light.sunColor, light.sunColor, light.sunColor], sunDirection: light.sunDirection };
}

/**
 * 2026-11-15 (post-merge): the indoor branch of `CWorld::SetLight` (World3D.cpp:1837-1893), from the .wld's `ambient` and
 * `diffuse` (D3DCOLORs) and `lightDir` (D3D), in floats as the C++ keeps them:
 *
 *   :1841-1850  the diffuse and the ambient are the colours' bytes over 255.f; bloom is off (see the top), and
 *               `HookUpdateLight` does nothing where no continent uses its environment.
 *   :1870-1880  diffuse += 0.1f, ambient *= 0.9f.
 *   :1884       the light shines along `lightDir`; :1887-1891 D3DRS_AMBIENT = (DWORD)(ambient * 255).
 *
 * D3D clamps each vertex's light at 1 before it meets the texture (three.js does not): a channel whose ambient (the global
 * one plus the light's) is 1 or more is lit fully everywhere, so it is 1 there and the light adds nothing. A `lightDir` of
 * no length is a directional light D3D refuses (`SetLight` fails, `Light.cpp:28-31`), so the light set before stays:
 * `outdoor`'s colour and direction (the outdoor world the player came from, at noon here). (Its own ambient part stays
 * too; the indoor one stands in for it: 0.45 against 0.4518 in the small guild house.)
 */
export function indoorLight(ambient: number, diffuse: number, lightDir: Vec3, outdoor: WorldLight = noonLight()): WorldLightRgb {
  const ambients: [number, number, number] = [0, 0, 0];
  const suns: [number, number, number] = [0, 0, 0];
  const aimed = lightDir[0] !== 0 || lightDir[1] !== 0 || lightDir[2] !== 0;
  for (let i = 0; i < 3; i++) {
    const shift = 16 - i * 8;
    const light = f32(f32(((ambient >>> shift) & 0xff) / 255) * f32(0.9));
    const sun = aimed ? f32(f32(((diffuse >>> shift) & 0xff) / 255) + f32(0.1)) : outdoor.sunColor;
    const total = Math.trunc(f32(light * 255)) / 255 + light;
    ambients[i] = Math.min(total, 1);
    suns[i] = total >= 1 ? 0 : sun;
  }
  let sunDirection = outdoor.sunDirection;
  if (aimed) {
    // toward the light is minus the direction it shines in; the web frame negates z
    const length = Math.hypot(lightDir[0], lightDir[1], lightDir[2]);
    sunDirection = [0 - lightDir[0] / length, 0 - lightDir[1] / length, lightDir[2] / length + 0];
  }
  return { ambient: ambients, sunColor: suns, sunDirection };
}

/**
 * 2026-11-15 (post-merge): the stage's light: a world's own indoor light (`indoorLight`) when `indoor` asks for it and its
 * manifest is an indoor one that carries it, else the noon light.
 */
export function stageLight(manifest: Pick<WorldManifest, 'indoor' | 'ambient' | 'diffuse' | 'lightDir'>, indoor: boolean): WorldLightRgb {
  if (indoor && manifest.indoor === true && manifest.diffuse !== undefined && manifest.lightDir !== undefined) {
    return indoorLight(manifest.ambient, manifest.diffuse, manifest.lightDir);
  }
  return rgbLight(noonLight());
}

/** custom (owner 2026-12-08): a light factor as given, or 1 (the light as it is) when it is not a number of 0 or more. */
export function lightFactor(scale: number | undefined): number {
  return scale !== undefined && Number.isFinite(scale) && scale >= 0 ? scale : 1;
}

/**
 * custom (owner 2026-12-08): `light` `scale` times as bright, its ambient and its sun alike (the direction stays), for a
 * world the game draws darker than its map's own light (Dark Ivillis on the Sa Ta temple's map). 1 gives it as it is.
 */
export function dimLight(light: WorldLightRgb, scale: number): WorldLightRgb {
  const factor = lightFactor(scale);
  if (factor === 1) return light;
  const dim = (rgb: [number, number, number]): [number, number, number] => [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
  return { ambient: dim(light.ambient), sunColor: dim(light.sunColor), sunDirection: light.sunDirection };
}

/**
 * custom (owner 2026-12-30): `gs_kLight` (WorldEnvironment.cpp:17-43), Neuz's light by the hour: a row's diffuse red,
 * green and blue, then its ambient ones. CWorld::SetLight reads row `hour - 1` (World3D.cpp:1907).
 */
const HOUR_LIGHT: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4], // 0
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4],
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4],
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4],
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4],
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4],
  [0.5, 0.5, 0.6, 0.4, 0.4, 0.4], // 6
  [0.7, 0.7, 0.7, 0.5, 0.5, 0.5],
  [0.8, 0.8, 0.8, 0.5, 0.5, 0.5],
  [0.9, 0.9, 0.9, 0.5, 0.5, 0.5],
  [1.0, 1.0, 1.0, 0.5, 0.5, 0.5], // 10: what SetLight reads at 12:00
  [1.0, 1.0, 1.0, 0.6, 0.6, 0.6],
  [1.0, 1.0, 1.0, 0.6, 0.6, 0.6], // 12
  [1.0, 1.0, 1.0, 0.6, 0.6, 0.6],
  [1.0, 1.0, 1.0, 0.6, 0.6, 0.6],
  [1.0, 1.0, 1.0, 0.5, 0.5, 0.5],
  [0.9, 0.9, 0.9, 0.5, 0.5, 0.5],
  [0.9, 0.6, 0.2, 0.5, 0.5, 0.4], // 17
  [0.6, 0.6, 0.4, 0.4, 0.4, 0.4],
  [0.5, 0.5, 0.4, 0.4, 0.4, 0.4],
  [0.45, 0.45, 0.4, 0.35, 0.35, 0.35],
  [0.43, 0.43, 0.5, 0.33, 0.33, 0.3],
  [0.41, 0.41, 0.5, 0.31, 0.31, 0.3],
  [0.4, 0.4, 0.5, 0.3, 0.3, 0.4], // 23
];

/**
 * The table's six numbers at `time`, as SetLight works them out (World3D.cpp:1907-1920): the row is the hour minus one,
 * and the colours move from the row before it to that row by the minute. Neuz's hour runs 1 to 24 (`m_nHour++; // 1
 * based`, timer.cpp:199), so the clock's hour 0 is its 24: row 23, coming from row 22 (final review: read as hour 0 it
 * was row 0 coming from row 23, and the ambient jumped at midnight).
 */
function tableAt(time: DayTime): number[] {
  const hour = Math.floor(time.hour);
  const row = Math.min(Math.max((hour <= 0 ? 24 : hour) - 1, 0), 23);
  const before = HOUR_LIGHT[row === 0 ? 23 : row - 1]!, now = HOUR_LIGHT[row]!;
  const part = Math.min(Math.max(time.minute, 0), 60) / 60;
  return before.map((from, i) => from + (now[i]! - from) * part);
}

/**
 * custom (owner 2026-12-30): how much of noon's sun colour there is at `time`, by channel: the table's diffuse over
 * noon's (1.0). The fog and the flat sky colour are multiplied by it too (Neuz's fog takes the light's diffuse colour,
 * World3D.cpp:2263-2274), so at 12:00 they are the map's own.
 */
export function hourTint(time: DayTime): [number, number, number] {
  const table = tableAt(time);
  return [table[0]! / NOON_DIFFUSE, table[1]! / NOON_DIFFUSE, table[2]! / NOON_DIFFUSE];
}

/**
 * custom (owner 2026-12-30): the outdoor light at `time`: noon's, its sun colour times the table's diffuse share and its
 * ambient times the table's ambient share (over noon's 0.5), a channel of the ambient never past 1 (D3D's clamp, as in
 * `indoorLight`). The direction is noon's (see the top). At 12:00 it is `rgbLight(noonLight())` to the last bit.
 */
export function hourLight(time: DayTime): WorldLightRgb {
  const noon = noonLight();
  const table = tableAt(time);
  const tint = hourTint(time);
  const ambient = (i: number): number => Math.min(noon.ambient * (table[3 + i]! / NOON_AMBIENT), 1);
  return {
    ambient: [ambient(0), ambient(1), ambient(2)],
    sunColor: [noon.sunColor * tint[0], noon.sunColor * tint[1], noon.sunColor * tint[2]],
    sunDirection: noon.sunDirection,
  };
}
