// `npx tsx apps/client/scripts/drawExProtectIcon.ts [folder]`: draws the EX Protection Scroll's item icon (owner 2026-12-23: "a combination
// of all this scrolls in an icon inspired") into apps/client/src/icons/items (or <folder>), as itm_syssysscrexprot.png, 32 x 32. The Scroll
// of XProtect's own pixels, the paper in quarters of the four scrolls' colours (SProtect red-brown, XProtect gold, GProtect green, AProtect
// ice blue), a purple ribbon and an EX plate.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';

type Rgb = readonly [number, number, number];
type Ramp = readonly [Rgb, Rgb, Rgb, Rgb];

const SIZE = 32;
/** Dark, mid, light, highlight. */
const SPROTECT: Ramp = [[70, 18, 22], [150, 52, 52], [214, 110, 98], [255, 196, 176]];
const XPROTECT: Ramp = [[120, 56, 0], [232, 150, 10], [255, 220, 50], [255, 252, 214]];
const GPROTECT: Ramp = [[44, 62, 14], [104, 138, 40], [164, 196, 84], [232, 250, 176]];
const APROTECT: Ramp = [[16, 92, 124], [60, 172, 220], [150, 226, 255], [244, 254, 255]];
const RIBBON: Ramp = [[56, 10, 92], [140, 40, 210], [206, 130, 255], [250, 230, 255]];
const PLATE: Rgb = [66, 16, 84];
const WHITE: Rgb = [255, 255, 255];
const EX = ['EEE.X.X', 'E...X.X', 'EE...X.', 'E...X.X', 'EEE.X.X'];
/** Where the four colours meet, and the plate's middle. */
const CX = 14, CY = 17;

const pick = (ramp: Ramp, light: number): Rgb => {
  const at = Math.min(2.999, Math.max(0, light * 3)), i = Math.floor(at), t = at - i;
  const [a, b] = [ramp[i]!, ramp[i + 1]!];
  return [0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * t)) as unknown as Rgb;
};
const quarter = (x: number, y: number): Ramp => {
  const along = x - CX + (y - CY), across = x - CX - (y - CY);
  return along < 0 ? (across >= 0 ? XPROTECT : SPROTECT) : (across >= 0 ? APROTECT : GPROTECT);
};

const items = path.resolve(import.meta.dirname, '../../../dist/assets/ui/item');
const source = (await readdir(items)).find((file) => /^itm_syssysscrsmelprot3\..*png$/.test(file));
if (source === undefined) throw new Error(`no itm_syssysscrsmelprot3 in ${items}: run the convert first`);
const from = PNG.sync.read(await readFile(path.join(items, source)));
const icon = new PNG({ width: SIZE, height: SIZE });
const put = (x: number, y: number, color: Rgb): void => void icon.data.set([...color, 255], (y * SIZE + x) * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const [r, g, b, a] = from.data.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4) as unknown as [number, number, number, number];
    if (a < 128) continue;
    const light = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    const ribbon = r > 120 && g < 90 && b < 90 && ((x < 8 && y < 10) || (x > 22 && y > 22));
    put(x, y, ribbon ? pick(RIBBON, Math.min(1, light * 1.9)) : pick(quarter(x, y), light ** 1.15));
  }
}
const lit = (row: number, col: number): boolean => (EX[row]?.[col] ?? '.') !== '.';
for (let row = -1; row <= EX.length; row++) {
  for (let col = -1; col <= EX[0]!.length; col++) {
    const near = [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => lit(row + dy, col + dx)));
    if (near) put(CX - 3 + col, CY - 2 + row, lit(row, col) ? WHITE : PLATE);
  }
}
const out = path.join(process.argv[2] ?? path.resolve(import.meta.dirname, '../src/icons/items'), 'itm_syssysscrexprot.png');
await writeFile(out, PNG.sync.write(icon));
console.log(out);
