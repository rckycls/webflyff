// Custom (owner 2026-12-16): weapon skins (Resource kind IK3_WEAPON_SKIN) made from the owner's own 3D files. Makes the
// model, texture and icon of one skin in the client folder from a .glb (Tripo: "retopology", one mesh, one base colour
// picture). The files are not in git (art, public repo), so run this wherever the client folder lacks them:
//
//   node tools/weapon_skins/make.cjs infinity --glb <infinity-gauntlet.glb> --client <Client>
//   npm run convert -- --client <Client> --only "*infinity*"
//
// The item itself is in the outer repo: tools/weapon-fashion/items.cjs. The texture also has a line in
// tools/convert/mip-levels.json.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseArgs } = require('util');
const { dxt1 } = require('../dodgers_set/paint.cjs');

const SIZE = 1024; // texture
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;

/**
 * Infinity Gauntlet. The file is a left hand about 1 unit long: fingers +Y, back of the hand +Z, thumb +X, wrist at y 0.56.
 * A knuckle hangs on the right forearm: fingers -X, back of the hand +Y, thumb +Z (web axes), so it is mirrored.
 * The wrist is widened (`e`) until the character's own fist stays inside in every knuckle motion.
 */
function gauntlet([x, y, z], [nx, ny, nz]) {
  const LENGTH = 0.68, WIDTH = 0.72, THICK = 0.95, WRIST = -0.12;
  const e = Math.exp(-(((y - 0.56) / 0.2) ** 2));
  const back = 1 + 0.5 * e;
  return {
    position: [
      -LENGTH * (y - 0.45) + WRIST,
      THICK * z * (z < 0 ? 1 + 0.62 * e : back),
      WIDTH * x * (1 + (x < 0 ? 0.38 : 0.3) * e) + 0.01,
    ],
    normal: [-ny / LENGTH, nz / (THICK * back), nx / WIDTH],
  };
}

