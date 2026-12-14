// Custom (owner 2026-12-15): the Dodgers #17 Ohtani set, a redesign of the V15 Baseball Set (M) and (F). Makes its part
// models, textures and icons in the client folder from the originals there. The files are not in git (they are made of
// game art and the repo is public), so run this again wherever the client folder lacks them:
//
//   node tools/dodgers_set/make.cjs --client <Client> --assets <dist/assets with the original baseball parts>
//   npm run convert -- --client <Client> --only "*dodgers017*"
//
// Windows only (the letters come from its fonts, lettering.ps1).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseArgs } = require('util');
const paint = require('./paint.cjs');
const { dec, upscale, each, erase, areas, texels, decal, stamp, shade, hsv, lum, BLUE, DEEP, WHITE, RED } = paint;

const { values } = parseArgs({ options: { client: { type: 'string' }, assets: { type: 'string' } } });
if (!values.client || !values.assets) throw new Error('usage: make.cjs --client <Client> --assets <dist/assets>');
const client = values.client;
const assets = values.assets;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dodgers-'));
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lettering.ps1'), '-Out', tmp]);
const mask = (name) => paint.mask(path.join(tmp, `mask_${name}.bmp`));
const SCRIPT = [{ mask: mask('script') }];
const NAME = [{ mask: mask('name') }];

const index = JSON.parse(fs.readFileSync(path.join(assets, 'index.json'), 'utf8')).files;
const glb = (part) => path.join(assets, index[`models/${part}.glb`]);
const tex = (name) => dec(fs.readFileSync(path.join(client, 'Model', 'TextureMid', `${name}.dds`)));

