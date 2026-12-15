// `npx tsx apps/client/scripts/drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height> [frost]`: draws FlyffWeb's
// own picture of a dungeon for the Dungeons window (src/icons/dungeon_<world id>.png, custom 2026-12-06, owner: "create
// like an image for each dungeon so the window looks great"). Its source is a screenshot of the dungeon in the game (a
// Playwright shot of the world with the HUD hidden); the part (x, y, width, height) of it is cut out, scaled to 480 x 270,
// a third of its colour taken out, its contrast raised, darkened and tinted violet, and its edges sunk into a violet-black
// vignette (the Dark Ivillis look). Run it again with a new shot if the dungeon's look changes.
// custom (owner 2026-12-15): Frozen Kebaras. With `frost` the picture keeps its daylight, a little cooler, and its edges
// are frosted over like a window's. dungeon_247.png: docs/frozen-kebaras/map-3-cards/2-forest.png of the server repo, part
// 60 40 1240 697, frost.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const iconDir = path.resolve(here, '../src/icons');

const WIDTH = 480;
const HEIGHT = 270;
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

function make(source: PNG, cut: { x: number; y: number; width: number; height: number }, frost: boolean): PNG {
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
      if (frost) { // custom (owner 2026-12-15): Frozen Kebaras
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

async function main(): Promise<void> {
  const [shot, world, x, y, width, height, look] = process.argv.slice(2);
  if (shot === undefined || world === undefined || height === undefined) {
    throw new Error('usage: drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height> [frost]');
  }
  const source = PNG.sync.read(await readFile(shot));
  const picture = make(source, { x: Number(x), y: Number(y), width: Number(width), height: Number(height) }, look === 'frost');
  const out = path.join(iconDir, `dungeon_${Number(world)}.png`);
  await writeFile(out, PNG.sync.write(picture));
  console.log(`wrote ${path.relative(process.cwd(), out)}`);
}

await main();
