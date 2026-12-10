// 2026-12-09 (bot service): the manager: sessions toward the target, spaced logins and logouts, the workers' news, the
// admin's commands, and the day kept across restarts. Made-up bots and regions.
import { describe, expect, it } from 'vitest';
import { parseCommand } from '../src/control/commands';
import { Manager } from '../src/manager/manager';
import type { PoolLike } from '../src/manager/manager';
import type { SavedState } from '../src/manager/state';
import type { ToWorker } from '../src/worker/protocol';
import type { BotSpec, Schedule, TownBotsSettings } from '../src/settings';
import { SCHEDULE as RAW } from './fakeSchedule';

const SEC = 1000, MIN = 60 * SEC;
/** 2026-12-09 20:00 in Manila. */
const START = Date.UTC(2026, 11, 9, 12, 0);

function schedule(peak: number, night = peak): Schedule {
  return { ...(RAW as unknown as Schedule), peak, night, curve: Array.from({ length: 24 }, () => 1) };
}

function bot(i: number, over: Partial<BotSpec> = {}): BotSpec {
  return { account: `acc${i}`, name: `Name${i}`, home: i % 2 === 0 ? 'r1' : 'r2', level: 10 + i, job: 1, role: 'hunter', ...over } as BotSpec;
}

function settings(bots: BotSpec[], sched: Schedule | undefined): TownBotsSettings {
  return { bots, regions: { r1: {}, r2: {} }, ...(sched === undefined ? {} : { schedule: sched }) } as unknown as TownBotsSettings;
}

interface Sent { at: number; index: number; msg: ToWorker }

function setup(bots: BotSpec[], sched: Schedule | undefined, saved?: SavedState) {
  const clock = { t: START };
  const sent: Sent[] = [];
  const lines: string[] = [];
  const ready = [true, true];
  const pool: PoolLike = {
    count: 2,
    send: (index, msg) => sent.push({ at: clock.t, index, msg }),
    ready: (index) => ready[index]!,
    indexOf: (region) => (region === 'r1' ? 0 : 1),
    regions: (index) => [index === 0 ? 'r1' : 'r2'],
  };
  const m = new Manager(settings(bots, sched), saved, { now: () => clock.t, random: () => 0.5, log: (l) => lines.push(l), pool });
  /** Runs the manager's ticks for `ms`, a second apart; `enter` answers each login at once. */
  const run = (ms: number, enter = true): void => {
    const end = clock.t + ms;
    while (clock.t < end) {
      clock.t += SEC;
      const before = sent.length;
      m.tick();
      for (const s of sent.slice(before)) {
        if (!enter) continue;
        const index = s.index;
        if (s.msg.type === 'login') m.onWorker(index, { type: 'entered', account: s.msg.account });
        if (s.msg.type === 'logout') m.onWorker(index, { type: 'left', account: s.msg.account, message: 'logged out', asked: true, relog: false });
      }
    }
  };
  const logins = (): Sent[] => sent.filter((s) => s.msg.type === 'login');
  const logouts = (): Sent[] => sent.filter((s) => s.msg.type === 'logout');
  return { m, clock, sent, lines, ready, run, logins, logouts };
}

const of = (s: Sent): string => (s.msg as { account: string }).account;

