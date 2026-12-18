// Custom (owner 2026-12-19): jet black copies of the V15 Darth Vader set (M, F, and its cloak), the Cactus Hair (M, F) and
// the Neko Soul Mask, in the "3b" look the owner picked for the black weapons: no colour, soft shading, low gloss (knee 140,
// gloss 0.5, `dark` 2 as tools/weapon_skins gives every black skin). Each texture's usual colour becomes jet black and only
// its lightest parts soft silver, so white hair and a white mask turn black as the navy suit does. The mask's red marks
// become soft silver, so the mask keeps its face.
// Makes the models, textures and icons in the client folder from the originals there. Not in git (game art, public repo),
// so run this wherever the client folder lacks them:
//
//   node tools/black_fashion/make.cjs --client <Client>
//   npm run convert -- --client <Client> --only "*darthblack*,*wig05k*,*masksoulbk*"
//
// The file names (one length, as the model files store their names): Darthvader -> Darthblack, CloWig05S (silver) ->
// CloWig05K, Masksoul01 -> Masksoulbk.
'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { dec, dxt1, copyModel, hsv } = require('../dodgers_set/paint.cjs');

const TONE = { dark: 2, knee: 140, gloss: 0.5 };
const { values } = parseArgs({ options: { client: { type: 'string' } } });
if (!values.client) throw new Error('usage: make.cjs --client <Client>');
const client = values.client;
const textureDir = path.join(client, 'Model', 'TextureMid');
const itemDir = path.join(client, 'Item');
const lower = (dir) => new Map(fs.readdirSync(dir).map((f) => [f.toLowerCase(), f]));
const textureFiles = lower(textureDir);
const itemFiles = lower(itemDir);
const find = (files, dir, name) => {
  const f = files.get(name.toLowerCase());
  if (!f) throw new Error(`missing ${name} in ${dir}`);
  return path.join(dir, f);
};

/** A red mark (the Neko mask's): it turns soft silver, not black. */
const isMark = (r, g, b) => { const [h, s, v] = hsv(r, g, b); return (h < 20 || h > 330) && s > 0.35 && v > 0.3; };

/**
 * Paints the opaque pixels `px` (r g b a bytes, a > 0 counts) jet black in place, with no colour left: the darkest (1st
 * percentile) to the usual brightness (the median, or the
 * `usual` percentile for a piece mostly lighter than its texture's empty ground) runs 0 to 0.3, the usual to the lightest (99.5th) 0.3 to 1; then the black
 * weapons' tone, a knee with less gloss above it and the power `dark`. `marks` lifts the red marks to silver.
 * Every grey is one that 5-bit red and blue and 6-bit green store alike, so DXT1 leaves no green tint.
 */
function blacken(px, { marks = false, usual = 0.5 } = {}) {
  const at = [];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0) at.push(i);
  const lum = at.map((i) => 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]);
  const mark = at.map((i) => marks && isMark(px[i], px[i + 1], px[i + 2]));
  const sorted = lum.filter((_, k) => !mark[k]).sort((a, b) => a - b);
  const pct = (q) => sorted[Math.floor((sorted.length - 1) * q)];
  const lo = pct(0.01), med = Math.max(lo + 1, pct(usual)), hi = Math.max(med + 1, pct(0.995));
  at.forEach((i, k) => {
    const l = lum[k];
    const t = Math.max(0, Math.min(1, l <= med ? 0.3 * (l - lo) / (med - lo) : 0.3 + 0.7 * (l - med) / (hi - med)));
    const v = 255 * t;
    const glossed = v > TONE.knee ? TONE.knee + (v - TONE.knee) * TONE.gloss : v;
    const out = mark[k] ? 120 + 60 * (l / 255) : 255 * (glossed / 255) ** TONE.dark; // a mark: soft silver, its shading kept
    px[i] = px[i + 1] = px[i + 2] = Math.round(Math.round((out * 31) / 255) * (255 / 31));
  });
}

function texture(from, to, look) {
  const t = dec(fs.readFileSync(find(textureFiles, textureDir, `${from}.dds`)));
  blacken(t.px, look);
  fs.writeFileSync(path.join(textureDir, `${to}.dds`), dxt1(t));
}

