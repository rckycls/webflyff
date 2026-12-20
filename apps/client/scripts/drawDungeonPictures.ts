// `npx tsx apps/client/scripts/drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height> [frost]`: draws FlyffWeb's
// own picture of a dungeon for the Dungeons window (src/icons/dungeon_<world id>.png, custom 2026-12-06, owner: "create
// like an image for each dungeon so the window looks great"). Its source is a screenshot of the dungeon in the game (a
// Playwright shot of the world with the HUD hidden); the part (x, y, width, height) of it is cut out, scaled to 480 x 270,
// a third of its colour taken out, its contrast raised, darkened and tinted violet, and its edges sunk into a violet-black
// vignette (the Dark Ivillis look). Run it again with a new shot if the dungeon's look changes.
// custom (owner 2026-12-15): Frozen Kebaras. With `frost` the picture keeps its daylight, a little cooler, and its edges
// are frosted over like a window's. dungeon_247.png: docs/frozen-kebaras/map-3-cards/2-forest.png of the server repo, part
// 60 40 1240 697, frost.
// custom (owner 2026-12-15): Saint Morning Circus. `circus` takes no shot: the picture is drawn here from shapes (a warm dusk sky
// of orange and magenta, a low sun, a wheel's silhouette, two striped tents, string lights): `npx tsx
// apps/client/scripts/drawDungeonPictures.ts circus 248` writes dungeon_248.png.
// custom (owner 2026-12-20): Coral Isle. With `beach` the picture keeps its daylight and colours, a little warmer, with a soft
// dark edge. dungeon_250.png: docs/coral-isle/2026-12-20-view-arena.png of the server repo, part 120 80 960 540, beach.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const iconDir = path.resolve(here, '../src/icons');

export const WIDTH = 480;
export const HEIGHT = 270;
/** The tint each channel is scaled by, after a third of the colour is taken out, and the darkening. */
const TINT: readonly [number, number, number] = [0.78, 0.6, 1.0];
const DARKEN = 0.74;
/** How much stronger the contrast is made (1: as it is), round the middle grey. */
const CONTRAST = 1.3;
/** The vignette's colour (violet-black) and how much of it the corners get. */
const EDGE: readonly [number, number, number] = [0x12, 0x06, 0x1f];
const EDGE_MOST = 0.88;

