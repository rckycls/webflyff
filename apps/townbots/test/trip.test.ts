// 2026-12-09 (bot service part 2): a hunter's town trip between hunts: a word with an NPC, the buff NPC, a look along
// the shops, an upgrade; each stop asked of the habit book first (one bot per habit in an area). Made-up places.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { TownTripRole, planTrip } from '../src/roles/trip';
import type { TripStop } from '../src/roles/trip';
import type { RoleRunner } from '../src/roles/types';
import type { Places } from '../src/settings';
import { BEHAVIOUR } from './fakeBehaviour';
import { fakeIo } from './fakeIo';

const MIN = 60_000;
const BASE: Places = { town: [[0, 0, 0]], lodestar: [0, 0, 0], shopSpots: [], spots: [], routes: {} };
const SHOPS: Vec3[] = [[100, 0, 0], [110, 0, 0], [120, 0, 0], [130, 0, 0], [140, 0, 0]];
const FULL: Places = {
  ...BASE, shopSpots: SHOPS, upgradeNpc: { pos: [50, 0, 50], npcId: 'MaFl_Up' },
  npcs: [{ pos: [60, 0, 60], kind: 'shop' }, { pos: [70, 0, 70], kind: 'buff' }, { pos: [80, 0, 80], kind: 'other' }],
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const near = (a: Vec3, b: Vec3, m: number): boolean => Math.hypot(a[0] - b[0], a[2] - b[2]) <= m;

describe('planTrip', () => {
  it('plans only stops the region has', () => {
    expect(planTrip(BASE, 3, () => 0.5)).toEqual([]);
    for (let seed = 1; seed <= 30; seed++) {
      const trip = planTrip(FULL, 10, mulberry32(seed));
      // each stop at most once: the 3 NPCs (the buff NPC is an NPC stop), one browse, one upgrade
      expect(trip).toHaveLength(5);
      expect(trip.filter((s) => s.kind === 'npc').map((s) => s.at[0]!.join(',')).sort()).toEqual(['60,0,60', '70,0,70', '80,0,80']);
      const browse = trip.find((s) => s.kind === 'browse')!;
      expect(browse.at.length).toBeGreaterThanOrEqual(2);
      expect(browse.at.length).toBeLessThanOrEqual(4);
      // shop spots in a row of the list
      const first = SHOPS.indexOf(browse.at[0]!);
      expect(browse.at).toEqual(SHOPS.slice(first, first + browse.at.length));
      expect(trip.find((s) => s.kind === 'upgrade')!.at).toEqual([[50, 0, 50]]);
    }
    expect(planTrip(FULL, 1, () => 0.5)).toHaveLength(1);
    // shop spots and nothing else: a browse, once
    expect(planTrip({ ...BASE, shopSpots: SHOPS }, 2, () => 0.5).map((s) => s.kind)).toEqual(['browse']);
    // the behaviour's browse size
    expect(planTrip({ ...BASE, shopSpots: SHOPS }, 1, () => 0.99, [3, 3])[0]!.at).toHaveLength(3);
  });
});

describe('TownTripRole', () => {
  function trip(stops: TripStop[], upgrade?: () => RoleRunner) {
    const io = fakeIo(() => 0.5);
    const role = new TownTripRole(stops, io, BEHAVIOUR.habits, upgrade);
    const seen: Array<{ t: number; pos: Vec3 }> = [];
    const runAll = (max = 10 * MIN): string => {
      let s = 'running';
      for (; s === 'running' && io.t <= max; io.t += 500) {
        s = role.tick();
        seen.push({ t: io.t, pos: [...io.pos] as Vec3 });
      }
      return s;
    };
    return { io, role, seen, runAll };
  }

  it('skips a stop the book refuses', () => {
    const A: Vec3 = [10, 0, 10], B: Vec3 = [40, 0, 40];
    const { io, seen, runAll } = trip([{ kind: 'npc', at: [A] }, { kind: 'npc', at: [B] }]);
    io.habitOk = (_h, at) => at[0] !== 10;
    expect(runAll()).toBe('done');
    expect(io.asks.map((a) => a.habit)).toEqual(['npc', 'npc']);
    expect(seen.some((s) => near(s.pos, A, 5))).toBe(false);
    // at B: 2-3.5 m from it, for its npcSec (5-20 s)
    const atB = seen.filter((s) => near(s.pos, B, 3.5));
    expect(atB.length).toBeGreaterThan(0);
    const off = Math.hypot(atB[0]!.pos[0] - B[0], atB[0]!.pos[2] - B[2]);
    expect(off).toBeGreaterThanOrEqual(2);
    expect(atB[atB.length - 1]!.t - atB[0]!.t).toBeGreaterThanOrEqual(5000 - 500);
    expect(atB[atB.length - 1]!.t - atB[0]!.t).toBeLessThanOrEqual(20_000);
    // only the hold it was given is let go
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
  });

  it('stands at each shop of a browse', () => {
    const shops: Vec3[] = [[100, 0, 0], [130, 0, 0], [160, 0, 0]];
    const { io, seen, runAll } = trip([{ kind: 'browse', at: shops }]);
    expect(runAll()).toBe('done');
    expect(io.asks).toHaveLength(1);
    expect(io.asks[0]).toMatchObject({ habit: 'browse', at: shops[0] });
    const firstAt = shops.map((shop) => seen.findIndex((s) => near(s.pos, shop, 3.5)));
    for (const [i, shop] of shops.entries()) {
      const at = seen.filter((s) => near(s.pos, shop, 3.5));
      expect(firstAt[i]).toBeGreaterThanOrEqual(0);
      // browseSec (4-9 s) before each shop
      expect(at[at.length - 1]!.t - at[0]!.t).toBeGreaterThanOrEqual(4000 - 500);
    }
    expect([...firstAt].sort((a, b) => a - b)).toEqual(firstAt);
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
  });

  it('runs the upgrade role at an upgrade stop, and lets the hold go when stopped', () => {
    let ticks = 0, stops = 0;
    const upgrader: RoleRunner = { role: 'upgrading', tick: () => (++ticks >= 3 ? 'done' : 'running'), busy: () => true, stop: () => { stops++; } };
    const done = trip([{ kind: 'upgrade', at: [[50, 0, 50]] }], () => upgrader);
    expect(done.runAll()).toBe('done');
    expect(done.io.asks[0]).toMatchObject({ habit: 'upgrade' });
    expect(done.io.asks[0]!.holdMs).toBeGreaterThanOrEqual(3 * MIN);
    expect(ticks).toBe(3);
    expect(done.io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);

    ticks = 0;
    const cut = trip([{ kind: 'upgrade', at: [[50, 0, 50]] }], () => upgrader);
    cut.role.tick();
    cut.role.tick();
    expect(cut.role.busy()).toBe(true);
    cut.role.stop();
    expect(stops).toBe(1);
    expect(cut.io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
    // no upgrade role given: the stop is skipped
    const none = trip([{ kind: 'upgrade', at: [[50, 0, 50]] }]);
    expect(none.runAll()).toBe('done');
  });
});
