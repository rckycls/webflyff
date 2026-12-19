// Matte jet black with the skin kept (make.cjs).
'use strict';
const { hsv, areas } = require('../dodgers_set/paint.cjs');
const isKey=(r,g,b)=>r>200&&b>200&&g<80&&Math.abs(r-b)<50;
const isSkinColour=(r,g,b)=>{const [h,s,v]=hsv(r,g,b);return h>=6&&h<=29&&s>=0.14&&s<=0.58&&v>=0.46};
/** 1 where the texel is skin: the skin colour, small flecks dropped, small gaps (finger lines) closed; `no`/`yes` are [x0,y0,x1,y1] in 0..1. */
/** Outlines that stay as they were: skin, drawn by hand where colour cannot tell it from cloth. `cut` boxes are not. */
function keepInside(c, t, polys, cut) {
  const { w, h, px } = t;
  for (const poly of polys) {
    const P = poly.map(([x, y]) => [x * w, y * h]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let inside = false;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
          const [ax, ay] = P[i];
          const [bx, by] = P[j];
          if ((ay > y + 0.5) !== (by > y + 0.5) && x + 0.5 < ((bx - ax) * (y + 0.5 - ay)) / (by - ay) + ax) inside = !inside;
        }
        const k = (y * w + x) * 4;
        const [, sat] = hsv(px[k], px[k + 1], px[k + 2]);
        const ground = sat > 0.6; // never a colour stronger than skin: the pink or red ground, a gold trim
        const cloth = cut.some(([a, b, d, e]) => x >= a * w && x < d * w && y >= b * h && y < e * h);
        if (inside && !ground && !cloth) c[y * w + x] = 1;
      }
    }
  }
}

/** A highlight inside skin is too pale to pass for skin: every small pale spot with skin all round it is skin. */
function fillHighlights(c, t) {
  const { w, h, px } = t;
  const seen = new Uint8Array(w * h);
  for (let at = 0; at < w * h; at++) {
    if (c[at] || seen[at]) continue;
    const spot = [at];
    seen[at] = 1;
    let edge = false;
    for (let i = 0; i < spot.length; i++) {
      const k = spot[i];
      const x = k % w;
      const y = (k / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
        if (q >= 0 && q < w * h && !c[q] && !seen[q]) {
          seen[q] = 1;
          spot.push(q);
        }
      }
    }
    if (edge || spot.length > w * h * 0.01) continue;
    const pale = spot.filter((k) => hsv(px[k * 4], px[k * 4 + 1], px[k * 4 + 2])[2] > 0.7).length;
    if (pale > spot.length * 0.7) for (const k of spot) c[k] = 1;
  }
}

