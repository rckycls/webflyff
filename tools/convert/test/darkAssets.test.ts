import { describe, expect, it } from 'vitest';
import { darkenColorBlock, darkenDds, renameO3dTextures, scale565 } from '../src/dark/darkAssets';

const HALF = { r: 0.5, g: 0.5, b: 0.5 };
const rgb565 = (r: number, g: number, b: number): number => (r << 11) | (g << 5) | b;

function block(c0: number, c1: number, indices: number): DataView {
  const view = new DataView(new ArrayBuffer(8));
  view.setUint16(0, c0, true);
  view.setUint16(2, c1, true);
  view.setUint32(4, indices, true);
  return view;
}

function dds(fourCC: string | null, data: number[], bits = 32): Uint8Array {
  const out = new Uint8Array(128 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x20534444, true);
  view.setUint32(4, 124, true);
  if (fourCC) {
    view.setUint32(80, 0x4, true);
    for (let i = 0; i < 4; i++) out[84 + i] = fourCC.charCodeAt(i);
  } else {
    view.setUint32(80, 0x41, true);
    view.setUint32(88, bits, true);
    view.setUint32(92, 0x00ff0000, true);
    view.setUint32(96, 0x0000ff00, true);
    view.setUint32(100, 0x000000ff, true);
    view.setUint32(104, 0xff000000, true);
  }
  out.set(data, 128);
  return out;
}

describe('dark assets (Dark Ivillis)', () => {
  it('scales each RGB565 channel', () => {
    expect(scale565(rgb565(31, 63, 31), HALF)).toBe(rgb565(16, 32, 16));
    expect(scale565(0, HALF)).toBe(0);
  });

  it('keeps a four-colour DXT1 block four-colour when the end colours swap order', () => {
    // c0 > c1 only by red; scaling red down hard and blue up keeps the colours but flips the order
    const view = block(rgb565(1, 0, 0), rgb565(0, 0, 31), 0xe4e4e4e4); // indices 0 1 2 3, four times
    darkenColorBlock(view, 0, { r: 0, g: 1, b: 1 }, false);
    const c0 = view.getUint16(0, true);
    const c1 = view.getUint16(2, true);
    expect(c0).toBeGreaterThan(c1);
    expect(c0).toBe(rgb565(0, 0, 31));
    // indices 0 1 2 3 -> 1 0 3 2
    expect(view.getUint32(4, true)).toBe(0xb1b1b1b1);
  });

  it('turns a four-colour DXT1 block whose ends become equal into one colour (no transparent index)', () => {
    const view = block(rgb565(1, 0, 0), rgb565(0, 0, 0), 0xffffffff);
    darkenColorBlock(view, 0, { r: 0, g: 1, b: 1 }, false);
    expect(view.getUint16(0, true)).toBe(view.getUint16(2, true));
    expect(view.getUint32(4, true)).toBe(0);
  });

  it('keeps a three-colour DXT1 block three-colour (transparent index kept)', () => {
    const view = block(rgb565(0, 0, 31), rgb565(1, 0, 0), 0xe4e4e4e4);
    darkenColorBlock(view, 0, { r: 0, g: 1, b: 1 }, false);
    expect(view.getUint16(0, true)).toBeLessThanOrEqual(view.getUint16(2, true));
    // indices 0 1 2 3 -> 1 0 2 3
    expect(view.getUint32(4, true)).toBe(0xe1e1e1e1);
  });

  it('darkens every DXT5 colour block and leaves the alpha alone', () => {
    const one = [0xaa, 0xbb, 1, 2, 3, 4, 5, 6, ...[0xff, 0xff, 0x00, 0x00], 0x1b, 0x1b, 0x1b, 0x1b];
    const file = dds('DXT5', [...one, ...one]);
    const out = darkenDds(file, HALF, 'test.dds');
    for (const at of [128, 144]) {
      expect([...out.subarray(at, at + 8)]).toEqual(one.slice(0, 8));
      expect(new DataView(out.buffer).getUint16(at + 8, true)).toBe(scale565(0xffff, HALF));
    }
    expect(file[136]).toBe(0xff); // the original is not written
  });

  it('darkens uncompressed pixels by their masks', () => {
    const out = darkenDds(dds(null, [200, 100, 50, 77]), { r: 0.5, g: 0.5, b: 1 }, 'test.dds');
    expect([...out.subarray(128)]).toEqual([200, 50, 25, 77]); // B G R A in memory
  });

  it('renames an .o3d and its texture names, whatever their new length', () => {
    const name = 'Mvr_A.o3d';
    const stored = (text: string): number[] => {
      const len = new Uint8Array(new Int32Array([text.length + 1]).buffer);
      return [...len, ...[...text].map((c) => c.charCodeAt(0)), 0];
    };
    const file = new Uint8Array([
      name.length,
      ...[...name].map((c) => c.charCodeAt(0) ^ 0xcd),
      9, 9, 9,
      ...stored('a.dds'),
      7,
      ...stored('a.dds'),
      8,
    ]);
    const out = renameO3dTextures(file, 'mvr_darka.o3d', new Map([['a.dds', 2]]), (t) => `dark_${t}`, name);
    const head = 1 + 'mvr_darka.o3d'.length;
    expect(String.fromCharCode(...[...out.subarray(1, head)].map((c) => c ^ 0xcd))).toBe('mvr_darka.o3d');
    expect([...out.subarray(head)]).toEqual([9, 9, 9, ...stored('dark_a.dds'), 7, ...stored('dark_a.dds'), 8]);
    expect(() => renameO3dTextures(file, 'x.o3d', new Map([['a.dds', 1]]), (t) => t, name)).toThrow(/stored 2 times/);
  });
});
