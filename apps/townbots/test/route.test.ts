import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { RouteWalker, TownWalk } from '../src/roles/route';
import type { WalkStyle } from '../src/roles/types';
import { fakeIo } from './fakeIo';
import type { FakeIo } from './fakeIo';

describe('RouteWalker', () => {
  it('walks the points in order and arrives', () => {
    const io = fakeIo();
    const walker = new RouteWalker([[10, 0, 0], [20, 0, 0], [30, 0, 0]], io);
    let status = walker.tick();
    for (let i = 0; i < 10 && status === 'walking'; i++) status = walker.tick();
    expect(status).toBe('arrived');
    expect(io.calls).toEqual(['walk 10,0,0', 'walk 20,0,0', 'walk 30,0,0']);
  });

  it('stuck walker turns back', () => {
    const io = fakeIo();
    const walker = new RouteWalker([[10, 0, 0], [20, 0, 0], [30, 0, 0]], io);
    expect(walker.tick()).toBe('walking'); // to 10
    expect(walker.tick()).toBe('walking'); // arrived at 10, on to 20
    io.stuck = true;
    for (let t = 0; t <= 21_000; t += 1000) {
      io.t = t;
      walker.tick();
    }
    // no progress for 20 s on the way to 20: back the way it came, to 10 (where it was)
    expect(io.calls.at(-1)).toBe('walk 10,0,0');
    io.stuck = false;
    io.pos = [10, 0, 0];
    let status = walker.tick();
    for (let i = 0; i < 5 && status === 'walking'; i++) status = walker.tick();
    expect(status).toBe('failed');
  });

  it('a stuck line says where the bot stands and how often the World put it back on that leg (2026-11-24, first live run)', () => {
    const io = fakeIo();
    const walker = new RouteWalker([[10, 0, 0], [20, 0, 0], [30, 0, 0]], io);
    walker.tick(); // to 10 (the fake's walks arrive at once)
    walker.tick(); // at 10, on to 20
    io.stuck = true;
    io.putBackCount = 2; // before the leg to 30: not counted
    for (let t = 0; t <= 21_000; t += 1000) {
      io.t = t;
      if (t === 5000) io.putBackCount = 5;
      walker.tick();
    }
    // 2026-11-24 (evening): how far it got on the leg and what its own mover says (its run, state, walk), for the log
    expect(io.logs).toEqual(['stuck at 20,0,0 on the way to 30,0,0 (moved 0.0 m; run 0.100; the World put it back 3 times): turning back']);
  });

  it('time the program stood still is no time stuck (2026-11-24): the 20 s count only while it runs', () => {
    const io = fakeIo();
    const walker = new RouteWalker([[10, 0, 0], [20, 0, 0], [30, 0, 0]], io);
    walker.tick();
    walker.tick(); // at 10, on to 20
    io.stuck = true;
    for (let t = 0; t <= 4000; t += 1000) {
      io.t = t; // the leg to 30 starts at 0
      walker.tick();
    }
    // the program stood still 26 s: the walker's next tick comes that late
    io.t = 30_000;
    expect(walker.tick()).toBe('walking');
    expect(io.calls.at(-1)).not.toBe('walk 10,0,0');
    // still no progress once it runs again: stuck after 20 s of running (4 s before the stand-still, 16 s after)
    for (let t = 31_000; t <= 46_000; t += 1000) {
      io.t = t;
      walker.tick();
    }
    expect(io.calls.at(-1)).not.toBe('walk 10,0,0');
    io.t = 47_000;
    walker.tick();
    expect(io.calls.at(-1)).toBe('walk 10,0,0');
  });

  it('jumps when a leg made no progress for 5 s, as it asks again (owner 2026-11-24: jump when stuck)', () => {
    const io = fakeIo();
    const walker = new RouteWalker([[10, 0, 0], [20, 0, 0], [30, 0, 0]], io);
    walker.tick();
    walker.tick(); // at 10, on to 20 (the fake's walks arrive at once)
    io.stuck = true;
    for (let t = 0; t <= 4000; t += 1000) {
      io.t = t;
      walker.tick();
    }
    expect(io.calls).not.toContain('jump');
    io.t = 6000;
    walker.tick();
    expect(io.calls.slice(-2)).toEqual(['jump', 'walk 30,0,0']);
  });

  it('walks a route backwards', () => {
    const io = fakeIo();
    const walker = new RouteWalker([[10, 0, 0], [20, 0, 0]], io, { reverse: true });
    let status = walker.tick();
    for (let i = 0; i < 5 && status === 'walking'; i++) status = walker.tick();
    expect(io.calls).toEqual(['walk 20,0,0', 'walk 10,0,0']);
    expect(status).toBe('arrived');
  });
});

