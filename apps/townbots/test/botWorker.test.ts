// 2026-12-09 (bot service): a worker thread's side of the bots: logins and logouts on the manager's word, a logout that
// waits for the fight to end (a minute at the most), the sessions that end by themselves, its status and stock, and the
// stop. Fake bots; the clock is the test's.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotWorker } from '../src/worker/botWorker';
import type { WorkerBot } from '../src/worker/botWorker';
import type { FromWorker } from '../src/worker/protocol';

function fakeBot(account: string) {
  const b = {
    name: `Name-${account}`, account, inWorld: false, fightingNow: false, refuse: undefined as string | undefined,
    enters: 0, leaves: 0, ends: 0,
    enter: async (): Promise<void> => { b.enters++; if (b.refuse !== undefined) throw new Error(b.refuse); b.inWorld = true; },
    leave: async (): Promise<void> => { b.leaves++; b.inWorld = false; },
    end: (): void => { b.ends++; },
    playing: () => b.inWorld,
    frame: () => {},
    step: () => {},
    fighting: () => b.fightingNow,
    status: () => ({ account, name: b.name, level: 10, job: 'Vagrant', role: 'wandering', worldId: 1 }),
    supplies: (): Record<number, number> | undefined => (b.inWorld ? { 100: 2 } : undefined),
    onEnded: undefined as WorkerBot['onEnded'],
  };
  return b;
}

function setup() {
  const bots = [fakeBot('acc0'), fakeBot('acc1')];
  const posts: FromWorker[] = [];
  const w = new BotWorker(bots, (m) => posts.push(m), {
    now: () => Date.now(),
    log: () => {},
    every: (ms, fn) => { const t = setInterval(fn, ms); return { stop: () => clearInterval(t) }; },
    busy: () => 7,
  });
  const lefts = () => posts.filter((p) => p.type === 'left');
  return { bots, posts, w, lefts };
}

