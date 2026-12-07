// `npx tsx apps/client/scripts/drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height>`: draws FlyffWeb's
// own picture of a dungeon for the Dungeons window (src/icons/dungeon_<world id>.png, custom 2026-12-06, owner: "create
// like an image for each dungeon so the window looks great"). Its source is a screenshot of the dungeon in the game (a
// Playwright shot of the world with the HUD hidden); the part (x, y, width, height) of it is cut out, scaled to 480 x 270,
// a third of its colour taken out, its contrast raised, darkened and tinted violet, and its edges sunk into a violet-black
// vignette (the Dark Ivillis look). Run it again with a new shot if the dungeon's look changes.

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

function make(source: PNG, cut: { x: number; y: number; width: number; height: number }): PNG {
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
  const [shot, world, x, y, width, height] = process.argv.slice(2);
  if (shot === undefined || world === undefined || height === undefined) {
    throw new Error('usage: drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height>');
  }
  const source = PNG.sync.read(await readFile(shot));
  const picture = make(source, { x: Number(x), y: Number(y), width: Number(width), height: Number(height) });
  const out = path.join(iconDir, `dungeon_${Number(world)}.png`);
  await writeFile(out, PNG.sync.write(picture));
  console.log(`wrote ${path.relative(process.cwd(), out)}`);
}

await main();