// ---------------------------------------------------------------- the design
const isBlue=(r,g,b)=>{const [h,s,v]=hsv(r,g,b);return h>170&&h<255&&s>.3&&v>.15};
const isRed=(r,g,b)=>{const [h,s,v]=hsv(r,g,b);return(h<14||h>335)&&s>.55&&v>.15};
const out={};
// ---------- male ----------
{ const src=tex('Part_mCloBaseball01Upper');
 for(const box of[[138,36,234,130],[40,114,82,166],[91,243,131,298]])erase(src,box,(r,g,b)=>isBlue(r,g,b)||lum(r,g,b)<200,3);
 const t=upscale(src,2);const m=texels(glb('part_mclobaseball01upper'),t.w,t.h);
 for(let it=0;it<12;it++){const add=[];for(let k=0;k<t.w*t.h;k++){if(m.has[k])continue;for(const d of[1,-1,t.w,-t.w])if(m.has[k+d]===1){add.push([k,k+d]);break}}for(const [k,q] of add){m.pos.copyWithin(k*6,q*6,q*6+6);m.has[k]=1}}
 const size=areas(t,isBlue);
 each(t,(r,g,b,x,y,i)=>{const k=i/4,Y=m.has[k]?m.pos[k*6+1]:-1,[h,s,v]=hsv(r,g,b),l=lum(r,g,b);
  if(isBlue(r,g,b)){if(Y>.84&&Y<.912&&s<.75&&v<.6)return;if(size[k]<12000)return Y>.9?shade(WHITE,l,110):shade(BLUE,l,107);return shade(Y>.6?DEEP:BLUE,l,112)}
  if(h>40&&h<70&&s>.5&&v>.5)return shade(WHITE,l,200);
  if(Y>.906&&s<.2&&v>.5)return shade(BLUE,l,238)});
 m.ref=lum(...BLUE)/.95;
 stamp(t,m,{masks:NAME,yaw:Math.PI,y:1.098,W:.165,arch:.8,fill:WHITE});
 decal(t,m,{str:'17',yaw:Math.PI,y:.992,h:.106,fill:WHITE,line:DEEP});
 stamp(t,m,{masks:SCRIPT,yaw:0,y:1.072,W:.188,slope:.14,fill:WHITE,line:DEEP,o:.0035,facing:.05,minX:-.12,maxX:.12});
 decal(t,m,{str:'17',yaw:0,y:.966,cx:.064,h:.058,fill:RED,line:WHITE,facing:.1,minX:.012});
 out.mUpper=t }
{ const src=tex('Part_mCloBaseball01cap');erase(src,[36,112,84,170],isBlue,3);const t=upscale(src,2);
 const m=texels(glb('part_mclobaseball01cap'),t.w,t.h);
 each(t,(r,g,b)=>{const [h,s,v]=hsv(r,g,b),l=lum(r,g,b);if(isBlue(r,g,b))return shade(BLUE,l,112);if(s<.18&&v>.55)return shade(BLUE,l,240);if(h>40&&h<70&&s>.5&&v>.5)return shade(WHITE,l,200)});
 m.ref=lum(...BLUE);
 // find the front of the crown, above the brim
 let top=-9;for(let k=0;k<t.w*t.h;k++)if(m.has[k])top=Math.max(top,m.pos[k*6+1]);
 stamp(t,m,{masks:[{mask:mask('L'),dx:-.0125,dy:.009},{mask:mask('A'),dx:.0115,dy:-.009}],yaw:0,y:top-.064,W:.022,fill:WHITE,facing:.25});out.mCap=t }
{ const t=tex('Part_mCloBaseball01foot');each(t,(r,g,b)=>{const [h,s,v]=hsv(r,g,b),l=lum(r,g,b);if(isBlue(r,g,b))return shade(BLUE,l,112);if(h>40&&h<70&&s>.5)return shade(WHITE,l,200)});out.mFoot=t }
out.mHand=tex('Part_mCloBaseball01Hand');
// ---------- female ----------
{ const src=tex('Part_fCloBaseball01Upper');
 for(const box of[[144,104,184,166],[280,106,358,200]])erase(src,box,(r,g,b)=>!isBlue(r,g,b)&&!(hsv(r,g,b)[1]>.5),3);
 const stripe=(r,g,b)=>{const [h,s]=hsv(r,g,b);return(h<28||h>325)&&s>.17};
 erase(src,[2,257,83,392],stripe,1);erase(src,[141,257,236,375],stripe,1);
 const t=upscale(src,2);const m=texels(glb('part_fclobaseball01upper'),t.w,t.h);
 for(let it=0;it<12;it++){const add=[];for(let k=0;k<t.w*t.h;k++){if(m.has[k])continue;for(const d of[1,-1,t.w,-t.w])if(m.has[k+d]===1){add.push([k,k+d]);break}}for(const [k,q] of add){m.pos.copyWithin(k*6,q*6,q*6+6);m.has[k]=1}}
 each(t,(r,g,b,x,y,i)=>{const k=i/4,Y=m.has[k]?m.pos[k*6+1]:-1,X=m.has[k]?Math.abs(m.pos[k*6]):0,[h,s,v]=hsv(r,g,b),l=lum(r,g,b);
  if(isBlue(r,g,b))return shade(BLUE,l,68);
  if(isRed(r,g,b))return Y>.93?shade(WHITE,l,85):shade(BLUE,l,85);
  if(Y>.93&&v>.4&&(s<.13||(h>=28&&h<75&&s<.5)))return shade(BLUE,l,225);
  if(y>500&&((x<480&&y<700)||(x<340&&y<780))){const stripes=(h<30||h>320)&&s>.14&&v>.3;if(stripes)return shade([238,238,236],Math.max(l,150),200);if(h>=30&&h<70&&s<.3&&v>.5)return shade([238,238,236],l,200)}});
 m.ref=lum(...BLUE)/.95;
 stamp(t,m,{masks:NAME,yaw:Math.PI,y:1.033,W:.11,arch:1,fill:WHITE});
 decal(t,m,{str:'17',yaw:Math.PI,y:.976,h:.068,fill:WHITE,line:DEEP});
 stamp(t,m,{masks:SCRIPT,yaw:0,y:1.048,W:.16,slope:.14,fill:WHITE,line:DEEP,o:.0028,facing:-.1});
 decal(t,m,{str:'17',yaw:0,y:.975,cx:.048,h:.042,fill:RED,line:WHITE,facing:.05,minX:.008});
 out.fUpper=t }
{ const src=tex('Part_fCloBaseball01Cap');erase(src,[12,18,72,74],(r,g,b)=>!isBlue(r,g,b)&&hsv(r,g,b)[2]>.3,3);const t=upscale(src,2);const m=texels(glb('part_fclobaseball01cap'),t.w,t.h);
 each(t,(r,g,b)=>{if(isBlue(r,g,b))return shade(BLUE,lum(r,g,b),68)});m.ref=lum(...BLUE);
 let top=-9;for(let k=0;k<t.w*t.h;k++)if(m.has[k]&&hsv(t.px[k*4],t.px[k*4+1],t.px[k*4+2])[0]>190)top=Math.max(top,m.pos[k*6+1]);
 stamp(t,m,{masks:[{mask:mask('L'),dx:-.0125,dy:.009},{mask:mask('A'),dx:.0115,dy:-.009}],yaw:0,y:top-.058,W:.022,fill:WHITE,facing:.25});out.fCap=t }
