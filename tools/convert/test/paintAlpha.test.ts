// custom (owner 2026-12-16): the art tools' DXT1 (tools/dodgers_set/paint.cjs, shared by the Aurora, Dodgers, soccer and Iced
// Vampire makers) keeps the 1 bit of alpha the client's armors cut their shapes out with. It used to decode a transparent
// texel as opaque black and write every texel opaque, so a recoloured armor showed black panels where the original has holes.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

interface Image { w: number; h: number; px: Buffer }
interface Paint {
  dec(bytes: Buffer): Image;
  dxt1(image: Image): Buffer;
  upscale(image: Image, factor: number): Image;
}
const { dec, dxt1, upscale } = createRequire(import.meta.url)('../../dodgers_set/paint.cjs') as Paint;

/** An image of one colour with a hole (alpha 0) over the texels where `hole(x, y)` is true. */
function image(w: number, h: number, hole: (x: number, y: number) => boolean, colour: (x: number, y: number) => [number, number, number]): Image {
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = hole(x, y) ? [0, 0, 0] : colour(x, y);
      px.set([r, g, b, hole(x, y) ? 0 : 255], (y * w + x) * 4);
    }
  }
  return { w, h, px };
}
const alphaAt = (img: Image, x: number, y: number): number => img.px[(y * img.w + x) * 4 + 3]!;

describe('paint.cjs DXT1 keeps the alpha bit', () => {
  const holeAt = (x: number, y: number): boolean => x >= 4 && x < 10 && y >= 2 && y < 12;
  const source = image(16, 16, holeAt, (x, y) => [40 + x * 12, 200 - y * 8, 90]);

  it('writes a texel of alpha 0 as the 3-colour mode\'s transparent black, and reads it back as alpha 0', () => {
    const back = dec(dxt1(source));
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) expect(alphaAt(back, x, y)).toBe(holeAt(x, y) ? 0 : 255);
  });

  it('keeps the colour of the texels around the hole (a flat block, no black bled in)', () => {
    const flat = image(8, 4, (x) => x >= 4, () => [200, 120, 40]);
    const back = dec(dxt1(flat));
    for (let x = 0; x < 4; x++) {
      const [r, g, b] = [back.px[x * 4]!, back.px[x * 4 + 1]!, back.px[x * 4 + 2]!];
      expect(Math.abs(r - 200)).toBeLessThanOrEqual(8);
      expect(Math.abs(g - 120)).toBeLessThanOrEqual(8);
      expect(Math.abs(b - 40)).toBeLessThanOrEqual(8);
    }
    for (let x = 4; x < 8; x++) expect(alphaAt(back, x, 0)).toBe(0);
  });

  it('writes a block with holes with colour0 <= colour1 and a block without with colour0 > colour1', () => {
    const bytes = dxt1(image(8, 4, (x) => x === 1, (x) => [30 + x * 25, 100, 200 - x * 20]));
    // the first mip's blocks come right after the 128-byte header: block 0 (x 0..3, a hole) and block 1 (none)
    expect(bytes.readUInt16LE(128)).toBeLessThanOrEqual(bytes.readUInt16LE(130));
    expect(bytes.readUInt16LE(136)).toBeGreaterThan(bytes.readUInt16LE(138));
  });

  it('a fully opaque image comes out opaque, as it always did', () => {
    const back = dec(dxt1(image(8, 8, () => false, (x, y) => [x * 30, y * 30, 128])));
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) expect(alphaAt(back, x, y)).toBe(255);
  });

  it('a fully transparent block stays transparent', () => {
    const back = dec(dxt1(image(8, 8, (x, y) => x < 4 && y < 4, () => [90, 90, 90])));
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(alphaAt(back, x, y)).toBe(0);
    expect(alphaAt(back, 5, 5)).toBe(255);
  });

  it('the mip chain has the holes too (the next level is half the size, its texels of the hole still clear)', () => {
    const bytes = dxt1(image(16, 16, (x) => x < 8, () => [80, 160, 240]));
    const level0 = 16 * 16 / 2;
    // the second level is 8 x 8: two blocks across, two down, the left blocks wholly transparent
    const mip1 = Buffer.concat([Buffer.from(bytes.subarray(0, 128)), bytes.subarray(128 + level0)]);
    mip1.writeUInt32LE(8, 12);
    mip1.writeUInt32LE(8, 16);
    const back = dec(mip1);
    expect(alphaAt(back, 1, 1)).toBe(0);
    expect(alphaAt(back, 6, 1)).toBe(255);
  });

  it('upscale keeps the alpha, and the colour at the edge of a hole is the shape\'s own, not dimmed by the hole\'s black', () => {
    const big = upscale(image(4, 1, (x) => x >= 2, () => [200, 200, 200]), 2);
    expect(alphaAt(big, 0, 0)).toBe(255);
    expect(alphaAt(big, 7, 0)).toBe(0);
    for (let x = 0; x < 4; x++) if (alphaAt(big, x, 0) > 0) expect(big.px[x * 4]).toBe(200);
  });
});
