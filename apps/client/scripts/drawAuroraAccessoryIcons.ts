// `npx tsx apps/client/scripts/drawAuroraAccessoryIcons.ts <folder>`: draws the 12 Aurora accessories' item icons (owner 2026-12-23) into
// <folder>, as itm_aur<set><ring|earring|necklace>.png, and the three broken pieces', itm_aur<kind>piece.png. 32 x 32 like the other item icons: Chromium draws the SVG 8 times as big, and
// the picture is brought down with a dark edge and a little sharpening, so the facets still read in a bag slot.
// Each set has its own gem and shape on the same aurora metal: Valor a crimson blade, Aegis a golden shield, Arcane a violet orb with
// a halo, Gale a green drop with wings.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

type Point = readonly [number, number];
type Rgb = readonly [number, number, number];
interface Look { set: string; dark: string; mid: string; light: string; gem: readonly Point[] }

const SIZE = 32, BIG = 8, VIEW = 128;
const ring = (n: number, r: number, turn = 0): Point[] =>
  Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return [Math.sin(a) * r, -Math.cos(a) * r]; });
const LOOKS: readonly Look[] = [
  { set: 'valor', dark: '#7a0618', mid: '#ff2f3f', light: '#ffc0a0', gem: [[0, -25], [10, -10], [12, 5], [0, 21], [-12, 5], [-10, -10]] },
  { set: 'aegis', dark: '#8a4300', mid: '#ffb01c', light: '#fff3b0', gem: [[-16, -14], [0, -19], [16, -14], [15, 4], [0, 20], [-15, 4]] },
  { set: 'arcane', dark: '#3c0a8c', mid: '#a848ff', light: '#f1d0ff', gem: ring(8, 17, Math.PI / 8) },
  { set: 'gale', dark: '#00603c', mid: '#1fe07a', light: '#d6ffc4', gem: [[0, -23], [8, -9], [13, 4], [9, 14], [0, 18], [-9, 14], [-13, 4], [-8, -9]] },
];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i]! - v) * t)).join(',')})`;
};
const pts = (list: readonly Point[], x = 0, y = 0, s = 1): string => list.map(([a, b]) => `${(x + a * s).toFixed(2)},${(y + b * s).toFixed(2)}`).join(' ');

/** A cut gem: one facet a side, lit from the upper left, around a bright table with a glint. */
function gem(look: Look, x: number, y: number, s: number): string {
  const outer = look.gem, n = outer.length;
  const table = outer.map(([a, b]): Point => [a * 0.5, b * 0.5 - 1]);
  const facets = outer.map((p, i) => {
    const q = outer[(i + 1) % n]!, a = (p[0] + q[0]) / 2, b = (p[1] + q[1]) / 2;
    const lit = (-a * 0.55 - b * 0.83) / Math.hypot(a, b); // 1 towards the light, -1 away
    const color = lit > 0 ? mix(look.mid, look.light, lit ** 0.7) : mix(look.mid, look.dark, (-lit) ** 0.8);
    return `<polygon points="${pts([p, q, table[(i + 1) % n]!, table[i]!], x, y, s)}" fill="${color}" stroke="${color}" stroke-width=".6"/>`;
  }).join('');
  return `<polygon points="${pts(outer, x, y, s * 1.16)}" fill="#120a2c"/>${facets}
    <polygon points="${pts(table, x, y, s)}" fill="${mix(look.mid, look.light, 0.12)}"/>
    <polygon points="${pts([table[0]!, table[n - 1]!, table[n - 2]!], x, y, s)}" fill="#fff" opacity=".95"/>`;
}
const smallGem = (look: Look, x: number, y: number, r: number): string => `<circle cx="${x}" cy="${y}" r="${r + 1.8}" fill="#120a2c"/>
  <circle cx="${x}" cy="${y}" r="${r}" fill="${look.mid}"/><path d="M${x - r} ${y} A${r} ${r} 0 0 0 ${x + r} ${y} Z" fill="${look.dark}" opacity=".7"/>
  <circle cx="${x - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.42}" fill="#fff"/>`;
/** Aurora metal: a dark edge, the color, a light along the upper side. */
const metal = (d: string, w: number, extra = ''): string => `<g fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}>
  <path d="${d}" stroke="#141040" stroke-width="${w + 4.4}"/><path d="${d}" stroke="url(#aurora)" stroke-width="${w}"/>
  <path d="${d}" stroke="#f2fffd" stroke-width="${w * 0.28}" transform="translate(-${w * 0.14} -${w * 0.2})" opacity=".85"/></g>`;
const plate = (d: string): string => `<path d="${d}" fill="url(#aurora)" stroke="#141040" stroke-width="3" stroke-linejoin="round"/>
  <path d="${d}" fill="url(#gloss)"/>`;
const mirrored = (x: number, d: string): string => `<g transform="translate(${2 * x} 0) scale(-1 1)">${d}</g>${d}`;

/** The set's metalwork around a gem at x, y. */
function setting(look: Look, x: number, y: number, s: number): string {
  const at = (a: number, b: number): string => `${(x + a * s).toFixed(2)} ${(y + b * s).toFixed(2)}`;
  if (look.set === 'valor') { // two blades sweeping up on each side
    return mirrored(x, plate(`M${at(-8, 14)} C${at(-24, 10)} ${at(-31, -4)} ${at(-29, -23)} C${at(-22, -12)} ${at(-17, -6)} ${at(-9, -3)} Z`)
      + plate(`M${at(-8, 19)} C${at(-24, 21)} ${at(-36, 13)} ${at(-40, -3)} C${at(-30, 5)} ${at(-20, 7)} ${at(-10, 8)} Z`));
  }
  if (look.set === 'aegis') { // a broad bright frame with shoulders
    return mirrored(x, plate(`M${at(-20, -17)} L${at(-39, -24)} L${at(-37, 6)} L${at(-18, 15)} Z`))
      + plate(`M${at(-26, -21)} L${at(0, -30)} L${at(26, -21)} L${at(24, 8)} L${at(0, 31)} L${at(-24, 8)} Z`);
  }
  if (look.set === 'arcane') { // a halo with four points
    return [45, 135, 225, 315, 0, 90, 180, 270].map((turn) => { // short points between four long ones
      const long = turn % 90 === 0 ? 41 : 31;
      return `<g transform="rotate(${turn} ${x} ${y})"><path d="M${at(-9, -17)} L${at(0, -long)} L${at(9, -17)} Z" fill="${turn > 90 && turn < 300 ? '#7d6bff' : '#5fe9ff'}" stroke="#141040" stroke-width="3" stroke-linejoin="round"/></g>`;
    }).join('')
      + metal(`M${at(0, -20)} A${20 * s} ${20 * s} 0 1 1 ${at(-0.1, -20)}`, 5 * s);
  }
  return mirrored(x, [[-41, -17, 6], [-39, -4, 12], [-31, 8, 18]].map(([a, b, c]) => // three feathers a side
    plate(`M${at(-6, c! - 6)} C${at(a! * 0.5, b! - 9)} ${at(a! * 0.8, b! - 5)} ${at(a!, b!)} C${at(a! * 0.75, b! + 9)} ${at(a! * 0.45, c! + 5)} ${at(-6, c! + 3)} Z`)).join(''));
}

const GEM_SIZE: Readonly<Record<string, number>> = { valor: 1.05, aegis: 0.98, arcane: 0.98, gale: 1.05 };
const stone = (look: Look, x: number, y: number, s: number): string => setting(look, x, y, s) + gem(look, x, y, s * GEM_SIZE[look.set]!);

function drawRing(look: Look): string {
  const band = 'M64 50 C94 50 106 67 106 84 C106 105 88 117 64 117 C40 117 22 105 22 84 C22 67 34 50 64 50 Z';
  const wall = 'M30 82 C31 66 44 57 64 57 C84 57 97 66 98 82'; // the far side's inner wall, in shadow
  return `<path d="${wall}" fill="none" stroke="#141040" stroke-width="13" stroke-linecap="round"/>
    <path d="${wall}" fill="none" stroke="#2f4fa8" stroke-width="7" stroke-linecap="round"/>`
    + metal(band, 13)
    + '<path d="M36 104 C46 111 56 113 70 112" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'
    + '<path d="M98 101 C101 96 103 91 103 86" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/>'
    + smallGem(look, 26, 68, 6) + smallGem(look, 102, 68, 6)
    + stone(look, 64, 37, 1);
}
function oneEarring(look: Look): string {
  return metal('M42 34 C31 34 28 26 31 18 C35 10 48 9 53 17 C56 22 54 27 50 30', 7)
    + metal('M43 38 L43 60', 7) + smallGem(look, 43, 45, 6.5)
    + metal('M43 98 L43 112', 6) + smallGem(look, 43, 113, 5.5)
    + stone(look, 43, 81, 0.94);
}
const drawEarring = (look: Look): string => `<g transform="translate(51 -7) scale(.86)"><g filter="url(#back)">${oneEarring(look)}</g></g>
  <g transform="translate(-2 4)">${oneEarring(look)}</g>`;
function drawNecklace(look: Look): string {
  const chain = 'M52 80 C28 71 11 55 12 36 C13 18 36 11 64 11 C92 11 115 18 116 36 C117 55 100 71 76 80';
  return metal(chain, 9)
    + `<path d="${chain}" fill="none" stroke="#141040" stroke-width="9" stroke-dasharray="2.4 9.6" opacity=".6"/>`
    + [[17, 52], [111, 52], [34, 70], [94, 70]].map(([x, y]) => smallGem(look, x!, y!, 6.5)).join('')
    + stone(look, 64, 88, 1.08);
}
/** The Aurora pieces (owner 2026-12-23: "look like a broken accessory piece", then "broken ring, necklace and
 * earrings"): each kind snapped, its gem cracked through. The gem's rose is no set's own color: a piece can become any of the 4. */
const PIECE: Look = { set: 'piece', dark: '#7d0a6a', mid: '#ff4fbd', light: '#ffe0f4', gem: [[-9, -21], [9, -21], [21, -8], [19, 7], [0, 23], [-19, 7], [-21, -8]] };
/** A piece of band around x, y: from one angle to another (degrees, 0 at the top, clockwise), both ends torn. */
function band(x: number, y: number, r: number, w: number, from: number, to: number, bite = 7): string {
  const at = (turn: number, far: number): Point => { const a = (turn / 180) * Math.PI; return [x + Math.sin(a) * far, y - Math.cos(a) * far]; };
  const steps = 24, outer = r + w / 2, inner = r - w / 2, line: Point[] = [];
  for (let i = 0; i <= steps; i++) line.push(at(from + ((to - from) * i) / steps, outer));
  line.push(at(to - bite, r + w * 0.2), at(to + bite * 0.8, r - w * 0.1));
  for (let i = steps; i >= 0; i--) line.push(at(from + ((to - from) * i) / steps, inner));
  line.push(at(from + bite, r - w * 0.2), at(from - bite * 0.8, r + w * 0.1));
  const shine = Array.from({ length: steps - 5 }, (_, i) => at(from + ((to - from) * (i + 3)) / steps, r + w * 0.17));
  return `<polygon points="${pts(line)}" fill="url(#aurora)" stroke="#120a2c" stroke-width="6.5" stroke-linejoin="round"/>
    <polygon points="${pts(line)}" fill="url(#aurora)"/><polyline points="${pts(shine)}" fill="none" stroke="#f2fffd" stroke-width="${w * 0.26}" stroke-linecap="round" opacity=".85"/>`;
}
const CRACK = 'M4 -40 L4 -14 L-6 -5 L7 3 L-3 11 L3 40';
/** One side of the crack, moved away from the other, with a dark edge of its own. */
const side = (name: 'left' | 'right', body: string, place: string): string =>
  `<g transform="${place}" filter="url(#edge)"><g clip-path="url(#${name})">${body}</g></g>`;
const claws = (x: number, y: number): string => mirrored(x, plate(`M${x + 9} ${y + 25} C${x + 24} ${y + 24} ${x + 33} ${y + 10} ${x + 30} ${y - 8} L${x + 18} ${y + 2} Z`));
function drawRingPiece(): string {
  const top = claws(0, 0) + gem(PIECE, 0, 0, 1.12);
  return band(56, 76, 36, 15, -208, 66) + band(73, 84, 36, 15, 85, 134) // the bit broken out lies a little outside its gap
    + side('left', top, 'translate(54 32)') + side('right', top, 'translate(60 34) rotate(5)');
}
function drawNecklacePiece(): string { // the chain snapped at the right, a loose bit of it beside the gap
  const top = claws(0, 0) + gem(PIECE, 0, 0, 1.12);
  const chain = (d: string): string => metal(d, 9) + `<path d="${d}" fill="none" stroke="#141040" stroke-width="9" stroke-dasharray="2.4 9.6" opacity=".6"/>`;
  return chain('M46 80 C26 71 11 55 12 37 C13 19 34 11 60 11') + chain('M78 80 C88 76 94 71 99 65') + chain('M88 17 C104 21 115 31 117 46')
    + side('left', top, 'translate(58 92)') + side('right', top, 'translate(64 94) rotate(5)');
}
const DROP: Look = { ...PIECE, gem: [[0, -27], [11, -10], [18, 6], [12, 20], [0, 26], [-12, 20], [-18, 6], [-11, -10]] };
function drawEarringPiece(): string { // the ear hook snapped, the bit of it that goes behind the ear loose beside it
  const top = gem(DROP, 0, 0, 1.36);
  return metal('M48 54 L48 34 C48 8 88 6 93 30', 10) + metal('M103 48 C104 60 101 69 95 76', 10)
    + side('left', top, 'translate(46 84)') + side('right', top, 'translate(53 86) rotate(5)')
    + plate('M31 62 L41 49 L56 49 L67 63 L57 68 L49 61 L40 68 Z');
}
/** The glint on each picture's gem, in its 32 x 32 pixels: a white dot with a softer cross around it. */
const GLINT = { ring: [15, 7], earring: [9, 19], necklace: [15, 20], ringPiece: [10, 6], earringPiece: [9, 18], necklacePiece: [11, 21] } as const;

const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE * BIG}" height="${SIZE * BIG}" viewBox="0 0 ${VIEW} ${VIEW}">
  <defs><linearGradient id="aurora" gradientUnits="userSpaceOnUse" x1="12" y1="20" x2="116" y2="104">
    <stop offset="0" stop-color="#7dffe0"/><stop offset=".3" stop-color="#25d3e6"/><stop offset=".55" stop-color="#4b83ff"/>
    <stop offset=".78" stop-color="#9a5cff"/><stop offset="1" stop-color="#ff6fdc"/></linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/>
      <stop offset=".45" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#10104a" stop-opacity=".35"/></linearGradient>
    <clipPath id="left"><path d="${CRACK} L-60 40 L-60 -40 Z"/></clipPath><clipPath id="right"><path d="${CRACK} L60 40 L60 -40 Z"/></clipPath>
    <filter id="edge" x="-30%" y="-30%" width="160%" height="160%"><feMorphology in="SourceAlpha" operator="dilate" radius="2.2" result="wide"/>
      <feFlood flood-color="#120a2c"/><feComposite in2="wide" operator="in" result="line"/><feMerge><feMergeNode in="line"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="back"><feColorMatrix values=".62 0 0 0 0  0 .62 0 0 0  0 0 .72 0 0  0 0 0 1 0"/></filter></defs>${body}</svg>`;

