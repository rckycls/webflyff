// The turned frame's numbers and texts (src/turn/turnRules.ts): a touch screen held upright draws the game turned a
// quarter clockwise, and every point, box, move, media query and style of the game is said in the frame.

import { describe, expect, it } from 'vitest';
import {
  frameSize, frameTransform, hasTurnedMedia, hasTurnedStyle, moveToFrame, rectToFrame, shouldTurn, swapMedia, swapStyle, toFrame,
  toPage, turnBox,
} from '../src/turn/turnRules';

/** An iPhone 13 upright: 390 x 844, no insets. */
const UPRIGHT = turnBox(390, 844, { top: 0, right: 0, bottom: 0, left: 0 });

/** Where `transform` (translate(tx, ty) rotate(90deg), from the top left) puts the frame's point (x, y) on the page. */
function transformed(transform: string, x: number, y: number): { x: number; y: number } {
  const match = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\) rotate\(90deg\)$/.exec(transform);
  if (match === null) throw new Error(`unexpected transform ${transform}`);
  // rotate(90deg): (x, y) -> (-y, x); then the translation
  return { x: -y + Number(match[1]), y: x + Number(match[2]) };
}

describe('turnRules', () => {
  it('turns a touch screen taller than wide, never a PC or a screen on its side', () => {
    expect(shouldTurn(390, 844, true)).toBe(true);
    expect(shouldTurn(844, 390, true)).toBe(false);
    expect(shouldTurn(500, 500, true)).toBe(false);
    expect(shouldTurn(390, 844, false)).toBe(false);
  });

  it('fits the frame inside the safe-area insets, across the page height', () => {
    expect(UPRIGHT).toEqual({ left: 0, top: 0, width: 390, height: 844 });
    expect(frameSize(UPRIGHT)).toEqual({ width: 844, height: 390 });
    const notched = turnBox(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });
    expect(notched).toEqual({ left: 0, top: 47, width: 390, height: 763 });
    expect(frameSize(notched)).toEqual({ width: 763, height: 390 });
  });

  it('maps the frame\'s corners onto the page as the phone turned counter-clockwise shows them', () => {
    // the frame's top left at the page's top right, its bottom left at the page's top left
    expect(toPage(UPRIGHT, 0, 0)).toEqual({ x: 390, y: 0 });
    expect(toPage(UPRIGHT, 0, 390)).toEqual({ x: 0, y: 0 });
    expect(toPage(UPRIGHT, 844, 0)).toEqual({ x: 390, y: 844 });
    expect(toPage(UPRIGHT, 844, 390)).toEqual({ x: 0, y: 844 });
    // and back
    expect(toFrame(UPRIGHT, 390, 0)).toEqual({ x: 0, y: 0 });
    expect(toFrame(UPRIGHT, 0, 844)).toEqual({ x: 844, y: 390 });
  });

  it('agrees with the CSS transform that lays the frame on the page, insets or not', () => {
    for (const box of [UPRIGHT, turnBox(390, 844, { top: 47, right: 3, bottom: 34, left: 5 })]) {
      for (const [x, y] of [[0, 0], [120, 250], [frameSize(box).width, frameSize(box).height], [17.5, 3.25]] as const) {
        expect(transformed(frameTransform(box), x, y)).toEqual(toPage(box, x, y));
        const page = toPage(box, x, y);
        const back = toFrame(box, page.x, page.y);
        expect(back.x).toBeCloseTo(x, 9);
        expect(back.y).toBeCloseTo(y, 9);
      }
    }
  });

  it('turns a finger\'s move: up the frame is right across the upright page', () => {
    // the finger moves to the page's right (towards the phone's top, held on its side): up in the frame
    expect(moveToFrame(10, 0)).toEqual({ x: 0, y: -10 });
    // down the page (towards the phone's bottom): right in the frame
    expect(moveToFrame(0, 10)).toEqual({ x: 10, y: 0 });
  });

  it('turns a box of the page into the frame\'s box', () => {
    // the whole page is the whole frame
    expect(rectToFrame(UPRIGHT, { x: 0, y: 0, width: 390, height: 844 })).toEqual({ x: 0, y: 0, width: 844, height: 390 });
    // a 40 x 20 button at the frame's (100, 50) stands on the page 20 wide and 40 high, at (390 - 50 - 20, 100)
    const page = { x: 390 - 50 - 20, y: 100, width: 20, height: 40 };
    expect(rectToFrame(UPRIGHT, page)).toEqual({ x: 100, y: 50, width: 40, height: 20 });
  });

  it('swaps the media queries of the style sheets to ask the page what the frame is', () => {
    expect(swapMedia('(max-width: 1000px) and (pointer: coarse)')).toBe('(max-height: 1000px) and (pointer: coarse)');
    expect(swapMedia('(max-width: 1000px) and (max-height: 400px) and (pointer: coarse)'))
      .toBe('(max-height: 1000px) and (max-width: 400px) and (pointer: coarse)');
    expect(swapMedia('not all and (max-width: 1000px) and (pointer: coarse)')).toBe('not all and (max-height: 1000px) and (pointer: coarse)');
    expect(swapMedia('(min-width: 1001px), (pointer: fine)')).toBe('(min-height: 1001px), (pointer: fine)');
    expect(swapMedia('(orientation: landscape)')).toBe('(orientation: portrait)');
    expect(swapMedia('(width <= 600px)')).toBe('(height <= 600px)');
    expect(swapMedia('(min-device-width: 320px)')).toBe('(min-device-height: 320px)');
    expect(swapMedia('(min-aspect-ratio: 16/9)')).toBe('(max-aspect-ratio: 9/16)');
    expect(swapMedia('(aspect-ratio: 4 / 3)')).toBe('(aspect-ratio: 3/4)');
    for (const plain of ['(pointer: coarse)', '(hover: hover) and (pointer: fine)', '(prefers-reduced-motion: reduce)']) {
      expect(swapMedia(plain)).toBe(plain);
      expect(hasTurnedMedia(plain)).toBe(false);
    }
    expect(hasTurnedMedia('(max-height: 480px)')).toBe(true);
  });

  it('swaps viewport units, drops the safe-area insets and swaps one-way pans in a rule', () => {
    expect(swapStyle('width: min(100vw, 133.333vh); max-height: calc(100dvh - 16px);'))
      .toBe('width: min(100vh, 133.333vw); max-height: calc(100dvw - 16px);');
    expect(swapStyle('font: 2vw/1.15 Arial; left: 33.3vw; top: .5svh;')).toBe('font: 2vh/1.15 Arial; left: 33.3vh; top: .5svw;');
    expect(swapStyle('padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right, 4px));'))
      .toBe('padding: max(16px, 0px) max(16px, 0px);');
    expect(swapStyle('touch-action: pan-y;')).toBe('touch-action: pan-x;');
    expect(swapStyle('touch-action: pan-x pan-y;')).toBe('touch-action: pan-y pan-x;');
    for (const plain of ['touch-action: none;', 'touch-action: manipulation;', 'width: 100%; height: 30px;', 'width: 10vmin;',
      'background: url("data:image/svg+xml,%3Csvg viewBox=\'0 0 64 64\'%3E");']) {
      expect(hasTurnedStyle(plain)).toBe(false);
      expect(swapStyle(plain)).toBe(plain);
    }
    expect(hasTurnedStyle('touch-action: pan-y;')).toBe(true);
    expect(hasTurnedStyle('height: 30vh;')).toBe(true);
    expect(hasTurnedStyle('padding-top: env(safe-area-inset-top);')).toBe(true);
  });
});