const recolor=(t,ref)=>each(t,(r,g,b)=>{const [h,s,v]=hsv(r,g,b),l=lum(r,g,b);if(isBlue(r,g,b)||(h>190&&h<250&&s>.25))return shade(BLUE,l,ref);if(isRed(r,g,b))return shade(BLUE,l,85);if(h>18&&h<45&&s>.65&&v>.5)return shade(BLUE,l,150)});
{ const t=tex('Part_fCloBaseball01Foot');recolor(t,42);out.fFoot=t }
{ const t=tex('Part_fCloBaseball01Hand');recolor(t,68);out.fHand=t }

// ---------------------------------------------------------------- the files

/** DXT1 (no alpha) with its mip chain: each 4x4 block's ends are its two most different colours along its main axis. */
function dxt1(image) {
  const to565 = (c) => ((c[0] >> 3) << 11) | ((c[1] >> 2) << 5) | (c[2] >> 3);
  const from565 = (v) => [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31];
  const blocks = [];
  let mips = 0;
  for (let t = image; ; mips++) {
    const bw = Math.max(1, t.w >> 2);
    const bh = Math.max(1, t.h >> 2);
    const data = Buffer.alloc(bw * bh * 8);
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        const px = [];
        for (let j = 0; j < 16; j++) {
          const x = Math.min(t.w - 1, bx * 4 + (j % 4));
          const y = Math.min(t.h - 1, by * 4 + (j >> 2));
          const i = (y * t.w + x) * 4;
          px.push([t.px[i], t.px[i + 1], t.px[i + 2]]);
        }
        const mean = [0, 1, 2].map((c) => px.reduce((s, p) => s + p[c], 0) / 16);
        let axis = [1, 1, 1];
        for (let it = 0; it < 4; it++) {
          const next = [0, 0, 0];
          for (const p of px) {
            const d = [p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]];
            const k = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
            for (let c = 0; c < 3; c++) next[c] += d[c] * k;
          }
          const n = Math.hypot(...next);
          if (n < 1e-6) break;
          axis = next.map((v) => v / n);
        }
        const along = (p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
        const sorted = [...px].sort((a, b) => along(a) - along(b));
        let a = to565(sorted[15]);
        let b = to565(sorted[0]);
        if (a < b) [a, b] = [b, a];
        const p0 = from565(a);
        const p1 = from565(b);
        const palette = [p0, p1, p0.map((v, c) => (2 * v + p1[c]) / 3), p0.map((v, c) => (v + 2 * p1[c]) / 3)];
        let bits = 0;
        if (a !== b) {
          px.forEach((p, j) => {
            const far = palette.map((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);
            bits |= far.indexOf(Math.min(...far)) << (2 * j);
          });
        }
        const o = (by * bw + bx) * 8;
        data.writeUInt16LE(a, o);
        data.writeUInt16LE(b, o + 2);
        data.writeUInt32LE(bits >>> 0, o + 4);
      }
    }
    blocks.push(data);
    if (t.w === 1 && t.h === 1) break;
    const w = Math.max(1, t.w >> 1);
    const h = Math.max(1, t.h >> 1);
    const half = Buffer.alloc(w * h * 4, 255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 3; c++) {
          const g = (dx, dy) => t.px[(Math.min(t.h - 1, y * 2 + dy) * t.w + Math.min(t.w - 1, x * 2 + dx)) * 4 + c];
          half[(y * w + x) * 4 + c] = (g(0, 0) + g(1, 0) + g(0, 1) + g(1, 1)) / 4;
        }
      }
    }
    t = { w, h, px: half };
  }
  const head = Buffer.alloc(128);
  head.write('DDS ', 0);
  for (const [at, v] of [[4, 124], [8, 0xa1007], [12, image.h], [16, image.w], [20, (image.w * image.h) / 2],
    [28, mips + 1], [76, 32], [80, 4], [108, 0x401008]]) head.writeUInt32LE(v, at);
  head.write('DXT1', 84);
  return Buffer.concat([head, ...blocks]);
}

