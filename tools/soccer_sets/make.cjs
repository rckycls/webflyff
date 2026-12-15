// Custom (owner 2026-12-15): two soccer sets redesigned from the V15 White Soccer Set (M) and (F): Barcelona RONALDO 7
// and Argentina MESSI 10. Makes their part models, textures and icons in the client folder from the originals there.
// Not in git (game art, public repo), so run this wherever the client folder lacks them:
//
//   node tools/soccer_sets/make.cjs --client <Client> --assets <dist/assets with the original soccer parts>
//   npm run convert -- --client <Client> --only "*barca007*,*messi010*"
//
// The shirt's front mirrors one half onto the other, so the first two sets carry only shapes there that read the same
// both ways; the Inter Miami and Real Madrid sets give the front its own texture space (front.ts) for lettering.
// Windows only (the letters come from its fonts, lettering.ps1).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseArgs } = require('util');
const P = require('../dodgers_set/paint.cjs');
const { dec, upscale, each, erase, texels, stamp, shade, hsv, lum, dxt1, copyModel, texelsOf } = P;

const { values } = parseArgs({ options: { client: { type: 'string' }, assets: { type: 'string' } } });
if (!values.client || !values.assets) throw new Error('usage: make.cjs --client <Client> --assets <dist/assets>');
const client = values.client;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soccer-'));
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lettering.ps1'), '-Out', tmp]);
const index = JSON.parse(fs.readFileSync(path.join(values.assets, 'index.json'), 'utf8')).files;
const textureDir = path.join(client, 'Model', 'TextureMid');
const files = fs.readdirSync(textureDir);
const tex = (name) => dec(fs.readFileSync(path.join(textureDir, files.find((f) => f.toLowerCase() === name.toLowerCase()))));
const glb = (g, k) => path.join(values.assets, index[`models/part_${g}closoccer02${k.toLowerCase()}.glb`]);

// ---------------------------------------------------------------- the design
const mask=n=>({mask:P.mask(path.join(tmp,`mask_${n}.bmp`))});
const WHITE=[244,246,248],GOLD=[240,190,20],BLACK=[24,26,32];
/** Owner 2026-12-16: the old shirt and shorts carry a mottled, dirty shading. A box blur of its light keeps the soft folds and drops the stains. */
function smoothLum(t, r) {
  const n = t.w * t.h, a = new Float32Array(n), b = new Float32Array(n);
  for (let k = 0; k < n; k++) a[k] = lum(t.px[k * 4], t.px[k * 4 + 1], t.px[k * 4 + 2]);
  const pass = (src, dst, len, step, count) => { for (let o = 0; o < count; o++) { const base = o * (step === 1 ? len : 1) * (step === 1 ? 1 : 1); let sum = 0, win = 0; for (let i = -r; i <= r; i++) if (i >= 0 && i < len) { sum += src[(step === 1 ? o * len + i : o + i * t.w)]; win++; } for (let i = 0; i < len; i++) { const at = step === 1 ? o * len + i : o + i * t.w; dst[at] = sum / win; const add = i + r + 1, sub = i - r; if (add < len) { sum += src[step === 1 ? o * len + add : o + add * t.w]; win++; } if (sub >= 0) { sum -= src[step === 1 ? o * len + sub : o + sub * t.w]; win--; } } } };
  pass(a, b, t.w, 1, t.h); pass(b, a, t.h, t.w, t.w);
  return a;
}
const KITS={
 barca:{name:'RONALDO',num:'n7',a:[0,68,148],b:[160,8,62],w:.052,shorts:[0,56,128],trim:[160,8,62],sock:[0,68,148],band:[160,8,62],boot:[150,10,50],ink:GOLD,edge:[20,20,60]},
 argentina:{name:'MESSI',num:'n10',a:[244,246,248],b:[108,172,222],w:.048,shorts:[28,30,38],trim:WHITE,sock:[244,246,248],band:[108,172,222],boot:GOLD,ink:BLACK,edge:WHITE},
 miami:{name:'MESSI',num:'n10',a:[244,166,196],b:[244,166,196],w:.048,shorts:[240,156,188],trim:[22,22,26],sock:[244,166,196],band:[22,22,26],boot:[28,28,32],ink:[22,22,26],edge:[255,255,255],open:true},
 madrid:{name:'RONALDO',num:'n7',a:[244,246,248],b:[244,246,248],w:.048,shorts:[236,238,242],trim:[20,34,84],sock:[244,246,248],band:[20,34,84],boot:[20,34,84],ink:[20,34,84],edge:[214,170,60],open:true}};