/** Dark brown to pale gold by brightness; a strong colour that is not brown is a stone and keeps its own. */
const GOLD = [[0, [10, 5, 3]], [0.12, [66, 34, 10]], [0.35, [168, 104, 28]], [0.6, [236, 178, 62]], [0.85, [255, 226, 138]], [1, [255, 250, 222]]];
function goldAndStones(c) {
  const max = Math.max(...c);
  const min = Math.min(...c);
  const sat = max > 0 ? (max - min) / max : 0;
  let hue = 0;
  if (max > min) {
    const d = max - min;
    hue = 60 * (max === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4);
  }
  const cool = hue > 70 && hue < 335;
  const stone = clamp((max - (cool ? 55 : 120)) / (cool ? 30 : 60)) * clamp((sat - (cool ? 0.26 : 0.45)) / 0.12)
    * (cool || (hue > 44 && max > 190) || (max > 200 && sat > 0.7) ? 1 : 0);
  const light = ((0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255) ** 0.6;
  let k = 1;
  while (k < GOLD.length - 1 && GOLD[k][0] < light) k++;
  const t = (light - GOLD[k - 1][0]) / (GOLD[k][0] - GOLD[k - 1][0]);
  return c.map((v, q) => {
    const gold = mix(GOLD[k - 1][1][q], GOLD[k][1][q], t);
    return mix(mix(gold, 255 * (v / 255) ** 0.72, 0.15), Math.min(255, v * 1.1), stone);
  });
}

// forces: the ends of the swing trail and of the upgrade glow (web axes), the Bloody Knuckle's.
const SKINS = {
  infinity: {
    name: 'WeaKnuInfinity', place: gauntlet, mirrored: true, paint: goldAndStones,
    forces: [[-0.26, 0.067, 0.1], [-0.295, -0.118, -0.1], [-0.256, 0.07, -0.096], [-0.295, -0.125, 0.087]],
  },
};

/** The one mesh and the base colour picture of a .glb. */
function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${file} is not a .glb`);
  const json = JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)));
  const bin = b.slice(28 + b.readUInt32LE(12));
  const primitives = json.meshes.flatMap((m) => m.primitives);
  if (primitives.length !== 1) throw new Error(`${file} has ${primitives.length} mesh parts, not 1: export it as one`);
  const [prim] = primitives;
  const view = (i) => {
    const v = json.bufferViews[i];
    return { at: v.byteOffset || 0, length: v.byteLength, stride: v.byteStride };
  };
  const read = (i, n) => {
    const a = json.accessors[i];
    const size = { 5126: 4, 5125: 4, 5123: 2 }[a.componentType];
    if (size === undefined) throw new Error(`${file}: number format ${a.componentType} is not supported`);
    const { at, stride = size * n } = view(a.bufferView);
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, q) => {
      const p = at + (a.byteOffset || 0) + k * stride + q * size;
      return a.componentType === 5126 ? bin.readFloatLE(p) : size === 4 ? bin.readUInt32LE(p) : bin.readUInt16LE(p);
    }));
  };
  const texture = json.materials[prim.material].pbrMetallicRoughness.baseColorTexture.index;
  const image = view(json.images[json.textures[texture].source].bufferView);
  return {
    positions: read(prim.attributes.POSITION, 3), normals: read(prim.attributes.NORMAL, 3),
    uvs: read(prim.attributes.TEXCOORD_0, 2), indices: read(prim.indices, 1).map(([i]) => i),
    picture: bin.slice(image.at, image.at + image.length),
  };
}

/** The picture at SIZE x SIZE, its empty black filled from the edges (no dark seams), then painted. RGBA. */
function texture(picture, paint) {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skin-')), 'picture');
  fs.writeFileSync(tmp, picture);
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', tmp, '-vf', `scale=${SIZE}:${SIZE}:flags=area`,
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e8 });
  fs.rmSync(path.dirname(tmp), { recursive: true });
  const rgb = Float32Array.from(raw);
  let full = Uint8Array.from({ length: SIZE * SIZE }, (_, i) => (raw[3 * i] + raw[3 * i + 1] + raw[3 * i + 2] > 9 ? 1 : 0));
  for (let round = 0; round < 10; round++) {
    const next = full.slice();
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (full[i]) continue;
      const x = i % SIZE;
      const near = [x > 0 && i - 1, x < SIZE - 1 && i + 1, i >= SIZE && i - SIZE, i < SIZE * (SIZE - 1) && i + SIZE]
        .filter((q) => q !== false && full[q]);
      if (near.length === 0) continue;
      for (let c = 0; c < 3; c++) rgb[3 * i + c] = near.reduce((s, q) => s + rgb[3 * q + c], 0) / near.length;
      next[i] = 1;
    }
    full = next;
  }
  const px = Buffer.alloc(SIZE * SIZE * 4, 255);
  for (let i = 0; i < SIZE * SIZE; i++)
    paint([rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2]]).forEach((v, c) => { px[4 * i + c] = clamp(Math.round(v), 0, 255); });
  return { w: SIZE, h: SIZE, px };
}

/** A version 22 .o3d with one two-sided mesh (layout: packages/formats/src/model/o3d.ts). `mesh` is in web axes. */
function o3d(name, mesh, forces) {
  const engine = ([x, y, z]) => [x, y, -z];
  const out = [];
  const i32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((n, i) => b.writeInt32LE(n, 4 * i)); out.push(b); };
  const f32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((n, i) => b.writeFloatLE(n, 4 * i)); out.push(b); };
  const u16 = (v) => { const b = Buffer.alloc(2 * v.length); v.forEach((n, i) => b.writeUInt16LE(n, 2 * i)); out.push(b); };
  const points = mesh.positions.map(engine);
  const box = [Math.min, Math.max].flatMap((pick) => [0, 1, 2].map((k) => pick(...points.map((p) => p[k]))));
  // one entry per place; the vertices split them by normal and uv
  const places = new Map();
  const place = points.map((p) => {
    const key = p.join();
    if (!places.has(key)) places.set(key, places.size);
    return places.get(key);
  });
  const list = [...places.keys()].flatMap((key) => key.split(',').map(Number));
  const triangles = mesh.indices.length / 3;

  const file = `Item_${name}.o3d`;
  out.push(Buffer.from([file.length]), Buffer.from(file, 'latin1').map((c) => c ^ 0xcd));
  i32(22, 1);
  f32(...forces.flatMap(engine), 0, 0);
  out.push(Buffer.alloc(16));
  f32(...box, 0.5);
  i32(0, 0, 0, 0, 0); // frames, events, collision, lod, bones
  i32(1, 1); // pool, objects
  i32(0, 0, 0, -1); // normal object, no bones, id 0, no parent
  f32(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  f32(...box);
  i32(0, 0, 0);
  out.push(Buffer.alloc(28));
  i32(places.size, points.length, triangles, mesh.indices.length);
  f32(...list);
  f32(...points.flatMap((p, i) => [...p, ...engine(mesh.normals[i]), ...mesh.uvs[i]]));
  // the web order is the engine's with two corners swapped
  u16(mesh.indices.map((_, i) => mesh.indices[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]));
  u16(place);
  i32(0); // physique
  i32(1, 1);
  f32(1, 1, 1, 0, 1, 1, 1, 0, 0.9, 0.9, 0.9, 0, 0, 0, 0, 0, 0);
  const dds = Buffer.from(`Item_${name}.dds\0`, 'latin1');
  i32(dds.length);
  out.push(dds);
  i32(1, 0, triangles, 0, 4, 255, 0); // one block: all triangles, XE_2SIDE, opaque
  out.push(Buffer.alloc(28 * 4));
  return Buffer.concat(out);
}

/**
 * The bag picture: the back of the hand, fingers up, 32x32 on the client's magenta colour key. A stone is only 2 or 3 pixels
 * wide here, so its colour counts for more than the gold around it.
 */
function icon(mesh, tex) {
  const W = 32, F = 10, N = W * F;
  const turn = (p) => [-p[2], p[0], p[1]]; // right, down, towards the eye
  const pts = mesh.positions.map(turn);
  const [x0, y0] = [0, 1].map((k) => Math.min(...pts.map((p) => p[k])));
  const [x1, y1] = [0, 1].map((k) => Math.max(...pts.map((p) => p[k])));
  const scale = (N * 30) / 32 / Math.max(x1 - x0, y1 - y0);
  const at = (p) => [(p[0] - (x0 + x1) / 2) * scale + N / 2, (p[1] - (y0 + y1) / 2) * scale + N / 2, p[2]];
  const depth = new Float32Array(N * N).fill(-Infinity);
  const rgb = new Float32Array(N * N * 3);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => mesh.indices[t + k]);
    const [a, b, c] = v.map((i) => at(pts[i]));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(N - 1, Math.max(a[1], b[1], c[1])); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(N - 1, Math.max(a[0], b[0], c[0])); x++) {
        const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
        const w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
        const w = [w0, w1, 1 - w0 - w1];
        if (Math.min(...w) < 0) continue;
        const z = w[0] * a[2] + w[1] * b[2] + w[2] * c[2];
        if (z <= depth[y * N + x]) continue;
        depth[y * N + x] = z;
        const [u, s] = [0, 1].map((k) => clamp(v.reduce((sum, i, q) => sum + w[q] * mesh.uvs[i][k], 0), 0, 0.9999));
        const n = [0, 1, 2].map((k) => v.reduce((sum, i, q) => sum + w[q] * mesh.normals[i][k], 0));
        const lit = 0.6 + 0.55 * clamp((0.8 * n[1] - 0.3 * n[0] - 0.4 * n[2]) / (Math.hypot(...n) || 1));
        const from = (Math.floor(s * tex.h) * tex.w + Math.floor(u * tex.w)) * 4;
        for (let k = 0; k < 3; k++) rgb[(y * N + x) * 3 + k] = Math.min(255, tex.px[from + k] * lit);
      }
  }
  const head = Buffer.alloc(128);
  head.write('DDS ', 0);
  for (const [o, v] of [[4, 124], [8, 0x81007], [12, W], [16, W], [20, W * W * 2], [76, 32], [80, 0x41], [88, 16],
    [92, 0x7c00], [96, 0x3e0], [100, 0x1f], [104, 0x8000], [108, 0x1000]]) head.writeUInt32LE(v, o);
  const px = Buffer.alloc(W * W * 2);
  for (let i = 0; i < W * W; i++) {
    const sum = [0, 0, 0];
    let hit = 0;
    let weight = 0;
    for (let q = 0; q < F * F; q++) {
      const from = (Math.floor(i / W) * F + Math.floor(q / F)) * N + (i % W) * F + (q % F);
      if (depth[from] === -Infinity) continue;
      hit++;
      const [r, g, b] = rgb.subarray(from * 3, from * 3 + 3);
      const w = b > r * 0.75 || g > r * 1.05 || (r > 150 && g < r * 0.45) ? 6 : 1; // a stone
      weight += w;
      for (let k = 0; k < 3; k++) sum[k] += w * rgb[from * 3 + k];
    }
    const [r, g, b] = hit * 2 < F * F ? [255, 0, 255] : sum.map((v) => clamp((v / weight - 128) * 1.2 + 128, 0, 255));
    px.writeUInt16LE(0x8000 | (Math.round((r * 31) / 255) << 10) | (Math.round((g * 31) / 255) << 5) | Math.round((b * 31) / 255), i * 2);
  }
  return Buffer.concat([head, px]);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { glb: { type: 'string' }, client: { type: 'string' } } });
const skin = SKINS[positionals[0]];
if (!skin || !values.glb || !values.client) throw new Error(`usage: make.cjs <${Object.keys(SKINS).join('|')}> --glb <file> --client <Client>`);

const source = readGlb(values.glb);
const placed = source.positions.map((p, i) => skin.place(p, source.normals[i]));
const mesh = {
  positions: placed.map((v) => v.position.map(Math.fround)),
  normals: placed.map(({ normal }) => { const l = Math.hypot(...normal) || 1; return normal.map((v) => v / l); }),
  uvs: source.uvs,
  indices: skin.mirrored ? source.indices.map((_, i, all) => all[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) : source.indices,
};
const tex = texture(source.picture, skin.paint);
const write = (dir, file, bytes) => {
  const to = path.join(values.client, dir, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, bytes);
  console.log(`${file}: ${bytes.length} bytes`);
};
write('Model', `Item_${skin.name}.o3d`, o3d(skin.name, mesh, skin.forces));
write('Model/TextureMid', `Item_${skin.name}.dds`, dxt1(tex));
write('Item', `Itm_${skin.name}.dds`, icon(mesh, tex));
console.log(`${mesh.positions.length} points, ${mesh.indices.length / 3} triangles`);
