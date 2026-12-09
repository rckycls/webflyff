// 2026-12-09 (bot service): the worker pool: each region's worker, a worker that ends started again (waiting longer each
// time, back to the first wait after half an hour up), the stop, and a real worker thread run through tsx.
import { describe, expect, it } from 'vitest';
import { WorkerPool, threadSpawner, workerGroups } from '../src/manager/pool';
import type { PoolDeps, ThreadLike } from '../src/manager/pool';
import type { FromWorker, ToWorker, WorkerInit } from '../src/worker/protocol';
import type { TownBotsSettings } from '../src/settings';

interface FakeThread extends ThreadLike {
  init: WorkerInit;
  posted: ToWorker[];
  say(m: FromWorker): void;
  exit(code: number, error?: Error): void;
  terminated: boolean;
}

function rig(groups: string[][]) {
  const threads: FakeThread[] = [];
  const timers: Array<{ fn: () => void; ms: number; done: boolean }> = [];
  const lines: string[] = [];
  const got: Array<[number, FromWorker]> = [];
  const lost: number[] = [];
  const deps: PoolDeps = {
    spawn: (init) => {
      let onMessage: (m: FromWorker) => void = () => {};
      let onExit: (code: number, error?: Error) => void = () => {};
      const t: FakeThread = {
        init, posted: [], terminated: false,
        post: (m) => { t.posted.push(m); },
        onMessage: (fn) => { onMessage = fn; },
        onExit: (fn) => { onExit = fn; },
        terminate: async () => { t.terminated = true; },
        say: (m) => onMessage(m),
        exit: (code, error) => onExit(code, error),
      };
      threads.push(t);
      return t;
    },
    log: (l) => lines.push(l),
    setTimer: (fn, ms) => { timers.push({ fn, ms, done: false }); },
  };
  const pool = new WorkerPool(groups, { configPath: 'x.json', gatewayPort: 9000, certifierAddress: '127.0.0.1:1' }, deps, (i, m) => got.push([i, m]), (i) => lost.push(i));
  /** Fires the waiting timers of `ms`. */
  const fire = (ms: number): void => {
    for (const t of timers.filter((x) => x.ms === ms && !x.done)) { t.done = true; t.fn(); }
  };
  return { pool, threads, timers, lines, got, lost, fire };
}

describe('workerGroups', () => {
  it('takes the settings\' groups, else one group of every region', () => {
    const regions = { r1: {}, r2: {} };
    expect(workerGroups({ regions, workerGroups: [['r2'], ['r1']] } as unknown as TownBotsSettings)).toEqual([['r2'], ['r1']]);
    expect(workerGroups({ regions } as unknown as TownBotsSettings)).toEqual([['r1', 'r2']]);
  });
});

