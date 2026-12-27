// Textures: decoding client image files in the page, a ref-counted cache of three.js textures for the 3D view, and
// small thumbnails for the texture grid.

import { readBmp, readDds, readTga } from '@flyffweb/formats';
import type { RgbaImage } from '@flyffweb/formats';
import { checkerTexture } from '@flyffweb/scene';
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import type { Texture } from 'three';

export interface DecodedTexture {
  image: RgbaImage;
  /** DXT1, DXT3, A8R8G8B8 … for .dds; the extension otherwise. */
  format: string;
  mipCount: number;
  bytes: number;
}

export async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 200)}`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Decodes by the bytes, not the name: like D3DX, which Neuz hands every texture to. Many cFlyFF effect textures are
 * TGA files named .dds.
 */
export function decode(bytes: Uint8Array, file: string): DecodedTexture {
  const magic = String.fromCharCode(...bytes.subarray(0, 4));
  if (magic === 'DDS ') {
    const dds = readDds(usualDds(bytes), file);
    return { image: dds.image, format: dds.format, mipCount: dds.mipCount, bytes: bytes.length };
  }
  const named = file.split('.').pop()!.toUpperCase();
  if (magic.startsWith('BM')) {
    const bits = bytes[28]! | (bytes[29]! << 8);
    const image = bits === 16 ? readBmp16(bytes) : readBmp(bytes, file);
    return { image, format: `BMP ${bits}-bit${named === 'BMP' ? '' : ` (named .${named.toLowerCase()})`}`, mipCount: 1, bytes: bytes.length };
  }
  if (magic.startsWith('\x89PNG') || magic.startsWith('\xff\xd8')) throw new Error('png/jpg: decode it with decodeAsync');
  return {
    image: readTga(withoutTgaExtras(bytes), file),
    format: named === 'TGA' ? 'TGA' : `TGA (named .${named.toLowerCase()})`,
    mipCount: 1,
    bytes: bytes.length,
  };
}

/** `decode`, plus PNG and JPEG through the browser's own decoder. */
export async function decodeAsync(bytes: Uint8Array, file: string): Promise<DecodedTexture> {
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!png && !jpg) return decode(bytes, file);
  const bitmap = await createImageBitmap(new Blob([bytes.slice()], { type: png ? 'image/png' : 'image/jpeg' }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  bitmap.close();
  return {
    image: { width: pixels.width, height: pixels.height, data: new Uint8Array(pixels.data.buffer) },
    format: png ? 'PNG' : 'JPEG',
    mipCount: 1,
    bytes: bytes.length,
  };
}

/** DXGI_FORMAT numbers of a DX10 header that are one of the older formats. */
const DXGI_FOURCC: Record<number, string> = { 71: 'DXT1', 72: 'DXT1', 74: 'DXT3', 75: 'DXT3', 77: 'DXT5', 78: 'DXT5' };

/**
 * The .dds files D3DX takes and FlyffWeb's reader refuses, rewritten into ones it reads: a DX10 header around DXT
 * data, 32-bit pixels stored red first (A8B8G8R8), and spare bytes after the last mip level.
 */
function usualDds(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 128) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at: number): number => view.getUint32(at, true);
  const fourCc = u32(80) & 0x4 ? String.fromCharCode(...bytes.subarray(84, 88)) : '';

  if (fourCc === 'DX10' && bytes.length > 148) {
    const older = DXGI_FOURCC[u32(128)];
    if (older === undefined) return bytes;
    const out = new Uint8Array(bytes.length - 20);
    out.set(bytes.subarray(0, 128));
    out.set(bytes.subarray(148), 128);
    for (let i = 0; i < 4; i++) out[84 + i] = older.charCodeAt(i);
    return usualDds(out);
  }

  if (fourCc === '' && u32(88) === 32 && u32(92) === 0xff && u32(96) === 0xff00 && u32(100) === 0xff0000) {
    const out = bytes.slice();
    const header = new DataView(out.buffer);
    header.setUint32(92, 0xff0000, true);
    header.setUint32(100, 0xff, true);
    for (let i = 128; i + 3 < out.length; i += 4) {
      out[i] = bytes[i + 2]!;
      out[i + 2] = bytes[i]!;
    }
    return out;
  }

  if (/^DXT[135]$/.test(fourCc)) {
    const block = fourCc === 'DXT1' ? 8 : 16;
    let end = 128;
    for (let level = 0, w = u32(16), h = u32(12); level < Math.max(1, u32(28)); level++, w >>= 1, h >>= 1) {
      end += Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * block;
    }
    if (end < bytes.length) return bytes.subarray(0, end);
  }
  return bytes;
}

/** A TGA 2.0 file cut before its extension / developer areas (the reader refuses those; they hold no pixels). */
function withoutTgaExtras(bytes: Uint8Array): Uint8Array {
  const n = bytes.length;
  if (n < 44 || String.fromCharCode(...bytes.subarray(n - 18, n - 1)) !== 'TRUEVISION-XFILE.') return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset + n - 26, 8);
  const offsets = [view.getUint32(0, true), view.getUint32(4, true)].filter((o) => o > 18 && o < n - 26);
  return offsets.length === 0 ? bytes : bytes.subarray(0, Math.min(...offsets));
}

/** 16-bit BMPs (X1R5G5B5, or BI_BITFIELDS masks), which FlyffWeb's reader leaves out. */
function readBmp16(bytes: Uint8Array): RgbaImage {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dataAt = v.getUint32(10, true);
  const headerSize = v.getUint32(14, true);
  const width = v.getInt32(18, true);
  const rawHeight = v.getInt32(22, true);
  const height = Math.abs(rawHeight);
  const compression = v.getUint32(30, true);
  let masks = [0x7c00, 0x03e0, 0x001f, 0];
  if (compression === 3) {
    const at = headerSize >= 52 ? 14 + 40 : 14 + headerSize;
    masks = [v.getUint32(at, true), v.getUint32(at + 4, true), v.getUint32(at + 8, true), headerSize >= 56 ? v.getUint32(at + 12, true) : 0];
  }
  const channel = (value: number, mask: number): number => {
    if (mask === 0) return 255;
    const shift = Math.log2(mask & -mask);
    const max = mask >>> shift;
    return Math.round((((value & mask) >>> shift) * 255) / max);
  };
  const stride = Math.ceil((width * 2) / 4) * 4;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = rawHeight > 0 ? height - 1 - y : y; // bottom-up unless the height is negative
    for (let x = 0; x < width; x++) {
      const px = v.getUint16(dataAt + row * stride + x * 2, true);
      const o = (y * width + x) * 4;
      data[o] = channel(px, masks[0]!);
      data[o + 1] = channel(px, masks[1]!);
      data[o + 2] = channel(px, masks[2]!);
      data[o + 3] = masks[3] ? channel(px, masks[3]) : 255;
    }
  }
  return { width, height, data };
}

/** Where a texture named by a model was found. */
export interface TextureSource {
  from: 'cf' | 'v15' | 'missing';
  path: string;
  error?: string;
}

/**
 * Textures by name for the 3D view (the `TextureCache` shape that @flyffweb/scene's applyTextures and
 * assembleCharacter want). Missing or broken ones give the pink checkerboard. `sources` says where each came from.
 */
export class DdsTextureCache {
  private readonly entries = new Map<string, { refs: number; texture: Promise<Texture> }>();
  readonly sources = new Map<string, TextureSource>();

  acquire(key: string | null): Promise<Texture> {
    if (key === null) return Promise.resolve(checkerTexture());
    let entry = this.entries.get(key);
    if (entry === undefined) {
      entry = { refs: 0, texture: this.load(key) };
      this.entries.set(key, entry);
    }
    entry.refs++;
    return entry.texture;
  }

  release(key: string | null): void {
    if (key === null) return;
    const entry = this.entries.get(key);
    if (entry === undefined || --entry.refs > 0) return;
    this.entries.delete(key);
    void entry.texture.then((t) => {
      if (t !== checkerTexture()) t.dispose();
    });
  }

  private async load(key: string): Promise<Texture> {
    try {
      const response = await fetch(`/tex/${encodeURIComponent(key)}`);
      if (!response.ok) {
        this.sources.set(key, { from: 'missing', path: '' });
        return checkerTexture();
      }
      const from = response.headers.get('X-Res-From') === 'v15' ? 'v15' : 'cf';
      const path = response.headers.get('X-Res-Path') ?? key;
      const bytes = new Uint8Array(await response.arrayBuffer());
      let decoded: DecodedTexture;
      try {
        decoded = await decodeAsync(bytes, path);
      } catch (error) {
        this.sources.set(key, { from, path, error: error instanceof Error ? error.message : String(error) });
        return checkerTexture();
      }
      this.sources.set(key, { from, path });
      const { image } = decoded;
      const texture = new DataTexture(image.data, image.width, image.height, RGBAFormat, UnsignedByteType);
      texture.colorSpace = SRGBColorSpace;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.magFilter = LinearFilter;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      texture.name = key;
      return texture;
    } catch (error) {
      this.sources.set(key, { from: 'missing', path: '', error: String(error) });
      return checkerTexture();
    }
  }
}

/** Item and window icons use magenta (#ff00ff) as their see-through colour (the client loads them with that key). */
export const usesColorKey = (path: string): boolean => /(^|\/)Client\/(Item|Icon)\//i.test(path);

/** A copy of `image` with magenta pixels made see-through. */
export function withColorKey(image: RgbaImage): RgbaImage {
  const data = Uint8Array.from(image.data);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i]! >= 248 && data[i + 1]! <= 8 && data[i + 2]! >= 248) data[i + 3] = 0;
  }
  return { ...image, data };
}

/** Draws `image` into `canvas` at the canvas's size, keeping the aspect ratio. */
export async function drawFitted(canvas: HTMLCanvasElement, image: RgbaImage, alpha = true): Promise<void> {
  const data = new Uint8ClampedArray(image.data.length);
  data.set(image.data);
  if (!alpha) for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const bitmap = await createImageBitmap(new ImageData(data, image.width, image.height));
  const ctx = canvas.getContext('2d')!;
  const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  bitmap.close();
}

const THUMB = 112;
const thumbs = new Map<string, ImageBitmap | 'error'>();
const MAX_THUMBS = 2000;
let running = 0;
interface ThumbJob {
  url: string;
  file: string;
  /** Everyone waiting for it: several items can share an icon. */
  done: ((b: ImageBitmap | 'error') => void)[];
}
const queue: ThumbJob[] = [];
const loading = new Map<string, ThumbJob>();

function pump(): void {
  while (running < 6 && queue.length > 0) {
    const job = queue.pop()!; // newest first: what the user scrolled to last
    running++;
    loading.set(job.url, job);
    void (async () => {
      let result: ImageBitmap | 'error';
      try {
        const decoded = (await decodeAsync(await fetchBytes(job.url), job.file)).image;
        const image = usesColorKey(job.file) ? withColorKey(decoded) : decoded;
        const scale = Math.min(1, THUMB / Math.max(image.width, image.height));
        const data = new Uint8ClampedArray(image.data.length);
        data.set(image.data);
        result = await createImageBitmap(new ImageData(data, image.width, image.height), {
          resizeWidth: Math.max(1, Math.round(image.width * scale)),
          resizeHeight: Math.max(1, Math.round(image.height * scale)),
          resizeQuality: 'medium',
        });
      } catch {
        result = 'error';
      }
      if (thumbs.size >= MAX_THUMBS) {
        const oldest = thumbs.keys().next().value!;
        const old = thumbs.get(oldest);
        if (old instanceof ImageBitmap) old.close();
        thumbs.delete(oldest);
      }
      thumbs.set(job.url, result);
      running--;
      loading.delete(job.url);
      for (const done of job.done) done(result);
      pump();
    })();
  }
}

/** Draws the thumbnail of `url` into `canvas` once it is ready; `stillWanted` is asked before drawing. */
export function thumbnail(canvas: HTMLCanvasElement, url: string, file: string, stillWanted: () => boolean): void {
  const draw = (b: ImageBitmap | 'error'): void => {
    if (!stillWanted()) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (b === 'error') {
      ctx.fillStyle = '#e5604f';
      ctx.font = '12px system-ui';
      ctx.fillText('cannot read', 20, 60);
      return;
    }
    // an icon canvas (64) shows the picture as large as it fits; the texture tiles keep small pictures at their size
    const fit = Math.min(canvas.width / b.width, canvas.height / b.height);
    const scale = canvas.width <= 64 ? fit : Math.min(1, fit);
    ctx.drawImage(b, (canvas.width - b.width * scale) / 2, (canvas.height - b.height * scale) / 2, b.width * scale, b.height * scale);
  };
  const cached = thumbs.get(url);
  if (cached !== undefined) return draw(cached);
  const underway = loading.get(url);
  if (underway !== undefined) {
    underway.done.push(draw);
    return;
  }
  // asked for again: it moves to the front, with those already waiting for it
  const at = queue.findIndex((job) => job.url === url);
  const waiting = at < 0 ? [] : queue.splice(at, 1)[0]!.done;
  queue.push({ url, file, done: [...waiting, draw] });
  if (queue.length > 300) queue.splice(0, queue.length - 300);
  pump();
}
