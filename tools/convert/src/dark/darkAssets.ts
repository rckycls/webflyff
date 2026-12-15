// custom (owner 2026-12-06): Dark Ivillis, the dungeon's own darker look. Darker copies of a model's textures and a copy
// of the model that names them, so one dungeon's monsters can look different from the field originals. The originals
// are never written: these functions return new bytes.
//
// darkenDds: works on the stored data, so every mip level and cube face gets the same change and the file keeps its
// format, size and header. DXT colour blocks hold two RGB565 end colours and 2-bit indices; which colours the indices
// mean depends on the end colours' order (c0 > c1: four colours; c0 <= c1 in DXT1: three colours and transparent
// black). Scaling the channels by different amounts can change that order, so a block whose order flips gets its end
// colours swapped and its indices remapped, and it decodes to the same colours, only darker. The alpha of DXT3/DXT5
// and of uncompressed formats is left as it is.
//
// renameO3dTextures: an .o3d stores its own name first (XOR 0xcd, Neuz refuses the file when it is not the file's own
// name) and each material's texture name as `int length (NUL included); char name[length]`. The file is read in order
// with no offsets, so the names may change length. Every stored texture name is found by its exact bytes (length,
// name, NUL) and the count has to match the materials the reader saw; the caller reads the result back to check it.

/** Multipliers per colour channel, 0..1. */
export interface Tint {
  r: number;
  g: number;
  b: number;
}

/** The look of Dark Ivillis: darker, a little violet (blue kept more than red, red more than green). */
export const DARK_IVILLIS_TINT: Tint = { r: 0.48, g: 0.38, b: 0.56 };

const MAGIC = 0x20534444; // "DDS "
const HEADER_BYTES = 128; // the magic and DDS_HEADER
const DDPF_FOURCC = 0x4;

function channel(value: number, max: number, factor: number): number {
  return Math.min(max, Math.max(0, Math.round(value * factor)));
}

/** An RGB565 colour scaled by `tint`, through 8 bits per channel as decoders expand it. */
export function scale565(c: number, tint: Tint): number {
  const r5 = (c >> 11) & 31;
  const g6 = (c >> 5) & 63;
  const b5 = c & 31;
  const r8 = (r5 << 3) | (r5 >> 2);
  const g8 = (g6 << 2) | (g6 >> 4);
  const b8 = (b5 << 3) | (b5 >> 2);
  const r = channel((r8 * tint.r * 31) / 255, 31, 1);
  const g = channel((g8 * tint.g * 63) / 255, 63, 1);
  const b = channel((b8 * tint.b * 31) / 255, 31, 1);
  return (r << 11) | (g << 5) | b;
}

/** The 16 two-bit indices of a colour block with each index `i` replaced by `map[i]`. */
function remap(indices: number, map: readonly number[]): number {
  let out = 0;
  for (let p = 0; p < 16; p++) out |= map[(indices >>> (p * 2)) & 3]! << (p * 2);
  return out >>> 0;
}

/**
 * One DXT colour block at `at`, darkened in place. `alwaysFour`: DXT2-5, whose colour block always has four colours
 * whatever the end colours' order.
 */
export function darkenColorBlock(view: DataView, at: number, tint: Tint, alwaysFour: boolean): void {
  recolorColorBlock(view, at, (c) => scale565(c, tint), alwaysFour);
}

/** `darkenColorBlock` with the new colour of each end colour given by `map`. */
function recolorColorBlock(view: DataView, at: number, map: (c: number) => number, alwaysFour: boolean): void {
  const c0 = view.getUint16(at, true);
  const c1 = view.getUint16(at + 2, true);
  const indices = view.getUint32(at + 4, true);
  const n0 = map(c0);
  const n1 = map(c1);
  let out: [number, number, number];
  if (alwaysFour || c0 > c1) {
    if (n0 > n1 || (alwaysFour && n0 === n1)) out = [n0, n1, indices];
    else if (n0 < n1) out = [n1, n0, remap(indices, [1, 0, 3, 2])];
    // DXT1 four colours whose ends became equal: every colour of the block is that one colour; index 0 says so in
    // either mode (index 3 would be transparent in three-colour mode).
    else out = [n0, n1, 0];
  } else {
    // DXT1 three colours (index 2 the middle, index 3 transparent black): keep c0 <= c1.
    out = n0 <= n1 ? [n0, n1, indices] : [n1, n0, remap(indices, [1, 0, 2, 3])];
  }
  view.setUint16(at, out[0], true);
  view.setUint16(at + 2, out[1], true);
  view.setUint32(at + 4, out[2], true);
}

function maskShift(mask: number): number {
  let shift = 0;
  while (shift < 32 && ((mask >>> shift) & 1) === 0) shift++;
  return shift;
}

