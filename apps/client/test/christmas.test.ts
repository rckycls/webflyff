// Custom (owner 2026-12-14): Christmas Madrigal's switch, snowflake count and decoration list (winter/christmas.ts).
import { describe, expect, test } from 'vitest';
import { winterTexture } from '@flyffweb/scene';
import { CHRISTMAS_DECORATIONS, SEASON_WINTER, christmasTracks, isChristmas, isManilaNight, isWinter, snowflakes } from '../src/world/winter/christmas';

describe('Christmas Madrigal', () => {
  test('only Madrigal in the server\'s winter', () => {
    expect(isChristmas(SEASON_WINTER, 1)).toBe(true);
    expect(isChristmas(0, 1)).toBe(false);
    expect(isChristmas(SEASON_WINTER, 2)).toBe(false);
  });

  test('lively songs from 6 in the morning in Manila, mellow ones from 6 in the evening', () => {
    const manila = (time: string): number => Date.parse(`2026-12-20T${time}+08:00`);
    expect(isManilaNight(manila('05:59:59'))).toBe(true);
    expect(isManilaNight(manila('06:00:00'))).toBe(false);
    expect(isManilaNight(manila('17:59:59'))).toBe(false);
    expect(isManilaNight(manila('18:00:00'))).toBe(true);
    expect(isManilaNight(manila('00:00:00'))).toBe(true);
  });

  test('the file name says when a song plays; one without a time plays at both', () => {
    const music = (...names: string[]) => ({
      music: Object.fromEntries([['7', { ogg: 'music/town.ogg' }], ...names.map((name, i) => [String(9001 + i), { ogg: `music/${name}.ogg` }])]),
    });
    expect(christmasTracks(music('xmasday01_a', 'xmasnight01_b', 'xmas_own'))).toEqual({ day: [9001, 9003], night: [9002, 9003] });
    // the assets from before the two lists, and a list with no song of its own: all of them
    expect(christmasTracks(music('xmas01_a', 'xmas02_b'))).toEqual({ day: [9001, 9002], night: [9001, 9002] });
    expect(christmasTracks(music('xmasday01_a'))).toEqual({ day: [9001], night: [9001] });
    expect(christmasTracks(music())).toEqual({ day: [], night: [] });
  });

  test('Frozen Kebaras (247) has the snow in every season, but is not Christmas Madrigal: no decorations, no carols', () => {
    // custom (owner 2026-12-15): Frozen Kebaras
    expect(isWinter(0, 247)).toBe(true);
    expect(isWinter(SEASON_WINTER, 247)).toBe(true);
    expect(isChristmas(SEASON_WINTER, 247)).toBe(false);
    expect(isWinter(SEASON_WINTER, 1)).toBe(true);
    expect(isWinter(0, 1)).toBe(false);
    expect(isWinter(SEASON_WINTER, 245)).toBe(false);
  });

  test('Saint Morning Circus (248) has no snow, in winter either: a warm dusk', () => {
    // custom (owner 2026-12-15): Saint Morning Circus
    expect(isWinter(0, 248)).toBe(false);
    expect(isWinter(SEASON_WINTER, 248)).toBe(false);
    expect(isChristmas(SEASON_WINTER, 248)).toBe(false);
  });

  test('Weather Off draws no snow, Low less than Normal, a touch screen fewer', () => {
    expect(snowflakes(0, false)).toBe(0);
    expect(snowflakes(1, false)).toBeGreaterThan(0);
    expect(snowflakes(2, false)).toBeGreaterThan(snowflakes(1, false));
    expect(snowflakes(2, true)).toBeLessThan(snowflakes(2, false));
  });

  test('a tree\'s texture has its snowy copy, the terrain\'s and a texture without one stay', () => {
    const swap = winterTexture((key) => key === 'textures/snow_leaf.dds.ktx2' || key === 'textures/terrain/snow_a.dds.ktx2');
    expect(swap('textures/leaf.dds.ktx2')).toBe('textures/snow_leaf.dds.ktx2');
    expect(swap('textures/wall.dds.ktx2')).toBe('textures/wall.dds.ktx2');
    expect(swap('textures/terrain/a.dds.ktx2')).toBe('textures/terrain/a.dds.ktx2');
  });

  test('every decoration stands on Madrigal with a sensible size', () => {
    expect(CHRISTMAS_DECORATIONS.length).toBeGreaterThan(100);
    for (const [model, x, z, , scale] of CHRISTMAS_DECORATIONS) {
      expect(model).toMatch(/^obj_(evexmastree|cf_snowtree01|cf_snowmen0[46]|cf_item_(red|green)presentbox)$/);
      expect(x > 3000 && x < 9500 && z > 2500 && z < 5500).toBe(true);
      expect(scale > 0 && scale < 3).toBe(true);
    }
  });
});
