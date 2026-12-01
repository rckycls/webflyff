// `npx tsx apps/client/scripts/drawDungeonButtons.ts`: draws FlyffWeb's own Ready check, Enter, Return and Leave button
// pictures (src/icons/butt{ready,enter,return,leave}.png) for the Dungeons window (custom, 2026-12-01). V15 has no such
// pictures; they are made as the Party Finder's Join is (scripts/drawJoinButton.ts, whose notes apply): ButtNo.tga's four
// states (lit, normal, pressed, disabled) with the word drawn over them in Arial Black 12 px, white, outlined in the colour
// of V15's Refresh word in each state, on Refresh's baseline and centred (one pixel right and down when pressed, one left
// when disabled).
//
// Each word has its own width: "Ready check" is 96 px a state, the others 72. A wider face keeps ButtNo's 8 px caps at both
// ends and repeats its clean column (x 10) across the middle, as the template is the same there.
//
// It reads the converter's output (dist/assets, `npm run convert`); run it again if those pictures change.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const assets = path.join(root, 'dist/assets');
const iconDir = path.resolve(here, '../src/icons');

/** The pictures: file, word, a state's width. */
const BUTTONS: ReadonlyArray<[string, string, number]> = [
  ['buttready.png', 'Ready check', 96], ['buttenter.png', 'Enter', 72], ['buttreturn.png', 'Return', 72], ['buttleave.png', 'Leave', 72],
];

const STATE = 72;
const HEIGHT = 20;
/** The word's left and top shift per state (Refresh's: lit and normal as drawn, pressed +1 +1, disabled -1). */
const SHIFT: ReadonlyArray<[number, number]> = [[0, 0], [0, 0], [1, 1], [-1, 0]];
/** The word's baseline: Refresh's lower-case letters stand on row 13, so its bottom edge is 14. */
const BASELINE = 14;
/** The clean column of the face in each state, and the caps kept at each end. */
const CLEAN_X = 10;
const CAP = 8;

async function picture(key: string): Promise<PNG> {
  const index = JSON.parse(await readFile(path.join(assets, 'index.json'), 'utf8')) as { files: Record<string, string> };
  const file = index.files[key];
  if (file === undefined) throw new Error(`${key} is not in dist/assets/index.json: run the converter first`);
  return PNG.sync.read(await readFile(path.join(assets, file)));
}

/** The darkest colour next to the word's white in each state of Refresh: its outline. */
function outlines(refresh: PNG): string[] {
  const at = (x: number, y: number): [number, number, number, number] => {
    const i = (y * refresh.width + x) * 4;
    return [refresh.data[i]!, refresh.data[i + 1]!, refresh.data[i + 2]!, refresh.data[i + 3]!];
  };
  const white = (x: number, y: number): boolean => { const [r, g, b] = at(x, y); return r > 235 && g > 235 && b > 235; };
  return [0, 1, 2, 3].map((s) => {
    const seen: Array<[number, number, number]> = [];
    for (let y = 6; y <= 14; y++) {
      for (let x = s * STATE + 12; x < s * STATE + 60; x++) {
        if (white(x, y)) continue;
        if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => white(x + dx!, y + dy!))) continue;
        const [r, g, b] = at(x, y);
        seen.push([r, g, b]);
      }
    }
    seen.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
    const dark = seen.slice(0, Math.max(1, Math.trunc(seen.length / 4)));
    const mean = [0, 1, 2].map((c) => Math.round(dark.reduce((sum, p) => sum + p[c]!, 0) / dark.length));
    return `rgb(${mean.join(', ')})`;
  });
}

/** The blank face at `width` a state: No's caps at both ends, its clean column across the middle. */
function blankFace(no: PNG, width: number): PNG {
  const face = new PNG({ width: width * 4, height: HEIGHT });
  for (let s = 0; s < 4; s++) {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < width; x++) {
        const from = x < CAP ? x : x >= width - CAP ? STATE - (width - x) : CLEAN_X;
        const source = (y * no.width + s * STATE + from) * 4;
        no.data.copy(face.data, (y * face.width + s * width + x) * 4, source, source + 4);
      }
    }
  }
  return face;
}

async function main(): Promise<void> {
  const no = await picture('ui/buttno.png');
  const refresh = await picture('ui/buttgwrefresh.png');
  if (no.width !== STATE * 4 || no.height !== HEIGHT) throw new Error(`ButtNo is ${no.width} x ${no.height}`);
  const colours = outlines(refresh);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [file, word, width] of BUTTONS) {
      const facePng = PNG.sync.write(blankFace(no, width)).toString('base64');
      const dataUrl = await page.evaluate(async ({ facePng, colours, shift, state, height, BASELINE, word }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${facePng}`;
        await image.decode();
        await document.fonts.load('12px "Arial Black"');
        const canvas = document.createElement('canvas');
        canvas.width = state * 4;
        canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        ctx.font = '12px "Arial Black"';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        const metrics = ctx.measureText(word);
        for (let s = 0; s < 4; s++) {
          const [dx, dy] = shift[s]!;
          const x = Math.round(s * state + (state - metrics.width) / 2) + dx;
          const y = BASELINE + dy;
          ctx.lineWidth = 2;
          ctx.strokeStyle = colours[s]!;
          ctx.strokeText(word, x, y);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(word, x, y);
        }
        return canvas.toDataURL('image/png');
      }, { facePng, colours, shift: SHIFT, state: width, height: HEIGHT, BASELINE, word });
      const out = path.join(iconDir, file);
      await writeFile(out, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
      console.log(`wrote ${out}`);
    }
  } finally {
    await browser.close();
  }
}

await main();
