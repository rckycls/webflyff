// Custom (owner 2026-12-15): the old level 107 job sets redone as level 129 "Aurora" sets. This makes the part models,
// textures and icons of one set (or all) in the client folder from the originals there: every part keeps its shape and
// gets an aurora painted over it, flowing across the whole body (the colours follow the model's own space, so the
// bands run on over the seams), glowing edge trim, ribbon lines and star specks. The files are not in git (they are made
// of game art and the repo is public), so run this wherever the client folder lacks them:
//
//   node tools/aurora_sets/make.cjs --client <Client> --assets <dist/assets with the original parts> [--job Knight]
//   npm run convert -- --client <Client> --only "*kinar*"
//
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
// `stops` run along the body, feet first; `glow` is the trim, `deep` the shadowed metal and cloth under it
const JOBS = {
  Knight: { from: 'Kin05', to: 'KinAr', stops: [[24, 196, 120], [34, 214, 196], [80, 176, 255], [150, 110, 255], [236, 110, 214]], glow: [214, 255, 244], deep: [8, 38, 70] },
};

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
  each(t, (r, g, b, x, y, i) => {
    const k = i / 4;
    if (!m.has[k]) return;
    const [h, s, v] = hsv(r, g, b);
    const l = lum(r, g, b);
    const X = m.pos[k * 6], Y = m.pos[k * 6 + 1], Z = m.pos[k * 6 + 2];
    const au = aurora(job, X, Y, Z);
    if (v < 0.13) return; // the visor's slits and the stitches' shadows
    if (h < 32 && s < 0.38 && v > 0.55) return; // bare skin on the women's parts
    // trim: the old red and orange edging becomes the glow
    if ((h < 14 || h > 335) && s > 0.6) return shade(mix(job.glow, au.col, 0.1), l, 95);
    // gold: the aurora itself, the old light kept
    if (h >= 36 && h < 75 && s > 0.2 && v > 0.4) {
      let c = au.col;
      if (au.edge < 0.05) c = mix(c, job.glow, 0.8 * (1 - au.edge / 0.05)); // a ribbon's edge shines
      return shade(c, l, 215);
    }
    // bronze and shadow: the same aurora, deep
    if (s > 0.15 && v >= 0.13) return shade(mix(job.deep, au.col, 0.5 + 0.2 * au.curtain), l, 170);
    // greys and dark cloth: midnight, with a few stars
    const star = hash(Math.round(X * 90), Math.round(Y * 90), Math.round(Z * 90)) > 0.9965;
    return star ? [235, 248, 255] : shade(mix(job.deep, au.col, 0.14), l, 110);
  });
  return t;
}

// icons: 32x32, A1R5G5B5 behind a 128-byte header; the old gold takes the aurora from the bottom up
function icon(job, name, to) {
  const bytes = fs.readFileSync(path.join(itemDir, itemFiles.get(`${name}.dds`.toLowerCase())));
  const put = (x, y, c) => bytes.writeUInt16LE(0x8000 | ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3), 128 + (y * 32 + x) * 2);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const v = bytes.readUInt16LE(128 + (y * 32 + x) * 2);
      const c = [((v >> 10) & 31) * 8, ((v >> 5) & 31) * 8, (v & 31) * 8];
      const [h, s, bright] = hsv(...c);
      if (!(v & 0x8000) || (h > 280 && h < 320 && s > 0.8 && bright > 0.8)) continue;
      const l = lum(...c);
      const col = ramp(job.stops, clamp(1 - (y + x * 0.35) / 38));
      if ((h < 14 || h > 335) && s > 0.6) put(x, y, shade(job.glow, l, 120));
      else if (h >= 36 && h < 75 && s > 0.2 && bright > 0.5) put(x, y, shade(col, l, 215));
      else if (s > 0.15) put(x, y, shade(mix(job.deep, col, 0.45), l, 150));
      else if (bright < 0.3) put(x, y, shade(job.deep, l, 80));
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
