// `npx tsx apps/client/scripts/drawBossBadges.ts`: draws the two World Boss badges (owner 2026-12-21; second design: "more soft and good
// color gradient") into src/icons/. 100 x 40 drawn at three times that (render/NameTagLayer.ts `BANNER_SIZE`). A soft rounded plate with a
// smooth three-colour gradient, a glossy top, a thin light edge and no black outline; feather wings in the same colours fading
// outward; a small star gem on top; "WORLD BOSS" small over the big word in white with a soft shadow.
// Slayer: sunrise (rose, orange, gold). Hunter: dusk (teal, blue, violet).
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/icons');
const W = 100, H = 40, SCALE = 3;
interface Style { file: string; id: string; word: string; stops: [string, string, string]; deep: string; edge: string; glow: string; gem: [string, string]; spikes: number }
const STYLES: Style[] = [
  { file: 'worldbossslayer.png', id: 'a', word: 'SLAYER', stops: ['#ff5f8a', '#ff8f4a', '#ffd04d'], deep: '#7a1f3d', edge: '#c8486e', spikes: 3, glow: '#ffb36b', gem: ['#fff7d6', '#ffb02e'] },
  { file: 'worldbosshunter.png', id: 'b', word: 'HUNTER', stops: ['#27d3c0', '#3d8bff', '#9a6bff'], deep: '#1b2f7a', edge: '#4468d6', spikes: 1, glow: '#7fb8ff', gem: ['#eaf6ff', '#5aa8ff'] },
];

function badge(s: Style): string {
  const { id } = s;
  const K = Math.tan((14 * Math.PI) / 180); // the lean of every letter
  const BIG = "'Segoe UI Black', 'Arial Black', Impact, sans-serif", SMALL = "'Segoe UI', Verdana, Arial, sans-serif";
  const common = (size: number, sp: number, family: string, weight: number): string => `text-anchor="middle" font-family="${family}" font-weight="${weight}" font-size="${size}" letter-spacing="${sp}"`;
  const big = common(15, 0.4, BIG, 900), small = common(4.2, 1.7, SMALL, 800);
  // the big word: a deep extrusion (the same word stepped down and right), an outline, the gradient face, a glossy top half and a thin shine
  const steps = [...Array(7)].map((_, i) => `<text x="${50 + i * 0.22}" y="${29 + i * 0.22}" ${big} fill="${i < 4 ? s.deep : s.edge}">${s.word}</text>`).join('');
  const face = `<text x="50" y="29" ${big} fill="none" stroke="${s.deep}" stroke-width="1" stroke-linejoin="round">${s.word}</text>
<text x="50" y="29" ${big} fill="url(#face-${id})">${s.word}</text>
<g clip-path="url(#clip-${id})"><rect x="0" y="13" width="100" height="8.4" fill="#fff" opacity=".4"/><rect x="0" y="21.4" width="100" height="1" fill="#fff" opacity=".35"/></g>`;
  // shapes: a tapered blade under the word, and the flanks (Slayer: two slashes; Hunter: two chevrons)
  const flank = s.spikes === 3
    ? `<path d="M9 12 L16 12 L11 28 L6 28 Z" fill="url(#flank-${id})"/><path d="M17.5 12 L20.5 12 L16.5 28 L13.5 28 Z" fill="url(#flank-${id})" opacity=".7"/><path d="M91 12 L84 12 L89 28 L94 28 Z" fill="url(#flank-${id})"/><path d="M82.5 12 L79.5 12 L83.5 28 L86.5 28 Z" fill="url(#flank-${id})" opacity=".7"/>`
    : `<path d="M6 12 L13 20 L6 28 L9 28 L16 20 L9 12 Z" fill="url(#flank-${id})"/><path d="M14 14.5 L18.4 20 L14 25.5 L16 25.5 L20.4 20 L16 14.5 Z" fill="url(#flank-${id})" opacity=".7"/><path d="M94 12 L87 20 L94 28 L91 28 L84 20 L91 12 Z" fill="url(#flank-${id})"/><path d="M86 14.5 L81.6 20 L86 25.5 L84 25.5 L79.6 20 L84 14.5 Z" fill="url(#flank-${id})" opacity=".7"/>`;
  const blade = `<path d="M7 33.4 L93 31.6 L74 36.4 L26 37.2 Z" fill="url(#blade-${id})"/><path d="M26 34 L72 33.4" stroke="#fff" stroke-opacity=".7" stroke-width=".5" stroke-linecap="round"/>`;
  // soft feather wings behind the word (fanned leaves, strong at the body and fading outward), a crest over it, and sparkle flares
  const feather = (rot: number, len: number, wid: number): string => `<path d="M0 0 C${len * 0.3} -${wid} ${len * 0.8} -${wid * 0.9} ${len} 0 C${len * 0.8} ${wid * 0.8} ${len * 0.3} ${wid} 0 0 Z" transform="rotate(${rot})" fill="url(#wing-${id})"/>`;
  const wing = (left: boolean): string => `<g transform="${left ? 'translate(25 23) scale(-1 1)' : 'translate(75 23)'}">${feather(-70, 13, 2.8)}${feather(-52, 19, 3.2)}${feather(-34, 23, 3.4)}${feather(-16, 24, 3.3)}${feather(2, 21, 3)}${feather(20, 14, 2.4)}</g>`;
  const sparkle = (x: number, y: number, r: number, o = 1): string => `<path d="M${x} ${y - r} Q${x + r * 0.12} ${y - r * 0.12} ${x + r} ${y} Q${x + r * 0.12} ${y + r * 0.12} ${x} ${y + r} Q${x - r * 0.12} ${y + r * 0.12} ${x - r} ${y} Q${x - r * 0.12} ${y - r * 0.12} ${x} ${y - r} Z" fill="#fff" opacity="${o}"/><circle cx="${x}" cy="${y}" r="${r * 0.28}" fill="${s.gem[0]}" opacity="${o}"/>`;
  const flares = sparkle(8, 8, 3.6) + sparkle(93, 10, 3) + sparkle(21, 36, 2.2, 0.9) + sparkle(80, 35, 2.6, 0.9) + sparkle(66, 4, 1.8, 0.8) + sparkle(34, 3, 1.6, 0.8);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}"><defs>
