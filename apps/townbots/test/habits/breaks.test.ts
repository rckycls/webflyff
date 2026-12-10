// 2026-12-09 (bot service part 2): a bot's break clock: its breaks come at random, about `perHour` an hour, never two
// within 3 minutes; a bot with 0 an hour never takes one.
import { describe, expect, it } from 'vitest';
import { BreakClock, MIN_GAP_MS } from '../../src/habits/breaks';

const MIN = 60_000;

/** A seeded random (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The gaps between `n` breaks, the clock read every 5 s. */
function gaps(perHour: number, random: () => number, n: number): number[] {
  const clock = new BreakClock(perHour, random, 0);
  const out: number[] = [];
  let last = 0;
  for (let t = 0; out.length < n; t += 5_000) {
    if (!clock.due(t)) continue;
    out.push(t - last);
    last = t;
    clock.next(t);
  }
  return out;
}

describe('BreakClock', () => {
  it('a clock of 2 an hour averages about 30 minutes', () => {
    const all = gaps(2, seeded(7), 2000);
    const mean = all.reduce((s, g) => s + g, 0) / all.length;
    expect(mean).toBeGreaterThan(27 * MIN);
    expect(mean).toBeLessThan(33 * MIN);
    // at random: some short, some long
    expect(all.some((g) => g < 10 * MIN)).toBe(true);
    expect(all.some((g) => g > 60 * MIN)).toBe(true);
  });

  it('never under 3 minutes', () => {
    expect(MIN_GAP_MS).toBe(3 * MIN);
    expect(Math.min(...gaps(30, seeded(3), 500))).toBeGreaterThanOrEqual(3 * MIN);
    const clock = new BreakClock(60, () => 0, 0);
    expect(clock.due(3 * MIN - 1)).toBe(false);
    expect(clock.due(3 * MIN)).toBe(true);
  });

  it('0 an hour is never due', () => {
    const clock = new BreakClock(0, Math.random, 0);
    expect(clock.due(1e12)).toBe(false);
    clock.next(1e12);
    expect(clock.due(2e12)).toBe(false);
  });
});
