// `npx tsx apps/client/scripts/drawAppIcons.ts`: draws the home-screen app's icons (custom, owner 2026-11-27: the game
// added to an iPhone's or an Android phone's Home Screen opens without the browser's bars, play/app/manifest.webmanifest).
// The look is the vote-site banners' logo (marketing/topsites-2026-11-25): "OLDSKOOL" in gold Cinzel over "FlyFF" in
// Lilita One, "Fly" white and "FF" sky blue with a dark blue rim, on the banners' night blue in a thin gold frame.
//
//   icon-180.png            iPhone / iPad (apple-touch-icon); iOS rounds the corners itself
//   icon-192.png, -512.png  Android's "any" icons
//   icon-maskable-512.png   Android's adaptive icon: the logo inside the middle 70%, which every mask keeps
//
// Chromium draws them, with the fonts from Google Fonts (the banners' own; network needed). The PNGs go to
// apps/client/play/app/, which the dev server serves and the build copies (homeScreenApp.ts); run this again after a change.

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../play/app');

/** The banners' colours (banner.html :root). */
const STYLE = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: transparent; }
  .icon { position: relative; width: 512px; height: 512px; overflow: hidden;
    background: radial-gradient(circle at 50% 38%, #1d2c52 0%, #101a33 45%, #080a12 100%); }
  .frame { position: absolute; border: 4px solid rgba(232, 196, 110, 0.75); border-radius: 64px; }
  .logo { position: absolute; left: 0; right: 0; top: 50%; display: flex; flex-direction: column; align-items: center;
    transform: translateY(-50%) scale(var(--scale)); }
  .old { font: 900 50px/1 'Cinzel', serif; letter-spacing: 14px; margin-left: 14px;
    background: linear-gradient(180deg, #fff3cf 0%, #f0c867 55%, #b9822a 100%); -webkit-background-clip: text;
    background-clip: text; color: transparent; filter: drop-shadow(0 3px 0 rgba(60, 30, 0, 0.9)); }
  .fly { font: 170px/0.95 'Lilita One', sans-serif; color: #fff; margin-top: 6px; -webkit-text-stroke: 5px #0c3d86;
    paint-order: stroke fill; text-shadow: 0 8px 0 #0c3d86, 0 14px 0 #072656, 0 18px 30px rgba(0, 0, 0, 0.6); }
  .fly span { color: #8fd3ff; }`;

/** An icon of 512 px: the logo at `scale`, and the gold frame `inset` px in (none for the maskable one). */
const page = (scale: number, inset: number | null): string => `<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@900&family=Lilita+One&display=block" rel="stylesheet">
<style>${STYLE}</style></head><body><div class="icon" style="--scale:${scale}">
${inset === null ? '' : `<div class="frame" style="inset:${inset}px"></div>`}
<div class="logo"><div class="old">OLDSKOOL</div><div class="fly">Fly<span>FF</span></div></div></div></body></html>`;

const browser = await chromium.launch();
try {
  for (const [name, size, scale, inset] of [
    ['icon-512.png', 512, 1, 22], ['icon-192.png', 192, 1, 22], ['icon-180.png', 180, 1, 22],
    ['icon-maskable-512.png', 512, 0.72, null],
  ] as const) {
    const tab = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: size / 512 });
    await tab.setContent(page(scale, inset), { waitUntil: 'networkidle' });
    await tab.evaluate(() => document.fonts.ready);
    const fonts = await tab.evaluate(() => ['900 50px Cinzel', '170px "Lilita One"'].map((f) => document.fonts.check(f)));
    if (fonts.includes(false)) throw new Error(`a font did not load (${fonts}): the icons need Google Fonts`);
    await writeFile(path.join(out, name), await tab.screenshot({ clip: { x: 0, y: 0, width: 512, height: 512 } }));
    console.log(path.join(out, name));
    await tab.close();
  }
} finally {
  await browser.close();
}
