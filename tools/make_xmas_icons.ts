/**
 * The bag icons of the three Christmas event items (Ornaments, Holly, Mistletoe): 32x32 A1R5G5B5 DDS as the client's
 * own material icons are, drawn here in green and red.
 *
 *   npx tsx tools/make_xmas_icons.ts --client <Client> [--sheet <preview.ppm>]
 *
 * They are written twice: <Client>/Item/*.dds, for a convert, and apps/client/src/icons/items/*.png, which the web client
 * shows without one (world/xmas/xmasData.ts).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';

type Rgb = [number, number, number];
/** The colour a shape gives the point (x, y) of the 32x32 square, or null outside it. */
type Shape = (x: number, y: number) => Rgb | null;

const OUTLINE: Rgb = [35, 25, 25];

const ellipse = (cx: number, cy: number, rx: number, ry: number, angle = 0) => (x: number, y: number): number => {
  const c = Math.cos(angle), s = Math.sin(angle);
  const u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c;
  return Math.hypot(u / rx, v / ry); // below 1 inside
};

/** A shaded ball lit from the upper left. */
function ball(cx: number, cy: number, r: number, colour: Rgb): Shape {
  const at = ellipse(cx, cy, r, r);
  return (x, y) => {
    if (at(x, y) > 1) return null;
    const light = Math.max(0, 1 - Math.hypot(x - (cx - r * 0.38), y - (cy - r * 0.38)) / (r * 1.7));
    const shine = Math.hypot(x - (cx - r * 0.42), y - (cy - r * 0.42)) < r * 0.2 ? 90 : 0;
    return colour.map((v) => Math.min(255, v * (0.55 + 0.75 * light) + shine)) as Rgb;
  };
}

/** A leaf from `from` to `to`, `width` wide in the middle; `spikes` gives holly its points. */
function leaf(from: [number, number], to: [number, number], width: number, colour: Rgb, spikes = 0): Shape {
  const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy);
  return (x, y) => {
    const t = ((x - from[0]) * dx + (y - from[1]) * dy) / (length * length);
    if (t < 0 || t > 1) return null;
    const off = ((x - from[0]) * -dy + (y - from[1]) * dx) / length;
    const tooth = spikes === 0 ? 1 : 0.62 + 0.55 * Math.abs(((t * spikes) % 1) - 0.5) * 2;
    const half = (width / 2) * Math.sin(Math.PI * t) ** 0.7 * tooth;
    if (Math.abs(off) > half) return null;
    const vein = Math.abs(off) < 0.55 && t < 0.85 ? 1.45 : off < 0 ? 1.12 : 0.82;
    return colour.map((v) => Math.min(255, v * vein)) as Rgb;
  };
}

/** A tied bow: two loops, two tails and the knot. */
function bow(cx: number, cy: number, size: number, colour: Rgb): Shape[] {
  return [
    leaf([cx, cy], [cx - size * 0.35, cy + size], size * 0.42, colour),
    leaf([cx, cy], [cx + size * 0.35, cy + size], size * 0.42, colour),
    leaf([cx, cy], [cx - size, cy - size * 0.35], size * 0.75, colour),
    leaf([cx, cy], [cx + size, cy - size * 0.35], size * 0.75, colour),
    ball(cx, cy, size * 0.24, colour),
  ];
}

const RED: Rgb = [200, 30, 35];
const GREEN: Rgb = [35, 135, 55];
const PALE: Rgb = [90, 165, 80];
const GOLD: Rgb = [225, 180, 60];
const WHITE: Rgb = [230, 238, 220];