describe('BotWorker', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('logs a bot in on command and says entered, or why it could not', async () => {
    const { bots, posts, w } = setup();
    bots[1]!.refuse = 'wrong password';
    w.handle({ type: 'login', account: 'acc0' });
    w.handle({ type: 'login', account: 'acc1' });
    w.handle({ type: 'login', account: 'nobody' });
    await vi.advanceTimersByTimeAsync(0);
    expect(posts).toContainEqual({ type: 'entered', account: 'acc0' });
    expect(posts).toContainEqual({ type: 'enterFailed', account: 'acc1', message: 'wrong password' });
    expect(posts).toContainEqual({ type: 'enterFailed', account: 'nobody', message: 'not in this worker' });
  });

  it('ignores a second login for a bot in the world or entering', async () => {
    const { bots, posts, w } = setup();
    w.handle({ type: 'login', account: 'acc0' });
    w.handle({ type: 'login', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    w.handle({ type: 'login', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    expect(bots[0]!.enters).toBe(1);
    expect(posts.filter((p) => p.type === 'entered')).toHaveLength(1);
  });

  it('waits for the fight to end before logging out, 60 s at the most', async () => {
    const { bots, w, lefts } = setup();
    w.handle({ type: 'login', account: 'acc0' });
    w.handle({ type: 'login', account: 'acc1' });
    await vi.advanceTimersByTimeAsync(0);
    bots[0]!.fightingNow = true;
    bots[1]!.fightingNow = true;
    w.handle({ type: 'logout', account: 'acc0' });
    w.handle({ type: 'logout', account: 'acc1' });
    await vi.advanceTimersByTimeAsync(19_000);
    expect(lefts()).toEqual([]);
    bots[0]!.fightingNow = false;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(lefts()).toEqual([{ type: 'left', account: 'acc0', message: 'logged out', asked: true, relog: false }]);
    expect(bots[0]!.ends).toBe(1);
    expect(bots[0]!.leaves).toBe(1);
    await vi.advanceTimersByTimeAsync(38_000);
    expect(lefts()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(lefts().map((p) => (p as { account: string }).account)).toEqual(['acc0', 'acc1']);
  });

  it('a habit answer is not a logout (2026-12-09, part 2)', async () => {
    const { bots, w, lefts } = setup();
    w.handle({ type: 'login', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    w.handle({ type: 'habitAnswer', id: 1, ok: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(bots[0]!.leaves).toBe(0);
    expect(lefts()).toEqual([]);
  });

  it('logs out at once a bot that is not fighting', async () => {
    const { w, lefts } = setup();
    w.handle({ type: 'login', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    w.handle({ type: 'logout', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    expect(lefts()).toHaveLength(1);
  });

  it('posts left, not asked, when the server ends the session; relog for a restock', async () => {
    const { bots, w, lefts } = setup();
    w.handle({ type: 'login', account: 'acc0' });
    w.handle({ type: 'login', account: 'acc1' });
    await vi.advanceTimersByTimeAsync(0);
    bots[0]!.onEnded!('the server closed the connection', false);
    bots[1]!.onEnded!('relogs for its restock', true);
    expect(lefts()).toEqual([
      { type: 'left', account: 'acc0', message: 'the server closed the connection', asked: false, relog: false },
      { type: 'left', account: 'acc1', message: 'relogs for its restock', asked: false, relog: true },
    ]);
  });

  it('posts ready at its start, its status every 10 s and the stock every 5 minutes', async () => {
    const { posts, w } = setup();
    w.start();
    expect(posts[0]).toEqual({ type: 'ready' });
    w.handle({ type: 'login', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(10_000);
    const status = posts.filter((p) => p.type === 'status');
    expect(status).toHaveLength(1);
    expect(status[0]).toMatchObject({ busyPercent: 7, bots: [{ account: 'acc0', name: 'Name-acc0' }, { account: 'acc1' }] });
    await vi.advanceTimersByTimeAsync(290_000);
    expect(posts.filter((p) => p.type === 'stock')).toEqual([{ type: 'stock', at: Date.now(), bots: { acc0: { 100: 2 } } }]);
    await w.stop();
  });

  it('posts a bot\'s count as it logs out (before it leaves) and as its session ends by itself', async () => {
    const { bots, posts, w } = setup();
    w.handle({ type: 'login', account: 'acc0' });
    w.handle({ type: 'login', account: 'acc1' });
    await vi.advanceTimersByTimeAsync(0);
    w.handle({ type: 'logout', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    const stock0 = posts.findIndex((p) => p.type === 'stock');
    expect(posts[stock0]).toEqual({ type: 'stock', at: Date.now(), bots: { acc0: { 100: 2 } } });
    expect(stock0).toBeLessThan(posts.findIndex((p) => p.type === 'left' && p.account === 'acc0'));
    bots[1]!.onEnded!('closed', false);
    expect(posts.slice(-2)).toEqual([
      { type: 'stock', at: Date.now(), bots: { acc1: { 100: 2 } } },
      { type: 'left', account: 'acc1', message: 'closed', asked: false, relog: false },
    ]);
  });

  it('stop posts the stock, leaves everyone, then posts stopped', async () => {
    const { bots, posts, w } = setup();
    w.start();
    w.handle({ type: 'login', account: 'acc0' });
    await vi.advanceTimersByTimeAsync(0);
    w.handle({ type: 'stop' });
    await vi.advanceTimersByTimeAsync(0);
    const types = posts.map((p) => p.type);
    expect(types.indexOf('stock')).toBeGreaterThan(-1);
    expect(types.at(-1)).toBe('stopped');
    expect(posts.find((p) => p.type === 'stock')).toEqual({ type: 'stock', at: Date.now(), bots: { acc0: { 100: 2 } } });
    expect(bots.map((b) => b.leaves)).toEqual([1, 1]);
    // a session's end on the way out is not news
    const before = posts.length;
    bots[0]!.onEnded!('closed', false);
    expect(posts.length).toBe(before);
  });
});
