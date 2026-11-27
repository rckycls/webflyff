// 2026-11-28 (graphics-presets): the Video page's Detail (render/moverDetail.ts), V15's Object Detail made a step lighter.

import { describe, expect, it } from 'vitest';
import { DETAIL_STEP_M, detailLevelOf } from '../src/world/render/moverDetail';

describe('Detail: the level another character is drawn at', () => {
  it('High draws full detail at any distance', () => {
    expect([0, 20, 40, 500].map((d) => detailLevelOf(d, 0))).toEqual([0, 0, 0, 0]);
  });

  it('Middle (V15\'s High): lod1 from 20 m, lod2 from 40 m', () => {
    expect([19.9, 20, 39.9, 40, 400].map((d) => detailLevelOf(d, 1))).toEqual([0, 1, 1, 2, 2]);
  });

  it('Low (V15\'s Middle, its default): lod1 from 10 m, lod2 from 20 m', () => {
    expect([9.9, 10, 19.9, 20, 300].map((d) => detailLevelOf(d, 2))).toEqual([0, 1, 1, 2, 2]);
  });

  it('keeps the steps of `CMover::Render` (MoverRender.cpp:369-374), High being none', () => {
    expect(DETAIL_STEP_M).toEqual([null, 20, 10]);
  });
});
