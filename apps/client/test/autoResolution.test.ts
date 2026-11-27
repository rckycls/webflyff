// 2026-11-28 (graphics-presets): the Video page's Resolution Auto (options/autoResolution.ts).
//
// The frames fed here are what the page sees: the time between drawn frames, which the screen's refresh (vsync) and the
// Frame Rate cap round up to whole refreshes. A frame whose drawing takes 20 ms on a 60 Hz screen is a 33.3 ms interval;
// one that takes 5 ms at cap 60 is still 16.7 ms. (2026-11-28, final review: the first tests fed 10 ms intervals at a
// 16.7 ms budget, which a capped page never shows, and hid that Auto could never step back up.)

import { describe, expect, it } from 'vitest';
import { AUTO_SCALES, AutoResolution } from '../src/world/options/autoResolution';

const HZ = 60;
const VSYNC = 1000 / HZ;

/** The interval a frame of `workMs` makes on a `hz` screen under a cap of `cap` frames a second (null: none). */
function intervalOf(workMs: number, cap: number | null = 60, hz = HZ): number {
  const vsync = 1000 / hz;
  const least = cap === null ? 0 : 1000 / cap;
  return Math.max(1, Math.ceil((Math.max(workMs, least) - 0.01) / vsync)) * vsync;
}

/**
 * Feeds `auto` frames from `from` to `to` ms, each taking `workMs(scale)` to draw at the scale it is drawn at, and gives
 * the scale changes it made, with when.
 */
function run(
  auto: AutoResolution, from: number, to: number, workMs: (scale: number) => number, cap: number | null = 60, hz = HZ,
): Array<[number, number]> {
  const changes: Array<[number, number]> = [];
  for (let t = from; t < to;) {
    const ms = intervalOf(workMs(auto.scale), cap, hz);
    t += ms;
    const changed = auto.sample(ms, t);
    if (changed !== null) changes.push([t, changed]);
  }
  return changes;
}

const BUDGET_60 = 1000 / 60;
/** A graphics chip that is the limit: the drawing's time follows the pixels, the square of the scale. */
const gpu = (msAtFull: number) => (scale: number): number => msAtFull * scale * scale;

describe('Resolution Auto', () => {
  it('starts at 1, and its scales run from 1 to 0.5', () => {
    expect(new AutoResolution(() => BUDGET_60).scale).toBe(1);
    expect(AUTO_SCALES).toEqual([1, 0.85, 0.7, 0.5]);
  });

  it('steps down one scale after about 2 s of frames over budget, when the graphics chip is the limit', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    const changes = run(auto, 0, 2200, gpu(22)); // 22 ms at full scale: every frame 33.3 ms
    expect(changes.map(([, s]) => s)).toEqual([0.85]);
    expect(changes[0]![0]).toBeGreaterThanOrEqual(2000);
  });

  it('keeps a step down that helped: 33.3 ms frames became 16.7 ms ones', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    run(auto, 0, 2200, gpu(22));
    // 22 x 0.85² = 15.9 ms: on budget at 0.85; the check window keeps it
    expect(run(auto, 2200, 4500, gpu(22))).toEqual([]);
    expect(auto.scale).toBe(0.85);
  });

  it('does not step down for a short spike (under 2 s)', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    expect(run(auto, 0, 900, gpu(22))).toEqual([]);
    expect(run(auto, 900, 6000, gpu(10))).toEqual([]);
    expect(auto.scale).toBe(1);
  });

  it('steps back up to full once the load is gone, under a cap (frames never show less than the cap)', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    run(auto, 0, 30_000, gpu(40)); // a crowd: down to 0.5
    expect(auto.scale).toBe(0.5);
    // the crowd leaves: 8 ms at full scale, every frame 16.7 ms at any scale
    run(auto, 30_000, 90_000, gpu(8));
    expect(auto.scale).toBe(1);
  });

  it('a step up that made frames slow again is taken back, and tried again less and less often', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    run(auto, 0, 2200, gpu(22));
    expect(auto.scale).toBe(0.85);
    // 22 ms at full: on budget at 0.85, slow at 1. Each try up is 2 s sharp then back to 0.85
    const changes = run(auto, 2200, 182_200, gpu(22));
    const tries = changes.filter(([, s]) => s === 1).length;
    expect(changes.every(([, s]) => s === 1 || s === 0.85)).toBe(true);
    expect(tries).toBeGreaterThanOrEqual(1);
    expect(tries).toBeLessThanOrEqual(4); // 3 minutes: holds of 30, 60, 120 s
    expect(auto.scale).toBe(0.85);
  });

  it('when the processor is the limit, a step down that did not help is taken back, then tried less and less often', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    // 30 ms of work at any scale: 33.3 ms frames whatever the resolution
    const changes = run(auto, 0, 182_200, () => 30);
    const downs = changes.filter(([, s]) => s < 1).length;
    expect(downs).toBeGreaterThanOrEqual(1);
    expect(downs).toBeLessThanOrEqual(4);
    expect(auto.scale).toBe(1);
    const [, back, again] = changes.map(([t]) => t);
    expect(again! - back!).toBeGreaterThanOrEqual(30_000);
  });

  it('never goes below 0.5', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    run(auto, 0, 120_000, gpu(200));
    expect(auto.scale).toBe(0.5);
  });

  it('a 120 Hz screen with no cap: full scale fine, frames well under its budget change nothing', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    expect(run(auto, 0, 30_000, gpu(6), null, 120)).toEqual([]);
  });

  it('a gap of a second or more (a hidden tab) is not a slow frame: the window starts again', () => {
    const auto = new AutoResolution(() => BUDGET_60);
    // the gap just after a window began: alone in it, it would be the window's median
    expect(auto.sample(VSYNC, VSYNC)).toBeNull();
    expect(auto.sample(5000, 5000 + VSYNC)).toBeNull();
    expect(run(auto, 5000 + VSYNC, 9000, gpu(8))).toEqual([]);
    expect(auto.scale).toBe(1);
  });

  it('follows the budget it is given (Frame Rate 30: 33.3 ms frames are on budget)', () => {
    const auto = new AutoResolution(() => 1000 / 30);
    expect(run(auto, 0, 20_000, gpu(20), 30)).toEqual([]);
  });
});
