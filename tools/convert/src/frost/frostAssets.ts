// custom (owner 2026-12-15): Frozen Kebaras, the frost colours and the names of the copies (web client only).
//
// The colour rules were drawn in three.js on LINEAR light (a texture marked sRGB is decoded before the shader's map
// step and encoded again for the screen). A .dds holds sRGB bytes, so every rule here decodes to linear, applies the
// rule and encodes back:
//   - frostPixel / icedBangPixel take and give sRGB bytes 0..255 (the tint arrays are the sample's own);
//   - frostChestPixel takes and gives linear 0..1, as the sample's shader does; frostDds does the byte conversion.
// A colour is clamped to 0..1 before it is encoded, as the sample's screen would clamp it.

import { modelFileName } from '@flyffweb/formats';
import type { ModelElem } from '@flyffweb/formats';
import { recolorDds } from '../dark/darkAssets';

type Rgb = readonly [number, number, number];

/** sRGB 0..1 -> linear 0..1. */
export const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** linear 0..1 -> sRGB 0..1. */
export const toSrgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const grey = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;
/** GLSL smoothstep; with edge0 > edge1 it runs backwards, as the sample's `smoothstep(.35,.1,b)` does on a GPU. */
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: Rgb, b: Rgb, t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** `[how much grey, r, g, b multiplier]`. */
export type Tint = readonly [number, number, number, number];
/** The monsters' tint (Frost Yetti, Frost Mammoth, Ghost King) and the lift added after it. */
export const MONSTER_TINT: Tint = [0.86, 0.62, 0.98, 1.5];
export const MONSTER_LIFT: Rgb = [0.02, 0.05, 0.1];
/** The giants' (Giant Yetti, Giant Mammoth). */
export const GIANT_TINT: Tint = [0.86, 0.95, 1.4, 2.15];

const bytesToLinear = (rgb: Rgb): [number, number, number] => [toLinear(rgb[0] / 255), toLinear(rgb[1] / 255), toLinear(rgb[2] / 255)];
const linearToBytes = (rgb: Rgb): [number, number, number] => [toSrgb(clamp01(rgb[0])) * 255, toSrgb(clamp01(rgb[1])) * 255, toSrgb(clamp01(rgb[2])) * 255];

/** `mix( rgb, grey(rgb), tint[0] ) * tint[1..3] + add`, in linear light; sRGB bytes in and out (not rounded). */
export function frostPixel(rgb: Rgb, tint: Tint, add: Rgb = [0, 0, 0]): [number, number, number] {
  const [r, g, b] = bytesToLinear(rgb);
  const y = grey(r, g, b);
  return linearToBytes([
    mix(r, y, tint[0]) * tint[1] + add[0],
    mix(g, y, tint[0]) * tint[2] + add[1],
    mix(b, y, tint[0]) * tint[3] + add[2],
  ]);
}

/**
 * Iced Bang: the sample's `ice` branch, from the texture's own colour. Body `g*(.62,1.45,2.35)+(.02,.07,.15)`, the warm
 * parts (r - b over .02..0.3) `g*(1.35,1.75,2)+(.12,.18,.22)`, the hot parts (r - b over .3..0.6, b under .35)
 * `(.25,1.25,1.6)*(.4+g)`. sRGB bytes in and out.
 */
export function icedBangPixel(rgb: Rgb): [number, number, number] {
  const [r, g, b] = bytesToLinear(rgb);
  const y = grey(r, g, b);
  const warm = smoothstep(0.02, 0.3, r - b);
  let out = mix3([y * 0.62 + 0.02, y * 1.45 + 0.07, y * 2.35 + 0.15], [y * 1.35 + 0.12, y * 1.75 + 0.18, y * 2.0 + 0.22], warm);
  const hot = smoothstep(0.3, 0.6, r - b) * smoothstep(0.35, 0.1, b);
  out = mix3(out, [0.25 * (0.4 + y), 1.25 * (0.4 + y), 1.6 * (0.4 + y)], hot);
  return linearToBytes(out);
}

export type ChestKind = 'mid' | 'slow' | 'good' | 'fast';