const outward=(m,t)=>{let d=0;for(let k=0;k<t.w*t.h;k++)if(m.has[k]&&m.pos[k*6+1]>.9)d+=m.pos[k*6+2]*m.pos[k*6+5];if(d<0)for(let k=0;k<t.w*t.h;k++)for(let q=3;q<6;q++)m.pos[k*6+q]*=-1;return m};
const fill=(m,t)=>{for(let it=0;it<12;it++){const add=[];for(let k=0;k<t.w*t.h;k++){if(m.has[k])continue;for(const d of[1,-1,t.w,-t.w])if(m.has[k+d]===1){add.push([k,k+d]);break}}for(const [k,q] of add){m.pos.copyWithin(k*6,q*6,q*6+6);m.has[k]=1}}return m};
const skin=(r,g,b)=>{const [h,s,v]=hsv(r,g,b);return h>8&&h<40&&s>.2&&v>.35};
/** The twice-wide texture: the original on the left, the front's cloth baked flat on the right. */
function atlas(src, mesh) {
  const left = upscale(src, 2);
  const t = { w: left.w * 2, h: left.h, px: Buffer.alloc(left.w * 2 * left.h * 4, 255) };
  for (let y = 0; y < left.h; y++) left.px.copy(t.px, y * t.w * 4, y * left.w * 4, (y + 1) * left.w * 4);
  // plain cloth around the front, so its edges do not bleed another colour
  for (let y = 0; y < t.h; y++) for (let x = left.w; x < t.w; x++) t.px.set([225, 228, 232, 255], (y * t.w + x) * 4);
  for (let i = 0; i < mesh.I.length; i += 3) {
    const at = [0, 1, 2].map((k) => mesh.I[i + k]);
    if (!at.every((v) => mesh.front[v])) continue;
    const [a, b, c] = at.map((v) => ({ x: mesh.U[v][0] * t.w, y: mesh.U[v][1] * t.h, u: mesh.old[v][0], v: mesh.old[v][1] }));
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.floor(Math.min(a.y, b.y, c.y)); y <= Math.max(a.y, b.y, c.y); y++) {
      for (let x = Math.floor(Math.min(a.x, b.x, c.x)); x <= Math.max(a.x, b.x, c.x); x++) {
        const w0 = ((b.x - x - 0.5) * (c.y - y - 0.5) - (c.x - x - 0.5) * (b.y - y - 0.5)) / area;
        const w1 = ((c.x - x - 0.5) * (a.y - y - 0.5) - (a.x - x - 0.5) * (c.y - y - 0.5)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02 || x < left.w || x >= t.w || y < 0 || y >= t.h) continue;
        const sx = Math.min(src.w - 1, Math.max(0, ((w0 * a.u + w1 * b.u + w2 * c.u) * src.w) | 0));
        const sy = Math.min(src.h - 1, Math.max(0, ((w0 * a.v + w1 * b.v + w2 * c.v) * src.h) | 0));
        const from = (sy * src.w + sx) * 4;
        // the white shirt has nothing this dark: it is the empty space around a patch bleeding in
        if (Math.max(src.px[from], src.px[from + 1], src.px[from + 2]) < 160) continue;
        src.px.copy(t.px, (y * t.w + x) * 4, from, from + 4);
      }
    }
  }
  return t;
}
/** Lettering on a laid-flat front. */
function flatFront(t, m, K, front) {
  const put = (name, y, W, fill, line, cx = 0) => stamp(t, m, { masks: [mask(name)], yaw: 0, y, W, cx, fill, line, o: 0.0032, facing: 0.05 });
  if (K.name === 'MESSI') {
    put('ring', front.y - 0.004, 0.04, K.ink, null, 0.058);
    put('miami', front.y - 0.07, 0.17, K.ink, null);
    put('n10', front.y - 0.125, 0.045, K.ink, K.edge);
  } else {
    put('shield', front.y - 0.004, 0.032, [214, 170, 60], K.ink, 0.058);
    put('emirates', front.y - 0.075, front.w, K.ink, null);
  }
}
function make(g,K,flat){const out={};
 {const src=tex(`Part_${g}CloSoccer02Upper.dds`);for(const box of(g==='m'?[[122,0,200,132],[436,20,512,62]]:[[262,112,366,232],[322,35,390,78]]))erase(src,box,(r,gr,b)=>lum(r,gr,b)<205||hsv(r,gr,b)[1]>.2,3);const t=flat?atlas(src,flat):upscale(src,4);const m=outward(fill(flat?texelsOf([flat],t.w,t.h):texels(glb(g,'upper'),t.w,t.h),t),t);
  const waist=g==='m'?WAIST.m:WAIST.f;
  const sm=smoothLum(t,8),smShorts=smoothLum(t,22);
  each(t,(r,gr,b,x,y,i)=>{const k=i/4;if(!m.has[k]||skin(r,gr,b))return;const X=m.pos[k*6],Y=m.pos[k*6+1],[h,s,v]=hsv(r,gr,b),l=lum(r,gr,b);
   if(v<.12&&Y>.9)return;if(g==='f'&&Y>.9&&Math.abs(X)>.15&&(h<45||h>330)&&s>.05)return;const cloth=v>=.55&&s<.3;if(Y>waist||(cloth&&Y>.6)){const stripe=Math.abs(X)>(g==='m'?.145:.13)?(K.name==='MESSI'?1:0):Math.floor(Math.abs(X)/K.w+.5)%2;const col=stripe?K.b:K.a;
    // the old print and side lines take plain cloth's light
    const light=(l<165||s>.22)?218:218+(Math.max(200,Math.min(255,sm[k]))-218)*.4;return shade(col,light,232)}
   if((h<15||h>330)&&s>.4)return shade(K.trim,46,40);
   if(v<.55)return shade(K.shorts,46+(Math.min(smShorts[k],130)-46)*.1,46);
   // anything left over is the bleed of a seam: plain cloth above the waist, shorts below
   return Y>waist*.5?shade(K.a,218,232):shade(K.shorts,46,46)});
  m.ref=190;
  const back=g==='m'?BACK.m:BACK.f;if(flat)flatFront(t,m,K,g==='m'?FRONT.m:FRONT.f);
  stamp(t,m,{masks:[mask(K.name)],yaw:Math.PI,y:back.name,W:back.nameW*(K.name==='MESSI'?.8:1),arch:.8,fill:K.ink,line:K.edge,o:.0035});
  stamp(t,m,{masks:[mask(K.num)],yaw:Math.PI,y:back.num,W:back.h*(K.num==='n7'?.5:.85),fill:K.ink,line:K.edge,o:.005});
  const front=g==='m'?FRONT.m:FRONT.f;
  if(!flat){const shield=(y,W,fill,line)=>stamp(t,m,{masks:[mask('shield')],yaw:0,y,W,fill,line,o:.004,facing:.05});const up=g==='m'?1.25:1;
   if(K.name==='RONALDO'){shield(front.y-.012,.034*up,[160,8,62],GOLD);shield(front.y-.012,.012*up,GOLD)}else{shield(front.y-.02,.03*up,K.b,GOLD);stamp(t,m,{masks:[mask('stars')],yaw:0,y:front.y+.014,W:.05*up,fill:GOLD,facing:.05})}}
  out.Upper=t}
 {const src=tex(`Part_${g}CloSoccer02Foot.dds`);const sc=src.w/256;
  erase(src,[10*sc,158*sc,52*sc,188*sc].map(Math.round),(r,gr,b)=>lum(r,gr,b)<170,3);
  const t=upscale(src,src.w>256?2:4);const m=fill(texels(glb(g,'foot'),t.w,t.h),t);const sm=smoothLum(t,8);
  each(t,(r,gr,b,x,y,i)=>{const k=i/4;if(skin(r,gr,b))return;const Y=m.has[k]?m.pos[k*6+1]:1,[h,s,v]=hsv(r,gr,b),l=lum(r,gr,b);
   if((h<20||h>320)&&s>.45)return shade(K.boot,Math.max(l,20),45);
   if(Y>FOOT){if(v<.45)return shade(K.band,Math.max(l,60),90);if(s<.2)return shade(K.sock,218+(Math.max(200,Math.min(255,sm[k]))-218)*.4,232)}});
  out.Foot=t}
 return out}
