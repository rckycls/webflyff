// `npx tsx apps/client/scripts/drawMaxSkillsIcon.ts [<dist/assets>]`: draws the bag icon of the Scroll of Max Skills (custom,
// owner 2026-12-28; src/icons/items/maxskills.png, 32 x 32 as Client/Item's). It is the game's own Re-Skill scroll, so that it
// reads as a skill scroll in the bag: the paper turned from brown to violet, the ribbons from blue to red, and a white arrow
// up on the gold seal.
//
// It reads the converter's output (dist/assets/ui/item), this checkout's or the one named.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const SIZE = 32;
const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(path.resolve(process.argv[2] ?? path.resolve(here, '../../../dist/assets')), 'ui/item');
const out = path.resolve(here, '../src/icons/items/maxskills.png');

const file = readdirSync(source).find((f) => f.startsWith('itm_syssysscrreccur.') && f.endsWith('.png'));
if (file === undefined) throw new Error(`itm_syssysscrreccur.png is not in ${source}: run the converter (ui) first`);
const png = PNG.sync.read(readFileSync(path.join(source, file)));
if (png.width !== SIZE || png.height !== SIZE) throw new Error(`${file} is not 32 x 32`);
const at = (x: number, y: number): number => (y * SIZE + x) * 4;

/** The arrow on the seal: `w` white, `k` its dark edge. */
const ARROW: readonly string[] = [
  '     k     ',
  '    kwk    ',
  '   kwwwk   ',
  '  kwwwwwk  ',
  ' kwwwwwwwk ',
  'kkkkwwwkkkk',
  '   kwwwk   ',
  '   kwwwk   ',
  '   kwwwk   ',
  '   kkkkk   ',
];
const ARROW_X = 10, ARROW_Y = 12;
/** The seal's middle and radius in the Re-Skill icon: it stays gold. */
const SEAL = { x: 15.5, y: 17.5, r: 6.8 };

for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  const i = at(x, y);
  const [r, g, b, a] = [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!, png.data[i + 3]!];
  if (a === 0) continue;
  if (r > 200 && g < 60 && b > 200) png.data[i + 3] = 0; // two leftover pixels of the picture's key colour
  else if (b > r) png.data.set([Math.min(255, b + 20), Math.round(r * 0.7), Math.round(g * 0.6)], i); // a ribbon
  else if (Math.hypot(x - SEAL.x, y - SEAL.y) > SEAL.r) { // the paper: its light kept, its colour violet
    const light = (r * 0.5 + g * 0.4 + b * 0.1) / 255;
    png.data.set([Math.min(255, Math.round(230 * light + 18)), Math.round(140 * light), Math.min(255, Math.round(370 * light + 25))], i);
  }
}
ARROW.forEach((row, ry) => [...row].forEach((ch, rx) => {
  if (ch !== ' ') png.data.set(ch === 'w' ? [255, 255, 255, 255] : [92, 52, 8, 255], at(ARROW_X + rx, ARROW_Y + ry));
}));
writeFileSync(out, PNG.sync.write(png));
console.log(path.basename(out));
