import { afterEach, describe, expect, it, vi } from 'vitest';

describe('StallWatch', () => {
  it('says how long the program stood still when a loop comes 5 s late or more (2026-11-24)', async () => {
    const { StallWatch } = await import('../src/runner');
    const watch = new StallWatch();
    expect(watch.seen(0)).toBeUndefined();
    expect(watch.seen(8)).toBeUndefined();
    expect(watch.seen(4_000)).toBeUndefined();
    expect(watch.seen(30_000)).toBe(26_000);
    expect(watch.seen(30_010)).toBeUndefined();
  });
});

describe('StepLoop (2026-12-09, bot service)', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('StepLoop steps only the bots in the world, and a throwing bot does not stop the others', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });
    const { StepLoop } = await import('../src/runner');
    const steps: Record<string, number> = { a: 0, b: 0, c: 0 };
    const frames: Record<string, number> = { a: 0, b: 0, c: 0 };
    const bot = (name: string, playing: boolean, throws = false) => ({
      name,
      playing: () => playing,
      frame: () => { frames[name]!++; },
      step: () => { steps[name]!++; if (throws) throw new Error('boom'); },
    });
    const lines: string[] = [];
    const bots = [bot('a', true), bot('b', false), bot('c', true, true)];
    const loop = new StepLoop(() => bots, { now: () => Date.now(), log: (l) => lines.push(l) });
    loop.start();
    vi.advanceTimersByTime(1000);
    loop.stop();
    expect(steps.a).toBeGreaterThanOrEqual(55);
    expect(steps.a).toBeLessThanOrEqual(61);
    expect(steps.c).toBe(steps.a);
    expect(steps.b).toBe(0);
    expect(frames.b).toBe(0);
    expect(frames.a).toBeGreaterThan(0);
    expect(lines.filter((l) => l.startsWith('c: a step failed'))).toHaveLength(1);
    const then = steps.a;
    vi.advanceTimersByTime(1000);
    expect(steps.a).toBe(then);
  });
});