const bounds=(g,f)=>{const t=tex(`Part_${g}CloSoccer02Upper.dds`),m=texels(glb(g,'upper'),t.w,t.h);let lo=9,hi=-9;for(let y=0;y<t.h;y++)for(let x=0;x<t.w;x++){const k=y*t.w+x;if(!m.has[k]||!f(x/t.w*512,y/t.h*512))continue;lo=Math.min(lo,m.pos[k*6+1]);hi=Math.max(hi,m.pos[k*6+1])}return[lo,hi]};
const n={m:bounds('m',(x,y)=>x>130&&x<195&&y>62&&y<125),f:bounds('f',(x,y)=>x>275&&x<355&&y>160&&y<222)};
const top={m:bounds('m',(x,y)=>x>135&&x<195&&y>12&&y<50),f:bounds('f',(x,y)=>x>270&&x<358&&y>112&&y<155)};
const sh={m:bounds('m',(x,y)=>x>350&&x<470&&y>100&&y<230),f:bounds('f',(x,y)=>x>20&&x<170&&y>290&&y<450)};
const WAIST={m:.9,f:.86},FOOT=.14;
const BACK={},FRONT={};for(const g of 'mf'){const mid=(a)=>(a[0]+a[1])/2;BACK[g]={name:mid(top[g])-.004,num:mid(n[g])-.004,h:n[g][1]-n[g][0],nameW:g==='m'?.165:.135};FRONT[g]={y:mid(top[g])-.012,w:g==='m'?.2:.165}}

