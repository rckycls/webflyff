// `npx tsx apps/client/scripts/drawRebornPetIcons.ts [<dist/assets>]`: draws the reborn pets' bag icons (custom, owner
// 2026-12-17; src/icons/items/<the pet's icon>_r{1-5}.png, D to S): each raised pet's S picture in the rank's shade, by
// the rule its skin wears in the world (render/rebornSkin.ts `recolorTexel`). `pets/petStatus.ts` names them.
//
// It reads the converter's output (dist/assets/ui/item), this checkout's or the one named.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { recolorTexel } from '../src/world/render/rebornSkin';
import { REBORN_COLOURS } from '../src/world/pets/rebirth';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(path.resolve(process.argv[2] ?? path.resolve(here, '../../../dist/assets')), 'ui/item');
const out = path.resolve(here, '../src/icons/items');

/**
 * By kind (`PK_*`), the raised pets' icons (Resource/propItem.txt). `dim`: how bright the shade's input is, under 1 where
 * the picture is brighter than the skin and would go pale.
 */
const PETS = [
  { icon: 'itm_petwhitetiger01', dim: 0.9 }, { icon: 'itm_petbarbarylion01', dim: 0.62 }, { icon: 'itm_petrabbit02', dim: 1 },
  { icon: 'itm_petninefox01', dim: 1 }, { icon: 'itm_petdragon01', dim: 0.7 }, { icon: 'itm_peteagle01', dim: 0.66 },
  { icon: 'itm_petunicorn01', dim: 0.72 },
] as const;
const DRAGON = 4;

PETS.forEach(({ icon, dim }, kind) => {
  const file = readdirSync(source).find((f) => f.startsWith(`${icon}_02.`) && f.endsWith('.png'));
  if (file === undefined) throw new Error(`${icon}_02.png is not in ${source}: run the converter (ui) first`);
  const s = PNG.sync.read(readFileSync(path.join(source, file)));
  for (const level of [1, 2, 3, 4, 5] as const) {
    const png = new PNG({ width: s.width, height: s.height });
    for (let i = 0; i < s.data.length; i += 4) {
      if (s.data[i + 3] === 0) continue;
      const own = [s.data[i]!, s.data[i + 1]!, s.data[i + 2]!];
      const x = (i / 4) % s.width, y = Math.trunc(i / 4 / s.width);
      const eye = kind === 0 && x < 12 && y < 14; // recolorTexel knows the tiger's blue eyes by the skin's corner
      const dimmed = own.map((v) => v * dim);
      const worn = recolorTexel(dimmed, eye ? [0, 0] : [0.5, 0.5], kind, level);
      // a texel the rule leaves keeps the picture's own brightness
      let colour = worn.every((v, c) => Math.abs(v - dimmed[c]!) < 1) ? own : worn;
      // the small dragon's red is all but black, and gold would hide its lines: all of it takes the shade, its light kept
      if (kind === DRAGON) {
        const light = Math.max(...own) / 255;
        colour = REBORN_COLOURS[level].map((v, c) => own[c]! * 0.3 + (v * Math.min(1, light * (level < 5 ? 1.55 : 2)) + 255 * Math.max(0, light - 0.5) * 0.6) * 0.7);
      }
      png.data.set([...colour.map((v) => Math.min(255, Math.round(v))), s.data[i + 3]!], i);
    }
    writeFileSync(path.join(out, `${icon}_r${level}.png`), PNG.sync.write(png));
  }
  console.log(icon);
});