/** wood w0..w1, trim t0..t1, lock l (times k + grey). */
const CHEST: Record<ChestKind, { w0: Rgb; w1: Rgb; t0: Rgb; t1: Rgb; l: Rgb; k: number }> = {
  mid: { w0: [0.06, 0.26, 0.55], w1: [0.62, 0.92, 1], t0: [0.42, 0.6, 0.78], t1: [1, 1, 1], l: [0.25, 0.95, 1], k: 0.35 },
  slow: { w0: [0.03, 0.2, 0.5], w1: [0.42, 0.82, 1], t0: [0.36, 0.52, 0.72], t1: [1, 1, 1], l: [0.6, 1, 1], k: 0.5 },
  good: { w0: [0.015, 0.09, 0.42], w1: [0.3, 0.72, 1], t0: [0.5, 0.26, 0.03], t1: [1, 0.86, 0.38], l: [1, 0.93, 0.6], k: 0.6 },
  fast: { w0: [0.07, 0.01, 0.3], w1: [0.6, 0.3, 1], t0: [0.62, 0.3, 0.02], t1: [1, 0.9, 0.42], l: [1, 0.97, 0.7], k: 0.75 },
};

/** The chest of Marse's (wood, grey trim, gold lock) in a kind's colours; linear 0..1 in and out. */
export function frostChestPixel(rgb: Rgb, kind: ChestKind): [number, number, number] {
  const [r, gc, b] = rgb;
  const c = CHEST[kind];
  const y = grey(r, gc, b);
  const warm = smoothstep(0.04, 0.14, r - b);
  const lockWeight = smoothstep(0.16, 0.3, gc - b) * smoothstep(0.3, 0.42, gc);
  const wood = mix3(c.w0, c.w1, smoothstep(0.02, 0.42, y));
  const trim = mix3(c.t0, c.t1, smoothstep(0.02, 0.27, y));
  const lock: Rgb = [c.l[0] * (c.k + y), c.l[1] * (c.k + y), c.l[2] * (c.k + y)];
  const out = mix3(mix3(trim, wood, warm), lock, lockWeight);
  return [clamp01(out[0]), clamp01(out[1]), clamp01(out[2])];
}

/** A recoloured copy of a `.dds` file (the same format, size and alpha): `paint` takes and gives sRGB bytes 0..255. */
export function frostDds(bytes: Uint8Array, paint: (rgb: [number, number, number]) => Rgb, file: string): Uint8Array {
  const byte = (v: number): number => Math.min(255, Math.max(0, Math.round(v)));
  const c565 = (c: number): number => {
    const r5 = (c >> 11) & 31, g6 = (c >> 5) & 63, b5 = c & 31;
    const [r, g, b] = paint([(r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2)]);
    return (Math.round((byte(r) * 31) / 255) << 11) | (Math.round((byte(g) * 63) / 255) << 5) | Math.round((byte(b) * 31) / 255);
  };
  return recolorDds(bytes, {
    c565,
    pixel: (values, maxes) => {
      const [r, g, b] = paint([(values[0]! * 255) / maxes[0]!, (values[1]! * 255) / maxes[1]!, (values[2]! * 255) / maxes[2]!]);
      return [byte(r), byte(g), byte(b)].map((v, i) => Math.round((v * maxes[i]!) / 255));
    },
  }, file);
}

/** The chests' paint: the sample's shader reads the file through linear light. */
export const chestPaint = (kind: ChestKind) => (rgb: [number, number, number]): [number, number, number] =>
  linearToBytes(frostChestPixel(bytesToLinear(rgb), kind));

// ---- names

/** `yeti01` -> `mvr_frzyeti01`. */
export const frostModelName = (name: string): string => `mvr_frz${name.toLowerCase()}`;
/** `mvr_bang-01.dds` -> `frz_mvr_bang-01.dds`. */
export const frostTexture = (file: string): string => `frz_${file}`;
/** A texture two monsters share (Frost Yetti's and Giant Yetti's mvr_Yeti01-01) is painted for each its own way: the second's copy is `frz_2_<file>`. */
export const frostTextureShared = (file: string): string => `frz_2_${file}`;
/** `MaTaPrRock02` -> `FrzMaTaPrRock02`: a map object's copy, as mdlObj.inc would name it (`obj_FrzMaTaPrRock02`). */
export const frostObject = (name: string): string => `Frz${name}`;

/** The map's folder, lower case. */
export const FROST_FOLDER = 'wdfrozenkebaras';

