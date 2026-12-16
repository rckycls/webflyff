// `npx tsx apps/client/scripts/drawRebirthIcons.ts [<dist/assets>]`: draws the three Pet Rebirth scrolls' own bag icons
// (custom, owner 2026-12-17; src/icons/items/rebirth_{scroll,blessing,chance}.png, 32 x 32 as Client/Item's), which had
// the Egg Hatcher's syringe and the two Pet Tamer scrolls' own pictures. They are made of the game's pictures, so that
// they match the rest of the bag:
// - the Scroll of Pet Rebirth: the raised pets' awakening scroll in gold, with the paw of the pet magic's picture on it;
// - the Blessing and the Chance of the Pet Tamer (R): the normal ones' blue and red "?" as they are, on violet in a gold
//   frame, with an R badge in the top left corner (the count is drawn in the bottom right one).
//
// It reads the converter's output (dist/assets/ui/item), this checkout's or the one named.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

type Rgb = readonly [number, number, number];
type Stops = ReadonlyArray<readonly [at: number, colour: Rgb]>;

const SIZE = 32;
const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(path.resolve(process.argv[2] ?? path.resolve(here, '../../../dist/assets')), 'ui/item');
const out = path.resolve(here, '../src/icons/items');

const GOLD: Stops = [[0, [74, 36, 6]], [0.32, [150, 84, 12]], [0.55, [226, 150, 26]], [0.78, [255, 214, 84]], [1, [255, 250, 206]]];
const VIOLET: Stops = [[0, [24, 8, 52]], [0.4, [72, 30, 138]], [0.7, [134, 82, 214]], [1, [214, 184, 255]]];
const PAW: Stops = [[0.1, [52, 6, 74]], [0.2, [86, 14, 120]], [0.4, [150, 40, 190]], [0.6, [222, 120, 255]]];

const hex = (n: number): Rgb => [n >> 16, (n >> 8) & 0xff, n & 0xff];

function load(name: string): PNG {
  const file = readdirSync(source).find((f) => f.startsWith(`${name}.`) && f.endsWith('.png'));
  if (file === undefined) throw new Error(`${name}.png is not in ${source}: run the converter (ui) first`);
  const png = PNG.sync.read(readFileSync(path.join(source, file)));
  if (png.width !== SIZE || png.height !== SIZE) throw new Error(`${name}.png is not 32 x 32`);
  return png;
}

const at = (x: number, y: number): number => (y * SIZE + x) * 4;
const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
const rgb = (png: PNG, x: number, y: number): Rgb => [png.data[at(x, y)]!, png.data[at(x, y) + 1]!, png.data[at(x, y) + 2]!];
const solid = (png: PNG, x: number, y: number): boolean => inside(x, y) && png.data[at(x, y) + 3]! > 0;
const luma = ([r, g, b]: Rgb): number => (r * 0.299 + g * 0.587 + b * 0.114) / 255;

function set(png: PNG, x: number, y: number, [r, g, b]: Rgb): void {
  if (inside(x, y)) png.data.set([Math.round(r), Math.round(g), Math.round(b), 255], at(x, y));
}

/** The colour of brightness `v` on a scale of `stops`. */
function ramp(stops: Stops, v: number): Rgb {
  let low = stops[0]!;
  for (const high of stops) {
    if (v <= high[0]) {
      const t = high[0] === low[0] ? 0 : Math.max(0, (v - low[0]) / (high[0] - low[0]));
      return [0, 1, 2].map((c) => low[1][c]! + (high[1][c]! - low[1][c]!) * t) as unknown as Rgb;
    }
    low = high;
  }
  return low[1];
}

/** The pixels joined to the seeds (by sides and corners) that `test` takes. */
function region(seeds: ReadonlyArray<readonly [number, number]>, test: (x: number, y: number) => boolean): Set<number> {
  const found = new Set<number>();
  const open = seeds.filter(([x, y]) => test(x, y)).map(([x, y]) => [x, y] as const);
  while (open.length > 0) {
    const [x, y] = open.pop()!;
    if (found.has(y * SIZE + x)) continue;
    found.add(y * SIZE + x);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (inside(x + dx, y + dy) && !found.has((y + dy) * SIZE + x + dx) && test(x + dx, y + dy)) open.push([x + dx, y + dy]);
    }
  }
  return found;
}

/** `set` and every pixel touching it. */
function grown(pixels: ReadonlySet<number>): Set<number> {
  const all = new Set(pixels);
  for (const p of pixels) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = (p % SIZE) + dx, y = Math.trunc(p / SIZE) + dy;
    if (inside(x, y)) all.add(y * SIZE + x);
  }
  return all;
}