function skinMask(t,{no=[],yes=[],min=0.0015,off=false,only=null,poly=null,vmin=0,smax=1,keep=null,cut=[]}={}){
  const {w,h,px}=t,m=new Uint8Array(w*h);if(off){if(keep)keepInside(m,t,keep,cut);return m}
  const inBox=(list,x,y)=>list.some(([a,b,c,d])=>x>=a*w&&x<c*w&&y>=b*h&&y<d*h);
  const skinHere=vmin?(r,g,b)=>{const [,s,v]=hsv(r,g,b);return isSkinColour(r,g,b)&&v>=vmin&&s<=smax}:isSkinColour;
  const size=areas(t,skinHere);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x;if(size[k]>=Math.max(12,w*h*min)&&!inBox(no,x,y))m[k]=1}
  // close: grow twice, shrink twice; skin-hued shadows next to skin join it
  const step=(src,grow)=>{const o=Uint8Array.from(src);for(let k=0;k<w*h;k++){const near=[k-1,k+1,k-w,k+w].filter(q=>q>=0&&q<w*h);if(grow?!src[k]&&near.some(q=>src[q]):src[k]&&near.some(q=>!src[q]))o[k]=grow?1:0}return o};
  let c=step(step(step(step(m,true),true),false),false);
  for(let it=0;it<(vmin?0:3);it++){const n=Uint8Array.from(c);for(let k=0;k<w*h;k++){if(c[k])continue;const [hu,s,v]=hsv(px[k*4],px[k*4+1],px[k*4+2]);if(hu>=2&&hu<=30&&s>=0.15&&s<=0.66&&v>=0.36&&[k-1,k+1,k-w,k+w].some(q=>c[q])&&!inBox(no,k%w,(k/w)|0))n[k]=1}c=n}
  if(!vmin)fillHighlights(c,t);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(inBox(yes,x,y))c[y*w+x]=1;if(inBox(no,x,y)||(only&&!inBox(only,x,y)))c[y*w+x]=0}
  if(poly){const P=poly.map(([x,y])=>[x*w,y*h]);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let inside=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const [ax,ay]=P[i],[bx,by]=P[j];if((ay>y+.5)!==(by>y+.5)&&x+.5<(bx-ax)*(y+.5-ay)/(by-ay)+ax)inside=!inside}if(inside)c[y*w+x]=0;else if(isSkinColour(px[(y*w+x)*4],px[(y*w+x)*4+1],px[(y*w+x)*4+2]))c[y*w+x]=1}}
  if(keep)keepInside(c,t,keep,cut);
  return c;
}
function blur(L,w,h,r){const pass=(src,dx,dy,n,m)=>{const o=new Float32Array(src.length);for(let a=0;a<m;a++){let s=0,c=0;const at=i=>dy?i*w+a:a*w+i;for(let i=0;i<=r&&i<n;i++){s+=src[at(i)];c++}for(let i=0;i<n;i++){o[at(i)]=s/c;if(i+r+1<n){s+=src[at(i+r+1)];c++}if(i-r>=0){s-=src[at(i-r)];c--}}}return o};return pass(pass(L,1,0,w,h),0,1,h,w)}
/**
 * Matte jet black in place: the colour goes, the overall brightness is pressed into a narrow dark range (soft shading, no
 * shine), and each texel keeps part of its difference from its surroundings, so seams, folds, trims and embroidery stay.
 * Skin (mask) and the magenta cut-out stay as they are.
 */
function matte(t,mask,{base=6,gain=40,detail=0.75,top=105}={}){
  const {w,h,px}=t,L=new Float32Array(w*h);let sum=0,n=0;const skip=new Uint8Array(w*h);
  for(let k=0;k<w*h;k++){const r=px[k*4],g=px[k*4+1],b=px[k*4+2];L[k]=0.3*r+0.59*g+0.11*b;skip[k]=(mask[k]||isKey(r,g,b)||px[k*4+3]<128)?1:0;if(!skip[k]){sum+=L[k];n++}}
  const mean=n?sum/n:0,F=Float32Array.from(L,(v,k)=>skip[k]?mean:v),B=blur(F,w,h,Math.max(2,Math.round(w/64)));
  for(let k=0;k<w*h;k++){if(skip[k])continue;
    let v=base+gain*(L[k]/255)**1.2+detail*(L[k]-B[k]);
    v=Math.max(2,Math.min(top,v));
    px[k*4]=px[k*4+1]=px[k*4+2]=Math.round(Math.round((v*31)/255)*(255/31));
  }
}
module.exports = { skinMask, matte };

// hats and shoes with no bare skin: brown hair and leather there are not skin
const SKIN_HEADWEAR=['part_mclophilippines01cap.dds','part_fcloindian01cap.dds'];
const SKIN_SHOES=['part_mclomartialart01foot.dds','part_fclochinese01foot.dds','part_fclochinese01upper.dds','part_fclothailand01foot.dds','part_fclophilippines01foot.dds','part_fclochile01foot.dds'];
module.exports.ruleFor=(name,rules)=>{const n=name.toLowerCase();if(rules[n])return rules[n];if(/(cap|hat)\.dds$/.test(n)&&!SKIN_HEADWEAR.includes(n))return{off:true};if(/(foot|boots)\.dds$/.test(n)&&!SKIN_SHOES.includes(n))return{off:true};return{}};