// ---------------------------------------------------------------- the files


// icons: 32x32, A1R5G5B5 behind a 128-byte header
function icon(name, next, recolor) {
  const bytes = fs.readFileSync(path.join(client, 'Item', `${name}.dds`));
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const at = 128 + (y * 32 + x) * 2;
      const v = bytes.readUInt16LE(at);
      const c = [((v >> 10) & 31) * 8, ((v >> 5) & 31) * 8, (v & 31) * 8];
      const [h, s, l] = hsv(...c);
      // magenta is the icon's see-through colour
      if (!(v & 0x8000) || (h > 280 && h < 320 && s > 0.8 && l > 0.8)) continue;
      const to = recolor(x, y, h, s, l, lum(...c));
      if (to) bytes.writeUInt16LE(0x8000 | ((to[0] >> 3) << 10) | ((to[1] >> 3) << 5) | (to[2] >> 3), at);
    }
  }
  fs.writeFileSync(path.join(client, 'Item', `${next}.dds`), bytes);
}

const NAMES = { barca: 'Barca007', argentina: 'Messi010', miami: 'Miami010', madrid: 'Madrid07' };
for (const [key, K] of Object.entries(KITS)) {
  const tag = NAMES[key];
  for (const g of ['m', 'f']) {
    let flat;
    if (K.open) {
      const json = path.join(tmp, 'mesh.json');
      execFileSync('cmd', ['/c', 'npx', 'tsx', path.join(__dirname, 'front.ts'), path.resolve(client), `Part_${g}CloSoccer02Upper.o3d`, 'Soccer02', tag, json], { cwd: path.join(__dirname, '../..') });
      flat = JSON.parse(fs.readFileSync(json, 'utf8'));
    }
    const out = make(g, K, flat);
    for (const part of ['Upper', 'Foot']) {
      if (!(flat && part === 'Upper')) copyModel(client, `Part_${g}CloSoccer02${part}.o3d`, 'Soccer02', tag);
      fs.writeFileSync(path.join(textureDir, `Part_${g}Clo${tag}${part}.dds`), dxt1(out[part]));
    }
    // the shirt: its white in the stripes, the old print and side lines in the trim
    icon(`Itm_${g}CloSoccer02Suit`, `Itm_${g}Clo${tag}Suit`, (x, y, h, s, v, l) => {
      const stripe = Math.floor(Math.abs(x - 15.5) / 3 + 0.5) % 2 ? K.b : K.a;
      if ((h < 20 || h > 335) && s > 0.2) return shade(stripe, 200, 215);
      return s < 0.35 && v > 0.45 ? shade(stripe, l, 225) : null;
    });
  }
  // one boot icon for both
  icon('Itm_CloSoccer02Boots', `Itm_Clo${tag}Boots`, (x, y, h, s, v, l) =>
    ((h < 20 || h > 320) && s > 0.45 ? shade(K.boot, Math.max(l, 20), 60) : null));
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('soccer_sets: 16 models, 16 textures and 12 icons written');
console.log('--only "*barca007*,*messi010*,*miami010*,*madrid07*"');
