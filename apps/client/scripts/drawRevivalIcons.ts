// `npx tsx apps/client/scripts/drawRevivalIcons.ts [<dist/assets>]`: draws the bag icons of the Scrolls of Pet Revival for D and
// C Class pets (custom, owner 2026-12-25; src/icons/items/revival_{d,c}.png, 32 x 32 as Client/Item's). They are the game's own
// B Class scroll (blue, with a B), so that they match the S (gold), A (green) and B ones in the bag: the paper recoloured
// (C violet, D silver) and the letter drawn anew. The wooden rods stay.
//
// It reads the converter's output (dist/assets/ui/item), this checkout's or the one named.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const SIZE = 32;
const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(path.resolve(process.argv[2] ?? path.resolve(here, '../../../dist/assets')), 'ui/item');
const out = path.resolve(here, '../src/icons/items');

function load(name: string): PNG {
  const file = readdirSync(source).find((f) => f.startsWith(`${name}.`) && f.endsWith('.png'));
  if (file === undefined) throw new Error(`${name}.png is not in ${source}: run the converter (ui) first`);
  const png = PNG.sync.read(readFileSync(path.join(source, file)));
  if (png.width !== SIZE || png.height !== SIZE) throw new Error(`${name}.png is not 32 x 32`);
  return png;
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function toRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** The letters, 8 x 10, drawn slanted as the B is: `k` ink, `g` its soft edge. */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  c: [
    '  gkkkg ',
    ' gkg gkg',
    ' kk   g ',
    'gkg     ',
    'kk      ',
    'kk      ',
    'kk      ',
    'kkg  gk ',
    'gkkkkkg ',
    ' gkkkg  ',
  ],
  d: [
    'kkkkkg  ',
    'kkggkkg ',
    'kk  gkk ',
    'kk   kk ',
    'kk   kk ',
    'kk   kk ',
    'kk   kk ',
    'kk  gkk ',
    'kkggkkg ',
    'kkkkkg  ',
  ],
};

/** The B scroll with its blue turned to `hue` at `saturation` times its own, and `letter` in the B's place. */
function scroll(letter: 'c' | 'd', hue: number, saturation: number): PNG {
  const from = load('item_syssysquepetresurrection02_b');
  const png = PNG.sync.read(PNG.sync.write(from));
  const at = (x: number, y: number): number => (y * SIZE + x) * 4;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = at(x, y);
    if (from.data[i + 3]! === 0) continue;
    const [h, s, l] = toHsl(from.data[i]!, from.data[i + 1]!, from.data[i + 2]!);
    // the B: the grey ink on the paper's middle goes, the paper's light tint takes its place
    const ink = x >= 10 && x <= 19 && y >= 9 && y <= 22 && s < 0.35 && l < 0.82;
    if (ink) png.data.set(toRgb(hue, 0.5 * saturation, 0.93), i);
    else if (h >= 170 && h <= 280 && s > 0.08) png.data.set(toRgb(hue, Math.min(1, s * saturation), l), i);
  }
  // the letter, leaning right as the B does: a row higher up starts further right
  LETTERS[letter]!.forEach((row, ry) => [...row].forEach((ch, rx) => {
    if (ch === ' ') return;
    const x = 11 + rx + Math.round((9 - ry) / 5), y = 11 + ry;
    const i = at(x, y);
    if (from.data[i + 3]! === 0) return;
    png.data.set(ch === 'k' ? [58, 58, 66] : [138, 138, 148], i);
  }));
  return png;
}

for (const [file, png] of [
  ['revival_c.png', scroll('c', 278, 0.95)],
  ['revival_d.png', scroll('d', 215, 0.16)],
] as const) {
  writeFileSync(path.join(out, file), PNG.sync.write(png));
  console.log(file);
}
