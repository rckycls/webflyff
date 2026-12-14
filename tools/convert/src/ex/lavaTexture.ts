// custom (owner 2026-12-12): Forsaken Tower EX Floor 1, its lava look. Each function takes a decoded texture of Floor 1
// (or of one of its monsters) and gives a new picture of the same size and layout, so the original meshes wear it:
// the floor and the walls become dark basalt with lava glowing in the joints, the monsters charcoal with embers in the
// wings, the manes and the eyes. The alpha is kept. `encodeDds32` writes the picture as a file the converter reads.

import type { RgbaImage } from '@flyffweb/formats';

type Rgb = readonly [number, number, number];

/** The colours a surface glows in, from the faintest to the hottest. */
export interface Embers {
  low: Rgb;
  mid: Rgb;
  hot: Rgb;
}

/** A monster's three ranks: orange, crimson, and gold for the captains. */
export const ORANGE: Embers = { low: [110, 22, 8], mid: [236, 92, 14], hot: [255, 198, 84] };
export const CRIMSON: Embers = { low: [96, 8, 14], mid: [226, 40, 22], hot: [255, 142, 84] };
export const GOLD: Embers = { low: [132, 46, 6], mid: [255, 156, 22], hot: [255, 240, 168] };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (lo: number, hi: number, v: number): number => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** `base` glowing at `heat` (0 cold, 1 the hottest). */
export function glow(base: Rgb, heat: number, embers: Embers): Rgb {
  if (heat <= 0) return base;
  if (heat < 0.35) return mix(base, embers.low, heat / 0.35);
  if (heat < 0.7) return mix(embers.low, embers.mid, (heat - 0.35) / 0.35);
  return mix(embers.mid, embers.hot, (Math.min(heat, 1) - 0.7) / 0.3);
}

/** A pixel: its channels 0 to 255, hue in degrees, saturation, value and luminance 0 to 1. */
export interface Pixel {
  r: number;
  g: number;
  b: number;
  h: number;
  s: number;
  v: number;
  l: number;
}

export function pixelOf(r: number, g: number, b: number): Pixel {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { r, g, b, h: h * 60, s: max === 0 ? 0 : d / max, v: max / 255, l: (0.299 * r + 0.587 * g + 0.114 * b) / 255 };
}

/** Coal of a brightness: nearly grey, a little warm. */
export const coal = (l: number): Rgb => [8 + l * 112, 7 + l * 98, 8 + l * 94];

export function recolor(image: RgbaImage, paint: (p: Pixel) => Rgb): RgbaImage {
  const data = new Uint8Array(image.data.length);
  for (let at = 0; at < data.length; at += 4) {
    const rgb = paint(pixelOf(image.data[at]!, image.data[at + 1]!, image.data[at + 2]!));
    for (let c = 0; c < 3; c++) data[at + c] = Math.round(clamp(rgb[c]!, 0, 255));
    data[at + 3] = image.data[at + 3]!;
  }
  return { ...image, data };
}

/** How green a pixel is, 0 to 1: the moss on the floor and the Gullah's back. */
const moss = (p: Pixel): number => smooth(6, 60, p.g - Math.max(p.r, p.b)) + (p.h > 48 && p.h < 170 ? smooth(0.35, 0.8, p.s) * 0.5 : 0);

/** The floor: basalt slabs, lava in the joints and the cracks, embers where moss grew. */
export const lavaFloor = (image: RgbaImage): RgbaImage => recolor(image, (p) => {
  const joint = smooth(0.27, 0.12, p.l);
  const ember = clamp(moss(p), 0, 1) * smooth(0.3, 0.62, p.v) * 0.62;
  return glow(coal(p.l * 0.9), Math.max(joint * 0.86, ember), ORANGE);
});

/** The walls, columns and gate: basalt, the turquoise trim as glowing bands, a faint glow in the deep joints. */
export const lavaWall = (image: RgbaImage): RgbaImage => recolor(image, (p) => {
  const trim = p.h > 85 && p.h < 200 ? smooth(0.06, 0.2, p.s) * (0.35 + 0.6 * smooth(0.2, 0.75, p.l)) : 0;
  const joint = smooth(0.11, 0.05, p.l) * 0.4;
  return glow(coal(p.l * 0.85), Math.max(trim, joint), ORANGE);
});

/** The plants: burnt stalks, their bright tips still glowing. */
export const charredPlant = (image: RgbaImage): RgbaImage => recolor(image, (p) => glow(coal(p.l * 0.7), smooth(0.34, 0.66, p.l) * 0.85, ORANGE));

const isSkin = (p: Pixel): boolean => (p.h < 38 || p.h > 345) && p.s < 0.42 && p.v > 0.6;
const isGold = (p: Pixel): boolean => p.h >= 22 && p.h < 56 && p.s >= 0.42 && p.v > 0.3;
const isBlue = (p: Pixel): boolean => p.h > 150 && p.h < 330 && p.s > 0.22;

