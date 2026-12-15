// Custom (owner 2026-12-14): Christmas Madrigal's switch, snowflake count and decoration list (winter/christmas.ts).
import { describe, expect, test } from 'vitest';
import { winterTexture } from '@flyffweb/scene';
import { CHRISTMAS_DECORATIONS, SEASON_WINTER, isChristmas, isWinter, snowflakes } from '../src/world/winter/christmas';

describe('Christmas Madrigal', () => {
  test('only Madrigal in the server\'s winter', () => {
    expect(isChristmas(SEASON_WINTER, 1)).toBe(true);
    expect(isChristmas(0, 1)).toBe(false);
    expect(isChristmas(SEASON_WINTER, 2)).toBe(false);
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
