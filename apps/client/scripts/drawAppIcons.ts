// 2026-12-22 (owner, "just use oldskool"): the words behind the face are redrawn first (retitleAppIcon.ts) and this scales
// appIconOldskool.png.
// `npx tsx apps/client/scripts/drawAppIcons.ts`: makes the site's icons from the owner's picture (2026-11-28, "use this
// instead": scripts/appIcon.jpg, 1024 x 1024, a capped character's face on lime green with OSFLYFF written behind).
// Before, this drew the vote-site banners' "OLDSKOOL FlyFF" logo.
//
//   icon-180.png            iPhone / iPad (apple-touch-icon); iOS rounds the corners itself
//   icon-192.png, -512.png  Android's "any" icons (play/app/manifest.webmanifest)
//   icon-maskable-512.png   Android's adaptive icon: the picture at 86 % in a soft round edge over its own lime (the mean
//                           of its outer edge), so a round mask cuts no part of the cap
//   favicon-32.png, -16.png the browser tab (every page): the cap and face only, which still read at 16 px
//
// Chromium scales them (in halves, then once more, smoothing high: no jagged edges), offline. The PNGs go to
// apps/client/play/app/, which the dev server serves and the build copies (homeScreenApp.ts); run this again after a change.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../play/app');
const source = `data:image/png;base64,${(await readFile(path.join(here, 'appIconOldskool.png'))).toString('base64')}`;

/** A part of the 1024 px picture: [left, top, size]. The favicons' is the cap and face. */
type Crop = readonly [number, number, number];
const WHOLE: Crop = [0, 0, 1024];
const HEAD: Crop = [130, 140, 800];

interface Icon { name: string; size: number; crop: Crop; maskable?: boolean }
const ICONS: readonly Icon[] = [
  { name: 'icon-512.png', size: 512, crop: WHOLE },
  { name: 'icon-192.png', size: 192, crop: WHOLE },
  { name: 'icon-180.png', size: 180, crop: WHOLE },
  { name: 'icon-maskable-512.png', size: 512, crop: WHOLE, maskable: true },
  { name: 'favicon-32.png', size: 32, crop: HEAD },
  { name: 'favicon-16.png', size: 16, crop: HEAD },
];

const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  // tsx names the functions it passes on with a `__name` helper the page does not have
  await tab.evaluate('globalThis.__name = (f) => f');
  for (const icon of ICONS) {
    const png = await tab.evaluate(async ({ source, icon }) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = (width: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
        const c = document.createElement('canvas');
        c.width = c.height = width;
        const g = c.getContext('2d')!;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        return [c, g];
      };
      /** The crop scaled to `size`: halved while more than twice too big, then once more. */
      const scaled = (crop: readonly [number, number, number], size: number): HTMLCanvasElement => {
        let [c, g] = canvas(crop[2]);
        g.drawImage(image, crop[0], crop[1], crop[2], crop[2], 0, 0, crop[2], crop[2]);
        while (c.width / 2 >= size * 2) {
          const [h, hg] = canvas(c.width / 2);
          hg.drawImage(c, 0, 0, h.width, h.width);
          [c, g] = [h, hg];
        }
        const [last, lg] = canvas(size);
        lg.drawImage(c, 0, 0, size, size);
        return last;
      };
      const [result, rg] = canvas(icon.size);
      if (icon.maskable === true) {
        // the picture's own lime: the mean colour of its outer edge (a blur of the whole picture showed the cap as a ring)
        const whole = scaled(icon.crop, 64);
        const pixels = whole.getContext('2d')!.getImageData(0, 0, 64, 64).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            if (x > 4 && x < 59 && y > 4 && y < 59) continue;
            const i = (y * 64 + x) * 4;
            r += pixels[i]!; g += pixels[i + 1]!; b += pixels[i + 2]!; n++;
          }
        }
        rg.fillStyle = `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
        rg.fillRect(0, 0, icon.size, icon.size);
        // the picture at 86 %, faded out softly at its round edge
        const inner = Math.round(icon.size * 0.86);
        const picture = scaled(icon.crop, inner);
        const pg = picture.getContext('2d')!;
        const fade = pg.createRadialGradient(inner / 2, inner / 2, inner * 0.38, inner / 2, inner / 2, inner * 0.5);
        fade.addColorStop(0, 'rgba(0,0,0,1)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        pg.globalCompositeOperation = 'destination-in';
        pg.fillStyle = fade;
        pg.fillRect(0, 0, inner, inner);
        rg.drawImage(picture, (icon.size - inner) / 2, (icon.size - inner) / 2);
      } else {
        rg.drawImage(scaled(icon.crop, icon.size), 0, 0);
      }
      return result.toDataURL('image/png').split(',')[1]!;
    }, { source, icon });
    await writeFile(path.join(out, icon.name), Buffer.from(png, 'base64'));
    console.log(path.join(out, icon.name));
  }
} finally {
  await browser.close();
}
