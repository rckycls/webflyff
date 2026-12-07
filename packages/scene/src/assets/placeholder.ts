// What the viewer draws in place of a texture that is missing or broken (global constraints: pink checkerboard).

import type { Texture } from 'three';
import {
  CompressedTexture, DataTexture, LinearFilter, NearestFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType,
} from 'three';

const SIZE = 64;
const SQUARE = 8;

let shared: DataTexture | undefined;
let pixels: Uint8Array | undefined;

/** The board's rgba8 pixels, made once: magenta (#ff00ff) and black squares of 8 pixels, magenta at the top left. */
function checkerPixels(): Uint8Array {
  if (pixels === undefined) {
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const magenta = (Math.floor(x / SQUARE) + Math.floor(y / SQUARE)) % 2 === 0;
        const at = (y * SIZE + x) * 4;
        data[at] = magenta ? 255 : 0;
        data[at + 2] = magenta ? 255 : 0;
        data[at + 3] = 255;
      }
    }
    pixels = data;
  }
  return pixels;
}

/**
 * The shared 64 x 64 checkerboard: magenta (#ff00ff) and black squares of 8 pixels, magenta at the top left. One
 * instance for the whole viewer, so nothing may dispose it (`TextureCache` never does).
 */
export function checkerTexture(): DataTexture {
  if (shared === undefined) {
    const texture = new DataTexture(checkerPixels(), SIZE, SIZE, RGBAFormat, UnsignedByteType);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    shared = texture;
  }
  return shared;
}

/** 2026-12-07 (render-fixes): the textures of their own that show the board for now (`showChecker`). */
const boards = new WeakSet<Texture>();

/**
 * 2026-12-07 (render-fixes): whether `texture` shows the checkerboard: the shared one, or a texture of its own that does
 * for now (a load that failed and is tried again: `checkerPlaceholder`; one whose data could not be had again after a
 * lost WebGL context: `showChecker`).
 */
export function isCheckerTexture(texture: Texture): boolean {
  return texture === shared || boards.has(texture);
}

/**
 * 2026-12-07 (render-fixes): `texture`, a compressed texture (three.js uploads it from `mipmaps`, as KTX2Loader's), shows
 * the board: its levels become the board's one rgba8 level, which three.js uploads as plain pixels. For a texture whose
 * own data cannot be had: three.js must never be left to upload one with no levels (`WebGLTextures.uploadTexture` reads
 * `mipmaps[0].width`, which throws, and the rest of the frame with it). It keeps its wrapping and `onUpdate`;
 * `fillTexture` gives it real data again.
 */
export function showChecker(texture: Texture): void {
  texture.mipmaps = [{ data: checkerPixels(), width: SIZE, height: SIZE }];
  texture.image = { width: SIZE, height: SIZE };
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.internalFormat = null;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  texture.premultiplyAlpha = false;
  texture.needsUpdate = true;
  boards.add(texture);
}

/**
 * 2026-12-07 (render-fixes): a texture of its own showing the board, for one that failed to load and is tried again: when
 * it arrives, its data goes into this same texture (`fillTexture`), so that whatever drew the board draws the real
 * texture without being told. A `CompressedTexture`, as KTX2Loader's are. Unlike `checkerTexture`, it may be disposed.
 */
export function checkerPlaceholder(): CompressedTexture {
  // its format and type: `showChecker`'s (three's types allow only a compressed format here)
  const texture = new CompressedTexture([], SIZE, SIZE);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  showChecker(texture);
  return texture;
}

/**
 * 2026-12-07 (render-fixes): `target` takes `source`'s data and how it is uploaded (levels, size, format, filters, colour
 * space) and is uploaded again at its next use; it keeps its own wrapping and `onUpdate`. `source` was loaded for this and
 * never drawn: nothing else is done with it. With `reallocate`, `target`'s GPU copy is let go of first (`dispose`), so
 * that three.js makes one of the new size and format (WebGL 2's texture storage cannot change once made); not after a
 * restored WebGL context, where three.js has none any more. Throws when the two are not both compressed textures (a data
 * texture's pixels are in its `image`).
 */
export function fillTexture(target: Texture, source: Texture, reallocate: boolean): void {
  const compressed = (t: Texture): boolean => (t as Texture & { isCompressedTexture?: boolean }).isCompressedTexture === true;
  if (!compressed(target) || !compressed(source)) throw new Error('only a compressed texture can be loaded again in place');
  if (reallocate) target.dispose();
  target.mipmaps = source.mipmaps;
  target.image = source.image;
  target.format = source.format;
  target.type = source.type;
  target.internalFormat = source.internalFormat;
  target.generateMipmaps = source.generateMipmaps;
  target.minFilter = source.minFilter;
  target.magFilter = source.magFilter;
  target.colorSpace = source.colorSpace;
  target.premultiplyAlpha = source.premultiplyAlpha;
  target.flipY = source.flipY;
  target.needsUpdate = true;
  boards.delete(target);
}
