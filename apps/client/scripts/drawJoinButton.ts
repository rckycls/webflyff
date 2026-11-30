// `npx tsx apps/client/scripts/drawJoinButton.ts`: draws FlyffWeb's own "Join" button picture (src/icons/buttjoin.png) for
// the Party Finder (owner 2026-11-30: "make the buttons uniformed ... the join button looks very different from the
// refresh button"). V15 has no Join picture; its word buttons (ButtOK, ButtNo, ButtGWRefresh, ...) share one 72 x 20
// template in four states (lit, normal, pressed, disabled), the word drawn over it. This one is made the same way:
//
//   the face   ButtNo.tga's four states, its word painted over with a clean column of its own face (x 10 of each state:
//              the template is the same across its middle), its caps kept
//   the word   "Join" in Arial Black 12 px, white, its outline the colour V15's Refresh word has in each state (sampled
//              from ButtGWRefresh.tga: orange lit, grey normal and pressed, light disabled), on Refresh's baseline and
//              centred, one pixel right and down when pressed and one left when disabled, as Refresh's
//
// It reads the converter's output (dist/assets, `npm run convert`); run it again if those pictures change.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const assets = path.join(root, 'dist/assets');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/icons/buttjoin.png');

const STATE = 72;
const HEIGHT = 20;
/** The word's left and top shift per state (Refresh's: lit and normal as drawn, pressed +1 +1, disabled -1). */
const SHIFT: ReadonlyArray<[number, number]> = [[0, 0], [0, 0], [1, 1], [-1, 0]];
/** The word's baseline: Refresh's lower-case letters stand on row 13, so its bottom edge is 14. */
const BASELINE = 14;
/** The clean column of the face in each state, and the columns the word may cover (the caps are kept). */
const CLEAN_X = 10;
const WORD_FROM = 8;
const WORD_TO = 64;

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
    // the darkest quarter's mean: the outline's own colour, not the face's light shades beside it
    seen.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
    const dark = seen.slice(0, Math.max(1, Math.trunc(seen.length / 4)));
    const mean = [0, 1, 2].map((c) => Math.round(dark.reduce((sum, p) => sum + p[c]!, 0) / dark.length));
    return `rgb(${mean.join(', ')})`;
  });
}

async function main(): Promise<void> {
  const no = await picture('ui/buttno.png');
  const refresh = await picture('ui/buttgwrefresh.png');
  if (no.width !== STATE * 4 || no.height !== HEIGHT) throw new Error(`ButtNo is ${no.width} x ${no.height}`);
  // the blank face: No's word painted over with its own clean column
  const face = new PNG({ width: no.width, height: no.height });
  no.data.copy(face.data);
  for (let s = 0; s < 4; s++) {
    for (let y = 0; y < HEIGHT; y++) {
      const from = (y * no.width + s * STATE + CLEAN_X) * 4;
      for (let x = s * STATE + WORD_FROM; x < s * STATE + WORD_TO; x++) no.data.copy(face.data, (y * no.width + x) * 4, from, from + 4);
    }
  }
  const colours = outlines(refresh);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const dataUrl = await page.evaluate(async ({ facePng, colours, shift, state, height, BASELINE }) => {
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
      const word = 'Join';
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
    }, { facePng: PNG.sync.write(face).toString('base64'), colours, shift: SHIFT, state: STATE, height: HEIGHT, BASELINE });
    await writeFile(out, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
    console.log(`wrote ${out} (outlines ${colours.join(' / ')})`);
  } finally {
    await browser.close();
  }
}

await main();
