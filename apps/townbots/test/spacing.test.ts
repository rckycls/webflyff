// 2026-12-09 (bot service): the manager's login pace (Spacer) and each bot's waits after a failure (Backoff: the old
// LoginScheduler's numbers, 30 s doubling to 10 minutes, forgotten after half an hour in the world).
import { describe, expect, it } from 'vitest';
import { Backoff, Spacer } from '../src/manager/spacing';

const SEC = 1000, MIN = 60 * SEC;

describe('Backoff', () => {
  it('lets a new bot in at once', () => {
    const b = new Backoff(() => 0);
    expect(b.ready('b0')).toBe(true);
  });

  it('backs off a failing bot 30 s, then 60 s, then 120 s', () => {
    let t = 0;
    const b = new Backoff(() => t);
    b.failed('b0');
    t = 29 * SEC; expect(b.ready('b0')).toBe(false);
    t = 30 * SEC; expect(b.ready('b0')).toBe(true);
    b.failed('b0');
    t = 30 * SEC + 59 * SEC; expect(b.ready('b0')).toBe(false);
    t = 90 * SEC; expect(b.ready('b0')).toBe(true);
    b.failed('b0');
    t = 90 * SEC + 119 * SEC; expect(b.ready('b0')).toBe(false);
    t = 210 * SEC; expect(b.ready('b0')).toBe(true);
  });

  it('caps the wait at 10 minutes', () => {
    let t = 0;
    const b = new Backoff(() => t);
    for (let i = 0; i < 12; i++) b.failed('b0');
    t = 10 * MIN - 1; expect(b.ready('b0')).toBe(false);
    t = 10 * MIN; expect(b.ready('b0')).toBe(true);
  });

  it('forgets the waits of a bot that stayed in the world half an hour', () => {
    let t = 0;
    const b = new Backoff(() => t);
    b.failed('b0'); b.failed('b0'); b.failed('b0'); // next wait 240 s
    t = 10 * MIN; b.entered('b0');
    t = 41 * MIN; b.ended('b0');
    t = 41 * MIN + 30 * SEC; expect(b.ready('b0')).toBe(true);
  });

  it('keeps growing the wait of a bot whose session ended early', () => {
    let t = 0;
    const b = new Backoff(() => t);
    b.entered('b0');
    t = MIN; b.ended('b0'); // 30 s
    t = 2 * MIN; b.entered('b0');
    t = 3 * MIN; b.ended('b0'); // 60 s
    t = 3 * MIN + 59 * SEC; expect(b.ready('b0')).toBe(false);
    t = 4 * MIN; expect(b.ready('b0')).toBe(true);
  });

  it('clear: no wait, the next failure waits 30 s again', () => {
    let t = 0;
    const b = new Backoff(() => t);
    b.failed('b0'); b.failed('b0');
    b.clear('b0');
    expect(b.ready('b0')).toBe(true);
    b.failed('b0');
    t = 30 * SEC; expect(b.ready('b0')).toBe(true);
  });
});

describe('Spacer', () => {
  it('spaces goes at about n a minute, never closer than 0.7 of the gap', () => {
    let t = 0;
    const s = new Spacer(() => t, () => 0); // random 0: the shortest gap
    expect(s.due(3)).toBe(true);
    s.mark();
    t = 13_999; expect(s.due(3)).toBe(false); // 20 000 * 0.7 = 14 000
    t = 14_000; expect(s.due(3)).toBe(true);
  });

  it('draws the longest gap at 1.3 of it', () => {
    let t = 0;
    const s = new Spacer(() => t, () => 0.999999);
    s.mark();
    t = 25_999; expect(s.due(3)).toBe(false);
    t = 26_000; expect(s.due(3)).toBe(true);
  });

  it('follows a pace that changes after the mark', () => {
    let t = 0;
    const s = new Spacer(() => t, () => 0.5); // the gap itself
    s.mark();
    t = 10_000; expect(s.due(3)).toBe(false);
    expect(s.due(6)).toBe(true); // 10 000 ms at 6 a minute
  });
});