<linearGradient id="face-${id}" gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="30"><stop offset="0" stop-color="${s.stops[2]}"/><stop offset=".5" stop-color="${s.stops[1]}"/><stop offset="1" stop-color="${s.stops[0]}"/></linearGradient>
<linearGradient id="blade-${id}" gradientUnits="userSpaceOnUse" x1="7" y1="0" x2="93" y2="0"><stop offset="0" stop-color="${s.stops[0]}" stop-opacity="0"/><stop offset=".25" stop-color="${s.stops[0]}"/><stop offset=".6" stop-color="${s.stops[1]}"/><stop offset="1" stop-color="${s.stops[2]}"/></linearGradient>
<linearGradient id="flank-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.stops[2]}"/><stop offset="1" stop-color="${s.stops[0]}"/></linearGradient>
<linearGradient id="small-${id}" gradientUnits="userSpaceOnUse" x1="25" y1="0" x2="75" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${s.gem[0]}"/></linearGradient>
<linearGradient id="wing-${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${s.stops[1]}" stop-opacity=".9"/><stop offset="1" stop-color="${s.stops[0]}" stop-opacity=".1"/></linearGradient>
<radialGradient id="gem-${id}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${s.gem[0]}"/><stop offset="1" stop-color="${s.gem[1]}"/></radialGradient>
<radialGradient id="halo-${id}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${s.glow}" stop-opacity=".45"/><stop offset="1" stop-color="${s.glow}" stop-opacity="0"/></radialGradient>
<clipPath id="clip-${id}"><text x="50" y="29" ${big}>${s.word}</text></clipPath>
<filter id="soft-${id}" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="1.3"/></filter></defs>
<ellipse cx="50" cy="22" rx="48" ry="15" fill="url(#halo-${id})"/>
${wing(true)}${wing(false)}
<g transform="translate(${(K * 22).toFixed(2)} 0) skewX(-14)">
  <g opacity=".55" filter="url(#soft-${id})" transform="translate(0 1.4)"><text x="50" y="29" ${big} fill="${s.deep}">${s.word}</text></g>
  ${flank}
  ${steps}${face}
  <text x="50" y="15.6" ${small} fill="none" stroke="${s.deep}" stroke-opacity=".8" stroke-width="1.3" stroke-linejoin="round">WORLD BOSS</text>
  <text x="50" y="15.6" ${small} fill="url(#small-${id})">WORLD BOSS</text>
  ${blade}
</g>
${flares}</svg>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W * SCALE, height: H * SCALE } });
for (const s of STYLES) {
  await page.setContent(`<html><body style="margin:0;background:transparent">${badge(s)}</body></html>`);
  await writeFile(path.join(out, s.file), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: W * SCALE, height: H * SCALE } }));
}
// a preview: both on a dark and on a light ground, 2x
await page.setViewportSize({ width: 640, height: 330 });
await page.setContent(`<html><body style="margin:0;display:grid;grid-template-columns:1fr 1fr;height:330px"><div style="background:linear-gradient(#2c4a2a,#14200f);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px">${STYLES.map((s) => badge(s)).join('')}</div><div style="background:linear-gradient(#cfe6ff,#f3e9d2);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px">${STYLES.map((s) => badge(s)).join('')}</div></body></html>`);
await page.screenshot({ path: path.resolve(out, '../../../../../docs/world-boss-badges-2026-12-21.png') });
await browser.close();
console.log('drew', STYLES.map((s) => s.file).join(', '));
