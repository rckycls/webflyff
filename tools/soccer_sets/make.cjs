// Custom (owner 2026-12-15): two soccer sets redesigned from the V15 White Soccer Set (M) and (F): Barcelona RONALDO 7
// and Argentina MESSI 10. Makes their part models, textures and icons in the client folder from the originals there.
// Not in git (game art, public repo), so run this wherever the client folder lacks them:
//
//   node tools/soccer_sets/make.cjs --client <Client> --assets <dist/assets with the original soccer parts>
//   npm run convert -- --client <Client> --only "*barca007*,*messi010*"
//
// The shirt fronts mirror one half onto the other, so a front carries only shapes that read the same both ways.
// Windows only (the letters come from its fonts, lettering.ps1).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseArgs } = require('util');
const P = require('../dodgers_set/paint.cjs');
const { dec, upscale, each, erase, texels, stamp, shade, hsv, lum, dxt1, copyModel } = P;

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
const KITS={
 barca:{name:'RONALDO',num:'n7',a:[0,68,148],b:[160,8,62],w:.052,shorts:[0,56,128],trim:[160,8,62],sock:[0,68,148],band:[160,8,62],boot:[150,10,50],ink:GOLD,edge:[20,20,60]},
 argentina:{name:'MESSI',num:'n10',a:[244,246,248],b:[108,172,222],w:.048,shorts:[28,30,38],trim:WHITE,sock:[244,246,248],band:[108,172,222],boot:GOLD,ink:BLACK,edge:WHITE}};
const outward=(m,t)=>{let d=0;for(let k=0;k<t.w*t.h;k++)if(m.has[k]&&m.pos[k*6+1]>.9)d+=m.pos[k*6+2]*m.pos[k*6+5];if(d<0)for(let k=0;k<t.w*t.h;k++)for(let q=3;q<6;q++)m.pos[k*6+q]*=-1;return m};
const fill=(m,t)=>{for(let it=0;it<12;it++){const add=[];for(let k=0;k<t.w*t.h;k++){if(m.has[k])continue;for(const d of[1,-1,t.w,-t.w])if(m.has[k+d]===1){add.push([k,k+d]);break}}for(const [k,q] of add){m.pos.copyWithin(k*6,q*6,q*6+6);m.has[k]=1}}return m};
const skin=(r,g,b)=>{const [h,s,v]=hsv(r,g,b);return h>8&&h<40&&s>.2&&v>.35};
function make(g,K){const out={};
 {const src=tex(`Part_${g}CloSoccer02Upper.dds`);for(const box of(g==='m'?[[122,0,200,132],[436,20,512,62]]:[[262,112,366,232],[322,35,390,78]]))erase(src,box,(r,gr,b)=>lum(r,gr,b)<205||hsv(r,gr,b)[1]>.2,3);const t=upscale(src,2);const m=outward(fill(texels(glb(g,'upper'),t.w,t.h),t),t);
  const waist=g==='m'?WAIST.m:WAIST.f;
  each(t,(r,gr,b,x,y,i)=>{const k=i/4;if(!m.has[k]||skin(r,gr,b))return;const X=m.pos[k*6],Y=m.pos[k*6+1],[h,s,v]=hsv(r,gr,b),l=lum(r,gr,b);
   if(v<.12&&Y>.9)return;if(g==='f'&&Y>.9&&Math.abs(X)>.15&&(h<45||h>330)&&s>.05)return;const cloth=v>=.55&&s<.3;if(Y>waist||(cloth&&Y>.6)){const stripe=Math.abs(X)>(g==='m'?.145:.13)?(K.name==='MESSI'?1:0):Math.floor(Math.abs(X)/K.w+.5)%2;const col=stripe?K.b:K.a;
    // the old print and side lines take plain cloth's light
    const light=(l<165||s>.22)?218:l;return shade(col,light,232)}
   if((h<15||h>330)&&s>.4)return shade(K.trim,Math.max(l,30),40);
   if(v<.55)return shade(K.shorts,l,46)});
  m.ref=190;
  const back=g==='m'?BACK.m:BACK.f;
  stamp(t,m,{masks:[mask(K.name)],yaw:Math.PI,y:back.name,W:back.nameW*(K.name==='MESSI'?.8:1),arch:.8,fill:K.ink,line:K.edge,o:.0035});
  stamp(t,m,{masks:[mask(K.num)],yaw:Math.PI,y:back.num,W:back.h*(K.num==='n7'?.5:.85),fill:K.ink,line:K.edge,o:.005});
  const front=g==='m'?FRONT.m:FRONT.f;
  {const shield=(y,W,fill,line)=>stamp(t,m,{masks:[mask('shield')],yaw:0,y,W,fill,line,o:.004,facing:.05});const up=g==='m'?1.25:1;
   if(K.name==='RONALDO'){shield(front.y-.012,.034*up,[160,8,62],GOLD);shield(front.y-.012,.012*up,GOLD)}else{shield(front.y-.02,.03*up,K.b,GOLD);stamp(t,m,{masks:[mask('stars')],yaw:0,y:front.y+.014,W:.05*up,fill:GOLD,facing:.05})}}
  out.Upper=t}
 {const src=tex(`Part_${g}CloSoccer02Foot.dds`);const sc=src.w/256;
  erase(src,[10*sc,158*sc,52*sc,188*sc].map(Math.round),(r,gr,b)=>lum(r,gr,b)<170,3);
  const t=upscale(src,2);const m=fill(texels(glb(g,'foot'),t.w,t.h),t);
  each(t,(r,gr,b,x,y,i)=>{const k=i/4;if(skin(r,gr,b))return;const Y=m.has[k]?m.pos[k*6+1]:1,[h,s,v]=hsv(r,gr,b),l=lum(r,gr,b);
   if((h<20||h>320)&&s>.45)return shade(K.boot,Math.max(l,20),45);
   if(Y>FOOT){if(v<.45)return shade(K.band,Math.max(l,60),90);if(s<.2)return shade(K.sock,l,232)}});
  out.Foot=t}
 return out}