describe('WorkerPool', () => {
  it('routes a region to its worker', () => {
    const r = rig([['r1', 'r3'], ['r2']]);
    r.pool.start();
    expect(r.pool.count).toBe(2);
    expect(r.threads.map((t) => t.init)).toEqual([
      { configPath: 'x.json', gatewayPort: 9000, certifierAddress: '127.0.0.1:1', index: 0, regions: ['r1', 'r3'] },
      { configPath: 'x.json', gatewayPort: 9000, certifierAddress: '127.0.0.1:1', index: 1, regions: ['r2'] },
    ]);
    expect([r.pool.indexOf('r3'), r.pool.indexOf('r2')]).toEqual([0, 1]);
    expect(r.pool.regions(1)).toEqual(['r2']);
    expect(r.pool.ready(1)).toBe(false);
    r.threads[1]!.say({ type: 'ready' });
    expect(r.pool.ready(1)).toBe(true);
    r.pool.send(1, { type: 'login', account: 'a' });
    expect(r.threads[1]!.posted).toEqual([{ type: 'login', account: 'a' }]);
    expect(r.threads[0]!.posted).toEqual([]);
    expect(r.got).toEqual([[1, { type: 'ready' }]]);
  });

  it('restarts a worker that ended, waiting longer each time, and the first wait again after half an hour up', () => {
    const r = rig([['r1']]);
    r.pool.start();
    r.threads[0]!.say({ type: 'ready' });
    r.threads[0]!.exit(1, new Error('boom'));
    expect(r.pool.ready(0)).toBe(false);
    expect(r.lost).toEqual([0]);
    expect(r.lines).toContain('worker 0 ended (code 1: boom): restarting in 10 s');
    expect(r.threads).toHaveLength(1);
    r.fire(10_000);
    expect(r.threads).toHaveLength(2);
    r.threads[1]!.exit(1);
    expect(r.lines).toContain('worker 0 ended (code 1): restarting in 20 s');
    r.fire(20_000);
    r.threads[2]!.exit(1);
    expect(r.lines.at(-1)).toBe('worker 0 ended (code 1): restarting in 40 s');
    r.fire(40_000);
    r.fire(1_800_000); // the fourth one stays up half an hour
    r.threads[3]!.exit(1);
    expect(r.lines.at(-1)).toBe('worker 0 ended (code 1): restarting in 10 s');
    // the old threads' news is not taken
    r.threads[0]!.say({ type: 'ready' });
    expect(r.pool.ready(0)).toBe(false);
  });

  it('caps the wait at 5 minutes', () => {
    const r = rig([['r1']]);
    r.pool.start();
    for (const ms of [10_000, 20_000, 40_000, 80_000, 160_000, 300_000]) {
      r.threads.at(-1)!.exit(1);
      expect(r.lines.at(-1)).toBe(`worker 0 ended (code 1): restarting in ${ms / 1000} s`);
      r.fire(ms);
    }
    r.threads.at(-1)!.exit(1);
    expect(r.lines.at(-1)).toBe('worker 0 ended (code 1): restarting in 300 s');
  });

  it('does not restart while stopping, and stop resolves at the deadline', async () => {
    const r = rig([['r1'], ['r2']]);
    r.pool.start();
    r.threads[0]!.say({ type: 'ready' });
    r.threads[1]!.say({ type: 'ready' });
    let done = false;
    const stopped = r.pool.stop(4_000).then(() => { done = true; });
    expect(r.threads.map((t) => t.posted)).toEqual([[{ type: 'stop' }], [{ type: 'stop' }]]);
    r.threads[0]!.say({ type: 'stopped' });
    r.threads[1]!.exit(0);
    expect(r.lost).toEqual([]);
    expect(r.timers.filter((t) => t.ms === 10_000)).toEqual([]);
    await stopped;
    expect(done).toBe(true);
    expect(r.threads.every((t) => t.terminated || t === r.threads[1])).toBe(true);
    // a worker that never says it stopped: the deadline
    const s = rig([['r1']]);
    s.pool.start();
    let over = false;
    const late = s.pool.stop(4_000).then(() => { over = true; });
    await Promise.resolve();
    expect(over).toBe(false);
    s.fire(4_000);
    await late;
    expect(over).toBe(true);
    expect(s.threads[0]!.terminated).toBe(true);
  });

  it('runs a real worker thread under tsx', async () => {
    const spawn = threadSpawner(['--import', 'tsx'], new URL('./fixtures/readyWorker.ts', import.meta.url));
    const thread = spawn({ index: 0, configPath: '-', regions: ['r1', 'r2'], gatewayPort: 1, certifierAddress: '-' });
    const got: FromWorker[] = [];
    const stopped = new Promise<void>((resolve) => thread.onMessage((m) => { got.push(m); if (m.type === 'stopped') resolve(); }));
    const exited = new Promise<number>((resolve) => thread.onExit((code) => resolve(code)));
    await new Promise<void>((resolve) => { const t = setInterval(() => { if (got.length >= 2) { clearInterval(t); resolve(); } }, 20); });
    expect(got).toEqual([{ type: 'ready' }, { type: 'log', line: 'regions r1,r2' }]);
    thread.post({ type: 'stop' });
    await stopped;
    await thread.terminate();
    expect(typeof (await exited)).toBe('number');
  }, 30_000);
});
