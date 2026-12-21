// `npx tsx apps/client/scripts/drawCapsuleIcons.ts`: draws the four Auto Play Time Capsules' item icons (owner 2026-12-21)
// into src/icons/items/: a tilted capsule (white half, a colour half per size: blue 1 h, green 2 h, violet 5 h, gold 10 h) and the
// hours on a dark tag. 32 x 32 like the other item icons; Chromium draws the SVG, so the edges are smooth.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/icons/items');

const CAPSULES = [
  { file: 'itm_autoplaycapsule1.png', label: '1h', fill: '#37a8ff', dark: '#14609e', glow: '#a9dcff' },
  { file: 'itm_autoplaycapsule2.png', label: '2h', fill: '#45c27a', dark: '#1c7a45', glow: '#b4f2cf' },
  { file: 'itm_autoplaycapsule5.png', label: '5h', fill: '#a35cff', dark: '#5a2aa0', glow: '#d4b3ff' },
  { file: 'itm_autoplaycapsule10.png', label: '10h', fill: '#ffb21e', dark: '#9a5a00', glow: '#ffe19a' },
];

const svg = (c: (typeof CAPSULES)[number]): string => `
<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <defs>
    <clipPath id="body"><rect x="2" y="8" width="26" height="14" rx="7"/></clipPath>
    <clipPath id="right"><rect x="15" y="0" width="20" height="32"/></clipPath>
  </defs>
  <g transform="rotate(-40 15 15)">
    <rect x="2" y="8" width="26" height="14" rx="7" fill="#f4f6fa"/>
    <g clip-path="url(#body)"><rect x="15" y="0" width="20" height="32" fill="${c.fill}"/>
      <rect x="2" y="8" width="26" height="4" fill="#ffffff" opacity=".45"/>
      <rect x="2" y="18.5" width="26" height="3.5" fill="${c.dark}" opacity=".35"/></g>
    <rect x="2" y="8" width="26" height="14" rx="7" fill="none" stroke="${c.dark}" stroke-width="1.4"/>
    <rect x="14.6" y="8.5" width="1" height="13" fill="${c.dark}" opacity=".55"/>
  </g>
  <rect x="${c.label.length > 2 ? 12 : 15}" y="19.5" width="${c.label.length > 2 ? 19 : 16}" height="11.5" rx="3" fill="#1b2a41" stroke="#ffffff" stroke-width="1"/>
  <text x="${c.label.length > 2 ? 21.5 : 23}" y="28.3" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="9.5" text-anchor="middle" fill="${c.glow}">${c.label}</text>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 32, height: 32 } });
for (const c of CAPSULES) {
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(c)}</body></html>`);
  await writeFile(path.join(out, c.file), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 32, height: 32 } }));
}
await browser.close();