const bounds=(g,f)=>{const t=tex(`Part_${g}CloSoccer02Upper.dds`),m=texels(glb(g,'upper'),t.w,t.h);let lo=9,hi=-9;for(let y=0;y<t.h;y++)for(let x=0;x<t.w;x++){const k=y*t.w+x;if(!m.has[k]||!f(x/t.w*512,y/t.h*512))continue;lo=Math.min(lo,m.pos[k*6+1]);hi=Math.max(hi,m.pos[k*6+1])}return[lo,hi]};
const n={m:bounds('m',(x,y)=>x>130&&x<195&&y>62&&y<125),f:bounds('f',(x,y)=>x>275&&x<355&&y>160&&y<222)};
const top={m:bounds('m',(x,y)=>x>135&&x<195&&y>12&&y<50),f:bounds('f',(x,y)=>x>270&&x<358&&y>112&&y<155)};
const sh={m:bounds('m',(x,y)=>x>350&&x<470&&y>100&&y<230),f:bounds('f',(x,y)=>x>20&&x<170&&y>290&&y<450)};
const WAIST={m:.9,f:.86},FOOT=.14;
const BACK={},FRONT={};for(const g of 'mf'){const mid=(a)=>(a[0]+a[1])/2;BACK[g]={name:mid(top[g])-.004,num:mid(n[g])-.004,h:n[g][1]-n[g][0],nameW:g==='m'?.165:.135};FRONT[g]={y:mid(top[g])-.012}}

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

const NAMES = { barca: 'Barca007', argentina: 'Messi010' };
for (const [key, K] of Object.entries(KITS)) {
  const tag = NAMES[key];
  for (const g of ['m', 'f']) {
    const out = make(g, K);
    for (const part of ['Upper', 'Foot']) {
      copyModel(client, `Part_${g}CloSoccer02${part}.o3d`, 'Soccer02', tag);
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
console.log('soccer_sets: 8 models, 8 textures and 6 icons written');
console.log('--only "*barca007*,*messi010*"');