/** The Harpy, from the blue one's texture: coal plumage, ember wing feathers and hems, ashen skin, red eyes. */
export const emberHarpy = (image: RgbaImage, embers: Embers): RgbaImage => recolor(image, (p) => {
  if (isBlue(p)) return glow(coal(p.l * 0.8), smooth(0.36, 0.66, p.l) * 0.95, embers);
  if (isSkin(p)) return [p.r * 0.72, p.g * 0.62, p.b * 0.6];
  if ((p.h < 18 || p.h > 340) && p.s > 0.55) return glow(coal(p.l), 0.5 + p.v * 0.45, embers); // eyes, gems, hairpins
  if (isGold(p)) return [p.r * 0.82, p.g * 0.66, p.b * 0.5];
  if (p.h > 10 && p.h < 60) return [p.r * 0.68, p.g * 0.56, p.b * 0.5]; // leather, wicker
  return coal(p.l * 1.1);
});

/** The Catsy, from the green one's texture: coal fur, ember spots, cuffs, ears and eyes, dark stone mask. */
export const cinderCatsy = (image: RgbaImage, embers: Embers): RgbaImage => recolor(image, (p) => {
  if (p.h > 190 && p.h < 250 && p.s > 0.3) return glow(coal(p.l), 0.95, embers); // the eye
  if (p.h > 48 && p.h < 170) return glow(coal(p.l * 0.6), smooth(0.22, 0.8, p.v) * smooth(0.34, 0.6, p.s), embers); // the paws are greyer: coal
  if (p.h < 48 && p.s > 0.35) return [p.r * 0.5, p.g * 0.38, p.b * 0.34]; // the mask's copper
  return coal(p.l * 0.8);
});

/** The Gullah: basalt boulders with lava between them, the moss on fire, scorched bandages. */
export const magmaGullah = (image: RgbaImage, embers: Embers): RgbaImage => recolor(image, (p) => {
  if (p.s < 0.22 && p.v > 0.35) return [p.r * 0.62, p.g * 0.52, p.b * 0.46]; // bandages, teeth
  if (p.h > 280 && p.h < 335 && p.v > 0.35) return glow(coal(p.l), 0.8, embers); // ribbons, eyes
  const burning = clamp(moss(p), 0, 1) * smooth(0.15, 0.6, p.v);
  const between = smooth(0.13, 0.05, p.l) * 0.72;
  return glow(coal(p.l * 1.15), Math.max(burning, between), embers);
});

/** The Abraxas: coal scales with hot edges, plumage of embers; its own flames and gold stay. */
export const blazingAbraxas = (image: RgbaImage, embers: Embers): RgbaImage => recolor(image, (p) => {
  if (p.h > 130 && p.h < 300 && p.s > 0.16) return glow(coal(p.l * 0.85), smooth(0.34, 0.62, p.l) * 0.8, embers);
  if ((p.h < 25 || p.h > 320) && p.s < 0.5 && p.v > 0.62) return glow(coal(p.l * 0.6), 0.4 + smooth(0.5, 0.95, p.l) * 0.6, embers);
  if (p.s < 0.3) return coal(p.l * 0.75);
  return [p.r, p.g * 0.92, p.b * 0.8];
});

/** The picture as an uncompressed 32-bit `.dds` (A8R8G8B8, one level), which `decodeImage` reads. */
/** A flame's picture (drawn additively, its black unseen) in fire colours, whatever its own: the green torches burn orange. */
export const orangeFlame = (image: RgbaImage): RgbaImage => {
  const data = new Uint8Array(image.data);
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.max(data[i]!, data[i + 1]!, data[i + 2]!) / 255;
    data[i] = Math.round(255 * Math.min(1, v * 1.25));
    data[i + 1] = Math.round(255 * 0.72 * v ** 1.5);
    data[i + 2] = Math.round(255 * 0.3 * v ** 3);
  }
  return { ...image, data };
};

export function encodeDds32(image: RgbaImage): Uint8Array {
  const { width, height, data } = image;
  const out = new Uint8Array(128 + width * height * 4);
  const view = new DataView(out.buffer);
  const set = (at: number, value: number): void => view.setUint32(at, value, true);
  set(0, 0x20534444); // "DDS "
  set(4, 124);
  set(8, 0x100f); // CAPS, HEIGHT, WIDTH, PITCH, PIXELFORMAT
  set(12, height);
  set(16, width);
  set(20, width * 4);
  set(76, 32);
  set(80, 0x41); // ALPHAPIXELS, RGB
  set(88, 32);
  set(92, 0x00ff0000);
  set(96, 0x0000ff00);
  set(100, 0x000000ff);
  set(104, 0xff000000);
  set(108, 0x1000); // TEXTURE
  for (let i = 0; i < width * height; i++) {
    const from = i * 4, to = 128 + i * 4;
    out[to] = data[from + 2]!;
    out[to + 1] = data[from + 1]!;
    out[to + 2] = data[from]!;
    out[to + 3] = data[from + 3]!;
  }
  return out;
}
