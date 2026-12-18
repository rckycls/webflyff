// Custom (owner 2026-12-16): weapon skins (Resource kind IK3_WEAPON_SKIN) made from the owner's own 3D files. Makes the
// model, texture and icon of one skin in the client folder from a .glb (Tripo: "retopology", one mesh, one base colour
// picture). The files are not in git (art, public repo), so run this wherever the client folder lacks them:
//
//   node tools/weapon_skins/make.cjs infinity --glb <infinity-gauntlet.glb> --client <Client>
//   npm run convert -- --client <Client> --only "*infinity*"
//
// --look <picture.png>: the owner's reference picture of the weapon on a white ground sets its colours (look.cjs).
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
const { matchLook } = require('./look.cjs');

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

/**
 * Kasaka's Venom Fang. The file is a sword 1 unit long standing on its pommel: blade +Y, hand guard +X, claws on both
 * faces (Z), the middle of the grip near y 0.23. A one-handed sword lies along the hand's +X with the grip at the origin
 * (web axes), its width on Z: the axes are turned round, nothing is mirrored.
 */
function fang([x, y, z], [nx, ny, nz]) {
  const SIZE_UP = 1.15, GRIP = 0.23;
  return { position: [SIZE_UP * (y - GRIP), SIZE_UP * z, SIZE_UP * x], normal: [ny, nz, nx] };
}

/**
 * A weapon whose file lies on its side in the XY plane, `angle` degrees from +X along the grip towards the head, through
 * `centre`. It is turned in that plane to the axes of a sword (along the hand's +X, width on Z), with the point `grip` along
 * the line at the origin, and made `size` times as large. `flip` -1 turns it half round the grip (guard or blade to the other side).
 */
const lying = ({ angle, centre, grip, size, flip = 1 }) => ([x, y, z], [nx, ny, nz]) => {
  const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180);
  const turn = (a, b, depth) => [a * c + b * s, flip * depth, flip * (a * s - b * c)]; // along, thickness, across
  const [along, thick, across] = turn(x - centre[0], y - centre[1], z);
  return { position: [size * (along - grip), size * thick, size * across], normal: turn(nx, ny, nz) };
};

// Venom Fang Dagger: the hand guard is up and to the right; a little shorter than a sword.
const dagger = lying({ angle: 147.3, centre: [0.226, 0.206], grip: -0.025, size: 0.85 });
// Two-Handed Axe of Escanor: as long as the game's own two-handed axes, the hand on the blue grip. The crescent faces
// the other way from a sword's guard: the standing pose points the axe at the ground, and on that side it was buried.
const escanor = lying({ angle: 44.3, centre: [-0.445, 0.014], grip: 0.135, size: 1.7 });
// Black Axe: stands on its pommel (head up, blade on -X, handle at x 0.1); as long as the Bloody Axe, the hand low on the
// handle. Owner 2026-12-18: the blade is under: its edge faces down when the axe hangs from the hand.
const blackAxe = lying({ angle: 90, centre: [0.1, 0], grip: 0.2, size: 1.2, flip: -1 });

// The rest of the black set (owner 2026-12-18, "Black Weapons" folder): every file stands 1 unit tall on its pommel (head
// +Y), its width on X, its thickness on Z. Each is sized and gripped like the game's own weapon of its type (the
// sources in tools/weapon-fashion/items.cjs); a blade's edge goes under, as the Black Axe's.
const standing = ({ grip, size, flip = 1, x = 0 }) => lying({ angle: 90, centre: [x, 0], grip, size, flip });
const blackSword = standing({ grip: 0.12, size: 1.15 }); // the edge is the bulge on +X
const blackTwoSword = standing({ grip: 0.06, size: 1.9 }); // the short grip under the rings; teeth on +X
const blackTwoAxe = standing({ grip: 0.18, size: 2.3, flip: -1, x: 0.01 }); // the crescent (-X) under, the saw above
const blackStaff = standing({ grip: 0.44, size: 1.46 });
const blackStick = standing({ grip: 0.25, size: 1.1 }); // held at the handle, as a sceptre (the game's sticks: the middle)
const blackWand = standing({ grip: 0.3, size: 1.2 });
/** Black Bow: limbs along the hand's X, grip at the middle; the limbs bow out to +Z, the tips back to -Z, as the game's. */
function blackBow([x, y, z], [nx, ny, nz]) {
  const S = 1.32;
  return { position: [S * (y - 0.5), -S * z, -S * (x + 0.02)], normal: [ny, -nz, -nx] };
}
/**
 * Black Knuckle: on the right forearm, fingers -X, the back of the hand (+Z in the file) +Y, the thumb (-X) +Z.
 * Owner 2026-12-19: was too big and sat high up the arm (S 0.75, centred on the hand); now smaller and moved down so the
 * fist covers the hand (grip X -0.355..0.195, like the Infinity Gauntlet's -0.49..0.19) and the cuff stops at the elbow.
 */
