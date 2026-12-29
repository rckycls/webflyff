// 2026-11-15 (post-merge): an indoor world's own light (CWorld::SetLight's indoor branch, World3D.cpp:1837-1893).
import { describe, expect, it } from 'vitest';
import { dimLight, hourLight, hourTint, indoorLight, lightFactor, noonLight, rgbLight, stageLight } from '../src/world/lighting';

const f32 = Math.fround;

describe('indoorLight', () => {
  it('the personal room (WdMiniroom.wld: ambient 0xffffffff, diffuse 0xffc8c8c8, lightDir 0 -1 0) is lit fully', () => {
    // ambient 1 * 0.9f, plus D3DRS_AMBIENT 229/255: past 1, so D3D's clamp gives the texture as it is and the light adds nothing
    const light = indoorLight(0xffffffff, 0xffc8c8c8, [0, -1, 0]);
    expect(light.ambient).toEqual([1, 1, 1]);
    expect(light.sunColor).toEqual([0, 0, 0]);
    expect(light.sunDirection).toEqual([0, 1, 0]);
  });

  it('a coloured light below 1: the bytes over 255, diffuse + 0.1f, ambient * 0.9f plus its byte, along lightDir', () => {
    // DuFlMas.wld: ambient 0xff808080, diffuse 0xff464678, lightDir 0 0.8 0.2
    const light = indoorLight(0xff808080, 0xff464678, [0, 0.8, 0.2]);
    const a = f32(f32(128 / 255) * f32(0.9));
    expect(light.ambient).toEqual([115 / 255 + a, 115 / 255 + a, 115 / 255 + a]);
    expect(light.sunColor).toEqual([f32(f32(0x46 / 255) + f32(0.1)), f32(f32(0x46 / 255) + f32(0.1)), f32(f32(0x78 / 255) + f32(0.1))]);
    const length = Math.hypot(0.8, 0.2);
    expect(light.sunDirection[0]).toBe(0);
    expect(light.sunDirection[1]).toBeCloseTo(-0.8 / length, 6);
    expect(light.sunDirection[2]).toBeCloseTo(0.2 / length, 6);
  });

  it('no light direction (the small guild house): the indoor ambient, the light before (noon) for the rest', () => {
    const light = indoorLight(0xff808080, 0, [0, 0, 0]);
    const a = f32(f32(128 / 255) * f32(0.9));
    expect(light.ambient[0]).toBe(115 / 255 + a);
    expect(light.sunColor).toEqual([noonLight().sunColor, noonLight().sunColor, noonLight().sunColor]);
    expect(light.sunDirection).toEqual(noonLight().sunDirection);
  });
});

describe('stageLight', () => {
  const room = { indoor: true, ambient: 0xffffffff, diffuse: 0xffc8c8c8, lightDir: [0, -1, 0] as [number, number, number] };

  it('the indoor light only when asked, for an indoor manifest that carries it; else noon', () => {
    expect(stageLight(room, true).ambient).toEqual([1, 1, 1]);
    expect(stageLight(room, false)).toEqual(rgbLight(noonLight()));
    expect(stageLight({ ...room, indoor: false }, true)).toEqual(rgbLight(noonLight()));
    expect(stageLight({ indoor: true, ambient: 0xffffffff }, true)).toEqual(rgbLight(noonLight())); // converted before
  });
});

describe('dimLight (custom 2026-12-08: Dark Ivillis)', () => {
  const noon = rgbLight(noonLight());

  it('scales the ambient and the sun alike and keeps the direction', () => {
    const dim = dimLight(noon, 0.5);
    expect(dim.ambient).toEqual(noon.ambient.map((c) => c * 0.5));
    expect(dim.sunColor).toEqual(noon.sunColor.map((c) => c * 0.5));
    expect(dim.sunDirection).toEqual(noon.sunDirection);
  });

  it('gives the light as it is for 1 or a factor that is not a number of 0 or more', () => {
    expect(dimLight(noon, 1)).toBe(noon);
    expect(dimLight(noon, Number.NaN)).toBe(noon);
    expect(dimLight(noon, -1)).toBe(noon);
    expect(dimLight(noon, 0).ambient).toEqual([0, 0, 0]);
    expect(lightFactor(undefined)).toBe(1);
    expect(lightFactor(Number.POSITIVE_INFINITY)).toBe(1);
    expect(lightFactor(0.7)).toBe(0.7);
  });
});

