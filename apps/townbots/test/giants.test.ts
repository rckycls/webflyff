import { describe, expect, it } from 'vitest';
import type { AutoPlaySettings } from '@flyffweb/client/src/world/autoplay/settings';
import { SpotBook, farmSettings } from '../src/roles/farm';
import { GiantRole } from '../src/roles/giants';
import type { Spot } from '../src/settings';
import { fakeFarm, fakeIo } from './fakeIo';

const MIN = 60_000, SEC = 1000;
const A: Spot = { id: 'ga', center: [100, 0, 100], radius: 25, kinds: [900], minLevel: 1, maxLevel: 999, route: 'ra', max: 2 };
const B: Spot = { id: 'gb', center: [200, 0, 200], radius: 25, kinds: [901], minLevel: 1, maxLevel: 999, route: 'rb', max: 2 };
const ROUTES = { ra: [[10, 0, 10], [100, 0, 100]], rb: [[10, 0, 10], [200, 0, 200]] } as Record<string, [number, number, number][]>;

function make(spots: Spot[] = [A, B], until = () => 10_000 * MIN, rnd = () => 0.1, full = false) {
  const io = fakeIo(rnd);
  const farm = fakeFarm();
  let fight = false;
  farm.fighting = () => fight;
  const book = new SpotBook(spots, rnd);
  if (full) { book.take('x', 0, ['ga']); book.take('y', 0, ['ga']); }
  const role = new GiantRole(spots, book, io, farm, until, { routes: ROUTES, plan: { potions: [], readySkills: [], buffs: [] }, key: 'me' });
  return { io, farm, role, book, setFight: (v: boolean) => { fight = v; } };
}

/** Ticks the role, advancing the clock `step` ms each time, `n` times. */
function tick(c: ReturnType<typeof make>, n: number, step = SEC): void {
  for (let i = 0; i < n; i++) { c.io.t += step; c.role.tick(); }
}

describe('farmSettings avoidGiants', () => {
  it('is true by default and false when asked', () => {
    expect(farmSettings(A, 0, []).farm.avoidGiants).toBe(true);
    expect(farmSettings(A, 0, [], [], 0, 0, false).farm.avoidGiants).toBe(false);
  });
});

