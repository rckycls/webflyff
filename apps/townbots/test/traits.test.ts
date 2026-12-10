import { describe, expect, it } from 'vitest';
import { moodOf, traitsOf, withMood } from '../src/traits';
import { BEHAVIOUR } from './fakeBehaviour';

const keys = (n: number): string[] => Array.from({ length: n }, (_, i) => `bot${i}`);

describe('traits (2026-12-09 part 2)', () => {
  it('gives one bot the same traits every time', () => {
    expect(traitsOf('bot7', BEHAVIOUR)).toEqual(traitsOf('bot7', BEHAVIOUR));
    expect(traitsOf('bot7', BEHAVIOUR)).not.toEqual(traitsOf('bot8', BEHAVIOUR));
  });

  it('keeps each trait inside its range', () => {
    const { hunt, traits } = BEHAVIOUR;
    const inside = (v: number, [lo, hi]: [number, number]): boolean => v >= lo && v <= hi;
    for (const key of keys(500)) {
      const t = traitsOf(key, BEHAVIOUR);
      expect(inside(t.potionAt, hunt.potionAt), key).toBe(true);
      expect(inside(t.backOffAt, hunt.backOffAt), key).toBe(true);
      expect(inside(t.plainHits, hunt.plainHits), key).toBe(true);
      expect(inside(t.gather, hunt.gather) && Number.isInteger(t.gather), key).toBe(true);
      expect(t.hopsPerMin === 0 || inside(t.hopsPerMin, traits.hopsPerMin), key).toBe(true);
      expect(inside(t.breaksPerHour, traits.breaksPerHour), key).toBe(true);
      expect(inside(t.social, traits.social), key).toBe(true);
      expect(inside(t.pausesPerMin, traits.pausesPerMin), key).toBe(true);
    }
  });

  it('makes about the hopper share hop, the rest never', () => {
    const hops = keys(1000).map((key) => traitsOf(key, BEHAVIOUR).hopsPerMin);
    const share = hops.filter((h) => h > 0).length / hops.length;
    expect(share).toBeGreaterThanOrEqual(0.25);
    expect(share).toBeLessThanOrEqual(0.35);
  });

  it('a mood scales breaks and social, nothing else', () => {
    const t = traitsOf('bot3', BEHAVIOUR);
    const m = withMood(t, { name: 'x', weight: 1, breaks: 2, social: 0.5 });
    expect(m).toEqual({ ...t, breaksPerHour: t.breaksPerHour * 2, social: t.social * 0.5 });
  });

  it('keeps a mood-scaled social at most 1', () => {
    const t = { ...traitsOf('bot3', BEHAVIOUR), social: 0.8 };
    expect(withMood(t, { name: 'x', weight: 1, breaks: 1, social: 2 }).social).toBe(1);
  });

  it('picks moods by weight', () => {
    // weights 1 and 3: the first quarter is the first mood
    expect(moodOf(BEHAVIOUR, () => 0.2).name).toBe('steady');
    expect(moodOf(BEHAVIOUR, () => 0.3).name).toBe('idle');
    expect(moodOf(BEHAVIOUR, () => 0.999).name).toBe('idle');
  });
});