// custom (owner 2026-12-30): day and night
describe('hourLight (today\'s noon as the anchor, the colours of gs_kLight)', () => {
  const noon = noonLight();
  const A = noon.ambient, S = noon.sunColor;

  it('12:00 is exactly today\'s light', () => {
    expect(hourLight({ hour: 12, minute: 0 })).toEqual(rgbLight(noon));
    expect(hourTint({ hour: 12, minute: 0 })).toEqual([1, 1, 1]);
  });

  // final review: Neuz's hour is 1 to 24 (timer.cpp:199, "1 based"), so the hour after 23 is 24, not 0: row 23, coming
  // from row 22. Read as hour 0 (row 0, coming from row 23) the ambient blue jumped from 0.3 to 0.4 of the table at midnight.
  it('midnight is the table\'s hour 24: 0:00 is where 23:59 ends, and 0:59 where 1:00 starts', () => {
    const at = hourLight({ hour: 0, minute: 0 });
    expect(hourTint({ hour: 0, minute: 0 })).toEqual([0.41, 0.41, 0.5]);
    expect(at.ambient[0]).toBeCloseTo(A * (0.31 / 0.5), 6);
    expect(at.ambient[2]).toBeCloseTo(A * (0.3 / 0.5), 6);
    const half = hourTint({ hour: 0, minute: 30 });
    expect(half[0]).toBeCloseTo(0.405, 6);
    expect(hourLight({ hour: 0, minute: 30 }).ambient[2]).toBeCloseTo(A * (0.35 / 0.5), 6);
  });

  it('no minute of the day jumps: the light, the fog tint and the hair move a little at a time, midnight included', () => {
    const minutes = Array.from({ length: 24 * 60 }, (_, i) => ({ hour: Math.floor(i / 60), minute: i % 60 }));
    minutes.forEach((time, i) => {
      const next = minutes[(i + 1) % minutes.length]!;
      const a = hourLight(time), b = hourLight(next), ta = hourTint(time), tb = hourTint(next);
      for (const c of [0, 1, 2]) {
        const label = `${time.hour}:${time.minute} channel ${c}`;
        // the table's biggest step in an hour is 0.7 (blue at sunset): 0.0117 a minute
        expect(Math.abs(tb[c]! - ta[c]!), label).toBeLessThan(0.012);
        expect(Math.abs(b.sunColor[c]! - a.sunColor[c]!), label).toBeLessThan(S * 0.012);
        expect(Math.abs(b.ambient[c]! - a.ambient[c]!), label).toBeLessThan(A * 0.005);
      }
    });
  });

  it('night is dim and blue: 3:00, 1:00 and 6:30 are the night rows', () => {
    for (const time of [{ hour: 3, minute: 0 }, { hour: 1, minute: 0 }, { hour: 6, minute: 30 }]) {
      const light = hourLight(time);
      expect(light.ambient[0]).toBeCloseTo(A * 0.6, 6);
      expect(light.ambient[2]).toBeCloseTo(A * 0.8, 6);
      expect(light.sunColor[0]).toBeCloseTo(S * 0.4, 6);
      expect(light.sunColor[2]).toBeCloseTo(S * 0.5, 6);
      expect(light.sunDirection).toEqual(noon.sunDirection);
      expect(hourTint(time)[0]).toBeCloseTo(0.4, 6);
      expect(hourTint(time)[2]).toBeCloseTo(0.5, 6);
    }
  });

  it('sunset turns orange: 18:00 is row 16, 18:30 half way to row 17', () => {
    expect(hourTint({ hour: 18, minute: 0 }).map((c) => +c.toFixed(6))).toEqual([0.9, 0.9, 0.9]);
    expect(hourTint({ hour: 18, minute: 30 }).map((c) => +c.toFixed(6))).toEqual([0.9, 0.75, 0.55]);
    expect(hourLight({ hour: 18, minute: 30 }).ambient[2]).toBeCloseTo(A * 0.9, 6);
  });

  it('21:00 is row 19', () => {
    const light = hourLight({ hour: 21, minute: 0 });
    expect(light.sunColor.map((c) => +c.toFixed(6))).toEqual([+(S * 0.5).toFixed(6), +(S * 0.5).toFixed(6), +(S * 0.4).toFixed(6)]);
    expect(light.ambient[0]).toBeCloseTo(A * 0.8, 6);
  });

  it('the early afternoon\'s brighter ambient is capped at 1', () => {
    expect(hourLight({ hour: 13, minute: 0 }).ambient).toEqual([1, 1, 1]);
  });
});
