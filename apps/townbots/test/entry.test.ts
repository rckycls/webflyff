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
});
