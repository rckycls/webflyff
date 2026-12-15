// Reading the client's textures and models, and painting on a model in 3D (make.cjs). Letters are placed in the
// model's own space, so they read right whatever way the texture is laid out.
'use strict';
const fs = require('fs');
const path = require('path');
function dec(b){const h=b.readUInt32LE(12),w=b.readUInt32LE(16);let o=128;const px=Buffer.alloc(w*h*4);
const c565=v=>[(v>>11)*255/31|0,((v>>5)&63)*255/63|0,(v&31)*255/31|0];
for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){const a=b.readUInt16LE(o),c=b.readUInt16LE(o+2),bits=b.readUInt32LE(o+4);o+=8;
const p=c565(a),q=c565(c);const t=[p,q,a>c?p.map((v,i)=>(2*v+q[i])/3|0):p.map((v,i)=>(v+q[i])>>1),a>c?p.map((v,i)=>(v+2*q[i])/3|0):[0,0,0]];
for(let j=0;j<16;j++){const X=x+(j%4),Y=y+(j>>2);if(X>=w||Y>=h)continue;const k=(bits>>>(2*j))&3;const d=(Y*w+X)*4;px[d]=t[k][0];px[d+1]=t[k][1];px[d+2]=t[k][2];px[d+3]=a<=c&&k===3?0:255;}}
return{w,h,px}}
function load(f){const b=fs.readFileSync(f);const n=b.readUInt32LE(12);const j=JSON.parse(b.slice(20,20+n));return{j,bin:b.slice(28+n)}}
function acc({j,bin},i){const a=j.accessors[i],v=j.bufferViews[a.bufferView];const c={VEC2:2,VEC3:3,VEC4:4,SCALAR:1}[a.type];const s=a.componentType===5126?4:a.componentType===5123?2:a.componentType===5125?4:1;const stride=v.byteStride||c*s;const o=(v.byteOffset||0)+(a.byteOffset||0);const out=[];for(let k=0;k<a.count;k++){const r=[];for(let q=0;q<c;q++){const p=o+k*stride+q*s;r.push(a.componentType===5126?bin.readFloatLE(p):a.componentType===5123?bin.readUInt16LE(p):a.componentType===5125?bin.readUInt32LE(p):bin.readUInt8(p))}out.push(r)}return out}
const BLUE=[0,90,156],DEEP=[8,62,118],WHITE=[244,246,248],RED=[200,28,46];
const hsv=(r,g,b)=>{const M=Math.max(r,g,b),m=Math.min(r,g,b),d=M-m;let h=0;if(d){h=M===r?((g-b)/d+6)%6:M===g?(b-r)/d+2:(r-g)/d+4;h*=60}return[h,M?d/M:0,M/255]};
const lum=(r,g,b)=>.3*r+.59*g+.11*b;
function upscale(t,f){const w=t.w*f,h=t.h*f,px=Buffer.alloc(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const X=Math.max(0,(x+.5)/f-.5),Y=Math.max(0,(y+.5)/f-.5),x0=X|0,y0=Y|0,x1=Math.min(t.w-1,x0+1),y1=Math.min(t.h-1,y0+1),fx=X-x0,fy=Y-y0;const wt=[(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy],at=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(([a,b])=>(b*t.w+a)*4);let sa=0;for(let q=0;q<4;q++)sa+=wt[q]*t.px[at[q]+3];px[(y*w+x)*4+3]=sa;for(let c=0;c<3;c++){let v=0;for(let q=0;q<4;q++)v+=wt[q]*t.px[at[q]+3]*t.px[at[q]+c];px[(y*w+x)*4+c]=sa>0?v/sa:0}}return{w,h,px}}
function each(t,fn){for(let y=0;y<t.h;y++)for(let x=0;x<t.w;x++){const i=(y*t.w+x)*4,p=t.px;const c=fn(p[i],p[i+1],p[i+2],x,y,i);if(c){p[i]=c[0];p[i+1]=c[1];p[i+2]=c[2]}}}
// shade: keep the painted folds of the source, in a new colour
const shade=(col,l,ref)=>{const k=l/ref;return col.map(v=>Math.max(0,Math.min(255,k<=1?v*(0.25+0.75*k):v+(255-v)*(k-1)*.6)))};
// erase old letters: mask by colour inside a box, grow, fill from the surroundings
function erase(t,[x0,y0,x1,y1],test,grow=3){const {w,px}=t;let m=new Set();for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*w+x)*4;if(test(px[i],px[i+1],px[i+2]))m.add(y*w+x)}
for(let g=0;g<grow;g++){const n=new Set(m);for(const k of m)for(const d of[1,-1,w,-w])n.add(k+d);m=n}
let left=[...m];const todo=new Set(m);while(left.length){const set=[];for(const k of left){let r=0,g=0,b=0,n=0;for(const d of[1,-1,w,-w,w+1,w-1,-w+1,-w-1]){const q=k+d;if(!todo.has(q)){r+=px[q*4];g+=px[q*4+1];b+=px[q*4+2];n++}}if(n>=3)set.push([k,r/n,g/n,b/n])}if(!set.length)break;for(const [k,r,g,b] of set){px[k*4]=r;px[k*4+1]=g;px[k*4+2]=b;todo.delete(k)}left=left.filter(k=>todo.has(k))}
for(let it=0;it<60;it++)for(const k of m)for(let c=0;c<3;c++)px[k*4+c]=(px[(k-1)*4+c]+px[(k+1)*4+c]+px[(k-w)*4+c]+px[(k+w)*4+c])/4}
// connected areas of a colour, with their sizes
function areas(t,test){const {w,h,px}=t,size=new Int32Array(w*h),seen=new Uint8Array(w*h);for(let k=0;k<w*h;k++){if(seen[k]||!test(px[k*4],px[k*4+1],px[k*4+2]))continue;const st=[k],all=[];seen[k]=1;while(st.length){const c=st.pop();all.push(c);for(const q of[c-1,c+1,c-w,c+w])if(q>=0&&q<w*h&&!seen[q]&&test(px[q*4],px[q*4+1],px[q*4+2])){seen[q]=1;st.push(q)}}for(const c of all)size[c]=all.length}return size}
// 3D position + normal of every texel
function texels(file,w,h){const g=load(file);return texelsOf(g.j.meshes[0].primitives.map(pr=>({P:acc(g,pr.attributes.POSITION),N:acc(g,pr.attributes.NORMAL),U:acc(g,pr.attributes.TEXCOORD_0),I:acc(g,pr.indices).map(a=>a[0])})),w,h)}
function texelsOf(meshes,w,h){const pos=new Float32Array(w*h*6),has=new Uint8Array(w*h);for(const {P,N,U,I} of meshes){for(let t=0;t<I.length;t+=3){const v=[0,1,2].map(k=>({x:U[I[t+k]][0]*w,y:U[I[t+k]][1]*h,p:[...P[I[t+k]],...N[I[t+k]]]}));const [a,b,c]=v,ar=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y);if(Math.abs(ar)<1e-9)continue;
for(let y=Math.floor(Math.min(a.y,b.y,c.y))-1;y<=Math.max(a.y,b.y,c.y)+1;y++)for(let x=Math.floor(Math.min(a.x,b.x,c.x))-1;x<=Math.max(a.x,b.x,c.x)+1;x++){if(x<0||y<0||x>=w||y>=h)continue;const px=x+.5,py=y+.5,w0=((b.x-px)*(c.y-py)-(c.x-px)*(b.y-py))/ar,w1=((c.x-px)*(a.y-py)-(a.x-px)*(c.y-py))/ar,w2=1-w0-w1;const inside=w0>=0&&w1>=0&&w2>=0;if(!inside&&(Math.min(w0,w1,w2)<-.15||has[y*w+x]))continue;for(let q=0;q<6;q++)pos[(y*w+x)*6+q]=w0*a.p[q]+w1*b.p[q]+w2*c.p[q];has[y*w+x]=1}}}return{pos,has}}
// athletic block letters on a 4x6 grid
const rect=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const G={O:{ring:[[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1]],rect(1.15,1.15,2.85,4.85)]},
H:{add:[rect(0,0,1.2,6),rect(2.8,0,4,6),rect(1,2.45,3,3.55)]},T:{add:[rect(0,4.85,4,6),rect(1.4,0,2.6,5)]},
A:{ring:[[[0,0],[1.2,0],[1.2,1.9],[2.8,1.9],[2.8,0],[4,0],[4,5],[3,6],[1,6],[0,5]],rect(1.2,3,2.8,4.85)]},
N:{add:[rect(0,0,1.15,6),rect(2.85,0,4,6),[[0,6],[1.35,6],[4,0],[2.65,0]]]},I:{add:[rect(1.3,0,2.7,6),rect(.5,0,3.5,1),rect(.5,5,3.5,6)]},
1:{add:[rect(1.6,0,3,6),[[.3,4.1],[1.7,6],[1.7,4.4],[1,3.5]],rect(.6,0,4,1.1)]},7:{add:[rect(0,4.8,4,6),[[4,6],[4,4.8],[2.4,0],[.9,0],[2.6,5]]]}};
const inPoly=(p,x,y)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>y)!==(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c;return c};
const inGlyph=(g,x,y)=>g.ring?inPoly(g.ring[0],x,y)&&!inPoly(g.ring[1],x,y):g.add.some(p=>inPoly(p,x,y));
// text centred at (0,0), height H
function textHit(str,H,u,v){const s=H/6,gw=4*s,gap=1*s,W=str.length*gw+(str.length-1)*gap;let x=u+W/2;const y=v+H/2;if(x<-H||x>W+H||y<-H||y>2*H)return false;const n=Math.floor(x/(gw+gap));if(n<0||n>=str.length)return false;x-=n*(gw+gap);return x>=0&&x<=gw&&inGlyph(G[str[n]],x/s,y/s)}
const grown=(str,H,u,v,o)=>{for(let a=0;a<12;a++)if(textHit(str,H,u+o*Math.cos(a*Math.PI/6),v+o*Math.sin(a*Math.PI/6)))return true;return textHit(str,H,u,v)};
// paint text onto the model as seen from a given side
function decal(t,m,{str,yaw,y,h,cx=0,arch=0,fill,line,o=h*.09,maxX=1,minX=-1,facing=.2}){const c=Math.cos(yaw),s=Math.sin(yaw),d=[-s,0,c];for(let k=0;k<t.w*t.h;k++){if(!m.has[k])continue;const p=m.pos.subarray(k*6,k*6+6);const n=Math.hypot(p[3],p[4],p[5]);if((p[3]*d[0]+p[5]*d[2])/n<facing)continue;if(p[0]>maxX||p[0]<minX)continue;const u=p[0]*c+p[2]*s-cx,v=p[1]-y+arch*u*u;if(Math.abs(v)>h||Math.abs(u)>.4)continue;
// 3x3 samples for a smooth edge
let cf=0,cl=0;const step=h/70;for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){if(textHit(str,h,u+i*step,v+j*step))cf++;else if(line&&grown(str,h,u+i*step,v+j*step,o))cl++}if(!cf&&!cl)continue;const i4=k*4,l=Math.min(1.08,.55+.45*lum(t.px[i4],t.px[i4+1],t.px[i4+2])/(m.ref||120));const rest=9-cf-cl;for(let q=0;q<3;q++)t.px[i4+q]=Math.min(255,(cf*fill[q]*l+cl*(line?line[q]:0)*l+rest*t.px[i4+q])/9)}}
// a text drawn by lettering.ps1, cropped to its letters
function mask(file){const b=fs.readFileSync(file),o=b.readUInt32LE(10),W=b.readInt32LE(18),H=b.readInt32LE(22),row=(W*3+3)&~3;const at=(x,y)=>b[o+(H>0?H-1-y:y)*row+x*3];let x0=W,x1=0,y0=Math.abs(H),y1=0;for(let y=0;y<Math.abs(H);y++)for(let x=0;x<W;x++)if(at(x,y)>127){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}return{w:x1-x0+1,h:y1-y0+1,hit:(x,y)=>x>=0&&y>=0&&x<=x1-x0&&y<=y1-y0&&at((x0+x)|0,(y0+y)|0)>127}}
// like decal(), but the shape is a mask of width W (metres on the model); layers paint in order
function stamp(t,m,{masks,yaw,y,W,cx=0,arch=0,slope=0,fill,line,o,facing=.2,minX=-1,maxX=1}){const c=Math.cos(yaw),s=Math.sin(yaw),d=[-s,0,c];const M=masks[0].mask,k0=M.w/W,H=M.h/k0;o=o??H*.09;
const hit=(u,v)=>masks.some(l=>l.mask.hit((u-(l.dx||0))*k0+l.mask.w/2,l.mask.h/2-(v-(l.dy||0))*k0));
const near=(u,v)=>{for(let a=0;a<12;a++)if(hit(u+o*Math.cos(a*Math.PI/6),v+o*Math.sin(a*Math.PI/6)))return true;return false};
for(let k=0;k<t.w*t.h;k++){if(!m.has[k])continue;const p=m.pos.subarray(k*6,k*6+6),n=Math.hypot(p[3],p[4],p[5]);if((p[3]*d[0]+p[5]*d[2])/n<facing||p[0]>maxX||p[0]<minX)continue;const u=p[0]*c+p[2]*s-cx,v=p[1]-y+arch*u*u-slope*u;if(Math.abs(u)>W*.8+o||Math.abs(v)>H+o)continue;let cf=0,cl=0;const step=W/M.w*3;for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const a=u+i*step*.5,b=v+j*step*.5;if(hit(a,b))cf++;else if(line&&near(a,b))cl++}if(!cf&&!cl)continue;const i4=k*4,sh=Math.max(.6,Math.min(1.06,.55+.45*lum(t.px[i4],t.px[i4+1],t.px[i4+2])/(m.ref||120))),rest=9-cf-cl;for(let q=0;q<3;q++)t.px[i4+q]=Math.min(255,(cf*fill[q]*sh+cl*(line?line[q]:0)*sh+rest*t.px[i4+q])/9)}}
module.exports={dec,upscale,each,erase,areas,texels,decal,stamp,mask,shade,hsv,lum,BLUE,DEEP,WHITE,RED};

