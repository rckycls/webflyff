// custom (owner 2026-12-21): Forsaken Tower EX Floor 2, its heaven-and-light look. As lavaTexture.ts does for EX Floor 1, each
// function takes a decoded texture (of Floor 2, or of one of the monsters) and gives a new picture of the same size and layout, so
// the original meshes wear it: the floor and the walls become white marble with gold in the joints and for the trim, the monsters
// pearl-white with gold and a soft glow (gold, sky blue, rose by rank) in the wings, the manes, the eyes. The alpha is kept.

import type { RgbaImage } from '@flyffweb/formats';
import { glow, recolor } from './lavaTexture';
import type { Embers, Pixel } from './lavaTexture';

type Rgb = readonly [number, number, number];

/** The glows of the two monsters: gold for the Gullah, sky blue for the Abraxas. */
export const HALO_GOLD: Embers = { low: [226, 196, 120], mid: [255, 216, 104], hot: [255, 250, 196] };
export const HALO_SKY: Embers = { low: [150, 196, 232], mid: [104, 188, 255], hot: [226, 246, 255] };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (lo: number, hi: number, v: number): number => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** White marble of a brightness `l` (0 to 1 of the original): never darker than a light grey, a little cool in the shade. */
export const marble = (l: number): Rgb => {
  const v = 0.64 + 0.36 * clamp(l * 1.25, 0, 1);
  return [255 * v, 255 * v * 0.99 + 1, 255 * v * 0.97 + 3];
};

/** Pearl: the monsters' white, a touch warmer than marble. */
export const pearl = (l: number): Rgb => {
  const v = 0.6 + 0.4 * clamp(l * 1.5, 0, 1);
  return [255 * v, 255 * v * 0.975, 255 * v * 0.93];
};

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The gold of the joints and the trim. */
const GILT: Embers = { low: [214, 186, 120], mid: [236, 204, 112], hot: [255, 240, 176] };

/** The floor: white marble slabs, gold in the joints and the cracks, a faint glow where moss grew. */
export const marbleFloor = (image: RgbaImage): RgbaImage => recolor(image, (p) => {
  const joint = smooth(0.27, 0.1, p.l);
  const mossy = smooth(6, 60, p.g - Math.max(p.r, p.b)) * smooth(0.3, 0.62, p.v) * 0.4;
  return glow(marble(p.l * 1.1), Math.max(joint * 0.9, mossy), GILT);
});

/** The walls, columns and ceiling: white marble, the turquoise trim as gold bands, a pale gold in the deep joints. */
export const marbleWall = (image: RgbaImage): RgbaImage => recolor(image, (p) => {
  const trim = p.h > 85 && p.h < 200 ? smooth(0.06, 0.2, p.s) * (0.4 + 0.6 * smooth(0.2, 0.75, p.l)) : 0;
  const joint = smooth(0.11, 0.05, p.l) * 0.5;
  return glow(marble(p.l * 1.05), Math.max(trim, joint), GILT);
});

/** The minimap: the map's one brown as pale stone. */
export const paleMap = (image: RgbaImage): RgbaImage => recolor(image, (p) => marble(p.l * 0.9 + 0.1));

const moss = (p: Pixel): number => smooth(6, 60, p.g - Math.max(p.r, p.b)) + (p.h > 48 && p.h < 170 ? smooth(0.35, 0.8, p.s) * 0.5 : 0);

/** The Gullah: pale boulders with gold between them, the moss as a soft glow, bright bandages. */
export const luminousGullah = (image: RgbaImage, aura: Embers): RgbaImage => recolor(image, (p) => {
  if (p.s < 0.22 && p.v > 0.35) return [Math.min(255, p.r * 1.1 + 28), Math.min(255, p.g * 1.1 + 28), Math.min(255, p.b * 1.1 + 28)];
  if (p.h > 280 && p.h < 335 && p.v > 0.35) return glow(pearl(p.l), 0.8, aura); // ribbons, eyes
  const shining = clamp(moss(p), 0, 1) * smooth(0.15, 0.6, p.v);
  const between = smooth(0.13, 0.05, p.l) * 0.72;
  return glow(pearl(p.l * 1.1), Math.max(shining, between), aura);
});

/** The Abraxas: pearl scales with bright edges, plumage of light; its own flames and gold stay (brightened). */
export const divineAbraxas = (image: RgbaImage, aura: Embers): RgbaImage => recolor(image, (p) => {
  if (p.h > 130 && p.h < 300 && p.s > 0.16) return glow(pearl(p.l * 0.9), smooth(0.34, 0.62, p.l) * 0.8, aura);
  if ((p.h < 25 || p.h > 320) && p.s < 0.5 && p.v > 0.62) return glow(pearl(p.l * 0.8), 0.4 + smooth(0.5, 0.95, p.l) * 0.6, aura);
  if (p.s < 0.3) return pearl(p.l * 0.9);
  return mix([p.r, p.g, p.b], [255, 236, 168], 0.25);
});