/** A darker copy of a `.dds` file (any DXT1-5 or uncompressed RGB layout); `file` labels errors. */
export function darkenDds(bytes: Uint8Array, tint: Tint, file: string): Uint8Array {
  const factors = [tint.r, tint.g, tint.b];
  return recolorDds(bytes, {
    c565: (c) => scale565(c, tint),
    pixel: (values, maxes) => values.map((value, c) => channel(value, maxes[c]!, factors[c]!)),
  }, file);
}

// custom (owner 2026-12-14): the golden mounts. A colour becomes the gold of its own brightness, so the painted detail
// (edges, shading, patterns) stays; the alpha is left as it is.
/** Gold by brightness, from shadow to highlight: `[brightness, r, g, b]`, brightness 0..1, colours 0..255. */
const GOLD_RAMP: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 40, 20, 2], [0.25, 112, 66, 6], [0.5, 192, 132, 18], [0.72, 244, 192, 44], [0.88, 255, 228, 112],
  [1, 255, 250, 214],
];

/** The gold of an RGB colour (0..255 each). */
export function gold(r: number, g: number, b: number): [number, number, number] {
  const light = ((0.299 * r + 0.587 * g + 0.114 * b) / 255) ** 0.8;
  const i = Math.max(1, GOLD_RAMP.findIndex(([at]) => light <= at));
  const [a0, r0, g0, b0] = GOLD_RAMP[i - 1]!;
  const [a1, r1, g1, b1] = GOLD_RAMP[i]!;
  const k = Math.min(1, (light - a0) / (a1 - a0));
  const mix = (from: number, to: number): number => Math.round(from + (to - from) * k);
  return [mix(r0, r1), mix(g0, g1), mix(b0, b1)];
}

/** A golden copy of a `.dds` file, of the same format and size; `file` labels errors. */
export function goldDds(bytes: Uint8Array, file: string): Uint8Array {
  return recolorDds(bytes, {
    c565: (c) => {
      const r5 = (c >> 11) & 31;
      const g6 = (c >> 5) & 63;
      const b5 = c & 31;
      const [r, g, b] = gold((r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2));
      return (Math.round((r * 31) / 255) << 11) | (Math.round((g * 63) / 255) << 5) | Math.round((b * 31) / 255);
    },
    pixel: (values, maxes) => {
      const [r, g, b] = values.map((value, c) => (value * 255) / maxes[c]!);
      return gold(r!, g!, b!).map((value, c) => Math.round((value * maxes[c]!) / 255));
    },
  }, file);
}

// custom (owner 2026-12-14): Christmas Madrigal's snowy trees and grass. What is bright in the painted texture (the tops
// and tips the artist lit) turns snow white, and the rest turns a colder, greyer shade of itself; the alpha stays.
const SNOW = [234, 242, 252] as const;
const luminance = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
const from565 = (c: number): [number, number, number] => {
  const r5 = (c >> 11) & 31;
  const g6 = (c >> 5) & 63;
  const b5 = c & 31;
  return [(r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2)];
};

/** A snowy copy of a `.dds` file, of the same format and size; `file` labels errors. */
export function snowDds(bytes: Uint8Array, file: string): Uint8Array {
  // first the picture's own range of brightness, so that dark pines and pale leaves both get caps
  const seen: number[] = [];
  recolorDds(bytes, {
    c565: (c) => {
      seen.push(luminance(...from565(c)));
      return c;
    },
    pixel: (values, maxes) => {
      const [r, g, b] = values.map((value, c) => (value * 255) / maxes[c]!);
      seen.push(luminance(r!, g!, b!));
      return values;
    },
  }, file);
  seen.sort((a, b) => a - b);
  const low = seen[Math.floor(seen.length * 0.25)] ?? 0;
  const high = Math.max(low + 1, seen[Math.floor(seen.length * 0.85)] ?? 255);
  const snowy = (r: number, g: number, b: number): number[] => {
    const y = luminance(r, g, b);
    const t = Math.min(1, Math.max(0, (y - low) / (high - low)));
    const cap = 0.12 + 0.83 * t * t * (3 - 2 * t);
    const cold = [y * 0.82, y * 0.95, y * 1.1];
    return [r, g, b].map((value, i) => {
      const base = value * 0.6 + cold[i]! * 0.4;
      return Math.min(255, Math.round(base + (SNOW[i]! - base) * cap));
    });
  };
  return recolorDds(bytes, {
    c565: (c) => {
      const [r, g, b] = snowy(...from565(c));
      return (Math.round((r! * 31) / 255) << 11) | (Math.round((g! * 63) / 255) << 5) | Math.round((b! * 31) / 255);
    },
    pixel: (values, maxes) => {
      const [r, g, b] = values.map((value, c) => (value * 255) / maxes[c]!);
      return snowy(r!, g!, b!).map((value, c) => Math.round((value * maxes[c]!) / 255));
    },
  }, file);
}

/** A colour change: of a DXT end colour, and of an uncompressed pixel's r, g, b (each with its own maximum). */
export interface Recolor {
  c565: (c: number) => number;
  pixel: (values: number[], maxes: number[]) => number[];
}

