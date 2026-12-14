import { describe, expect, it } from 'vitest';
import { MARKER_MAX_AGE_MS, QuestMarkerCache } from '../src/world/quests/questMarkers';

describe('QuestMarkerCache (2026-12-12, lag batch 1)', () => {
  it('works a marker out once, again when the stamp changes, and again when it is old', () => {
    const cache = new QuestMarkerCache();
    let worked = 0;
    const work = () => { worked++; return 'available' as const; };
    cache.frame(0, 1, 5);
    expect(cache.get('a', work)).toBe('available');
    cache.frame(16, 1, 5);
    expect(cache.get('a', work)).toBe('available');
    expect(worked).toBe(1);
    cache.frame(32, 2, 5);
    cache.get('a', work);
    expect(worked).toBe(2);
    cache.frame(32 + MARKER_MAX_AGE_MS, 2, 5);
    cache.get('a', work);
    expect(worked).toBe(3);
  });

  it('keeps "no marker" too', () => {
    const cache = new QuestMarkerCache();
    let worked = 0;
    cache.frame(0, 1);
    cache.get('a', () => { worked++; return null; });
    expect(cache.get('a', () => { worked++; return null; })).toBeNull();
    expect(worked).toBe(1);
  });
});
