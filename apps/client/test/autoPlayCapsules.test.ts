// custom (owner 2026-12-21): the Auto Play Time Capsules in the game data (items/autoPlayCapsules.ts).
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  AUTOPLAY_CAPSULE_10H, AUTOPLAY_CAPSULE_1H, AUTOPLAY_CAPSULE_2H, AUTOPLAY_CAPSULE_5H, AUTOPLAY_CAPSULE_HOURS, AUTOPLAY_CAPSULE_PROPS, withAutoPlayCapsules,
} from '../src/world/items/autoPlayCapsules';

describe('withAutoPlayCapsules', () => {
  it('adds the four capsules: ids 20992-20995, scrolls that stack, each with its own icon and its hours in the name', () => {
    const props = withAutoPlayCapsules(new Map<number, WebItemProp>());
    expect([...props.keys()]).toEqual([20992, 20993, 20994, 20995]);
    expect(props.get(AUTOPLAY_CAPSULE_1H)).toMatchObject({ name: 'Auto Play Time Capsule (1 hour)', kind1: 5, kind2: 19, kind3: 50, packMax: 9999 });
    expect(props.get(AUTOPLAY_CAPSULE_2H)?.name).toBe('Auto Play Time Capsule (2 hours)');
    expect(props.get(AUTOPLAY_CAPSULE_5H)?.name).toBe('Auto Play Time Capsule (5 hours)');
    expect(props.get(AUTOPLAY_CAPSULE_10H)?.name).toBe('Auto Play Time Capsule (10 hours)');
    expect(new Set(AUTOPLAY_CAPSULE_PROPS.map((p) => p.icon)).size).toBe(4);
    expect(props.get(AUTOPLAY_CAPSULE_1H)?.exeTarget).toBeUndefined(); // used at once, not aimed at an item
    expect([...AUTOPLAY_CAPSULE_HOURS.values()]).toEqual([1, 2, 5, 10]);
  });

  it('keeps a converted row when the catalog has one', () => {
    const converted = { ...AUTOPLAY_CAPSULE_PROPS[0]!, name: 'Converted' };
    expect(withAutoPlayCapsules(new Map([[AUTOPLAY_CAPSULE_1H, converted]])).get(AUTOPLAY_CAPSULE_1H)?.name).toBe('Converted');
  });
});
