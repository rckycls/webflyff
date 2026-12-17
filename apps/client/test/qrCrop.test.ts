// 2026-12-16: finding the QR code in an uploaded payment screenshot (src/site/qrCrop.ts). The pictures are made here:
// three finder squares and pseudo-random modules (they encode nothing), on a white card in a coloured screenshot.
import { describe, expect, it } from 'vitest';
import { findQr } from '../src/site/qrCrop';

const BLUE = 87; // the grey of a payment app's blue

function picture(width: number, height: number, code: { x: number; y: number; modules: number; px: number; logo?: boolean } | null, pattern = 7) {
  const gray = new Uint8Array(width * height).fill(BLUE);
  const fill = (x: number, y: number, w: number, h: number, value: number) => {
    for (let row = y; row < y + h; row++) gray.fill(value, row * width + x, row * width + x + w);
  };
  if (code === null) return gray;
  const { x, y, modules, px } = code;
  fill(x - 6 * px, y - 6 * px, (modules + 12) * px, (modules + 12) * px, 255);
  const module = (mx: number, my: number, w: number, h: number, value: number) => fill(x + mx * px, y + my * px, w * px, h * px, value);
  let seed = pattern;
  for (let my = 0; my < modules; my++) {
    for (let mx = 0; mx < modules; mx++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const nearFinder = (mx < 8 && my < 8) || (mx >= modules - 8 && my < 8) || (mx < 8 && my >= modules - 8);
      if (!nearFinder && (seed >> 16) % 2 === 0) module(mx, my, 1, 1, 0);
    }
  }
  for (const [fx, fy] of [[0, 0], [modules - 7, 0], [0, modules - 7]] as const) {
    module(fx, fy, 7, 7, 0);
    module(fx + 1, fy + 1, 5, 5, 255);
    module(fx + 2, fy + 2, 3, 3, 0);
  }
  if (code.logo === true) {
    const side = Math.floor(modules / 4), from = Math.floor((modules - side) / 2);
    module(from, from, side, side, 255);
    module(from + 1, from + 2, side - 2, side - 4, 120);
  }
  return gray;
}

describe('findQr', () => {
  it.each([
    ['a large code', { x: 180, y: 260, modules: 33, px: 8 }],
    ['small modules, a logo in the middle', { x: 120, y: 200, modules: 41, px: 3, logo: true }],
    ['the smallest code', { x: 90, y: 300, modules: 21, px: 5 }],
  ])('finds %s in a tall screenshot', (_name, code) => {
    const box = findQr(picture(600, 1200, code), 600, 1200);
    expect(box).not.toBeNull();
    const side = code.modules * code.px;
    expect(Math.abs(box!.x - code.x)).toBeLessThanOrEqual(code.px);
    expect(Math.abs(box!.y - code.y)).toBeLessThanOrEqual(code.px);
    expect(Math.abs(box!.size - side)).toBeLessThanOrEqual(2 * code.px);
    expect(Math.abs(box!.module - code.px)).toBeLessThanOrEqual(0.5);
  });

  // chance patterns among the data must not be taken for the corners
  it('finds the corners whatever the data between them looks like', () => {
    const missed: number[] = [];
    const code = { x: 120, y: 200, modules: 41, px: 3, logo: true };
    for (let pattern = 1; pattern <= 100; pattern++) {
      const box = findQr(picture(600, 1200, code, pattern), 600, 1200);
      if (box === null || Math.abs(box.x - code.x) > code.px || Math.abs(box.y - code.y) > code.px
        || Math.abs(box.size - code.modules * code.px) > 2 * code.px) missed.push(pattern);
    }
    expect(missed).toEqual([]);
  });

  it('finds nothing in a picture without a code, so that the whole picture is shown', () => {
    expect(findQr(picture(600, 1200, null), 600, 1200)).toBeNull();
    expect(findQr(new Uint8Array(1), 1, 1)).toBeNull();
  });
});
