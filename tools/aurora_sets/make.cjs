// Custom (owner 2026-12-15): the old level 107 job sets redone as level 129 "Aurora" sets. This makes the part models,
// textures and icons of one set (or all) in the client folder from the originals there: every part keeps its shape and
// gets an aurora painted over it, flowing across the whole body (the colours follow the model's own space, so the
// bands run on over the seams), glowing edge trim, ribbon lines and star specks. The files are not in git (they are made
// of game art and the repo is public), so run this wherever the client folder lacks them:
//
//   node tools/aurora_sets/make.cjs --client <Client> --assets <dist/assets with the original parts> [--job Knight]
//   npm run convert -- --client <Client> --only "*kinar*"
//
// (2026-12-16: the holes of the originals' textures are kept; see docs/2026-12-16-aurora-armor-alpha.md. Files made before
// that need making and converting again.)
// The file names: the original's `Kin05` becomes `KinAr` (one length, as the model files store their names).
'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const P = require('../dodgers_set/paint.cjs');
const { dec, upscale, each, texels, dxt1, copyModel, hsv, lum } = P;
// the old light and shadow kept, but the colour stays rich: a highlight lifts the colour only a little towards white
const shade = (col, l, ref) => { const k = Math.max(0, Math.min(1.35, l / ref)); return col.map((v) => (k <= 1 ? v * (0.2 + 0.8 * k) : v + (255 - v) * (k - 1) * 0.7)); };

const { values } = parseArgs({ options: { client: { type: 'string' }, assets: { type: 'string' }, job: { type: 'string' }, only: { type: 'string' } } });
if (!values.client || !values.assets) throw new Error('usage: make.cjs --client <Client> --assets <dist/assets> [--job Knight]');
const client = values.client;
const index = JSON.parse(fs.readFileSync(path.join(values.assets, 'index.json'), 'utf8')).files;
const glb = (name) => path.join(values.assets, index[`models/${name.toLowerCase()}.glb`]);
const textureDir = path.join(client, 'Model', 'TextureMid');
const itemDir = path.join(client, 'Item');
const lower = (dir) => new Map(fs.readdirSync(dir).map((f) => [f.toLowerCase(), f]));
const textureFiles = lower(textureDir);
const itemFiles = lower(itemDir);
const tex = (name) => dec(fs.readFileSync(path.join(textureDir, textureFiles.get(name.toLowerCase()))));

// ---------------------------------------------------------------- the jobs: the original's name, and the aurora's colours
// `stops` run along the body, feet first; `glow` is the trim, `deep` the shadowed metal and cloth under it. The original's
// colours are told apart by hue: `main` is what becomes the aurora, `trim` what becomes the glow, `skin` what stays
// (the women's bare skin and every job's hands), the rest is deep cloth. `refs` fix a class's light (else the texture's own).
const gold = (h, s, v) => h >= 36 && h < 75 && s > 0.2 && v > 0.4;
const red = (h, s, v) => (h < 14 || h > 335) && s > 0.4 && v > 0.2;
const JOBS = {
  Knight: { from: 'Kin05', to: 'KinAr', stops: [[24, 196, 120], [34, 214, 196], [80, 176, 255], [150, 110, 255], [236, 110, 214]], glow: [214, 255, 244], deep: [8, 38, 70],
    skin: (h, s, v) => h < 32 && s < 0.38 && v > 0.55, trim: (h, s, v) => (h < 14 || h > 335) && s > 0.6, main: gold, refs: { main: 215, trim: 95, deep: 170, neutral: 110 } },
  Blade: { from: 'Bla05', to: 'BlaAr', stops: [[84, 58, 200], [118, 106, 255], [90, 190, 255], [170, 240, 255], [236, 214, 255]], glow: [236, 246, 255], deep: [14, 20, 66], light: true,
    skin: () => false, trim: () => false, main: (h, s, v) => h >= 28 && h < 75 && s > 0.12 && v > 0.45 },
  Jester: { from: 'Jst05', to: 'JstAr', stops: [[255, 96, 170], [255, 150, 200], [255, 196, 124], [255, 228, 150], [198, 160, 255]], glow: [255, 244, 214], deep: [58, 14, 56], light: true,
    skin: () => false, trim: gold, main: (h, s, v) => h >= 180 && h < 310 && s > 0.22 && v > 0.22 },
  Ranger: { from: 'Rag05', to: 'RagAr', stops: [[10, 150, 90], [30, 212, 120], [140, 236, 110], [60, 222, 200], [100, 170, 255]], glow: [232, 255, 210], deep: [6, 44, 36],
    skin: (h, s, v) => h >= 12 && h < 32 && s > 0.12 && s < 0.48 && v > 0.62, trim: (h, s, v) => h >= 15 && h < 68 && s > 0.5 && v > 0.55, main: (h, s, v) => h >= 140 && h < 215 && s > 0.22 },
  Ringmaster: { from: 'Rin05', to: 'RinAr', stops: [[190, 40, 150], [230, 80, 200], [160, 100, 255], [90, 150, 255], [80, 230, 230]], glow: [255, 236, 250], deep: [40, 10, 52],
    skin: (h, s, v) => h >= 16 && h < 32 && s > 0.15 && s < 0.46 && v > 0.62, trim: gold, main: red },
  Billposter: { from: 'Bil05', to: 'BilAr', stops: [[255, 96, 60], [255, 160, 70], [255, 214, 110], [190, 242, 130], [90, 226, 204]], glow: [255, 246, 220], deep: [86, 24, 40], light: true,
    skin: (h, s, v) => h >= 16 && h < 32 && s > 0.15 && s < 0.46 && v > 0.62, trim: (h, s, v) => h >= 20 && h < 68 && s > 0.5 && v > 0.55, main: red },
  Psykeeper: { from: 'Psy05', to: 'PsyAr', stops: [[30, 60, 170], [40, 120, 230], [60, 200, 240], [130, 120, 255], [190, 90, 255]], glow: [226, 240, 255], deep: [8, 14, 52],
    skin: (h, s, v) => h >= 14 && h < 32 && s > 0.15 && s < 0.46 && v > 0.62, trim: gold, main: red },
  Elementor: { from: 'Ele05', to: 'EleAr', stops: [[20, 170, 170], [60, 220, 215], [170, 245, 235], [150, 200, 255], [230, 200, 255]], glow: [240, 255, 252], deep: [8, 44, 60], light: true,
    skin: (h, s, v) => h >= 14 && h < 32 && s > 0.15 && s < 0.46 && v > 0.62, trim: gold, main: red },
};

