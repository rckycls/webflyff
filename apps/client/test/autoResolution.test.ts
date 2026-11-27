// 2026-11-28 (graphics-presets): the Video page's Resolution Auto (options/autoResolution.ts).

import { describe, expect, it } from 'vitest';
import { AUTO_SCALES, AutoResolution } from '../src/world/options/autoResolution';

const BUDGET = 1000 / 60;

/**
 * Feeds `auto` frames from `from` to `to` ms, each taking `frameMs(scale)` (the scale it is drawn at), and gives the
 * scale changes it made, with when.
 */
function run(auto: AutoResolution, from: number, to: number, frameMs: (scale: number) => number): Array<[number, number]> {
  const changes: Array<[number, number]> = [];
  for (let t = from; t < to;) {
    const ms = frameMs(auto.scale);
    t += ms;
    const changed = auto.sample(ms, t);
    if (changed !== null) changes.push([t, changed]);
  }
  return changes;
}

describe('Resolution Auto', () => {
  it('starts at 1, and its scales run from 1 to 0.5', () => {
    expect(new AutoResolution(() => BUDGET).scale).toBe(1);
    expect(AUTO_SCALES).toEqual([1, 0.85, 0.7, 0.5]);
  });

  it('steps down one scale after about 2 s of frames over budget by 20% or more', () => {
    const auto = new AutoResolution(() => BUDGET);
    const changes = run(auto, 0, 2100, () => 22);
    expect(changes.map(([, s]) => s)).toEqual([0.85]);
    expect(changes[0]![0]).toBeGreaterThanOrEqual(2000);
  });

  it('does not step down for a short spike (under 2 s)', () => {
    const auto = new AutoResolution(() => BUDGET);
    expect(run(auto, 0, 900, () => 22)).toEqual([]);
    expect(run(auto, 900, 6000, () => 16)).toEqual([]);
    expect(auto.scale).toBe(1);
  });

  it('steps up one scale after about 5 s well under budget (70% or less)', () => {
    const auto = new AutoResolution(() => BUDGET);
    run(auto, 0, 2100, () => 22);
    expect(auto.scale).toBe(0.85);
    const changes = run(auto, 2100, 12_000, () => 10);
    expect(changes.map(([, s]) => s)).toEqual([1]);
    expect(changes[0]![0] - 2100).toBeGreaterThanOrEqual(5000);
  });

  it('never goes above 1 nor below 0.5', () => {
    const fast = new AutoResolution(() => BUDGET);
    expect(run(fast, 0, 20_000, () => 8)).toEqual([]);
    // a graphics chip that is the limit: the frame time follows the scale
    const slow = new AutoResolution(() => BUDGET);
    const changes = run(slow, 0, 60_000, (scale) => 60 * scale);
    expect(changes.map(([, s]) => s)).toEqual([0.85, 0.7, 0.5]);
    expect(slow.scale).toBe(0.5);
  });

  it('a step down that did not make frames at least 10% faster goes back up and holds 30 s', () => {
    // the CPU is the limit: 30 ms frames at any scale
    const auto = new AutoResolution(() => BUDGET);
    const changes = run(auto, 0, 40_000, () => 30);
    // tried, taken back, held 30 s, tried again and taken back again
    expect(changes.map(([, s]) => s)).toEqual([0.85, 1, 0.85, 1]);
    const [, back, again] = changes.map(([t]) => t);
    expect(again! - back!).toBeGreaterThanOrEqual(30_000);
  });

  it('frame times hovering at the threshold change the scale once, not back and forth', () => {
    const auto = new AutoResolution(() => BUDGET);
    // just over the budget's 20% at full scale, well inside it one scale down
    const changes = run(auto, 0, 60_000, (scale) => 20.5 * scale);
    expect(changes.map(([, s]) => s)).toEqual([0.85]);
  });

  it('a gap of a second or more (a hidden tab) is not a slow frame: the window starts again', () => {
    const auto = new AutoResolution(() => BUDGET);
    // the gap just after a window began: alone in it, it would be the window's median
    expect(auto.sample(16, 16)).toBeNull();
    expect(auto.sample(5000, 5016)).toBeNull();
    expect(run(auto, 5016, 9000, () => 16)).toEqual([]);
    expect(auto.scale).toBe(1);
  });

  it('follows the budget it is given (Frame Rate 30: 33 ms frames are fine)', () => {
    const auto = new AutoResolution(() => 1000 / 30);
    expect(run(auto, 0, 10_000, () => 33)).toEqual([]);
  });
});
