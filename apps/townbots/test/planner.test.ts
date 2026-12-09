// 2026-12-09 (bot service): who logs in next and who should be out, from every bot's view and the target of the moment.
import { describe, expect, it } from 'vitest';
import { plan } from '../src/manager/planner';
import type { BotView, PlanInput } from '../src/manager/planner';

const NOW = 1_000_000;
const HOUR = 20;

function view(account: string, over: Partial<BotView> = {}): BotView {
  return {
    account, vendor: false, state: 'offline',
    habit: { habit: 'regular', window: { from: 19, to: 1 }, daysOffPerWeek: 1, seed: 1 },
    sessionEndsAt: undefined, playedToday: 0, dailyMinutes: 240, dayOff: false, ready: true, held: false,
    ...over,
  };
}

function input(bots: BotView[], over: Partial<PlanInput> = {}): PlanInput {
  return { now: NOW, hour: HOUR, target: 3, paused: false, vendorsToo: false, bots, ...over };
}

const first = (): number => 0;

describe('plan', () => {
  it('logs one in while under the target, none at or over it', () => {
    const bots = [view('a', { state: 'online', sessionEndsAt: NOW + 1 }), view('b'), view('c')];
    expect(plan(input(bots, { target: 2 }), first).login).toBe('b');
    expect(plan(input(bots, { target: 1 }), first).login).toBeUndefined();
    const entering = [view('a', { state: 'entering' }), view('b', { state: 'online', sessionEndsAt: NOW + 1 }), view('c')];
    expect(plan(input(entering, { target: 2 }), first).login).toBeUndefined();
  });

  it('never logs vendors out for the target', () => {
    const bots = [view('v1', { vendor: true, state: 'online' }), view('v2', { vendor: true, state: 'online' })];
    expect(plan(input(bots, { target: 0 }), first).out).toEqual([]);
  });

  it('logs in vendors even when the target is below their number', () => {
    const bots = [view('v1', { vendor: true, state: 'online' }), view('v2', { vendor: true }), view('o1')];
    expect(plan(input(bots, { target: 2 }), first).login).toBe('v2');
  });

  it('leaves the others out while the vendors fill the target', () => {
    const bots = [view('v1', { vendor: true, state: 'online' }), view('v2', { vendor: true, state: 'online' }), view('o1')];
    expect(plan(input(bots, { target: 2 }), first).login).toBeUndefined();
    expect(plan(input(bots, { target: 3 }), first).login).toBe('o1');
  });

  it('ends the sessions that are over', () => {
    const bots = [view('a', { state: 'online', sessionEndsAt: NOW }), view('b', { state: 'online', sessionEndsAt: NOW + 1 })];
    expect(plan(input(bots, { target: 5 }), first).out).toEqual(['a']);
  });

  it('trims down to the target only past a margin of 2, nearest ends first', () => {
    const online = (n: number): BotView[] => Array.from({ length: n }, (_, i) => view(`b${i}`, { state: 'online', sessionEndsAt: NOW + (10 - i) * 1000 }));
    expect(plan(input(online(5), { target: 3 }), first).out).toEqual([]);
    expect(plan(input(online(6), { target: 3 }), first).out).toEqual(['b5', 'b4', 'b3']);
  });

  it('trims to the level it keeps, not to the ramped target: a ramp holds back only the logins', () => {
    const online = Array.from({ length: 6 }, (_, i) => view(`b${i}`, { state: 'online', sessionEndsAt: NOW + 1000 }));
    expect(plan(input(online, { target: 1, keep: 6 }), first)).toEqual({ login: undefined, out: [] });
    expect(plan(input(online, { target: 1, keep: 3 }), first).out).toHaveLength(3);
  });

  it('prefers bots in their window, then any without a day off, then anyone', () => {
    const out = view('out', { habit: { ...view('x').habit, window: { from: 9, to: 15 } } });
    const inside = view('in');
    expect(plan(input([out, inside], { target: 1 }), first).login).toBe('in');
    const off = view('off', { dayOff: true });
    expect(plan(input([off, out], { target: 1 }), first).login).toBe('out');
    const spent = view('spent', { playedToday: 240 });
    expect(plan(input([spent, off], { target: 1 }), first).login).toBe('spent');
  });

  it('picks no held, not ready, entering or leaving bot', () => {
    const bots = [view('h', { held: true }), view('r', { ready: false }), view('e', { state: 'leaving' }), view('ok')];
    expect(plan(input(bots, { target: 4 }), first).login).toBe('ok');
    expect(plan(input(bots.slice(0, 3), { target: 4 }), first).login).toBeUndefined();
  });

  it('paused: logs nobody in, sends every non-vendor out, and the vendors too when asked', () => {
    const bots = [view('v', { vendor: true, state: 'online' }), view('a', { state: 'online', sessionEndsAt: NOW + 9e6 }), view('b')];
    expect(plan(input(bots, { paused: true, target: 9 }), first)).toEqual({ login: undefined, out: ['a'] });
    expect(plan(input(bots, { paused: true, vendorsToo: true, target: 9 }), first)).toEqual({ login: undefined, out: ['v', 'a'] });
  });

  it('paused without the vendors: a vendor that dropped out comes back', () => {
    const bots = [view('v', { vendor: true }), view('b')];
    expect(plan(input(bots, { paused: true, target: 9 }), first).login).toBe('v');
    expect(plan(input(bots, { paused: true, vendorsToo: true, target: 9 }), first).login).toBeUndefined();
  });

  it('mixes vendors and others while ramping up', () => {
    const bots = [...Array.from({ length: 32 }, (_, i) => view(`v${i}`, { vendor: true })), ...Array.from({ length: 100 }, (_, i) => view(`o${i}`))];
    const picks = Array.from({ length: 200 }, () => plan(input(bots, { target: 70 }), Math.random).login!);
    expect(picks.some((p) => p.startsWith('v'))).toBe(true);
    expect(picks.some((p) => p.startsWith('o'))).toBe(true);
  });
});