function blackKnuckle([x, y, z], [nx, ny, nz]) {
  const S = 0.55, DOWN = 0.08;
  return { position: [-S * (y - 0.5) - DOWN, S * z + 0.03, -S * x], normal: [-ny, nz, -nx] };
}
/**
 * Black Yo-Yo ("Black Yo-yo 2.glb", owner 2026-12-18: two halves on a handle, as the game's yo-yos): the handle along the
 * file's Z goes up the hand's Y with its middle (file y 0.5) in the fist, so the faces lie flat in the hand's XZ.
 */
function blackYoyo([x, y, z], [nx, ny, nz]) {
  const S = 0.62;
  return { position: [S * x, S * z, -S * (y - 0.5)], normal: [nx, nz, -ny] };
}

/** A sword's bag picture: the flat of the blade, tip to the upper right, drawn wider so that it stays whole at 32 pixels. */
const swordIcon = ([x, y, z]) => [(x + 1.7 * z) * Math.SQRT1_2, (1.7 * z - x) * Math.SQRT1_2, y];

// forces: the ends of the swing trail and of the upgrade glow (web axes); the gauntlet has the Bloody Knuckle's.
// icon: a point as [right, down, towards the eye] in the bag picture. weigh: how much a colour counts in that picture.
const SKINS = {
  infinity: {
    name: 'WeaKnuInfinity', place: gauntlet, mirrored: true, paint: goldAndStones,
    forces: [[-0.26, 0.067, 0.1], [-0.295, -0.118, -0.1], [-0.256, 0.07, -0.096], [-0.295, -0.125, 0.087]],
    icon: (p) => [-p[2], p[0], p[1]], // the back of the hand, fingers up
    weigh: (r, g, b) => (b > r * 0.75 || g > r * 1.05 || (r > 150 && g < r * 0.45) ? 6 : 1), // a stone is only 2 or 3 pixels
  },
  kasaka: {
    name: 'WeaSwoKasaka', place: fang, mirrored: false, paint: (c) => c,
    forces: [[0.76, 0, -0.08], [0.25, 0, -0.08], [0.87, 0, 0.06], [0.25, 0, 0.08]],
    icon: swordIcon, weigh: () => 1,
  },
  venomdagger: {
    name: 'WeaSwoVenomDagger', place: dagger, mirrored: false, paint: (c) => c,
    forces: [[0.6, 0, -0.08], [0.2, 0, -0.08], [0.68, 0, -0.09], [0.2, 0, 0.05]],
    icon: swordIcon, weigh: () => 1,
  },
  escanor: {
    name: 'WeaAxtEscanor', place: escanor, mirrored: false, paint: (c) => c,
    forces: [[1.85, 0, -0.38], [1.2, 0, -0.38], [1.85, 0, 0.36], [1.2, 0, 0.36]],
    icon: swordIcon, weigh: () => 1,
  },
  blackaxe: {
    name: 'WeaAxeBlackAxe', place: blackAxe, mirrored: false, paint: (c) => c,
    forces: [[0.84, 0, 0.42], [0.3, 0, 0.42], [0.84, 0, -0.18], [0.3, 0, -0.18]],
    icon: swordIcon, weigh: () => 1,
  },
  // the rest of the black set: forces as their source weapon's (or along their own head)
  ...Object.fromEntries([
    ['blacksword', 'WeaSwoBlackSword', blackSword, [[0.79, 0, 0.13], [0.32, 0, 0.12], [1.01, 0, -0.13], [0.31, 0, -0.13]]],
    ['blacktwosword', 'WeaSwtBlackTwoSword', blackTwoSword, [[1.59, 0, -0.11], [0.51, 0, -0.18], [1.59, 0, 0.11], [0.51, 0, 0.18]]],
    ['blacktwoaxe', 'WeaAxtBlackTwoAxe', blackTwoAxe, [[1.85, 0, -0.5], [1.2, 0, -0.5], [1.85, 0, 0.5], [1.2, 0, 0.5]]],
    ['blackknuckle', 'WeaKnuBlackKnuckle', blackKnuckle, [[-0.26, 0.07, 0.1], [-0.3, -0.12, -0.1], [-0.26, 0.07, -0.1], [-0.3, -0.12, 0.09]],
      (p) => [-p[2], p[0], p[1]]],
    ['blackyoyo', 'WeaYoyBlackYoyo', blackYoyo, [[0.32, 0.07, -0.31], [-0.32, -0.07, 0.32], [0.27, 0.1, 0.37], [-0.32, -0.07, -0.3]],
      (p) => [p[0], p[2], p[1]]],
    ['blackbow', 'WeaBowBlackBow', blackBow, [[-0.28, 0.01, 0.22], [-0.66, 0.01, -0.18], [0.28, 0.01, 0.22], [0.66, 0.01, -0.18]]],
    ['blackstaff', 'WeaStaBlackStaff', blackStaff, [[0.47, 0.06, -0.26], [0.82, -0.06, 0.01], [0.82, 0.06, 0.01], [0.34, -0.06, 0.26]]],
    ['blackstick', 'WeaCheBlackStick', blackStick, [[0.83, 0, 0.1], [0.4, 0, 0.1], [0.83, 0, -0.1], [0.4, 0, -0.1]]],
    ['blackwand', 'WeaWanBlackWand', blackWand, [[0.72, 0, -0.08], [0.35, 0, -0.3], [0.72, 0, 0.08], [0.35, 0, 0.3]]],
  ].map(([key, name, place, forces, icon = swordIcon]) =>
    [key, { name, place, mirrored: false, paint: (c) => c, forces, icon, weigh: () => 1 }])),
};
// Owner 2026-12-18 ("3b"): the whole black set jet black, the PNG's shading kept, the highlights a little soft.
for (const [key, skin] of Object.entries(SKINS)) if (key.startsWith('black')) skin.tone = { dark: 2, knee: 140, gloss: 0.5 };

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

