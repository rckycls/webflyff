import { expect, it, vi } from 'vitest';
import { LoadClock, SimulationClock } from '../src/world/simulationClock';

it('advances simulation without render callbacks, respects manual pause and terminates its worker', () => {
  let now = 0, paused = false;
  const worker = { onmessage: null as (() => void) | null, terminate: vi.fn() };
  const tick = vi.fn();
  const clock = new SimulationClock(tick, () => paused, () => ({
    addEventListener: (_type, listener) => { worker.onmessage = listener; }, terminate: worker.terminate,
  }), () => now);
  now = 100; worker.onmessage!(); expect(tick).toHaveBeenLastCalledWith(6, 100);
  paused = true; now = 300; worker.onmessage!(); expect(tick).toHaveBeenCalledTimes(1);
  paused = false; now = 400; worker.onmessage!(); expect(tick).toHaveBeenLastCalledWith(6, 400);
  clock.dispose(); expect(worker.terminate).toHaveBeenCalledOnce();
});

// 2026-12-14 (owner, "same party skill, different time left"): a stall drops rules steps, never their time
it('reports the steps a stall drops, and none for a pause', () => {
  let now = 0, paused = false, pulse = (): void => {};
  const tick = vi.fn(), lost = vi.fn();
  const clock = new SimulationClock(tick, () => paused, () => ({
    addEventListener: (_type, listener) => { pulse = listener; }, terminate: () => {},
  }), () => now);
  clock.onLost = lost;
  now = 100; pulse();
  expect(lost).not.toHaveBeenCalled();
  now = 10_100; pulse(); // 10 s with no pulse: 600 steps owed, 60 run
  expect(tick).toHaveBeenLastCalledWith(60, 10_100);
  expect(lost).toHaveBeenCalledExactlyOnceWith(540);
  paused = true; now = 20_000; pulse();
  paused = false; now = 20_100; pulse();
  expect(lost).toHaveBeenCalledOnce();
});

it('puts a stall on the clock before the messages that waited through it', () => {
  let now = 0, pulse = (): void => {};
  const tick = vi.fn(), lost = vi.fn();
  const clock = new SimulationClock(tick, () => false, () => ({
    addEventListener: (_type, listener) => { pulse = listener; }, terminate: () => {},
  }), () => now);
  clock.onLost = lost;
  now = 100; clock.settle(); // nothing over the cap: the steps stay owed
  expect(lost).not.toHaveBeenCalled();
  now = 10_000; clock.settle();
  expect(lost).toHaveBeenCalledExactlyOnceWith(540);
  expect(tick).not.toHaveBeenCalled();
  pulse(); // the second that is left runs as ever
  expect(tick).toHaveBeenCalledExactlyOnceWith(60, 10_000);
  expect(lost).toHaveBeenCalledOnce();
});

it('counts the time a map takes to load, in whole steps and each once', () => {
  let now = 1_000;
  const lost = vi.fn();
  const clock = new LoadClock(lost, () => now);
  clock.settle();
  expect(lost).not.toHaveBeenCalled();
  now = 1_025; clock.settle(); // 1.5 steps: one now, the half kept
  expect(lost).toHaveBeenLastCalledWith(1);
  now = 16_000; clock.settle();
  expect(lost).toHaveBeenLastCalledWith(899); // 900 steps in all
});