describe('TownWalk', () => {
  it('walks the town path the bot is given, then arrives', async () => {
    const { TownWalk } = await import('../src/roles/route');
    const io = fakeIo();
    io.pathTo = (target) => [[30, 0, 0], target];
    const walk = new TownWalk([30, 0, 40], io);
    let status = walk.tick();
    for (let i = 0; i < 5 && status === 'walking'; i++) status = walk.tick();
    expect(io.calls).toEqual(['walk 30,0,0', 'walk 30,0,40']);
    expect(status).toBe('arrived');
  });

  it('stuck on the way, tries again from the next nearest place, up to 8 starts, then fails', async () => {
    const { TownWalk } = await import('../src/roles/route');
    const io = fakeIo();
    io.stuck = true;
    const starts: number[] = [];
    io.pathTo = (target, skip = 0) => { starts.push(skip); return [[10 + skip * 10, 0, 0], target]; };
    const walk = new TownWalk([200, 0, 0], io);
    let status = 'walking';
    for (let t = 0; t <= 400_000 && status === 'walking'; t += 1000) {
      io.t = t;
      status = walk.tick();
    }
    expect(starts).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(status).toBe('failed');
  });

  it('says the bot is trapped once every start failed (2026-11-24: bots left behind fences by the bridge), not before', async () => {
    const { TownWalk } = await import('../src/roles/route');
    const io = fakeIo();
    io.stuck = true;
    let starts = 0;
    io.pathTo = (target, skip = 0) => { starts = skip + 1; return [[10 + skip * 10, 0, 0], target]; };
    const walk = new TownWalk([200, 0, 0], io);
    let status = 'walking';
    for (let t = 0; t <= 400_000 && status === 'walking'; t += 1000) {
      io.t = t;
      status = walk.tick();
      if (starts < 8) expect(io.trappedCount).toBe(0);
    }
    expect(status).toBe('failed');
    expect(io.trappedCount).toBe(1);
    walk.tick();
    expect(io.trappedCount).toBe(1);
  });

  it('arrives on a later start once that way is clear', async () => {
    const { TownWalk } = await import('../src/roles/route');
    const io = fakeIo();
    io.stuck = true;
    const starts: number[] = [];
    io.pathTo = (target, skip = 0) => { starts.push(skip); if (skip > 0) io.stuck = false; return [[10 + skip * 10, 0, 0], target]; };
    const walk = new TownWalk([200, 0, 0], io);
    let status = 'walking';
    for (let t = 0; t <= 100_000 && status === 'walking'; t += 1000) {
      io.t = t;
      status = walk.tick();
    }
    expect(starts).toEqual([0, 1]);
    expect(status).toBe('arrived');
  });
});

