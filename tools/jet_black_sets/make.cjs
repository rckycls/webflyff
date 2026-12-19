// Custom (owner 2026-12-19): matte jet black copies of 18 V15 fashion sets (Kai/Chi, Snowboarder, German, Cowboy,
// Thailand, Philippines, Chile, Native American, Warlord; M and F) and of the Elegant White, Angelic and Divine Prophet
// wing capes. The colour goes, the shading and details stay (matte.cjs); bare skin keeps its colour (rules.json says
// where a texture's leather or cloth looks like skin, and where its skin is).
// Makes the models, textures, icons and wing motions in the client folder from the originals there. Not in git (game
// art, public repo), so run this wherever the client folder lacks them:
//
//   node tools/jet_black_sets/make.cjs --client <Client>
//   npm run convert -- --client <Client> --only "<the pattern it prints>"
'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { dec, dxt1 } = require('../dodgers_set/paint.cjs');
const { skinMask, matte, ruleFor } = require('./matte.cjs');
const RULES = require('./rules.json');
const PIECES = require('./pieces.cjs');
// the skin on an icon (a face, a hand, a foot), outlined by hand in its 32x32 pixels; every other icon has none
const ICON_SKIN = require('./icon-skin.json');

// old and new names are one length, as the model files store their names
const RENAME = [['MartialArt01', 'MartialArtBK'], ['Chinese01', 'ChineseBK'], ['Snowboarder01', 'SnowboarderBK'],
  ['German01', 'GermanBK'], ['Cowboy01', 'CowboyBK'], ['Thailand01', 'ThailandBK'], ['Philippines01', 'PhilippinesBK'],
  ['Chile01', 'ChileBK'], ['Indian01', 'IndianBK'], ['WarLord', 'WarLBlk'], ['Angel01', 'AngelBK'],
  ['Feather01', 'FeatherBK'], ['Prophet01', 'ProphetBK']];
const WINGS = { base: 4, gain: 34, detail: 0.8 };
const ICON = { base: 14, gain: 68, detail: 0.7, top: 150 };

/** `name` with its token renamed, each in the case it was written in; null when it has none. */
function renamed(name) {
  for (const [from, to] of RENAME) {
    const re = new RegExp(from, 'i');
    if (re.test(name)) return name.replace(re, (m) => (m === m.toUpperCase() ? to.toUpperCase() : m === m.toLowerCase() ? to.toLowerCase() : to));
  }
  return null;
}

const { values } = parseArgs({ options: { client: { type: 'string' } } });
if (!values.client) throw new Error('usage: make.cjs --client <Client>');
const client = values.client;
const modelDir = path.join(client, 'Model');
const textureDir = path.join(modelDir, 'TextureMid');
const itemDir = path.join(client, 'Item');
const listed = (dir) => new Map(fs.readdirSync(dir).map((f) => [f.toLowerCase(), f]));
const files = { model: listed(modelDir), texture: listed(textureDir), item: listed(itemDir) };
const find = (map, dir, name) => {
  const f = map.get(name.toLowerCase());
  if (!f) throw new Error(`missing ${name} in ${dir}`);
  return f;
};

/** A model file under its new name, the names it stores (plain or XOR 0xcd) renamed too. */
function copyNamed(file) {
  const bytes = fs.readFileSync(path.join(modelDir, file));
  const out = Buffer.from(bytes);
  for (const [from, to] of RENAME) {
    for (const [a, b] of [[from, to], [from.toUpperCase(), to.toUpperCase()], [from.toLowerCase(), to.toLowerCase()]]) {
      for (const key of [0, 0xcd]) {
        const want = Buffer.from(a, 'latin1').map((x) => x ^ key);
        const put = Buffer.from(b, 'latin1').map((x) => x ^ key);
        for (let at = bytes.indexOf(want); at >= 0; at = bytes.indexOf(want, at + 1)) out.set(put, at);
      }
    }
  }
  fs.writeFileSync(path.join(modelDir, renamed(file)), out);
}

const done = new Set();
function texture(name, wings) {
  const file = find(files.texture, textureDir, name);
  if (done.has(file.toLowerCase())) return;
  done.add(file.toLowerCase());
  const t = dec(fs.readFileSync(path.join(textureDir, file)));
  matte(t, skinMask(t, wings ? { off: true } : ruleFor(name, RULES)), wings ? WINGS : undefined);
  fs.writeFileSync(path.join(textureDir, renamed(file)), dxt1(t));
}

/** The pixels inside an icon's skin outlines. */
function iconSkin(polys) {
  const mask = new Uint8Array(32 * 32);
  for (const poly of polys) {
    for (let k = 0; k < 32 * 32; k++) {
      const x = (k % 32) + 0.5;
      const y = ((k / 32) | 0) + 0.5;
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, ay] = poly[i];
        const [bx, by] = poly[j];
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      if (inside) mask[k] = 1;
    }
  }
  return mask;
}

// icons: 32x32 A1R5G5B5 behind a 128-byte header; the magenta ground and the clear pixels stay
function icon(name) {
  const file = find(files.item, itemDir, `${name}.dds`);
  const bytes = fs.readFileSync(path.join(itemDir, file));
  const px = Buffer.alloc(32 * 32 * 4);
  for (let k = 0; k < 32 * 32; k++) {
    const v = bytes.readUInt16LE(128 + k * 2);
    const c = [((v >> 10) & 31) * 8.226, ((v >> 5) & 31) * 8.226, (v & 31) * 8.226].map(Math.round);
    const magenta = c[0] > 230 && c[1] < 20 && c[2] > 230;
    px.set([...c, v & 0x8000 && !magenta ? 255 : 0], k * 4);
  }
  matte({ w: 32, h: 32, px }, iconSkin(ICON_SKIN[name.toLowerCase()] ?? []), ICON);
  for (let k = 0; k < 32 * 32; k++) {
    if (!px[k * 4 + 3]) continue;
    const [r, g, b] = [px[k * 4], px[k * 4 + 1], px[k * 4 + 2]].map((x) => Math.min(31, Math.round(x / 8.226)));
    bytes.writeUInt16LE(0x8000 | (r << 10) | (g << 5) | b, 128 + k * 2);
  }
  fs.writeFileSync(path.join(itemDir, renamed(file)), bytes);
}

let n = 0;
for (const piece of PIECES) {
  if (piece.bare) continue; // the hands alone: the new gloves wear the original model and icon
  const wings = piece.set === 'cape';
  copyNamed(find(files.model, modelDir, `${piece.model}.o3d`));
  if (wings) {
    for (const end of ['.chr', '_stand.ani', '_walk.ani']) copyNamed(find(files.model, modelDir, piece.model + end));
  }
  for (const name of piece.textures) texture(name, wings);
  icon(piece.icon);
  n++;
}
console.log(`jet_black_sets: ${n} pieces written`);
console.log(`--only "${RENAME.map(([, to]) => `*${to.toLowerCase()}*`).join(',')}"`);