describe('Manager', () => {
  it('answers a habit ask from its book and frees it when the bot leaves (2026-12-09, part 2)', () => {
    const w = setup([bot(0), bot(1)], schedule(2));
    const answers = () => w.sent.filter((s) => s.msg.type === 'habitAnswer').map((s) => ({ index: s.index, ...s.msg }));
    w.m.onWorker(0, { type: 'habit', id: 7, account: 'acc0', habit: 'stand', area: 'X', holdMs: 10 * MIN });
    w.m.onWorker(1, { type: 'habit', id: 3, account: 'acc1', habit: 'stand', area: 'X', holdMs: MIN });
    expect(answers()).toEqual([{ index: 0, type: 'habitAnswer', id: 7, ok: true }, { index: 1, type: 'habitAnswer', id: 3, ok: false }]);
    // acc0 leaves: its stand is free; past the start gap acc1 may have it
    w.m.onWorker(0, { type: 'left', account: 'acc0', message: 'logged out', asked: true, relog: false });
    w.clock.t += MIN;
    w.m.onWorker(1, { type: 'habit', id: 4, account: 'acc1', habit: 'stand', area: 'X', holdMs: 10 * MIN });
    expect(answers()[2]).toEqual({ index: 1, type: 'habitAnswer', id: 4, ok: true });
    // habitDone frees it too
    w.m.onWorker(1, { type: 'habitDone', account: 'acc1' });
    w.clock.t += MIN;
    w.m.onWorker(0, { type: 'habit', id: 8, account: 'acc0', habit: 'stand', area: 'X', holdMs: MIN });
    expect(answers()[3]).toEqual({ index: 0, type: 'habitAnswer', id: 8, ok: true });
  });

  it('logs in at most loginsPerMinute, and only up to the ramped target', () => {
    const w = setup(Array.from({ length: 20 }, (_, i) => bot(i)), schedule(10));
    w.run(30 * MIN);
    expect(w.logins().length).toBe(5); // ramp: 10 * 30/60
    const at = w.logins().map((s) => s.at);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(14 * SEC);
    w.run(25 * MIN); // 55 min: the target is 10 from 54 min, and no session has ended yet
    expect(w.logins().length).toBe(10);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(10);
  });

  it('sends each login to the worker of the bot\'s region', () => {
    const w = setup([bot(0), bot(1)], schedule(2));
    w.run(10 * MIN);
    for (const s of w.logins()) expect(s.index).toBe(of(s) === 'acc0' ? 0 : 1);
  });

  it('restarts from a saved state: ramps, keeps the pause', () => {
    const first = setup(Array.from({ length: 4 }, (_, i) => bot(i)), schedule(4));
    first.m.command({ action: 'pause', vendorsToo: false });
    const saved = first.m.saved();
    const w = setup(Array.from({ length: 4 }, (_, i) => bot(i)), schedule(4), saved);
    w.run(10 * MIN);
    expect(w.logins()).toEqual([]);
    w.m.command({ action: 'resume' });
    w.run(MIN);
    expect(w.logins().length).toBe(1); // the ramp starts again at the resume
  });

  it('a resume keeps the bots still in: its ramp holds back only the logins', () => {
    const w = setup(Array.from({ length: 10 }, (_, i) => bot(i)), schedule(10));
    w.run(70 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(10);
    w.m.command({ action: 'pause', vendorsToo: false });
    w.run(MIN); // the pause logs them out at its pace: some are still in
    const stillIn = w.m.status({ cpuPercent: 0, mb: 0 }).online;
    expect(stillIn).toBeGreaterThan(2);
    const before = w.logouts().length;
    w.m.command({ action: 'resume' });
    w.run(5 * MIN);
    expect(w.logouts().length).toBe(before);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(stillIn);
  });

  it('a lost worker\'s bots go out and come back spaced', () => {
    const w = setup(Array.from({ length: 10 }, (_, i) => bot(i * 2)), schedule(10, 10)); // all in r1, worker 0
    w.run(70 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(10);
    w.ready[0] = false;
    w.m.workerLost(0);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(0);
    const before = w.logins().length;
    w.run(2 * MIN);
    expect(w.logins().length).toBe(before); // nothing to worker 0 until it is ready again
    w.ready[0] = true;
    w.run(10 * MIN);
    const again = w.logins().slice(before);
    expect(again.length).toBe(10);
    for (let i = 1; i < again.length; i++) expect(again[i]!.at - again[i - 1]!.at).toBeGreaterThanOrEqual(14 * SEC);
    expect(new Set(again.map(of)).size).toBe(10); // nobody twice
  });

  it('logs a bot out when its session is over, never a vendor', () => {
    const w = setup([bot(0, { role: 'vendor' }), bot(2)], schedule(2));
    w.run(7 * 60 * MIN);
    expect(w.logouts().map(of)).toContain('acc2');
    expect(w.logouts().map(of)).not.toContain('acc0');
  });

  it('holds out a bot an admin logged out, until a login command or the next PH day', () => {
    const w = setup([bot(0)], schedule(1));
    w.run(5 * MIN);
    expect(w.logins().map(of)).toEqual(['acc0']);
    expect(w.m.command({ action: 'logout', accounts: ['acc0'] })).toEqual({ ok: true });
    w.run(10 * MIN);
    expect(w.logouts().map(of)).toEqual(['acc0']);
    expect(w.logins().length).toBe(1);
    w.m.command({ action: 'login', accounts: ['acc0'] });
    w.run(MIN);
    expect(w.logins().length).toBe(2);
    w.m.command({ action: 'logout', accounts: ['acc0'] });
    w.run(4 * 60 * MIN); // past 00:00 in Manila (20:16 + 4 h)
    expect(w.logins().length).toBe(3);
  });

  it('restart: logs the bot out, then back in first', () => {
    const w = setup([bot(0), bot(2)], schedule(2));
    w.run(5 * MIN);
    w.m.command({ action: 'restart', accounts: ['acc0'] });
    w.run(MIN);
    expect(w.logouts().map(of)).toEqual(['acc0']);
    expect(w.logins().map(of).slice(-1)).toEqual(['acc0']);
  });

  it('pause sends everyone but the vendors out over about 10 minutes', () => {
    const bots = [bot(0, { role: 'vendor' }), ...Array.from({ length: 60 }, (_, i) => bot(i + 1))];
    const w = setup(bots, schedule(61));
    w.run(70 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(61);
    const before = w.logouts().length;
    w.m.command({ action: 'pause', vendorsToo: false });
    w.run(5 * MIN);
    const half = w.logouts().length - before;
    expect(half).toBeGreaterThanOrEqual(25);
    expect(half).toBeLessThanOrEqual(35);
    w.run(6 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(1);
    expect(w.logouts().map(of)).not.toContain('acc0');
  });

  it('keeps the vendors on when the target is below their number', () => {
    const w = setup([bot(0, { role: 'vendor' }), bot(2, { role: 'vendor' }), bot(4, { role: 'vendor' }), bot(1)], schedule(1));
    w.run(70 * MIN);
    const s = w.m.status({ cpuPercent: 0, mb: 0 });
    expect(s.online).toBe(3);
    expect(s.bots.filter((b) => b.state === 'online').every((b) => b.habit === 'vendor')).toBe(true);
  });

  it('keeps in, through the pause, a bot an admin logs in during it', () => {
    const w = setup([bot(0), bot(2)], schedule(2));
    w.m.command({ action: 'pause', vendorsToo: false });
    w.m.command({ action: 'login', accounts: ['acc0'] });
    w.run(5 * MIN);
    expect(w.logins().map(of)).toEqual(['acc0']);
    expect(w.logouts()).toEqual([]);
  });

  it('keeps the log lines the deploy reads', () => {
    const w = setup([bot(1)], schedule(1));
    w.run(5 * MIN, false);
    w.m.onWorker(1, { type: 'entered', account: 'acc1' });
    w.m.onWorker(1, { type: 'left', account: 'acc1', message: 'the server closed the connection', asked: false, relog: false });
    expect(w.lines).toContain('Name1 entered');
    expect(w.lines).toContain('Name1 left the world: the server closed the connection');
  });

  it('waits before logging in again a bot whose session the server ended', () => {
    const w = setup([bot(1)], schedule(1));
    w.run(MIN);
    w.m.onWorker(1, { type: 'left', account: 'acc1', message: 'closed', asked: false, relog: false });
    const before = w.logins().length;
    w.run(29 * SEC);
    expect(w.logins().length).toBe(before);
    w.run(10 * SEC);
    expect(w.logins().length).toBe(before + 1);
  });

  it('counts deaths today and resets them at PH midnight', () => {
    const w = setup([bot(1)], schedule(1));
    w.run(MIN);
    w.m.onWorker(1, { type: 'event', account: 'acc1', kind: 'died', detail: 'revived at the lodestar' });
    const status = w.m.status({ cpuPercent: 0, mb: 0 });
    expect(status.bots[0]!.deathsToday).toBe(1);
    expect(status.events.map((e) => e.kind)).toContain('died');
    w.run(4 * 60 * MIN + 5 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).bots[0]!.deathsToday).toBe(0);
  });

  it('takes the names and jobs the workers report', () => {
    const w = setup([bot(1)], schedule(1));
    w.run(MIN);
    w.m.onWorker(1, { type: 'status', busyPercent: 12, bots: [{ account: 'acc1', name: 'Renamed', level: 12, job: 'Mercenary', role: 'farming', worldId: 1 }] });
    const s = w.m.status({ cpuPercent: 0, mb: 0 });
    expect(s.bots[0]).toMatchObject({ name: 'Renamed', job: 'Mercenary', role: 'farming' });
    expect(s.workers[1]).toMatchObject({ index: 1, regions: ['r2'], busyPercent: 12, online: 1 });
  });

  it('runs every bot always-on when the settings have no schedule', () => {
    const w = setup(Array.from({ length: 4 }, (_, i) => bot(i)), undefined);
    w.run(2 * 60 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(4);
    expect(w.logouts()).toEqual([]);
  });

  it('keeps the targets an admin sets', () => {
    const w = setup(Array.from({ length: 6 }, (_, i) => bot(i)), schedule(2));
    w.m.command({ action: 'targets', peak: 4, night: 3 });
    w.run(70 * MIN);
    expect(w.m.status({ cpuPercent: 0, mb: 0 }).online).toBe(4);
    expect(w.m.saved().targets).toEqual({ peak: 4, night: 3 });
  });

  it('merges the workers\' stock', () => {
    const w = setup([bot(0), bot(1)], schedule(2));
    w.m.onWorker(0, { type: 'stock', at: 1_000, bots: { acc0: { 100: 3 } } });
    w.m.onWorker(1, { type: 'stock', at: 2_000, bots: { acc1: { 100: 5 } } });
    expect(Object.fromEntries(w.m.stockOf())).toEqual({ acc0: { held: { 100: 3 }, at: 1_000 }, acc1: { held: { 100: 5 }, at: 2_000 } });
  });

  it('keeps each bot\'s last count and when it was taken, after reports without it (out of the game now)', () => {
    const w = setup([bot(0), bot(2)], schedule(2));
    w.m.onWorker(0, { type: 'stock', at: 1_000, bots: { acc0: { 100: 3 } } });
    w.m.onWorker(0, { type: 'stock', at: 2_000, bots: { acc2: { 100: 7 } } });
    w.m.onWorker(0, { type: 'stock', at: 3_000, bots: { acc2: { 100: 6 } } });
    expect(Object.fromEntries(w.m.stockOf())).toEqual({ acc0: { held: { 100: 3 }, at: 1_000 }, acc2: { held: { 100: 6 }, at: 3_000 } });
  });
});

describe('parseCommand', () => {
  const s = settings([bot(0), bot(1, { role: 'vendor' })], schedule(2));
  it('takes the commands', () => {
    expect(parseCommand({ action: 'logout', accounts: ['acc0'] }, s)).toEqual({ action: 'logout', accounts: ['acc0'] });
    expect(parseCommand({ action: 'login', region: 'r2' }, s)).toEqual({ action: 'login', region: 'r2' });
    expect(parseCommand({ action: 'restart', hunters: true }, s)).toEqual({ action: 'restart', hunters: true });
    expect(parseCommand({ action: 'pause', vendorsToo: true }, s)).toEqual({ action: 'pause', vendorsToo: true });
    expect(parseCommand({ action: 'pause' }, s)).toEqual({ action: 'pause', vendorsToo: false });
    expect(parseCommand({ action: 'resume' }, s)).toEqual({ action: 'resume' });
    expect(parseCommand({ action: 'targets', peak: 2, night: 1 }, s)).toEqual({ action: 'targets', peak: 2, night: 1 });
  });

  it('refuses an unknown action, an account not in the roster, a region not in the settings, and two selectors', () => {
    expect(parseCommand('x', s)).toHaveProperty('reason');
    expect(parseCommand({ action: 'dance' }, s)).toHaveProperty('reason');
    expect(parseCommand({ action: 'login', accounts: ['nobody'] }, s)).toMatchObject({ reason: expect.stringMatching(/nobody/) });
    expect(parseCommand({ action: 'login', accounts: [] }, s)).toHaveProperty('reason');
    expect(parseCommand({ action: 'login', region: 'r9' }, s)).toMatchObject({ reason: expect.stringMatching(/r9/) });
    expect(parseCommand({ action: 'login', region: 'r1', hunters: true }, s)).toHaveProperty('reason');
    expect(parseCommand({ action: 'login' }, s)).toHaveProperty('reason');
    expect(parseCommand({ action: 'targets', peak: 1, night: 2 }, s)).toMatchObject({ reason: expect.stringMatching(/night/) });
    expect(parseCommand({ action: 'targets', peak: 3, night: 1 }, s)).toMatchObject({ reason: expect.stringMatching(/peak/) });
    expect(parseCommand({ action: 'targets', peak: 1.5, night: 1 }, s)).toHaveProperty('reason');
  });
});