/**
 * DXT1 with its mip chain: each 4x4 block's ends are its two most different colours along its main axis. The image's
 * alpha is kept as DXT1's 1 bit (the client's armors, weapons and wings cut their shapes out with it): a texel with alpha
 * below 128 is the transparent black of a block in 3-colour mode (colour0 <= colour1, index 3), as the original files have it.
 */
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
        const clear = [];
        for (let j = 0; j < 16; j++) {
          const x = Math.min(t.w - 1, bx * 4 + (j % 4));
          const y = Math.min(t.h - 1, by * 4 + (j >> 2));
          const i = (y * t.w + x) * 4;
          const hole = t.px[i + 3] < 128;
          clear.push(hole);
          if (!hole) px.push([t.px[i], t.px[i + 1], t.px[i + 2]]);
        }
        const holes = clear.filter(Boolean).length;
        if (px.length === 0) px.push([0, 0, 0]);
        const mean = [0, 1, 2].map((c) => px.reduce((s, p) => s + p[c], 0) / px.length);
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
        let a = to565(sorted[sorted.length - 1]);
        let b = to565(sorted[0]);
        // 4 colours when a > b; with holes the ends are the other way round (3 colours and the hole)
        if (holes === 0 ? a < b : a > b) [a, b] = [b, a];
        if (holes === 0 && a === b) b = a; // flat: the decoder reads colour0 <= colour1 and takes index 0 as colour0
        const p0 = from565(a);
        const p1 = from565(b);
        const palette = holes === 0 ? [p0, p1, p0.map((v, c) => (2 * v + p1[c]) / 3), p0.map((v, c) => (v + 2 * p1[c]) / 3)]
          : [p0, p1, p0.map((v, c) => (v + p1[c]) / 2)];
        let bits = 0;
        let seen = 0;
        clear.forEach((hole, j) => {
          if (hole) { bits |= 3 << (2 * j); return; }
          const p = px[seen++];
          const far = palette.map((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);
          bits |= far.indexOf(Math.min(...far)) << (2 * j);
        });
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
        const g = (dx, dy, c) => t.px[(Math.min(t.h - 1, y * 2 + dy) * t.w + Math.min(t.w - 1, x * 2 + dx)) * 4 + c];
        const quad = [[0, 0], [1, 0], [0, 1], [1, 1]];
        const alpha = quad.reduce((s, [dx, dy]) => s + g(dx, dy, 3), 0);
        half[(y * w + x) * 4 + 3] = alpha / 4;
        for (let c = 0; c < 3; c++) {
          half[(y * w + x) * 4 + c] = alpha === 0 ? 0 : quad.reduce((s, [dx, dy]) => s + g(dx, dy, c) * g(dx, dy, 3), 0) / alpha;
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

/** A client model under a new name: its own name (stored XOR 0xcd) and its textures' names, `old` to `next` (one length). */
function copyModel(client, from, old, next) {
  if (old.length !== next.length) throw new Error(`${old} and ${next} differ in length`);
  const bytes = fs.readFileSync(path.join(client, 'Model', from));
  const out = Buffer.from(bytes);
  for (const key of [0, 0xcd]) {
    const find = Buffer.from(old, 'latin1').map((b) => b ^ key);
    const put = Buffer.from(next, 'latin1').map((b) => b ^ key);
    for (let at = bytes.indexOf(find); at >= 0; at = bytes.indexOf(find, at + 1)) out.set(put, at);
  }
  fs.writeFileSync(path.join(client, 'Model', from.replace(old, next)), out);
}
Object.assign(module.exports, { dxt1, copyModel, texelsOf });
