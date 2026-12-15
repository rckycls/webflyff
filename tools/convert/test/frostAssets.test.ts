// custom (owner 2026-12-15): Frozen Kebaras, the frost colours and the names of the copies.

import { describe, expect, it } from 'vitest';
import {
  FROST_CHESTS, FROST_OBJECTS, MONSTER_TINT, GIANT_TINT, frostChestPixel, frostDds, frostModelName, frostObject, frostPixel,
  frostTexture, icedBangPixel, objectTint, sortPlaced, toLinear, toSrgb,
} from '../src/frost/frostAssets';
import { textureVariants } from '../src/dark/modelCopy';
import type { ModelElem } from '@flyffweb/formats';

const grey = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

describe('frostPixel: mix( rgb, grey, t ) * tint, on linear light, for sRGB bytes', () => {
  it('equals the formula', () => {
    const [r, g, b] = [200, 100, 50].map((v) => toLinear(v / 255)) as [number, number, number];
    const y = grey(r, g, b);
    const want = [r, g, b].map((v, i) => toSrgb(clamp01((v + (y - v) * 0.86) * [0.62, 0.98, 1.5][i]!)) * 255);
    const got = frostPixel([200, 100, 50], [0.86, 0.62, 0.98, 1.5]);
    got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6));
  });

  it('adds the monsters\' blue lift after the multiply, and clamps', () => {
    const [r, g, b] = frostPixel([0, 0, 0], MONSTER_TINT, [0.02, 0.05, 0.1]);
    expect([r, g, b].map((v) => Math.round(v))).toEqual([toSrgb(0.02), toSrgb(0.05), toSrgb(0.1)].map((v) => Math.round(v * 255)));
    const [gr, gg, gb] = frostPixel([255, 255, 255], GIANT_TINT);
    expect(gg).toBeCloseTo(255, 6);
    expect(gb).toBeCloseTo(255, 6);
    expect(gr).toBeCloseTo(255 * toSrgb(0.95), 6);
  });

  it('turns a warm brown into a cold blue', () => {
    const [r, g, b] = frostPixel([200, 120, 60], MONSTER_TINT, [0.02, 0.05, 0.1]);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
  });
});

describe('icedBangPixel: the sample\'s ice rule', () => {
  it('makes the grey body deep blue, a warm part pale ice, a hot part cyan', () => {
    const body = icedBangPixel([120, 120, 120]);
    expect(body[2]).toBeGreaterThan(body[1]);
    expect(body[1]).toBeGreaterThan(body[0]);
    const warm = icedBangPixel([200, 150, 120]);
    expect(warm[2]).toBeGreaterThan(warm[0]);
    expect(warm[0]).toBeGreaterThan(body[0]);
    const hot = icedBangPixel([255, 120, 0]);
    expect(hot[1]).toBeGreaterThan(hot[0]);
    expect(hot[2]).toBeGreaterThan(hot[0]);
  });
});

describe('frostChestPixel (0..1, linear light)', () => {
  const wood: [number, number, number] = [0.5, 0.25, 0.1];
  const trim: [number, number, number] = [0.5, 0.5, 0.5];
  it('turns wood blue for mid, slow, good and violet for fast', () => {
    for (const kind of ['mid', 'slow', 'good'] as const) {
      const [r, g, b] = frostChestPixel(wood, kind);
      expect(b).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(r);
    }
    const [r, g, b] = frostChestPixel(wood, 'fast');
    expect(b).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(g);
  });
  it('turns the grey trim near white for mid and slow, gold for good and fast', () => {
    for (const kind of ['mid', 'slow'] as const) frostChestPixel(trim, kind).forEach((v) => expect(v).toBeGreaterThan(0.95));
    for (const kind of ['good', 'fast'] as const) {
      const [r, g, b] = frostChestPixel(trim, kind);
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
    }
  });
  it('turns the lock (yellow, bright green) to the kind\'s lock colour', () => {
    const [r, g, b] = frostChestPixel([0.8, 0.7, 0.1], 'good');
    const y = grey(0.8, 0.7, 0.1);
    expect(r).toBeCloseTo(Math.min(1, 1 * (0.6 + y)), 9);
    expect(g).toBeCloseTo(Math.min(1, 0.93 * (0.6 + y)), 9);
    expect(b).toBeCloseTo(Math.min(1, 0.6 * (0.6 + y)), 9);
    expect(r).toBeGreaterThan(b);
  });
});