// owner 2026-12-15: every set wears the same aurora (the Knight's); only what the old colours were differs per job
for (const job of Object.values(JOBS)) Object.assign(job, { stops: JOBS.Knight.stops, glow: JOBS.Knight.glow, deep: JOBS.Knight.deep });

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ramp = (stops, t) => { const f = clamp(t) * (stops.length - 1), i = Math.min(stops.length - 2, f | 0); return mix(stops[i], stops[i + 1], f - i); };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** The aurora at a point of the body: a colour, and how close the point is to the edge of a ribbon (0 on it). */
function aurora(job, x, y, z) {
  const sway = Math.sin(x * 9 + z * 6 + y * 3) * 0.6 + Math.sin(y * 21 + x * 12) * 0.25;
  const curtain = 0.5 + 0.5 * Math.sin(y * 15 + sway * 2.2 + Math.sin(z * 7 - x * 5) * 0.8);
  const body = clamp((y - 0.05) / 1.05);
  const col = ramp(job.stops, clamp(body * 0.68 + curtain * 0.5 - 0.16));
  return { col, edge: Math.abs(curtain - 0.62), curtain };
}

function paint(job, src, glbName, kind) {
  const t = upscale(src, 2);
  const m = texels(glb(glbName), t.w, t.h);
  // the texels just outside the shapes take their neighbours' place (the model's seams)
  for (let it = 0; it < 12; it++) {
    const add = [];
    for (let k = 0; k < t.w * t.h; k++) {
      if (m.has[k]) continue;
      for (const d of [1, -1, t.w, -t.w]) if (m.has[k + d] === 1) { add.push([k, k + d]); break; }
    }
    for (const [k, q] of add) { m.pos.copyWithin(k * 6, q * 6, q * 6 + 6); m.has[k] = 1; }
  }
  // pass 1: what each texel is, and each class's own light
  const klass = new Uint8Array(t.w * t.h); // 0 none, 1 skip, 2 trim, 3 main, 4 deep, 5 neutral
  const lights = { 2: [], 3: [], 4: [], 5: [] };
  each(t, (r, g, b, x, y, i) => {
    const k = i / 4;
    if (!m.has[k]) return;
    const [h, s, v] = hsv(r, g, b);
    const c = v < 0.13 || job.skin(h, s, v) ? 1 : job.trim(h, s, v) ? 2 : job.main(h, s, v) ? 3 : s > 0.15 ? 4 : 5;
    klass[k] = c;
    if (c > 1) lights[c].push(lum(r, g, b));
  });
  const pct = (a, q) => (a.length ? a.sort((x, y) => x - y)[Math.floor((a.length - 1) * q)] : 100);
  const ref = { 2: job.refs?.trim ?? Math.max(60, pct(lights[2], 0.6)), 3: job.refs?.main ?? Math.max(60, pct(lights[3], 0.8)),
    4: job.refs?.deep ?? Math.max(60, pct(lights[4], 0.8)), 5: job.refs?.neutral ?? Math.max(60, pct(lights[5], 0.8)) };
  each(t, (r, g, b, x, y, i) => {
    const k = i / 4;
    const c = klass[k];
    if (c < 2) return;
    const l = lum(r, g, b);
    const X = m.pos[k * 6], Y = m.pos[k * 6 + 1], Z = m.pos[k * 6 + 2];
    const au = aurora(job, X, Y, Z);
    if (c === 2) return shade(mix(job.glow, au.col, 0.1), l, ref[2]); // the edging glows
    if (c === 3) { // the aurora itself, the old light kept
      let col = au.col;
      if (au.edge < 0.05) col = mix(col, job.glow, 0.8 * (1 - au.edge / 0.05)); // a ribbon's edge shines
      return shade(col, l, ref[3]);
    }
    if (c === 4) return shade(mix(job.deep, au.col, 0.5 + 0.2 * au.curtain), l, ref[4]); // bronze and shadow
    // greys: pale metal takes a pearly aurora, dark cloth is midnight with a few stars
    if (job.light && hsv(r, g, b)[2] > 0.55) return shade(mix([232, 240, 255], au.col, 0.4), l, ref[5]);
    const star = hash(Math.round(X * 90), Math.round(Y * 90), Math.round(Z * 90)) > 0.9965;
    return star ? [235, 248, 255] : shade(mix(job.deep, au.col, 0.14), l, ref[5]);
  });
  return t;
}