/** A picture in letters, at (left, top); a space leaves the pixel. */
function stamp(png: PNG, left: number, top: number, rows: readonly string[], colours: Readonly<Record<string, Rgb>>): void {
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    const colour = colours[letter];
    if (colour !== undefined) set(png, left + x, top + y, colour);
  }));
}

/** A red jewel of a badge with a white R. */
const BADGE = [
  ' ooooooooo ',
  'oglllllllgo',
  'olrwwwwrrdo',
  'olrwwrwwrdo',
  'olrwwrwwrdo',
  'olrwwwwrrdo',
  'olrwwrwwrdo',
  'olrwwrwwrdo',
  'ogdddddddgo',
  ' ooooooooo ',
];

/** A normal Pet Tamer scroll as its (R): the "?" and its white rim kept, the rest violet, the frame gold. */
function tamer(name: string): PNG {
  const from = load(name);
  const png = PNG.sync.read(PNG.sync.write(from));
  const vivid = (x: number, y: number): boolean => {
    const c = rgb(from, x, y);
    return solid(from, x, y) && x > 8 && x < 24 && Math.max(...c) - Math.min(...c) > 110;
  };
  const mark = region([[16, 9], [16, 24]], vivid);
  const kept = grown(mark);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!solid(from, x, y) || kept.has(y * SIZE + x)) continue;
    const edge = [1, 2].find((d) => !solid(from, x - d, y) || !solid(from, x + d, y) || !solid(from, x, y - d) || !solid(from, x, y + d));
    const c = rgb(from, x, y);
    const v = luma(c);
    if (edge === 1) set(png, x, y, ramp(GOLD, v < 0.35 ? 0.12 : 0.42 + v * 0.5));
    else if (edge === 2) set(png, x, y, ramp(GOLD, v < 0.35 ? 0.5 : 0.95));
    else if (c[0] - c[2] > 180) set(png, x, y, ramp(GOLD, 0.78)); // the Chance's orange rays
    else set(png, x, y, ramp(VIOLET, v * 0.9));
  }
  stamp(png, 0, 0, BADGE, {
    o: hex(0x3a0a08), g: hex(0xffd65a), l: hex(0xff8a6a), r: hex(0xd8202c), d: hex(0x8a0c1c), w: hex(0xffffff),
  });
  return png;
}

/** The Scroll of Pet Rebirth: the golden scroll, the paw over its middle, two sparkles. */
function scroll(): PNG {
  const from = load('itm_syssysscrpetawake');
  const png = PNG.sync.read(PNG.sync.write(from));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!solid(from, x, y)) continue;
    const rim = !solid(from, x - 1, y) || !solid(from, x + 1, y) || !solid(from, x, y - 1) || !solid(from, x, y + 1);
    const v = luma(rgb(from, x, y));
    set(png, x, y, ramp(GOLD, rim ? v * 0.3 : v * v * 1.15));
  }
  // the emblem's panel, blank parchment
  const panel = region([[14, 14]], (x, y) => {
    const [r, , b] = rgb(from, x, y);
    return x >= 8 && x <= 19 && y >= 8 && y <= 20 && r > 150 && b < 120 && r - b > 100;
  });
  for (const p of panel) set(png, p % SIZE, Math.trunc(p / SIZE), hex(0xffe28a));
  // the paw: the grey picture inside the pet magic's arrows
  const magic = load('itm_syssysscrpetmagic');
  const grey = (x: number, y: number): boolean => {
    const c = rgb(magic, x, y);
    return solid(magic, x, y) && Math.max(...c) - Math.min(...c) < 12;
  };
  const paw = region([[16, 10], [10, 12], [21, 12], [16, 20]], grey);
  const moved = new Map([...paw].map((p) => [p - 1 - SIZE, ramp(PAW, luma(rgb(magic, p % SIZE, Math.trunc(p / SIZE))))] as const));
  for (const p of grown(new Set(moved.keys()))) set(png, p % SIZE, Math.trunc(p / SIZE), hex(0xfff6cc));
  for (const [p, colour] of moved) set(png, p % SIZE, Math.trunc(p / SIZE), colour);
  const spark = ['  o  ', '  w  ', 'owwwo', '  w  ', '  o  '];
  for (const [x, y] of [[26, 3], [1, 24]] as const) stamp(png, x, y, spark, { o: hex(0xe88a00), w: hex(0xfff3a0) });
  return png;
}

for (const [file, png] of [
  ['rebirth_scroll.png', scroll()],
  ['rebirth_blessing.png', tamer('itm_syssysscrpetmistake')],
  ['rebirth_chance.png', tamer('itm_syssysscrpetmiracle')],
] as const) {
  writeFileSync(path.join(out, file), PNG.sync.write(png));
  console.log(file);
}
