// 2026-12-09 (bot service): the worker threads, one per group of regions (`workerGroups` in the settings; none: one
// worker for every region). A worker that ends while the program runs is started again: after 10 s, then twice as long
// each time up to 5 minutes, and after 10 s again once one stayed up half an hour. Messages from a thread that has
// ended are dropped; nothing is sent to a worker until it says it is ready.
import { Worker } from 'node:worker_threads';
import type { PoolLike } from './manager';
import type { TownBotsSettings } from '../settings';
import type { FromWorker, ToWorker, WorkerInit } from '../worker/protocol';

export function workerGroups(settings: TownBotsSettings): string[][] {
  return settings.workerGroups ?? [Object.keys(settings.regions)];
}

export interface ThreadLike {
  post(m: ToWorker): void;
  onMessage(fn: (m: FromWorker) => void): void;
  onExit(fn: (code: number, error?: Error) => void): void;
  terminate(): Promise<unknown>;
}

export interface PoolDeps {
  spawn(init: WorkerInit): ThreadLike;
  log(line: string): void;
  setTimer(fn: () => void, ms: number): void;
}

/** Worker threads of `file` (the bots' worker), run with `execArgv` (default: this program's, so tsx loads it too). */
export function threadSpawner(execArgv?: string[], file: URL = new URL('../worker/workerMain.ts', import.meta.url)): PoolDeps['spawn'] {
  return (init) => {
    const worker = new Worker(file, { workerData: init, execArgv: execArgv ?? process.execArgv });
    let failed: Error | undefined;
    worker.on('error', (error: Error) => { failed = error; });
    return {
      post: (m) => worker.postMessage(m),
      onMessage: (fn) => { worker.on('message', fn); },
      onExit: (fn) => { worker.on('exit', (code: number) => fn(code, failed)); },
      terminate: () => worker.terminate(),
    };
  };
}

const FIRST_WAIT_MS = 10_000;
const MAX_WAIT_MS = 300_000;
const UP_RESET_MS = 1_800_000;

interface Slot {
  regions: string[];
  thread: ThreadLike | undefined;
  ready: boolean;
  wait: number;
  /** Resolves the stop's wait for this worker (`stopped`, or its end). */
  done: (() => void) | undefined;
}

export class WorkerPool implements PoolLike {
  private readonly slots: Slot[];
  private readonly byRegion = new Map<string, number>();
  private stopping = false;

  constructor(
    groups: string[][],
    private readonly base: Omit<WorkerInit, 'index' | 'regions'>,
    private readonly deps: PoolDeps,
    private readonly onMessage: (index: number, m: FromWorker) => void,
    private readonly onLost: (index: number) => void,
  ) {
    this.slots = groups.map((regions) => ({ regions: [...regions], thread: undefined, ready: false, wait: FIRST_WAIT_MS, done: undefined }));
    groups.forEach((regions, i) => { for (const r of regions) this.byRegion.set(r, i); });
  }

  get count(): number {
    return this.slots.length;
  }

  start(): void {
    this.slots.forEach((_, i) => this.spawn(i));
  }

  send(index: number, msg: ToWorker): void {
    const s = this.slots[index];
    if (s?.thread !== undefined && s.ready) s.thread.post(msg);
  }

  ready(index: number): boolean {
    return this.slots[index]?.ready === true;
  }

  indexOf(region: string): number {
    return this.byRegion.get(region) ?? -1;
  }

  regions(index: number): string[] {
    return [...(this.slots[index]?.regions ?? [])];
  }

  /** Asks every worker to stop; resolves once all said `stopped` or ended, or at the deadline; then ends the threads. */
  async stop(deadlineMs: number): Promise<void> {
    this.stopping = true;
    const waits = this.slots.map((s) => {
      const thread = s.thread;
      if (thread === undefined) return Promise.resolve();
      return new Promise<void>((resolve) => {
        s.done = resolve;
        thread.post({ type: 'stop' });
      });
    });
    await new Promise<void>((resolve) => {
      this.deps.setTimer(resolve, deadlineMs);
      void Promise.all(waits).then(() => resolve());
    });
    await Promise.all(this.slots.map((s) => s.thread?.terminate().catch(() => undefined)));
  }

  private spawn(index: number): void {
    const s = this.slots[index]!;
    const thread = this.deps.spawn({ ...this.base, index, regions: [...s.regions] });
    s.thread = thread;
    s.ready = false;
    thread.onMessage((m) => {
      if (s.thread !== thread) return;
      if (m.type === 'ready') s.ready = true;
      if (m.type === 'stopped') s.done?.();
      this.onMessage(index, m);
    });
    thread.onExit((code, error) => {
      if (s.thread !== thread) return;
      s.thread = undefined;
      s.ready = false;
      s.done?.();
      if (this.stopping) return;
      const wait = s.wait;
      s.wait = Math.min(wait * 2, MAX_WAIT_MS);
      this.deps.log(`worker ${index} ended (code ${code}${error === undefined ? '' : `: ${error.message}`}): restarting in ${wait / 1000} s`);
      this.onLost(index);
      this.deps.setTimer(() => { if (!this.stopping) this.spawn(index); }, wait);
    });
    // half an hour up: the next restart waits the first wait again
    this.deps.setTimer(() => { if (s.thread === thread) s.wait = FIRST_WAIT_MS; }, UP_RESET_MS);
  }
}