/** The picture at SIZE x SIZE, its empty black filled from the edges (no dark seams), matched to `look`, then painted. RGBA. */
function texture(picture, paint, look, tone) {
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
  if (look) matchLook(rgb, look, tone);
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
 * The bag picture, 32x32 on the client's magenta colour key, seen as the skin's `icon` turns it.
 */
function icon(mesh, tex, { icon: turn, weigh }) {
  const W = 32, F = 10, N = W * F;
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
      const w = weigh(r, g, b);
      weight += w;
      for (let k = 0; k < 3; k++) sum[k] += w * rgb[from * 3 + k];
    }
    const [r, g, b] = hit * 2 < F * F ? [255, 0, 255] : sum.map((v) => clamp((v / weight - 128) * 1.2 + 128, 0, 255));
    px.writeUInt16LE(0x8000 | (Math.round((r * 31) / 255) << 10) | (Math.round((g * 31) / 255) << 5) | Math.round((b * 31) / 255), i * 2);
  }
  return Buffer.concat([head, px]);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { glb: { type: 'string' }, client: { type: 'string' }, look: { type: 'string' }, dark: { type: 'string' }, knee: { type: 'string' }, gloss: { type: 'string' } } });
const skin = SKINS[positionals[0]];
if (!skin || !values.glb || !values.client) throw new Error(`usage: make.cjs <${Object.keys(SKINS).join('|')}> --glb <file> --client <Client> [--look <picture.png>] [--dark <1 or more>] [--knee <0-255>] [--gloss <0-1>]`);

const source = readGlb(values.glb);
const placed = source.positions.map((p, i) => skin.place(p, source.normals[i]));
const mesh = {
  positions: placed.map((v) => v.position.map(Math.fround)),
  normals: placed.map(({ normal }) => { const l = Math.hypot(...normal) || 1; return normal.map((v) => v / l); }),
  uvs: source.uvs,
  indices: skin.mirrored ? source.indices.map((_, i, all) => all[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) : source.indices,
};
const tex = texture(source.picture, skin.paint, values.look, { ...skin.tone, ...Object.fromEntries(['dark', 'knee', 'gloss'].filter((k) => values[k]).map((k) => [k, +values[k]])) });
const write = (dir, file, bytes) => {
  const to = path.join(values.client, dir, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, bytes);
  console.log(`${file}: ${bytes.length} bytes`);
};
write('Model', `Item_${skin.name}.o3d`, o3d(skin.name, mesh, skin.forces));
write('Model/TextureMid', `Item_${skin.name}.dds`, dxt1(tex));
write('Item', `Itm_${skin.name}.dds`, icon(mesh, tex, skin));
console.log(`${mesh.positions.length} points, ${mesh.indices.length / 3} triangles`);
