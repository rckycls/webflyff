// Custom (owner 2026-12-15): the Iced Vampire weapons, the ten Ultimate Vampire weapons (Resource II_WEA_*_VEMPIRE, ids
// 22510-22519) in a dark "Midnight galaxy" look, 10% stronger (ids 20554-20566 in the outer repo's Resource). Makes each
// weapon's model, texture and icon in the client folder from the original's, under the name with "Vempire" read "IcedVmp"
// (the same length, which a model file's inner names need). Not in git (game art, public repo), so run this wherever the
// client folder lacks them:
//
//   node tools/iced_vampire/make.cjs --client <Client>
//   npm run convert -- --client <Client> --only "*icedvmp*"
//
// The physical and the magic version of one weapon share its model, texture and icon (Resource/mdlDyna.inc names the
// same model for both).
'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { dec, dxt1, copyModel } = require('../dodgers_set/paint.cjs');
const { midnightGalaxy } = require('./glass.cjs');

const KINDS = ['Swo', 'Swt', 'Axe', 'Axt', 'Knu', 'Che', 'Wan', 'Sta', 'Bow', 'Yoy'];
const OLD = 'Vempire';
const NEW = 'IcedVmp';

const { values } = parseArgs({ options: { client: { type: 'string' } } });
if (!values.client) throw new Error('usage: make.cjs --client <Client>');
const client = values.client;
const dirOf = (...parts) => path.join(client, ...parts);
const find = (dir, name) => {
  const hit = fs.readdirSync(dir).find((f) => f.toLowerCase() === name.toLowerCase());
  if (hit === undefined) throw new Error(`${name} is not in ${dir}`);
  return hit;
};

KINDS.forEach((k, n) => {
  // model: the original's o3d under the new name
  copyModel(client, find(dirOf('Model'), `Item_Wea${k}${OLD}.o3d`), OLD, NEW);

  // texture: the original's, as faceted galaxy glass
  const texName = find(dirOf('Model', 'TextureMid'), `Item_Wea${k}${OLD}.dds`);
  const tex = dec(fs.readFileSync(dirOf('Model', 'TextureMid', texName)));
  const px = midnightGalaxy(tex, { cell: Math.round(tex.w / 8), scale: tex.w / 3 });
  fs.writeFileSync(dirOf('Model', 'TextureMid', texName.replace(OLD, NEW)), dxt1({ w: tex.w, h: tex.h, px }));

  // icon: 32x32 ARGB1555, a magenta colour key
  const iconName = find(dirOf('Item'), `Itm_Wea${k}${OLD}.dds`);
  const src = fs.readFileSync(dirOf('Item', iconName));
  const W = 32;
  const rgba = Buffer.alloc(W * W * 4);
  for (let i = 0; i < W * W; i++) {
    const v = src.readUInt16LE(128 + i * 2);
    rgba[i * 4] = (((v >> 10) & 31) * 255) / 31;
    rgba[i * 4 + 1] = (((v >> 5) & 31) * 255) / 31;
    rgba[i * 4 + 2] = ((v & 31) * 255) / 31;
    rgba[i * 4 + 3] = v >> 15 ? 255 : 0;
  }
  const lit = midnightGalaxy({ w: W, h: W, px: rgba }, { cell: 6, seed: n + 3, scale: 12, stars: 0.02, ea: 0.12, ew: 0.05, alpha: true, key: true });
  const icon = Buffer.from(src);
  for (let i = 0; i < W * W; i++) {
    if (rgba[i * 4 + 3] === 0) continue;
    if (rgba[i * 4] > 200 && rgba[i * 4 + 1] < 60 && rgba[i * 4 + 2] > 200) continue;
    const q = (j) => Math.round((lit[i * 4 + j] * 31) / 255);
    icon.writeUInt16LE(0x8000 | (q(0) << 10) | (q(1) << 5) | q(2), 128 + i * 2);
  }
  fs.writeFileSync(dirOf('Item', iconName.replace(OLD, NEW)), icon);
  console.log(`${k}: ${tex.w}x${tex.h} texture, model, icon`);
});