/** The source's colour at (x, y) (fractions of a pixel: the four nearest pixels, weighed). */
function sample(source: PNG, x: number, y: number, channel: number): number {
  const x0 = Math.max(0, Math.min(source.width - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(source.height - 1, Math.floor(y)));
  const x1 = Math.min(source.width - 1, x0 + 1);
  const y1 = Math.min(source.height - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  const at = (px: number, py: number): number => source.data[(py * source.width + px) * 4 + channel]!;
  return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
}

/** A number 0 to 1 that is always the same for a point of a grid. */
function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Smooth noise 0 to 1. */
function noise(x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(x0, y0) * (1 - u) + hash(x0 + 1, y0) * u) * (1 - v) + (hash(x0, y0 + 1) * (1 - u) + hash(x0 + 1, y0 + 1) * u) * v;
}

/** How thick the frost is at a pixel, 0 to 1: feathers that grow in from the edges, thin crystal lines in them. */
function frostAt(x: number, y: number): number {
  const fromEdge = Math.min(x, WIDTH - 1 - x, y, HEIGHT - 1 - y);
  const corner = Math.hypot(Math.max(0, 90 - Math.min(x, WIDTH - 1 - x)), Math.max(0, 90 - Math.min(y, HEIGHT - 1 - y)));
  // ridges of three sizes, turned against each other: where a noise crosses its middle there is a thin line
  let lines = 0;
  for (const [size, turn, weight] of [[26, 0.6, 0.5], [12, -0.7, 0.3], [6, 1.5, 0.2]] as const) {
    const c = Math.cos(turn), s = Math.sin(turn);
    lines += weight * Math.pow(1 - Math.abs(noise((x * c + y * s) / size, (y * c - x * s) / (size * 0.45)) * 2 - 1), 3);
  }
  const reach = 16 + 22 * noise(x / 30, y / 30) + corner * 0.35 + 26 * lines;
  return Math.min(1, Math.max(0, 1 - fromEdge / reach)) * (0.62 + 0.38 * lines);
}

/** custom (owner 2026-12-15): Frozen Kebaras. A cut pixel in daylight, cooler, under the frost of the edge. */
function frosted(rgb: readonly number[], x: number, y: number): [number, number, number] {
  const frost = 0.92 * Math.pow(frostAt(x, y), 0.8);
  const cool = [0.94, 0.99, 1.04], ice = [0xe6, 0xf6, 0xff];
  return [0, 1, 2].map((c) => {
    const base = Math.max(0, Math.min(255, (rgb[c]! - 128) * 1.08 + 124)) * cool[c]!;
    return base * (1 - frost) + ice[c]! * frost;
  }) as [number, number, number];
}

function make(source: PNG, cut: { x: number; y: number; width: number; height: number }, look: string | undefined): PNG {
  const out = new PNG({ width: WIDTH, height: HEIGHT });
  // a box of source pixels per output pixel, averaged on a 3 x 3 grid of samples (a smooth downscale)
  const sx = cut.width / WIDTH, sy = cut.height / HEIGHT;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const rgb = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          const px = cut.x + (x + (i + 0.5) / 3) * sx - 0.5;
          const py = cut.y + (y + (j + 0.5) / 3) * sy - 0.5;
          for (let c = 0; c < 3; c++) rgb[c]! += sample(source, px, py, c) / 9;
        }
      }
      if (look === 'beach') { // custom (owner 2026-12-20): Coral Isle
        const ex = (x + 0.5) / WIDTH - 0.5, ey = (y + 0.5) / HEIGHT - 0.5;
        const shade = 0.45 * Math.pow(clamp01((Math.min(1, Math.hypot(ex * 2, ey * 2) / Math.SQRT2) - 0.35) / 0.65), 1.6);
        const warm = [1.04, 1.01, 0.97], deep = [0x06, 0x22, 0x33];
        out.data.set([...[0, 1, 2].map((c) => {
          const bright = Math.max(0, Math.min(255, (rgb[c]! - 128) * 1.1 + 128)) * warm[c]!;
          return Math.max(0, Math.min(255, Math.round(bright * (1 - shade) + deep[c]! * shade)));
        }), 255], (y * WIDTH + x) * 4);
        continue;
      }
      if (look === 'frost') { // custom (owner 2026-12-15): Frozen Kebaras
        out.data.set([...frosted(rgb, x, y).map((v) => Math.max(0, Math.min(255, Math.round(v)))), 255], (y * WIDTH + x) * 4);
        continue;
      }
      const luma = rgb[0]! * 0.299 + rgb[1]! * 0.587 + rgb[2]! * 0.114;
      // the vignette: nothing in the middle, most at the corners (an ellipse over the picture)
      const dx = (x + 0.5) / WIDTH - 0.5, dy = (y + 0.5) / HEIGHT - 0.5;
      const d = Math.min(1, Math.hypot(dx * 2, dy * 2) / Math.SQRT2);
      const edge = EDGE_MOST * Math.pow(Math.max(0, (d - 0.25) / 0.75), 1.6);
      const to = (y * WIDTH + x) * 4;
      for (let c = 0; c < 3; c++) {
        const grey = rgb[c]! * 0.65 + luma * 0.35;
        const sharp = Math.max(0, (grey - 128) * CONTRAST + 128);
        const dark = sharp * TINT[c]! * DARKEN;
        out.data[to + c] = Math.max(0, Math.min(255, Math.round(dark * (1 - edge) + EDGE[c]! * edge)));
      }
      out.data[to + 3] = 255;
    }
  }
  return out;
}