describe('the names', () => {
  it('model, texture, object', () => {
    expect(frostModelName('yeti01')).toBe('mvr_frzyeti01');
    expect(frostTexture('mvr_bang-01.dds')).toBe('frz_mvr_bang-01.dds');
    expect(frostObject('MaTaPrRock02')).toBe('FrzMaTaPrRock02');
    expect(FROST_CHESTS.map((c) => c.model)).toEqual(['ctrl_frzchest01', 'ctrl_frzchest02', 'ctrl_frzchest03', 'ctrl_frzchest04']);
  });
  it('the map\'s objects each have a rule', () => {
    expect(FROST_OBJECTS.length).toBe(12);
    for (const name of FROST_OBJECTS) expect(objectTint(name)).toBeDefined();
    expect(objectTint('rustiagate01')).toEqual([0.72, 0.98, 1.07, 1.28]);
  });
});

describe('frostDds', () => {
  it('recolours a 32 bit file and keeps its alpha and size', () => {
    const file = new Uint8Array(128 + 4);
    const view = new DataView(file.buffer);
    view.setUint32(0, 0x20534444, true);
    view.setUint32(4, 124, true);
    view.setUint32(80, 0x41, true);
    view.setUint32(88, 32, true);
    view.setUint32(92, 0x00ff0000, true);
    view.setUint32(96, 0x0000ff00, true);
    view.setUint32(100, 0x000000ff, true);
    view.setUint32(104, 0xff000000, true);
    file.set([50, 100, 200, 77], 128); // B G R A: r 200 g 100 b 50
    const out = frostDds(file, (rgb) => frostPixel(rgb, MONSTER_TINT, [0.02, 0.05, 0.1]), 'x.dds');
    expect(out.length).toBe(file.length);
    expect(out[131]).toBe(77);
    expect(out[128]).toBeGreaterThan(out[130]!); // blue now above red
  });
});

// values worked out independently, by hand-written formulas of the sample's shader on linear light
describe('exact values', () => {
  it('icedBangPixel: body, warm and hot', () => {
    const want = [[103.2926787757895, 158.08920798789805, 202.11577673338343], [196.99388407705385, 237.97407265510952, 255], [124.32682223031833, 255, 255]];
    [[120, 120, 120], [200, 150, 120], [255, 120, 0]].forEach((px, i) => {
      icedBangPixel(px as [number, number, number]).forEach((v, c) => expect(v).toBeCloseTo(want[i]![c]!, 6));
    });
  });

  it('frostChestPixel: wood and trim of mid, slow and fast', () => {
    const want = {
      mid: [[0.3379000175, 0.587525020625, 0.7733125140625], [0.72739072, 0.8119936, 0.89659648]],
      slow: [[0.2235375121875, 0.507675019375, 0.748125015625], [0.69918976, 0.77439232, 0.86839552]],
      fast: [[0.3330125165625, 0.1539125090625, 0.647375021875], [0.82139392, 0.6179904, 0.2319936]],
    } as const;
    for (const kind of ['mid', 'slow', 'fast'] as const) {
      frostChestPixel([0.3, 0.2, 0.1], kind).forEach((v, c) => expect(v).toBeCloseTo(want[kind][0]![c]!, 9));
      frostChestPixel([0.15, 0.15, 0.15], kind).forEach((v, c) => expect(v).toBeCloseTo(want[kind][1]![c]!, 9));
    }
  });
});

describe('textureVariants', () => {
  it('finds the texture and its -et and -etNN files, not -etx or another texture', () => {
    const files = ['a.dds', 'a-et.DDS', 'a-et01.dds', 'a-etx.dds', 'a-01.dds', 'ab.dds', 'A-ET02.dds'];
    expect(textureVariants(files, 'A.dds')).toEqual(['a.dds', 'a-et.DDS', 'a-et01.dds', 'A-ET02.dds']);
  });
});

describe('sortPlaced', () => {
  const elem = (type: number, name: string, modelType = 0): ModelElem => ({ type, name, modelType }) as ModelElem;
  const models = new Map<string, ModelElem>([
    ['0:1', elem(0, 'MaTaPrRock02')], ['0:2', elem(0, 'MaDaPrTree01')], ['0:3', elem(0, 'madaprtree01')],
    ['0:4', elem(0, 'Azriaice01')], ['0:5', elem(0, 'Flame', 4)], ['5:1', elem(5, 'Yeti01')],
  ]);

  it('puts every placed mesh model in the frost or the plain set, once, and reports the unknown', () => {
    const { frost, plain, unknown } = sortPlaced(['0:1', '0:2', '0:3', '0:4', '0:5', '5:1', '0:99'], models);
    expect(frost.map((e) => e.name)).toEqual(['MaTaPrRock02']);
    expect(plain.map((e) => e.name)).toEqual(['MaDaPrTree01', 'Azriaice01', 'Yeti01']);
    expect(unknown).toEqual(['0:99']);
  });
});
