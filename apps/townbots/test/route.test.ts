import { describe, expect, it } from 'vitest';
import { RouteWalker } from '../src/roles/route';
import { fakeIo } from './fakeIo';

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
