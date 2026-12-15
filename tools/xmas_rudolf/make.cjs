// Custom (owner 2026-12-16): the White Christmas Rudolf set, a clean white redo of the V15 Rudolf Set (M) and (F) with hints
// of green, red and yellow. Makes the four parts' models, textures (4x) and icons in the client folder from the originals.
// Not in git (game art, public repo), so run this wherever the client folder lacks them:
//
//   node tools/xmas_rudolf/make.cjs --client <Client> --assets <dist/assets with the original Rudolf parts>
//   npm run convert -- --client <Client> --only "*rudolf02*"
//
// The file names: the original's `Rudolf01` becomes `Rudolf02` (one length, as the model files store their names).
'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const P = require('../dodgers_set/paint.cjs');
const { dec, upscale, each, texels, hsv, lum, dxt1, copyModel } = P;

const { values } = parseArgs({ options: { client: { type: 'string' }, assets: { type: 'string' } } });
if (!values.client || !values.assets) throw new Error('usage: make.cjs --client <Client> --assets <dist/assets>');
const client = values.client;
const index = JSON.parse(fs.readFileSync(path.join(values.assets, 'index.json'), 'utf8')).files;
const textureDir = path.join(client, 'Model', 'TextureMid');
const files = fs.readdirSync(textureDir);
const tex = (name) => dec(fs.readFileSync(path.join(textureDir, files.find((f) => f.toLowerCase() === name.toLowerCase()))));
const glb = (g, k) => path.join(values.assets, index[`models/part_${g}clorudolf01${k.toLowerCase()}.glb`]);

const CREAM = [255, 252, 244], SNOW = [247, 250, 254], FROST = [196, 214, 238], WHITE = [253, 254, 255];
const GREEN = [22, 122, 66], RED = [214, 30, 46], GOLD = [255, 212, 70];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
// colour kept rich in the shade, light on the lit side, as the other tools' `shade`
const paint = (col, l, ref) => { const k = l / ref; return col.map((v) => Math.max(0, Math.min(255, k <= 1 ? v * (0.3 + 0.7 * k) : v + (255 - v) * (k - 1) * 0.5))); };

/** A box blur of a plane, to keep the soft folds and drop the fur's speckle. */
function blur(a, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let sum = 0, n = 0;
    for (let x = 0; x < Math.min(w, r + 1); x++) { sum += a[y * w + x]; n++; }
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / n;
      if (x + r + 1 < w) { sum += a[y * w + x + r + 1]; n++; }
      if (x - r >= 0) { sum -= a[y * w + x - r]; n--; }
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let y = 0; y < Math.min(h, r + 1); y++) { sum += tmp[y * w + x]; n++; }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n;
      if (y + r + 1 < h) { sum += tmp[(y + r + 1) * w + x]; n++; }
      if (y - r >= 0) { sum -= tmp[(y - r) * w + x]; n--; }
    }
  }
  return out;
}
const fill = (m, t) => { for (let it = 0; it < 12; it++) { const add = []; for (let k = 0; k < t.w * t.h; k++) { if (m.has[k]) continue; for (const d of [1, -1, t.w, -t.w]) if (m.has[k + d] === 1) { add.push([k, k + d]); break; } } for (const [k, q] of add) { m.pos.copyWithin(k * 6, q * 6, q * 6 + 6); m.has[k] = 1; } } return m; };

const isFur = (h, s, v) => h >= 6 && h <= 52 && s > 0.2 && v > 0.2;
const isRed = (h, s, v) => (h < 14 || h > 345) && s > 0.6 && v > 0.45;