type Rgb = readonly [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** The distance from (px, py) to the segment (ax, ay)-(bx, by). */
function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The horizon of the circus picture, and the ground under it. */
const HORIZON = 188;
/** The wheel: its middle, its radius, and its sixteen gondolas' spokes. */
const WHEEL = { x: 338, y: 112, r: 84, spokes: 16 };
/** The sun, half set behind the hills. */
const SUN = { x: 210, y: 176, r: 46 };

/** A striped tent standing on the ground at `cx` (base `base`): its width, the height of its walls and of its roof, and its two stripe colours. */
interface Tent { cx: number; base: number; width: number; wall: number; roof: number; a: Rgb; b: Rgb; stripes: number }
const TENTS: readonly Tent[] = [
  { cx: 96, base: 214, width: 150, wall: 44, roof: 70, a: [214, 52, 64], b: [250, 226, 176], stripes: 10 },
  { cx: 438, base: 212, width: 92, wall: 30, roof: 48, a: [150, 40, 170], b: [255, 196, 84], stripes: 8 },
  { cx: 276, base: 198, width: 70, wall: 20, roof: 34, a: [226, 120, 40], b: [250, 226, 176], stripes: 8 },
];

/** A tent's colour at (x, y), or null outside it. */
function tentAt(tent: Tent, x: number, y: number): Rgb | null {
  const left = tent.cx - tent.width / 2;
  const wallTop = tent.base - tent.wall, apex = wallTop - tent.roof;
  const dx = x - tent.cx;
  let stripe: number;
  let light: number;
  if (y >= wallTop && y <= tent.base) { // the walls, with a dark doorway in the middle
    if (Math.abs(dx) < tent.width * 0.09 && y > tent.base - tent.wall * 0.8) return [34, 10, 40];
    stripe = Math.floor(((x - left) / tent.width) * tent.stripes);
    light = 0.82 + 0.18 * clamp01((tent.base - y) / tent.wall);
    const scallop = Math.abs(((x - left) / tent.width) * tent.stripes % 1 - 0.5); // the valance's scallops under the roof
    if (y < wallTop + 7 - scallop * 8) return null;
  } else if (y < wallTop && y >= apex) { // the roof: stripes that spread from the apex
    const reach = (y - apex) / tent.roof;
    if (Math.abs(dx) > (tent.width / 2) * reach) return null;
    stripe = Math.floor(((dx / ((tent.width / 2) * Math.max(reach, 0.02))) * 0.5 + 0.5) * tent.stripes);
    light = 0.78 + 0.22 * reach;
  } else if (y < apex && y > apex - 18 && Math.abs(dx) < 1.1) { // the pole
    return [60, 24, 50];
  } else if (dx > 0 && dx < 15 && Math.abs(y - (apex - 12)) < 6 * (1 - dx / 15)) { // the pennant
    return [255, 214, 90];
  } else {
    return null;
  }
  const colour = stripe % 2 === 0 ? tent.a : tent.b;
  // the side that faces the sun (to the right of the sun's x) is lit, the other in shadow
  const side = x > SUN.x ? 1 : 0.8;
  return [colour[0] * light * side, colour[1] * light * side, colour[2] * light * side];
}

/** The wheel's silhouette at (x, y): its rim, spokes, gondolas, hub and legs, or null. */
function wheelAt(x: number, y: number): Rgb | null {
  const ink: Rgb = [38, 12, 52];
  const d = Math.hypot(x - WHEEL.x, y - WHEEL.y);
  if (Math.abs(d - WHEEL.r) < 1.7 || Math.abs(d - WHEEL.r * 0.72) < 1) return ink;
  if (d < 6) return [70, 24, 80];
  for (let i = 0; i < WHEEL.spokes; i++) {
    const turn = (i / WHEEL.spokes) * Math.PI * 2 + 0.12;
    const ex = WHEEL.x + Math.cos(turn) * WHEEL.r, ey = WHEEL.y + Math.sin(turn) * WHEEL.r;
    if (segmentDistance(x, y, WHEEL.x, WHEEL.y, ex, ey) < 0.8) return ink;
    // a gondola hangs under each spoke's end: a small rounded car with a lit window
    const gx = ex, gy = ey + 6;
    if (Math.abs(x - gx) < 4.2 && y > ey && y < gy + 5 && (Math.abs(x - gx) > 3.4 || y > gy - 1)) {
      return y > gy - 1 && y < gy + 2 && Math.abs(x - gx) < 2.4 ? [255, 206, 110] : ink;
    }
  }
  // the legs: an A of two struts from the hub to the ground
  const foot = HORIZON + 22;
  for (const side of [-1, 1]) {
    if (segmentDistance(x, y, WHEEL.x, WHEEL.y, WHEEL.x + side * 40, foot) < 2) return ink;
  }
  return null;
}

/** The sky behind everything, and the sun, hills and ground: colour at (x, y) of the circus picture before the shapes. */
function backdropAt(x: number, y: number): Rgb {
  if (y >= HORIZON) { // the ground: a dark warm road with cobbles, lit near the horizon
    const t = clamp01((y - HORIZON) / (HEIGHT - HORIZON));
    const road = mix([128, 52, 70], [32, 12, 34], Math.pow(t, 0.7));
    const row = Math.floor((y - HORIZON) / (3 + t * 6));
    const shift = (row % 2) * 7;
    const seam = Math.abs(((x + shift * (1 + t * 2)) % (14 + t * 18)) / (14 + t * 18) - 0.5) > 0.47 || (y - HORIZON) % (3 + t * 6) < 0.8;
    return seam ? mix(road, [20, 6, 24], 0.45) : road;
  }
  const hills = HORIZON - 14 - 12 * Math.sin(x / 38 + 1) - 8 * Math.sin(x / 15) ;
  if (y >= hills) return mix([88, 30, 96], [60, 20, 74], clamp01((y - hills) / 30));
  // the sky: indigo at the top, magenta in the middle, orange and gold at the horizon
  const t = clamp01(y / HORIZON);
  let sky: Rgb = t < 0.55 ? mix([34, 18, 84], [196, 48, 140], t / 0.55) : mix([196, 48, 140], [255, 150, 60], (t - 0.55) / 0.45);
  const sun = Math.hypot(x - SUN.x, y - SUN.y);
  sky = mix(sky, [255, 220, 130], clamp01(1 - sun / 150) * 0.55);
  if (sun < SUN.r) sky = mix([255, 236, 150], [255, 170, 70], sun / SUN.r);
  // a few stars in the dark part, and long thin clouds lit from below
  if (t < 0.4 && hash(Math.floor(x), Math.floor(y)) > 0.996) sky = mix(sky, [255, 240, 220], 0.9 * (1 - t / 0.4));
  const cloud = noise(x / 55 + 3, y / 7);
  if (t > 0.18 && t < 0.62 && cloud > 0.62) sky = mix(sky, [255, 160, 110], (cloud - 0.62) * 1.6);
  return sky;
}

/** The string lights: three loops of wire between the tents and the wheel, with a bulb every few pixels. */
function lightsAt(x: number, y: number): Rgb | null {
  const loops: readonly [number, number, number, number, number][] = [[20, 150, 190, 170, 30], [170, 140, 330, 150, 26], [330, 150, 470, 150, 24]];
  for (const [x0, y0, x1, y1, sag] of loops) {
    if (x < x0 || x > x1) continue;
    const u = (x - x0) / (x1 - x0);
    const wire = y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * sag;
    if (Math.abs(y - wire) < 0.7) return [60, 20, 60];
    const bulb = Math.floor((x - x0) / 12);
    const bx = x0 + bulb * 12 + 6;
    const by = y0 + (y1 - y0) * ((bx - x0) / (x1 - x0)) + Math.sin(((bx - x0) / (x1 - x0)) * Math.PI) * sag + 3;
    const colours: readonly Rgb[] = [[255, 90, 90], [255, 214, 90], [120, 220, 255], [255, 120, 220]];
    const glow = Math.hypot(x - bx, y - by);
    if (glow < 2.2) return colours[bulb % 4]!;
  }
  return null;
}

/** custom (owner 2026-12-15): Saint Morning Circus. The picture, drawn from shapes with 3 x 3 samples a pixel. */
export function drawCircus(): PNG {
  const out = new PNG({ width: WIDTH, height: HEIGHT });
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const rgb = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          const sx = x + (i + 0.5) / 3, sy = y + (j + 0.5) / 3;
          let c: Rgb | null = lightsAt(sx, sy);
          if (c === null) for (const tent of TENTS.slice(0, 2)) { c = tentAt(tent, sx, sy); if (c !== null) break; }
          if (c === null) c = wheelAt(sx, sy);
          if (c === null) c = tentAt(TENTS[2]!, sx, sy);
          if (c === null) c = backdropAt(sx, sy);
          for (let k = 0; k < 3; k++) rgb[k]! += c[k]! / 9;
        }
      }
      // a warm-black vignette
      const dx = (x + 0.5) / WIDTH - 0.5, dy = (y + 0.5) / HEIGHT - 0.5;
      const d = Math.min(1, Math.hypot(dx * 2, dy * 2) / Math.SQRT2);
      const edge = 0.7 * Math.pow(Math.max(0, (d - 0.3) / 0.7), 1.7);
      const to = (y * WIDTH + x) * 4;
      for (let k = 0; k < 3; k++) {
        out.data[to + k] = Math.max(0, Math.min(255, Math.round(rgb[k]! * (1 - edge) + [26, 8, 28][k]! * edge)));
      }
      out.data[to + 3] = 255;
    }
  }
  return out;
}

async function main(): Promise<void> {
  if (process.argv[2] === 'circus') { // custom (owner 2026-12-15): Saint Morning Circus: drawn here, from no shot
    const out = path.join(iconDir, `dungeon_${Number(process.argv[3] ?? 248)}.png`);
    await writeFile(out, PNG.sync.write(drawCircus()));
    console.log(`wrote ${path.relative(process.cwd(), out)}`);
    return;
  }
  const [shot, world, x, y, width, height, look] = process.argv.slice(2);
  if (shot === undefined || world === undefined || height === undefined) {
    throw new Error('usage: drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height> [frost|beach] | circus [world id]');
  }
  const source = PNG.sync.read(await readFile(shot));
  const picture = make(source, { x: Number(x), y: Number(y), width: Number(width), height: Number(height) }, look);
  const out = path.join(iconDir, `dungeon_${Number(world)}.png`);
  await writeFile(out, PNG.sync.write(picture));
  console.log(`wrote ${path.relative(process.cwd(), out)}`);
}

await main();