// icons: 32x32, A1R5G5B5 behind a 128-byte header; the old gold takes the aurora from the bottom up. A pixel almost the
// transparent magenta (the game would draw it pink) becomes it, or the colour beside it where the armor shuts it in
// (owner 2026-12-23; the outer repo's tools/fix_aurora_icon_pixels.cjs did it to the icons already made)
const KEY = 0xfc1f;
const nearKey = (v) => (v & 0x8000) !== 0 && v !== KEY && ((v >> 10) & 31) >= 27 && (v & 31) >= 28 && ((v >> 5) & 31) <= 6;
function icon(job, name, to) {
  const bytes = fs.readFileSync(path.join(itemDir, itemFiles.get(`${name}.dds`.toLowerCase())));
  const put = (x, y, c) => bytes.writeUInt16LE(0x8000 | ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3), 128 + (y * 32 + x) * 2);
  const at = (x, y) => (x < 0 || y < 0 || x > 31 || y > 31 ? KEY : bytes.readUInt16LE(128 + (y * 32 + x) * 2));
  const clear = (v) => v === KEY || !(v & 0x8000) || nearKey(v);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const v = at(x, y);
      if (nearKey(v)) {
        const open = clear(at(x - 1, y)) || clear(at(x + 1, y)) || clear(at(x, y - 1)) || clear(at(x, y + 1));
        bytes.writeUInt16LE(open ? KEY : at(x - 1, y), 128 + (y * 32 + x) * 2);
        continue;
      }
      const c = [((v >> 10) & 31) * 8, ((v >> 5) & 31) * 8, (v & 31) * 8];
      const [h, s, bright] = hsv(...c);
      if (!(v & 0x8000) || (h > 280 && h < 320 && s > 0.8 && bright > 0.8)) continue;
      const l = lum(...c);
      const col = ramp(job.stops, clamp(1 - (y + x * 0.35) / 38));
      const hh = h;
      if (bright < 0.13 || job.skin(hh, s, bright)) continue;
      if (job.trim(hh, s, bright)) put(x, y, shade(job.glow, l, 120));
      else if (job.main(hh, s, bright)) put(x, y, shade(col, l, job.refs?.main ?? 150));
      else if (s > 0.15) put(x, y, shade(mix(job.deep, col, 0.45), l, 150));
      else put(x, y, shade(job.light && bright > 0.55 ? mix([232, 240, 255], col, 0.4) : job.deep, l, 120));
    }
  }
  fs.writeFileSync(path.join(itemDir, `${to}.dds`), bytes);
}

const wanted = values.job ? [values.job] : Object.keys(JOBS);
let n = 0;
for (const name of wanted) {
  const job = JOBS[name];
  if (!job) throw new Error(`no such job: ${name} (${Object.keys(JOBS).join(', ')})`);
  for (const g of ['m', 'f']) {
    for (const part of ['Cap', 'Upper', 'Hand', 'Foot']) {
      const from = `Part_${g}${job.from}${part}`;
      const to = from.replace(job.from, job.to);
      const t = paint(job, tex(`${from}.dds`), from.toLowerCase(), part);
      copyModel(client, `${from}.o3d`, job.from, job.to);
      fs.writeFileSync(path.join(textureDir, `${to}.dds`), dxt1(t));
      // the normal and specular maps keep the old metal's shine
      for (const extra of ['-n', '-s']) {
        const old = textureFiles.get(`${from}${extra}.dds`.toLowerCase());
        if (old) fs.copyFileSync(path.join(textureDir, old), path.join(textureDir, `${to}${extra}.dds`));
      }
      icon(job, `Itm_${g}${job.from}${part}`, `Itm_${g}${job.to}${part}`);
      n++;
    }
  }
}
console.log(`aurora_sets: ${n} parts (model, textures, icon) written`);
console.log(`--only "*${JOBS[wanted[0]].to.toLowerCase()}*"`);