/** The big picture brought down to 32 x 32: averaged, sharpened, its edge pixels either in or out, with a dark line around it. */
function small(big: PNG, [sx, sy]: readonly [number, number]): PNG {
  const n = SIZE, at = (x: number, y: number): number => y * n + x;
  const color = new Float64Array(n * n * 3), alpha = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 0; const sum = [0, 0, 0];
    for (let v = 0; v < BIG; v++) for (let u = 0; u < BIG; u++) {
      const i = ((y * BIG + v) * big.width + x * BIG + u) * 4, w = big.data[i + 3]! / 255;
      a += w; for (let c = 0; c < 3; c++) sum[c]! += big.data[i + c]! * w;
    }
    alpha[at(x, y)] = a / (BIG * BIG);
    for (let c = 0; c < 3; c++) color[at(x, y) * 3 + c] = a > 0 ? sum[c]! / a : 0;
  }
  const out = new PNG({ width: n, height: n });
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < n && y < n && alpha[at(x, y)]! >= 0.42;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = at(x, y) * 4;
    if (!inside(x, y)) continue;
    for (let c = 0; c < 3; c++) {
      let near = 0, count = 0;
      for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (inside(x + u!, y + v!)) { near += color[at(x + u!, y + v!) * 3 + c]!; count++; }
      const here = color[at(x, y) * 3 + c]!;
      out.data[o + c] = Math.max(0, Math.min(255, Math.round(here + (count > 0 ? (here - near / count) * 0.45 : 0))));
    }
    out.data[o + 3] = 255;
  }
  for (const [u, v, t] of [[0, 0, 1], [-1, 0, 0.45], [1, 0, 0.45], [0, -1, 0.6], [0, 1, 0.45]] as const) {
    const o = at(sx + u, sy + v) * 4;
    if (out.data[o + 3] !== 255) continue;
    for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(out.data[o + c]! + (255 - out.data[o + c]!) * t);
  }
  return out;
}

const folder = process.argv[2];
if (folder === undefined) throw new Error('usage: drawAuroraAccessoryIcons.ts <folder>');
await mkdir(folder, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: SIZE * BIG, height: SIZE * BIG } });
for (const look of LOOKS) {
  for (const [kind, draw] of [['ring', drawRing], ['earring', drawEarring], ['necklace', drawNecklace]] as const) {
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg(draw(look))}</body></html>`);
    const big = PNG.sync.read(await page.screenshot({ omitBackground: true }));
    await writeFile(path.join(folder, `itm_aur${look.set}${kind}.png`), PNG.sync.write(small(big, GLINT[kind])));
  }
}
for (const [kind, draw] of [['ring', drawRingPiece], ['earring', drawEarringPiece], ['necklace', drawNecklacePiece]] as const) {
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(draw())}</body></html>`);
  await writeFile(path.join(folder, `itm_aur${kind}piece.png`),
    PNG.sync.write(small(PNG.sync.read(await page.screenshot({ omitBackground: true })), GLINT[`${kind}Piece`])));
}
await browser.close();
