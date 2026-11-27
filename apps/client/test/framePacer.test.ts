// 2026-11-28 (graphics-presets): the Video page's Frame Rate (options/framePacer.ts).

import { describe, expect, it } from 'vitest';
import { FramePacer } from '../src/world/options/framePacer';

/** The frames `pacer` draws of a screen at `hz` over `ms`, the screen's frame times shifted by `jitter(i)` ms. */
function drawn(pacer: FramePacer, hz: number, ms = 1000, start = 1000, jitter: (i: number) => number = () => 0): number {
  let count = 0;
  const frames = Math.round((ms * hz) / 1000);
  for (let i = 0; i < frames; i++) if (pacer.shouldDraw(start + (i * 1000) / hz + jitter(i))) count++;
  return count;
}

const capped = (cap: number | null): FramePacer => {
  const pacer = new FramePacer();
  pacer.cap = cap;
  return pacer;
};

describe('the frame pacer (Frame Rate 30 / 60 / Max)', () => {
  it('draws every frame of a 60 Hz screen at cap 60, and with no cap', () => {
    expect(drawn(capped(60), 60)).toBe(60);
    expect(drawn(capped(null), 60)).toBe(60);
    expect(drawn(capped(null), 144)).toBe(144);
  });

  it('draws every other frame of a 120 Hz screen at cap 60', () => {
    expect(drawn(capped(60), 120)).toBe(60);
  });

  it('draws every other frame of a 60 Hz screen at cap 30', () => {
    expect(drawn(capped(30), 60)).toBe(30);
  });

  it('draws two frames of three of a 90 Hz screen at cap 60 (about 60, not 45)', () => {
    const n = drawn(capped(60), 90);
    expect(n).toBeGreaterThanOrEqual(59);
    expect(n).toBeLessThanOrEqual(61);
  });

  it('draws about 60 of a 144 Hz screen at cap 60', () => {
    const n = drawn(capped(60), 144);
    expect(n).toBeGreaterThanOrEqual(59);
    expect(n).toBeLessThanOrEqual(61);
  });

  it('draws at once after a 5 s gap (a hidden tab), then keeps the cap', () => {
    const pacer = capped(30);
    expect(drawn(pacer, 60, 1000, 1000)).toBe(30);
    expect(pacer.shouldDraw(7000)).toBe(true);
    expect(drawn(pacer, 60, 1000, 7000 + 1000 / 60)).toBe(30);
  });

  it('tolerates frames arriving 1-2 ms early or late (the browser\'s jitter) at cap 60 on 60 Hz', () => {
    expect(drawn(capped(60), 60, 1000, 1000, (i) => (i % 2 === 0 ? -1.5 : 1.5))).toBe(60);
  });

  it('2026-11-28 (final review): a screen a little faster than the cap (60.05 Hz, 61 Hz) drops no frame at cap 60', () => {
    // 20 s of a 60.05 Hz screen: the frames come earlier by 0.014 ms each, which a fixed schedule turned into a dropped
    // frame every few seconds
    expect(drawn(capped(60), 60.05, 20_000)).toBe(Math.round(20 * 60.05));
    expect(drawn(capped(60), 61, 5_000)).toBe(5 * 61);
    expect(drawn(capped(60), 59.94, 20_000)).toBe(Math.round(20 * 59.94));
  });

  it('a cap changed while drawing takes effect from the next frame', () => {
    const pacer = capped(null);
    expect(drawn(pacer, 60, 500, 1000)).toBe(30);
    pacer.cap = 30;
    expect(drawn(pacer, 60, 1000, 1500)).toBe(30);
  });
});
