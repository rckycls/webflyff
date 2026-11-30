// `npx tsx apps/client/scripts/drawChestIcons.ts`: draws FlyffWeb's own chest pictures for the dungeon chest window
// (src/icons/chest_{closed,bronze,silver,gold,platinum}.png, custom 2026-12-01). They are V15's "System event box" icon
// (ui/item/itm_syssysevebox01.png, 32 x 32) doubled to 64 x 64 with nearest-neighbour; the closed one as it is, the others
// tinted: each pixel's brightness scales the kind's colour (bronze #b0703a, silver #c8ccd4, gold #e8c04a, platinum #9fe6f0),
// transparency kept.
//
// It reads the converter's output (dist/assets, `npm run convert`); run it again if that picture changes.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const assets = path.join(root, 'dist/assets');
const iconDir = path.resolve(here, '../src/icons');

const KEY = 'ui/item/itm_syssysevebox01.png';
const SIZE = 64;
/** The pictures: file and tint (none: as it is). */
const CHESTS: ReadonlyArray<[string, [number, number, number] | null]> = [
  ['chest_closed.png', null],
  ['chest_bronze.png', [0xb0, 0x70, 0x3a]],
  ['chest_silver.png', [0xc8, 0xcc, 0xd4]],
  ['chest_gold.png', [0xe8, 0xc0, 0x4a]],
  ['chest_platinum.png', [0x9f, 0xe6, 0xf0]],
];

function make(source: PNG, tint: [number, number, number] | null): PNG {
  const out = new PNG({ width: SIZE, height: SIZE });
  const scale = SIZE / source.width;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const from = (Math.trunc(y / scale) * source.width + Math.trunc(x / scale)) * 4;
      const to = (y * SIZE + x) * 4;
      const luma = (source.data[from]! * 0.299 + source.data[from + 1]! * 0.587 + source.data[from + 2]! * 0.114) / 255;
      for (let c = 0; c < 3; c++) {
        const value = tint === null ? source.data[from + c]! : tint[c]! * (0.35 + 0.9 * luma);
        out.data[to + c] = Math.max(0, Math.min(255, Math.round(value)));
      }
      out.data[to + 3] = source.data[from + 3]!;
    }
  }
  return out;
}

async function main(): Promise<void> {
  const index = JSON.parse(await readFile(path.join(assets, 'index.json'), 'utf8')) as { files: Record<string, string> };
  const file = index.files[KEY];
  if (file === undefined) throw new Error(`${KEY} is not in dist/assets/index.json: run the converter first`);
  const source = PNG.sync.read(await readFile(path.join(assets, file)));
  if (source.width !== source.height || SIZE % source.width !== 0) throw new Error(`${KEY} is ${source.width} x ${source.height}`);
  for (const [name, tint] of CHESTS) {
    const out = path.join(iconDir, name);
    await writeFile(out, PNG.sync.write(make(source, tint)));
    console.log(`wrote ${out}`);
  }
}

await main();