export function recolorDds(bytes: Uint8Array, recolor: Recolor, file: string): Uint8Array {
  const out = new Uint8Array(bytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  if (out.byteLength < HEADER_BYTES || view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== 124) {
    throw new Error(`${file}: not a DDS file`);
  }
  const flags = view.getUint32(80, true);
  const payload = out.byteLength - HEADER_BYTES;
  if (flags & DDPF_FOURCC) {
    const fourCC = String.fromCharCode(out[84]!, out[85]!, out[86]!, out[87]!);
    if (!/^DXT[1-5]$/.test(fourCC)) throw new Error(`${file}: format ${fourCC} is not handled`);
    const dxt1 = fourCC === 'DXT1';
    const block = dxt1 ? 8 : 16;
    const colorAt = dxt1 ? 0 : 8;
    if (payload % block !== 0) throw new Error(`${file}: ${payload} data bytes are not whole ${fourCC} blocks`);
    for (let at = HEADER_BYTES; at < out.byteLength; at += block) recolorColorBlock(view, at + colorAt, recolor.c565, !dxt1);
    return out;
  }
  const bits = view.getUint32(88, true);
  const masks = [view.getUint32(92, true), view.getUint32(96, true), view.getUint32(100, true)];
  const size = bits / 8;
  if (![2, 3, 4].includes(size) || masks.some((m) => m === 0)) {
    throw new Error(`${file}: uncompressed layout of ${bits} bits (masks ${masks.join(', ')}) is not handled`);
  }
  if (payload % size !== 0) throw new Error(`${file}: ${payload} data bytes are not whole ${bits}-bit pixels`);
  const shifts = masks.map(maskShift);
  for (let at = HEADER_BYTES; at < out.byteLength; at += size) {
    let px = 0;
    for (let k = 0; k < size; k++) px |= out[at + k]! << (k * 8);
    px >>>= 0;
    let next = px;
    const maxes = masks.map((mask, c) => mask >>> shifts[c]!);
    const values = recolor.pixel(masks.map((mask, c) => (px & mask) >>> shifts[c]!), maxes);
    for (let c = 0; c < 3; c++) next = ((next & ~masks[c]!) | (values[c]! << shifts[c]!)) >>> 0;
    for (let k = 0; k < size; k++) out[at + k] = (next >>> (k * 8)) & 0xff;
  }
  return out;
}

const NAME_KEY = 0xcd;
const MAX_STORED_NAME = 63; // LoadObject refuses a stored name of 64 or more

function latin1(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0xff) throw new Error(`"${text}" is not latin1`);
    out[i] = code;
  }
  return out;
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, from: number): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let k = 0; k < needle.length; k++) if (haystack[i + k] !== needle[k]) continue outer;
    return i;
  }
  return -1;
}

/** `int length; char name[length]` with the NUL counted, as an .o3d stores a texture name. */
function storedTexture(name: string): Uint8Array {
  const text = latin1(name);
  const out = new Uint8Array(4 + text.length + 1);
  new DataView(out.buffer).setInt32(0, text.length + 1, true);
  out.set(text, 4);
  return out;
}

/**
 * A copy of an .o3d whose stored name is `newName` (the new file's name, e.g. `mvr_darkluia.o3d`) and whose texture
 * names are renamed by `rename`. `textures` is how many materials name each texture (from readO3d): every one has to
 * be found, and nothing else.
 */
export function renameO3dTextures(
  bytes: Uint8Array,
  newName: string,
  textures: ReadonlyMap<string, number>,
  rename: (texture: string) => string,
  file: string,
): Uint8Array {
  const oldLength = bytes[0]!;
  if (oldLength >= 64) throw new Error(`${file}: stored name length ${oldLength}`);
  if (newName.length > MAX_STORED_NAME) throw new Error(`${file}: new name ${newName} is too long`);
  const head = new Uint8Array(1 + newName.length);
  head[0] = newName.length;
  latin1(newName).forEach((c, i) => (head[1 + i] = c ^ NAME_KEY));

  const body = bytes.subarray(1 + oldLength);
  const hits: { at: number; length: number; to: Uint8Array }[] = [];
  for (const [texture, count] of textures) {
    const needle = storedTexture(texture);
    const to = storedTexture(rename(texture));
    let found = 0;
    for (let at = indexOfBytes(body, needle, 0); at >= 0; at = indexOfBytes(body, needle, at + needle.length)) {
      hits.push({ at, length: needle.length, to });
      found++;
    }
    if (found !== count) throw new Error(`${file}: texture ${texture} is stored ${found} times, the materials say ${count}`);
  }
  hits.sort((a, b) => a.at - b.at);
  const parts: Uint8Array[] = [head];
  let from = 0;
  for (const hit of hits) {
    if (hit.at < from) throw new Error(`${file}: texture names overlap`);
    parts.push(body.subarray(from, hit.at), hit.to);
    from = hit.at + hit.length;
  }
  parts.push(body.subarray(from));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