/** Painted in order, later over earlier. */
export const XMAS_ICONS: Record<string, Shape[]> = {
  itm_XmasOrnament: [
    ball(16, 8.5, 3.2, GOLD),
    ball(15, 19, 10.5, RED),
    (x, y) => (ellipse(15, 19, 10.5, 10.5)(x, y) <= 1 && Math.abs(y - 20 - 2 * Math.sin(x / 3)) < 1.6 ? GOLD : null),
    ...bow(16, 7.5, 7, GREEN),
  ],
  itm_XmasHolly: [
    leaf([15, 17], [2, 6], 13, GREEN, 4),
    leaf([17, 17], [30, 8], 13, GREEN, 4),
    leaf([16, 17], [17, 30], 11, PALE, 3),
    ball(13, 16.5, 4, RED),
    ball(19.5, 16, 4, RED),
    ball(16.5, 21.5, 4, RED),
  ],
  itm_XmasMistletoe: [
    leaf([16, 10], [5, 17], 7, GREEN),
    leaf([16, 10], [27, 17], 7, GREEN),
    leaf([16, 12], [7, 27], 7, PALE),
    leaf([16, 12], [25, 27], 7, PALE),
    leaf([16, 12], [16, 29], 6, GREEN),
    ball(13.5, 18, 2.6, WHITE),
    ball(18.5, 19, 2.6, WHITE),
    ball(16, 22.5, 2.4, WHITE),
    ...bow(16, 8, 7.5, RED),
  ],
};

/** 32x32 pixels of one icon, null where nothing is drawn; a dark rim goes round the shapes. */
export function drawIcon(shapes: Shape[]): (Rgb | null)[] {
  const N = 4;
  const pixels: (Rgb | null)[] = [];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const sum = [0, 0, 0];
      let hit = 0;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          let colour: Rgb | null = null;
          for (const shape of shapes) colour = shape(x + (i + 0.5) / N, y + (j + 0.5) / N) ?? colour;
          if (colour === null) continue;
          hit++;
          colour.forEach((v, k) => { sum[k]! += v; });
        }
      }
      pixels.push(hit >= (N * N) / 2 ? (sum.map((v) => v / hit) as Rgb) : null);
    }
  }
  return pixels.map((p, at) => {
    if (p !== null) return p;
    const x = at % 32, y = Math.floor(at / 32);
    const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const u = x + dx!, v = y + dy!;
      return u >= 0 && u < 32 && v >= 0 && v < 32 && pixels[v * 32 + u] !== null;
    });
    return touches ? OUTLINE : null;
  });
}

export function iconDds(pixels: (Rgb | null)[]): Uint8Array {
  const out = new Uint8Array(128 + 32 * 32 * 2);
  const view = new DataView(out.buffer);
  const u32 = (at: number, value: number) => view.setUint32(at, value, true);
  u32(0, 0x20534444); u32(4, 124); u32(8, 0x81007); u32(12, 32); u32(16, 32); u32(20, out.length - 128);
  u32(76, 32); u32(80, 0x41); u32(88, 16); u32(92, 0x7c00); u32(96, 0x3e0); u32(100, 0x1f); u32(104, 0x8000);
  u32(108, 0x1000);
  pixels.forEach((p, i) => {
    const five = (v: number) => Math.round(Math.min(255, v) / 255 * 31);
    view.setUint16(128 + i * 2, p === null ? 0 : 0x8000 | (five(p[0]) << 10) | (five(p[1]) << 5) | five(p[2]), true);
  });
  return out;
}

const { values } = parseArgs({ options: { client: { type: 'string' }, sheet: { type: 'string' } } });
if (!values.client) throw new Error('usage: --client <Client>');
const drawn = Object.entries(XMAS_ICONS).map(([name, shapes]) => [name, drawIcon(shapes)] as const);
for (const [name, pixels] of drawn) {
  writeFileSync(join(values.client, 'Item', `${name}.dds`), iconDds(pixels));
  const png = new PNG({ width: 32, height: 32 });
  pixels.forEach((p, i) => png.data.set(p === null ? [0, 0, 0, 0] : [...p.map((v) => Math.min(255, Math.round(v))), 255], i * 4));
  writeFileSync(join(import.meta.dirname, '../apps/client/src/icons/items', `${name.toLowerCase()}.png`), PNG.sync.write(png));
  console.log(`Item/${name}.dds`);
}
if (values.sheet) { // the three side by side, 8x, to look at
  const W = 32 * 3 * 8, H = 32 * 8;
  const body = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = drawn[Math.floor(x / 256)]![1][Math.floor(y / 8) * 32 + Math.floor((x % 256) / 8)] ?? [214, 200, 180];
      body.set(p.map(Math.round), (y * W + x) * 3);
    }
  }
  writeFileSync(values.sheet, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), body]));
}