/** A name of the original's length, so the model's file keeps its layout. */
const renamed = (name) => name.replace('Baseball01', 'Dodgers017');

/** The model with its own name (stored XOR 0xcd) and its textures' names changed. */
function model(from) {
  const bytes = fs.readFileSync(path.join(client, 'Model', from));
  const out = Buffer.from(bytes);
  for (const key of [0, 0xcd]) {
    const old = Buffer.from('Baseball01', 'latin1').map((b) => b ^ key);
    const next = Buffer.from('Dodgers017', 'latin1').map((b) => b ^ key);
    for (let at = bytes.indexOf(old); at >= 0; at = bytes.indexOf(old, at + 1)) out.set(next, at);
  }
  fs.writeFileSync(path.join(client, 'Model', renamed(from)), out);
}

const PARTS = { Upper: 'Upper', Cap: 'Cap', Hand: 'Hand', Foot: 'Foot' };
for (const g of ['m', 'f']) {
  for (const part of Object.values(PARTS)) {
    // the male hands are bare skin: the original's model serves
    if (g === 'm' && part === 'Hand') continue;
    model(`Part_${g}CloBaseball01${part}.o3d`);
    const name = `Part_${g}CloBaseball01${part}.dds`;
    fs.writeFileSync(path.join(client, 'Model', 'TextureMid', renamed(name)), dxt1(out[g + part]));
  }
}

// icons: 32x32, A1R5G5B5 behind a 128-byte header; 3x5 pixel letters
const GLYPHS = { 1: ['.#.', '##.', '.#.', '.#.', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'],
  L: ['#..', '#..', '#..', '#..', '###'], A: ['.#.', '#.#', '###', '#.#', '#.#'] };
function icon(name, { white, box, text, at, ink }) {
  const bytes = fs.readFileSync(path.join(client, 'Item', `${name}.dds`));
  const put = (x, y, c) => bytes.writeUInt16LE(0x8000 | ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3), 128 + (y * 32 + x) * 2);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const v = bytes.readUInt16LE(128 + (y * 32 + x) * 2);
      const c = [((v >> 10) & 31) * 8, ((v >> 5) & 31) * 8, (v & 31) * 8];
      const [h, s, l] = hsv(...c);
      // magenta is the icon's see-through colour
      if (!(v & 0x8000) || (h > 280 && h < 320 && s > 0.8 && l > 0.8)) continue;
      const inBox = box && x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
      if (h > 185 && h < 260 && s > 0.3) put(x, y, shade(BLUE, lum(...c), 100));
      else if ((h < 20 || h > 335) && s > 0.6) put(x, y, shade(y < 16 ? WHITE : BLUE, lum(...c), 90));
      else if (h > 35 && h < 70 && s > 0.6 && l > 0.6) put(x, y, WHITE);
      else if (white && s < 0.2 && l > 0.45 && y >= white[0] && y <= white[1]) put(x, y, shade(BLUE, lum(...c), 215));
      // the old letter, silver on blue
      else if (inBox && s < 0.3 && l > 0.4) put(x, y, BLUE);
    }
  }
  if (text) {
    [...text].forEach((ch, i) => GLYPHS[ch].forEach((row, dy) => [...row].forEach((dot, dx) => {
      if (dot === '#') put(at[0] + i * 4 + dx, at[1] + dy, ink);
    })));
  }
  fs.writeFileSync(path.join(client, 'Item', `${renamed(name)}.dds`), bytes);
}
icon('Itm_mCloBaseball01cap', { white: [0, 31], text: 'LA', at: [16, 10], ink: WHITE });
icon('Itm_mCloBaseball01upper', { white: [0, 31], text: '17', at: [17, 11], ink: WHITE });
icon('Itm_mCloBaseball01hand', {});
icon('Itm_mCloBaseball01foot', {});
icon('Itm_fCloBaseball01cap', { box: [6, 2, 18, 16], text: 'LA', at: [9, 7], ink: WHITE });
icon('Itm_fCloBaseball01upper', { white: [4, 16], box: [12, 8, 20, 17], text: '17', at: [13, 10], ink: WHITE });
icon('Itm_fCloBaseball01hand', {});
icon('Itm_fCloBaseball01foot', {});

fs.rmSync(tmp, { recursive: true, force: true });
console.log('dodgers_set: 7 models, 7 textures and 8 icons written');
console.log('--only "*dodgers017*"');