describe('GiantRole', () => {
  it('walks to the first free spot', () => {
    const c = make();
    tick(c, 6);
    expect(c.io.calls).toContain('walk 10,0,10');
    expect(c.farm.started).toHaveLength(1);
  });

  it('skips a spot already full of hunters', () => {
    const c = make(undefined, undefined, undefined, true);
    tick(c, 6);
    expect((c.farm.started[0] as AutoPlaySettings).farm.only).toEqual([901]);
  });

  it('fights an unclaimed giant with avoidGiants false, its kind only and no looting', () => {
    const c = make();
    tick(c, 6);
    const s = c.farm.started[0] as AutoPlaySettings;
    expect(s.farm.avoidGiants).toBe(false);
    expect(s.farm.only).toEqual([900]);
    expect(s.farm.loot).toBe(false);
  });

  it('skips a claimed giant (nothing to fight) and moves on after 20-40 s', () => {
    const c = make();
    tick(c, 6);
    expect(c.farm.started).toHaveLength(1);
    tick(c, 15); // 15 s: still waiting
    expect(c.farm.stops).toHaveLength(0);
    tick(c, 10);
    expect(c.farm.stops).toHaveLength(1);
    tick(c, 10);
    expect(c.farm.started).toHaveLength(2);
    expect((c.farm.started[1] as AutoPlaySettings).farm.only).toEqual([901]);
  });

  it('rests 2-6 min after a kill, then goes to the next spot', () => {
    const c = make();
    tick(c, 6);
    c.setFight(true);
    tick(c, 3);
    c.setFight(false);
    const killedAt = c.io.t;
    let n = 0;
    while (c.farm.started.length < 2 && n++ < 1000) tick(c, 1);
    expect(c.farm.stops).toHaveLength(1);
    expect(c.io.t - killedAt).toBeGreaterThanOrEqual(2 * MIN);
    expect(c.io.t - killedAt).toBeLessThanOrEqual(6 * MIN + 10 * SEC);
  });

  it('wraps the circuit', () => {
    const c = make([A, B], () => 10_000 * MIN);
    for (let i = 0; i < 3; i++) tick(c, 200);
    const only = c.farm.started.map((s) => (s as AutoPlaySettings).farm.only[0]);
    expect(only.length).toBeGreaterThanOrEqual(3);
    expect(only[0]).not.toBe(only[1]);
    expect(only[2]).toBe(only[0]);
  });

  it('is done once its time is up', () => {
    let left = 10_000 * MIN;
    const c = make([A, B], () => left);
    tick(c, 6);
    left = 0;
    let status = 'running';
    for (let i = 0; i < 50 && status === 'running'; i++) { c.io.t += SEC; status = c.role.tick(); }
    expect(status).toBe('done');
  });

  // 2026-11-25 (final review I1): every route starts at the lodestar, and the hunters rested on that one point, standing
  it('rests after a kill on a point of its own 3-10 m from where its walk home ended, sitting', () => {
    const c = make();
    tick(c, 6);
    c.setFight(true);
    tick(c, 3);
    c.setFight(false);
    let n = 0;
    while (!c.io.calls.includes('sit') && n++ < 100) tick(c, 1);
    const walks = c.io.calls.slice(0, c.io.calls.indexOf('sit')).filter((x) => x.startsWith('walk '));
    // home along the route backwards (its far end first, the lodestar last), then a few metres off
    expect(walks.slice(-2, -1)).toEqual(['walk 10,0,10']);
    const rest = walks[walks.length - 1]!.slice(5).split(',').map(Number);
    const off = Math.hypot(rest[0]! - 10, rest[2]! - 10);
    expect(off).toBeGreaterThanOrEqual(3);
    expect(off).toBeLessThanOrEqual(10);
    expect(c.io.pos).toEqual(rest);
    // it stays there, sitting, until the rest is over
    const after = c.io.calls.length;
    tick(c, 60);
    expect(c.io.calls.slice(after).filter((x) => x.startsWith('walk '))).toEqual([]);
  });

  it('two hunters resting at one lodestar rest on points of their own', () => {
    const at = (rnd: () => number): string => {
      const c = make(undefined, undefined, rnd);
      tick(c, 6);
      c.setFight(true);
      tick(c, 3);
      c.setFight(false);
      let n = 0;
      while (!c.io.calls.includes('sit') && n++ < 100) tick(c, 1);
      return c.io.pos.join(',');
    };
    let k = 0;
    const cycle = [0.1, 0.1, 0.1, 0.3, 0.8];
    expect(at(() => 0.1)).not.toBe(at(() => cycle[k++ % cycle.length]!));
  });

  // 2026-11-25 (final review I2): a walk out that fails already turned back to its start
  it('a walk out that fails is not walked back from the route\'s far end: the next spot is tried', () => {
    const c = make();
    tick(c, 1);
    expect(c.io.pos).toEqual([10, 0, 10]);
    c.io.stuck = true;
    let n = 0;
    while (c.io.logs.length === 0 && n++ < 100) tick(c, 1);
    expect(c.io.logs[0]).toContain('stuck at 10,0,10 on the way to 100,0,100');
    const from = c.io.calls.length;
    tick(c, 3);
    const walks = c.io.calls.slice(from).filter((x) => x.startsWith('walk '));
    expect(walks).not.toContain('walk 100,0,100');
    expect(walks[0]).toBe('walk 200,0,200');
  });

  it('two walks out failing in a row end the role, stuck (the controller sends it home)', () => {
    const c = make();
    tick(c, 1);
    c.io.stuck = true;
    let status = 'running', n = 0;
    while (status === 'running' && n++ < 200) { c.io.t += SEC; status = c.role.tick(); }
    expect(status).toBe('done');
    expect(c.role.stuck()).toBe(true);
    expect(c.farm.started).toHaveLength(0);
    // its spot is free again
    expect(c.book.take('x', 0, ['ga'])).toBeDefined();
    expect(c.book.take('y', 0, ['ga'])).toBeDefined();
  });

  it('a walk out that gets there starts the count again: one spot it never reaches does not end the role', () => {
    const c = make();
    const walkTo = c.io.walkTo;
    c.io.walkTo = (pos) => { if (pos.join(',') === '100,0,100') c.io.calls.push(`walk ${pos.join(',')}`); else walkTo(pos); };
    tick(c, 30 * 60);
    expect(c.role.tick()).toBe('running');
    expect(c.role.stuck()).toBe(false);
    expect((c.farm.started as AutoPlaySettings[]).map((s) => s.farm.only[0])).toContain(901);
    expect(c.farm.started.length).toBeGreaterThanOrEqual(2);
  });

  it('after a giant it walks home along the route backwards, from the spot to the route\'s first point', () => {
    const c = make();
    tick(c, 6);
    c.setFight(true);
    tick(c, 3);
    c.setFight(false);
    const from = c.io.calls.length;
    tick(c, 6);
    const walks = c.io.calls.slice(from).filter((x) => x.startsWith('walk '));
    expect(walks[0]).toBe('walk 10,0,10');
  });
});