// icons: 32x32 A1R5G5B5 behind a 128-byte header; the magenta ground and the clear pixels stay
function icon(from, to, look) {
  const bytes = fs.readFileSync(find(itemFiles, itemDir, `${from}.dds`));
  const px = Buffer.alloc(32 * 32 * 4);
  for (let k = 0; k < 32 * 32; k++) {
    const v = bytes.readUInt16LE(128 + k * 2);
    const c = [((v >> 10) & 31) * 8.226, ((v >> 5) & 31) * 8.226, (v & 31) * 8.226];
    const magenta = c[0] > 230 && c[1] < 20 && c[2] > 230;
    px.set([...c.map(Math.round), v & 0x8000 && !magenta ? 255 : 0], k * 4);
  }
  blacken(px, look);
  for (let k = 0; k < 32 * 32; k++) {
    if (!px[k * 4 + 3]) continue;
    const g = Math.min(31, Math.round(px[k * 4] / 8.226));
    bytes.writeUInt16LE(0x8000 | (g << 10) | (g << 5) | g, 128 + k * 2);
  }
  fs.writeFileSync(path.join(itemDir, `${to}.dds`), bytes);
}

// [model files, the textures they use, icons (from, to), and how blacken() reads them]
const PIECES = [
  ...['m', 'f'].flatMap((g) => [
    { models: [`Part_${g}DarthvaderCap`], textures: [`Part_${g}DarthvaderCap`, `Part_${g}DarthvaderHaed`], icons: [[`itm_${g}CloDarkVaderHat`, `itm_${g}CloDarthblackHat`]] },
    { models: [`Part_${g}DarthvaderUpper`], textures: [`Part_${g}DarthvaderUpper`], icons: [[`itm_${g}CloDarkVaderSuit`, `itm_${g}CloDarthblackSuit`]] },
    { models: [`Part_${g}DarthvaderHand`], textures: [`Part_${g}DarthvaderHand`], icons: [[`itm_${g}CloDarkVaderGloves`, `itm_${g}CloDarthblackGloves`]] },
    { models: [`Part_${g}DarthvaderFoot`], textures: [`Part_${g}DarthvaderFoot`], icons: [[`itm_${g}CloDarkVaderBoots`, `itm_${g}CloDarthblackBoots`]] },
    { models: [`Part_${g}CloWig05S`], textures: [`Part_${g}CloWig05S`], icons: [[`itm_${g}CloWig05S`, `itm_${g}CloWig05K`]] },
  ]),
  { models: ['Part_mDarthvadercape', 'Part_fDarthvadercape'], textures: ['Part_mDarthvadercape', 'Part_fDarthvadercape'], icons: [['itm_ArmCloCloDarkVader', 'itm_ArmCloCloDarthblack']] },
  { models: ['Part_mMasksoul01', 'Part_fMasksoul01'], textures: ['Part_mMasksoul01', 'Part_fMasksoul01'], icons: [['itm_ArmCloMasksoul01', 'itm_ArmCloMasksoulbk']], look: { marks: true, usual: 0.9 } },
];
const RENAME = [['Darthvader', 'Darthblack'], ['Wig05S', 'Wig05K'], ['Masksoul01', 'Masksoulbk']];
const renamed = (name) => {
  const [old, next] = RENAME.find(([o]) => name.includes(o)) ?? [];
  if (!old) throw new Error(`no new name for ${name}`);
  return { old, next, to: name.replace(old, next) };
};

let n = 0;
for (const piece of PIECES) {
  for (const model of piece.models) {
    const { old, next } = renamed(model);
    copyModel(client, path.basename(find(lower(path.join(client, 'Model')), path.join(client, 'Model'), `${model}.o3d`)), old, next);
  }
  for (const name of piece.textures) {
    const { to } = renamed(name);
    texture(name, to, piece.look);
    // the specular map keeps the old shine's shape
    const spec = textureFiles.get(`${name}-s.dds`.toLowerCase());
    if (spec) fs.copyFileSync(path.join(textureDir, spec), path.join(textureDir, `${to}-s.dds`));
  }
  for (const [from, to] of piece.icons) icon(from, to, piece.look);
  n++;
}
console.log(`black_fashion: ${n} pieces (models, textures, icons) written`);
console.log('--only "*darthblack*,*wig05k*,*masksoulbk*"');