// the collar round the neck and the women's belt, by place (not by colour, or the shaded fur of the shoulders would turn green)
const trimAt = (g, x, y) => (y > 1.12 && Math.abs(x) < 0.11) || (g === 'f' && y > 0.77 && y < 0.87 && Math.abs(x) < 0.185);
function make(g, part, scale) {
  const src = tex(`Part_${g}CloRudolf01${part}.dds`);
  const t = upscale(src, scale);
  const m = fill(texels(glb(g, part), t.w, t.h), t);
  const n = t.w * t.h;
  const L = new Float32Array(n), brown = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    L[k] = lum(t.px[k * 4], t.px[k * 4 + 1], t.px[k * 4 + 2]);
    const [h, s, v] = hsv(t.px[k * 4], t.px[k * 4 + 1], t.px[k * 4 + 2]);
    brown[k] = isFur(h, s, v) ? 1 : 0;
  }
  const Ls = blur(L, t.w, t.h, scale * 2), around = blur(brown, t.w, t.h, scale * 5);
  each(t, (r, gr, b, x, y, i) => {
    const k = i / 4;
    if (t.px[i + 3] < 128 || !m.has[k]) return;
    const [h, s, v] = hsv(r, gr, b);
    const l = L[k];
    // owner 2026-12-16 (second ask): the original fur, folds and details, only lighter and with more colours. The dark eyes and soles stay.
    if (v < 0.28 && (s < 0.4 || v < 0.12)) return;
    // the bell and buckles stay gold
    if (v > 0.85 && s > 0.8 && h >= 30 && h <= 62) return;
    if (part === 'Shoes' && (h < 20 || h > 320) && s > 0.12 && v > 0.3) return paint(GREEN, l, v > 0.8 ? 120 : 150);
    if (isRed(h, s, v)) {
      // the antlers behind the nose: holly green; the nose and the gloves stay red; the boots go green
      if (part === 'Hat' && m.pos[k * 6 + 2] < 0.1) return paint(GREEN, l, 150);
      if (part === 'Shoes') return paint(GREEN, l, 150);
      return paint(RED, l, 150);
    }
    if (part === 'Hat' && (h < 8 || h > 320) && s > 0.12 && s < 0.5 && v > 0.7) return; // the pink inside the ears
    if (s < 0.25 && v <= 0.6) return paint(FROST, Ls[k] * 0.4 + l * 0.6, 120);
    if (s < 0.2 && v > 0.6) {
      // a spot of white on the brown fur (the sparkles on the back) turns gold
      if (around[k] > 0.5 && v > 0.85) return GOLD;
      return mix(SNOW, WHITE, clamp01((l - 150) / 100));
    }
    if (isFur(h, s, v)) {
      // the dark band of the collar and the women's belt is red
      if (v < 0.6 && s > 0.4 && part === 'Suit' && trimAt(g, m.pos[k * 6], m.pos[k * 6 + 1])) return paint(RED, l, 95);
      // the fur keeps its own folds and strands, in cream-white with a cool blue in the shade
      return paint(mix(CREAM, FROST, clamp01((150 - l) / 90) * 0.5), l * 0.8 + Ls[k] * 0.2, 118);
    }
  });
  return t;
}

// the icons: 32x32, A1R5G5B5 behind a 128-byte header
function icon(name, next) {
  const bytes = fs.readFileSync(path.join(client, 'Item', `${name}.dds`));
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const at = 128 + (y * 32 + x) * 2;
      const v = bytes.readUInt16LE(at);
      const c = [((v >> 10) & 31) * 8, ((v >> 5) & 31) * 8, (v & 31) * 8];
      const [h, s, val] = hsv(...c);
      if (!(v & 0x8000) || (h > 280 && h < 320 && s > 0.8 && val > 0.8)) continue;
      const l = lum(...c);
      let to = null;
      if (val > 0.85 && s > 0.8 && h >= 30 && h <= 62) to = null;
      else if (isRed(h, s, val)) to = (/Hat/.test(name) && y < 14 && Math.abs(x - 16) > 3) || /Shoes/.test(name) ? paint(GREEN, l, 150) : paint(RED, l, 150);
      else if (s < 0.2 && val > 0.6) to = SNOW;
      else if (isFur(h, s, val)) to = val < 0.46 && s > 0.4 && /Suit/.test(name) ? paint(RED, l, 95) : paint(mix(CREAM, FROST, clamp01((150 - l) / 90) * 0.5), l, 135);
      if (to) bytes.writeUInt16LE(0x8000 | ((to[0] >> 3) << 10) | ((to[1] >> 3) << 5) | (to[2] >> 3), at);
    }
  }
  fs.writeFileSync(path.join(client, 'Item', `${next}.dds`), bytes);
}

// 128 -> 512, 256 -> 1024 and 512 -> 2048: all a power of two, so the mips are whole
for (const g of ['m', 'f']) {
  for (const part of ['Hat', 'Suit', 'Gloves', 'Shoes']) {
    copyModel(client, `Part_${g}CloRudolf01${part}.o3d`, 'Rudolf01', 'Rudolf02');
    fs.writeFileSync(path.join(textureDir, `Part_${g}CloRudolf02${part}.dds`), dxt1(make(g, part, 4)));
    icon(`Itm_${g}CloRudolf01${part}`, `Itm_${g}CloRudolf02${part}`);
  }
}
console.log('xmas_rudolf: 8 models, 8 textures and 8 icons written');
console.log('--only "*rudolf02*"');
