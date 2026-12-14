// Custom (owner 2026-12-14): the snowy texture copies (dark/darkAssets.ts `snowDds`).
import { describe, expect, test } from 'vitest';
import { snowDds } from '../src/dark/darkAssets';

/** A 4x4 DXT1 texture: one block with a dark and a light green end colour. */
function dds(): Uint8Array {
  const bytes = new Uint8Array(128 + 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x20534444, true);
  view.setUint32(4, 124, true);
  view.setUint32(12, 4, true);
  view.setUint32(16, 4, true);
  view.setUint32(80, 4, true); // DDPF_FOURCC
  view.setUint32(84, 0x31545844, true); // DXT1
  view.setUint16(128, (20 << 11) | (50 << 5) | 6, true); // light
  view.setUint16(130, (2 << 11) | (14 << 5) | 2, true); // dark
  view.setUint32(132, 0x55555555, true);
  return bytes;
}

describe('snowDds', () => {
  test('the light end turns near white, the dark end stays darker, the format and size stay', () => {
    const source = dds();
    const out = snowDds(source, 'leaf.dds');
    expect(out.length).toBe(source.length);
    expect(Array.from(out.subarray(0, 128))).toEqual(Array.from(source.subarray(0, 128)));
    const view = new DataView(out.buffer, out.byteOffset);
    const c0 = view.getUint16(128, true);
    const c1 = view.getUint16(130, true);
    expect(c0 >> 11).toBeGreaterThan(25); // red of the light end: nearly white
    expect(c0 & 31).toBeGreaterThan(27);
    expect(c1 >> 11).toBeLessThan(c0 >> 11);
    expect(view.getUint32(132, true)).toBe(0x55555555);
  });
});
