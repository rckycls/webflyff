// A bot getting into another world on foot: the walk, then the tower's floor teleport (fee by floor) or, for a mine, the
// last point inside the walk-in trigger.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { EntryWalk, TOWER_FEES } from '../src/roles/entry';
import { fakeIo } from './fakeIo';

const MIN = 60_000;
const WALK: Vec3[] = [[0, 0, 0], [20, 0, 0], [40, 0, 0]];

function setup(entry: { walk: Vec3[]; towerFloor?: 1 | 2 | 3 | 4 | 5 }, gold: number) {
  const io = fakeIo();
  const sent: number[] = [];
  const state = { gold };
  const walk = new EntryWalk(entry, io, { sendHeavenTowerTeleport: (f) => sent.push(f) }, () => state.gold);
  return { io, sent, state, walk };
}

describe('EntryWalk', () => {
  it('walks the points then sends floor 3', () => {
    const { io, sent, walk } = setup({ walk: WALK, towerFloor: 3 }, 60_000);
    expect(walk.step()).toBe('walking');
    expect(sent).toEqual([]);
    let last = walk.step();
    for (let i = 0; i < 5 && last === 'walking'; i++) last = walk.step();
    expect(last).toBe('sent');
    expect(sent).toEqual([3]);
    expect(io.pos).toEqual([40, 0, 0]);
    expect(walk.step()).toBe('sent');
    expect(sent).toEqual([3]);
  });

  it('too little penya waits and retries in 10 min, logs once', () => {
    const { io, sent, state, walk } = setup({ walk: WALK, towerFloor: 5 }, 99_999);
    for (let i = 0; i < 6; i++) walk.step();
    expect(sent).toEqual([]);
    expect(walk.step()).toBe('waiting');
    io.t += 5 * MIN;
    expect(walk.step()).toBe('waiting');
    io.t += 5 * MIN + 1;
    expect(walk.step()).toBe('waiting');
    expect(io.logs.length).toBe(1);
    state.gold = 100_000;
    io.t += 10 * MIN + 1;
    expect(walk.step()).toBe('sent');
    expect(sent).toEqual([5]);
    expect(io.logs.length).toBe(1);
  });

  it('fees by floor', () => {
    expect(TOWER_FEES).toEqual([10_000, 30_000, 50_000, 70_000, 100_000]);
    const { sent, walk } = setup({ walk: [[0, 0, 0]], towerFloor: 1 }, 10_000);
    expect(walk.step()).toBe('sent');
    expect(sent).toEqual([1]);
  });

  it('mine entry ends on the last point, sends nothing', () => {
    const { io, sent, walk } = setup({ walk: WALK }, 0);
    let last = walk.step();
    for (let i = 0; i < 5 && last === 'walking'; i++) last = walk.step();
    expect(last).toBe('sent');
    expect(sent).toEqual([]);
    expect(io.pos).toEqual([40, 0, 0]);
  });

  it('walks again when the server did not move the bot', () => {
    const { io, sent, walk } = setup({ walk: WALK, towerFloor: 1 }, 50_000);
    for (let i = 0; i < 6; i++) walk.step();
    expect(sent).toEqual([1]);
    io.t += 31_000;
    io.pos = [5, 0, 0];
    expect(walk.step()).toBe('walking');
  });

  // 2026-11-25 (final review C1): a hunter's town Blinkwing lands it ~200 m from the revival point, where the walk
  // began; from there a walk to walk[0] got stuck for good
  it('starts at the walk point nearest the bot, not the first', () => {
    const { io, walk } = setup({ walk: [[0, 0, 0], [100, 0, 0], [200, 0, 0], [300, 0, 0]], towerFloor: 1 }, 50_000);
    io.pos = [195, 0, 5];
    walk.step();
    expect(io.calls[0]).toBe('walk 200,0,0');
    expect(io.calls).not.toContain('walk 0,0,0');
  });

  it('a failed walk starts again from the point nearest where the bot got to', () => {
    const { io, walk } = setup({ walk: [[0, 0, 0], [20, 0, 0], [40, 0, 0], [60, 0, 0]], towerFloor: 1 }, 50_000);
    walk.step();
    walk.step();
    expect(io.pos).toEqual([40, 0, 0]);
    io.stuck = true;
    const before = io.calls.length;
    // stuck on the way to 60, turned back, stuck again: failed (each leg 20 s without progress)
    for (let i = 0; i < 60; i++) { io.t += 1000; walk.step(); }
    const walks = io.calls.slice(before).filter((c) => c.startsWith('walk '));
    expect(walks).toContain('walk 60,0,0');
    expect(walks).not.toContain('walk 0,0,0');
    expect(walks[walks.length - 1]).toBe('walk 60,0,0');
  });

  it('three failed walks in a row: says so once, waits 10 minutes, then walks again', () => {
    const { io, walk } = setup({ walk: [[0, 0, 0], [20, 0, 0]], towerFloor: 1 }, 50_000);
    io.stuck = true;
    let status = walk.step();
    let n = 0;
    while (status !== 'waiting' && n++ < 500) { io.t += 1000; status = walk.step(); }
    expect(status).toBe('waiting');
    const waitedAt = io.t;
    const said = () => io.logs.filter((l) => l.includes('10 minutes')).length;
    expect(said()).toBe(1);
    const walks = () => io.calls.filter((c) => c.startsWith('walk ')).length;
    const walksThen = walks();
    for (let i = 0; i < 9 * 60; i++) { io.t += 1000; expect(walk.step()).toBe('waiting'); }
    expect(walks()).toBe(walksThen);
    while (io.t < waitedAt + 10 * MIN + 1000) { io.t += 1000; walk.step(); }
    expect(walks()).toBeGreaterThan(walksThen);
    // failing on: it waits again, and says nothing more
    n = 0;
    status = walk.step();
    while (status !== 'waiting' && n++ < 500) { io.t += 1000; status = walk.step(); }
    expect(status).toBe('waiting');
    expect(said()).toBe(1);
  });

  it('three teleports that did not move the bot: no more for 10 minutes', () => {
    const { io, sent, walk } = setup({ walk: [[0, 0, 0]], towerFloor: 1 }, 1_000_000);
    expect(walk.step()).toBe('sent');
    for (let i = 0; i < 3 * 31; i++) { io.t += 1000; walk.step(); }
    expect(sent).toEqual([1, 1, 1]);
    expect(walk.step()).toBe('waiting');
    for (let i = 0; i < 9 * 60; i++) { io.t += 1000; walk.step(); }
    expect(sent).toEqual([1, 1, 1]);
    for (let i = 0; i < 2 * 60; i++) { io.t += 1000; walk.step(); }
    expect(sent.length).toBeGreaterThan(3);
  });
});