/** The monsters' models: client name, rule. */
export const FROST_MONSTERS: readonly { name: string; model: string; paint: (rgb: [number, number, number]) => Rgb }[] = [
  { name: 'yeti01', model: 'Mvr_Yeti01', paint: (rgb) => frostPixel(rgb, MONSTER_TINT, MONSTER_LIFT) },
  { name: 'yeti02', model: 'Mvr_Yeti02', paint: (rgb) => frostPixel(rgb, GIANT_TINT, MONSTER_LIFT) },
  { name: 'mammoth01', model: 'mvr_Mammoth01', paint: (rgb) => frostPixel(rgb, MONSTER_TINT, MONSTER_LIFT) },
  { name: 'mammoth02', model: 'mvr_Mammoth02', paint: (rgb) => frostPixel(rgb, GIANT_TINT, MONSTER_LIFT) },
  { name: 'sadking01', model: 'Mvr_SadKing01', paint: (rgb) => frostPixel(rgb, MONSTER_TINT, MONSTER_LIFT) },
  { name: 'bang', model: 'Mvr_Bang', paint: icedBangPixel },
];

/** The map's objects that get a frost copy (names as in mdlObj.inc; the 12 of the map's 26 that the patterns below name). */
export const FROST_OBJECTS: readonly string[] = [
  'MaTaPrRock02', 'MaTaPrRock03', 'HarRuin01', 'HarRuin02', 'HarRuin04', 'HarRuin05', 'HarRuin06', 'RustiaGate01',
  'MaTaPrPillar-Down', 'Azriaice02', 'Azriaice03', 'HeavenTorch05',
];

const OBJECT_TINTS: readonly (readonly [RegExp, Tint])[] = [
  [/^mataprrock/, [0.9, 1.5, 1.62, 1.85]],
  [/^harruin/, [0.72, 0.98, 1.07, 1.28]],
  [/^rustiagate/, [0.72, 0.98, 1.07, 1.28]],
  [/^mataprpillar/, [0.62, 1.12, 1.38, 1.62]],
  [/^azriaice/, [0.3, 0.95, 1.1, 1.25]],
  [/^heaventorch/, [0.35, 1, 1, 1.1]],
];

/** The tint of a map object by its name, or undefined for an object that stays as it is. */
export function objectTint(name: string): Tint | undefined {
  const lower = name.toLowerCase();
  return OBJECT_TINTS.find(([pattern]) => pattern.test(lower))?.[1];
}

/** The four chests: the copy's model name, its texture and its kind. */
export const FROST_CHESTS: readonly { model: string; texture: string; kind: ChestKind }[] = [
  { model: 'ctrl_frzchest01', texture: 'frz_chest01.dds', kind: 'mid' },
  { model: 'ctrl_frzchest02', texture: 'frz_chest02.dds', kind: 'slow' },
  { model: 'ctrl_frzchest03', texture: 'frz_chest03.dds', kind: 'good' },
  { model: 'ctrl_frzchest04', texture: 'frz_chest04.dds', kind: 'fast' },
];
/** What the chests are copied from. */
export const CHEST_SOURCE = 'Ctrl_MaFlPrMarseItemBox-01';

/**
 * The models a map places, sorted into those that get a frost copy and those that are copied unchanged (so that the work
 * folder holds every model the map places). `placed` is `<object type>:<id>` per distinct object; a placed id the index
 * does not know comes back in `unknown`; an SFX or billboard entry has no mesh and is left out.
 */
export function sortPlaced(
  placed: Iterable<string>,
  models: ReadonlyMap<string, ModelElem>,
): { frost: ModelElem[]; plain: ModelElem[]; unknown: string[] } {
  const frostNames: ReadonlySet<string> = new Set(FROST_OBJECTS.map((name) => name.toLowerCase()));
  const out = { frost: [] as ModelElem[], plain: [] as ModelElem[], unknown: [] as string[] };
  const seen = new Set<string>();
  for (const id of placed) {
    const elem = models.get(id);
    if (elem === undefined) {
      out.unknown.push(id);
      continue;
    }
    const file = modelFileName(elem).toLowerCase();
    if (!file.endsWith('.o3d') || seen.has(file)) continue;
    seen.add(file);
    (id.startsWith('0:') && frostNames.has(elem.name.toLowerCase()) ? out.frost : out.plain).push(elem);
  }
  return out;
}