describe('a walk with a style (2026-12-09, part 2: hops, stops, watching)', () => {
  const STYLE: WalkStyle = { hopsPerMin: 0, pausesPerMin: 0, watchSec: [2, 6] };
  /**
   * The bot moves toward where it was last told to walk at `speed` m/s (the fake's walks do not arrive at once); ticks
   * 250 ms apart from `from` to `to`. Each walk is kept with how far it is from where the bot stood.
   */
  function rig(style: WalkStyle | undefined, walker: 'route' | 'town' = 'route') {
    const io = fakeIo();
    io.stuck = true;
    const walks: Array<{ t: number; from: Vec3; to: Vec3 }> = [];
    const walkTo = io.walkTo;
    io.walkTo = (pos) => { walks.push({ t: io.t, from: [...io.pos] as Vec3, to: [...pos] as Vec3 }); walkTo(pos); };
    const far: Vec3 = [5000, 0, 0];
    const walk = walker === 'route' ? new RouteWalker([far], io, style === undefined ? {} : { style }) : new TownWalk(far, io, style);
    let speed = 5;
    const run = (from: number, to: number): void => {
      for (let t = from; t <= to; t += 250) {
        io.t = t;
        walk.tick();
        step(io, speed * 0.25);
      }
    };
    return { io, walks, run, setSpeed: (v: number) => { speed = v; }, jumps: () => io.calls.filter((c) => c === 'jump').length };
  }
  function step(io: FakeIo, m: number): void {
    const d = io.dest;
    if (d === null) return;
    const dx = d[0] - io.pos[0], dz = d[2] - io.pos[2], len = Math.hypot(dx, dz);
    if (len <= m) io.pos = [d[0], d[1], d[2]];
    else io.pos = [io.pos[0] + (dx / len) * m, io.pos[1], io.pos[2] + (dz / len) * m];
  }
  const off = (w: { from: Vec3; to: Vec3 }): number => Math.hypot(w.to[0] - w.from[0], w.to[2] - w.from[2]);

  it('hops only while running', () => {
    const r = rig({ ...STYLE, hopsPerMin: 6 });
    r.run(0, 60_000);
    expect(r.jumps()).toBeGreaterThanOrEqual(3);
    const ran = r.jumps();
    r.setSpeed(0);
    r.run(60_250, 75_000);
    expect(r.jumps()).toBe(ran);
    // a town walk with the style hops too
    const town = rig({ ...STYLE, hopsPerMin: 6 }, 'town');
    town.run(0, 60_000);
    expect(town.jumps()).toBeGreaterThanOrEqual(3);
  });

  it('never hops standing still', () => {
    const r = rig({ ...STYLE, hopsPerMin: 60 });
    r.setSpeed(0);
    r.run(0, 60_000);
    expect(r.jumps()).toBe(0);
  });

  it('stops do not count as stuck', () => {
    // so slow that a metre takes 12 s of walking (and its side steps): with its stops (2.5 s each, 3 s apart) over 20 s
    const r = rig({ ...STYLE, pausesPerMin: 1000 });
    r.setSpeed(1 / 12);
    r.run(0, 180_000);
    expect(r.io.logs.filter((l) => l.startsWith('stuck'))).toEqual([]);
    // it stopped (a walk to where it stands) many times
    expect(r.walks.filter((w) => off(w) < 0.01).length).toBeGreaterThan(10);
  });

  it('stuck with a style steps aside instead of jumping', () => {
    const r = rig(STYLE);
    r.setSpeed(0);
    r.run(0, 15_000);
    expect(r.jumps()).toBe(0);
    const aside = r.walks.filter((w) => Math.abs(off(w) - 0.8) < 0.01);
    expect(aside.length).toBeGreaterThanOrEqual(1);
    // across the way (the way is along x): a step in z
    expect(Math.abs(aside[0]!.to[2] - aside[0]!.from[2])).toBeCloseTo(0.8, 2);
    // and the walk is asked again after it
    expect(r.walks.at(-1)!.to).toEqual([5000, 0, 0]);
  });

  it('stops to watch a player fight, at most once in 2 minutes', () => {
    const r = rig({ ...STYLE, watch: () => r.io.fightNear(15) });
    r.io.fight = [0, 0, 5];
    r.run(0, 300_000);
    const watches = r.walks.filter((w) => Math.abs(off(w) - 0.3) < 0.01);
    expect(watches).toHaveLength(3);
    for (let i = 1; i < watches.length; i++) expect(watches[i]!.t - watches[i - 1]!.t).toBeGreaterThanOrEqual(120_000);
    // it stands watchSec (2-6 s), then walks on
    const resumed = r.walks.find((w) => w.t > watches[0]!.t && w.to[0] === 5000)!;
    expect(resumed.t - watches[0]!.t).toBeGreaterThanOrEqual(2000);
    expect(resumed.t - watches[0]!.t).toBeLessThanOrEqual(6500);
    expect(r.io.calls).toContain('fightNear 15');
  });

  it('no style: walks as before', () => {
    const r = rig(undefined);
    r.io.fight = [0, 0, 5];
    r.run(0, 60_000);
    expect(r.walks.map((w) => w.to.join(','))).toEqual(['5000,0,0']);
    expect(r.jumps()).toBe(0);
    expect(r.io.calls.some((c) => c.startsWith('fightNear'))).toBe(false);
    // stuck: a jump as it asks again, as before
    r.setSpeed(0);
    r.run(60_250, 70_000);
    expect(r.jumps()).toBeGreaterThanOrEqual(1);
  });
});
