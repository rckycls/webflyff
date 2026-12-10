import { describe, expect, it } from 'vitest';
import { AfkRole, UpgradeRole, WanderRole } from '../src/roles/town';
import { fakeFarm, fakeIo, item } from './fakeIo';
import { FarmRole, SpotBook } from '../src/roles/farm';
import { GiantRole } from '../src/roles/giants';
import type { Spot } from '../src/settings';
import type { Vec3 } from '@flyffweb/protocol';
import { traitsOf } from '../src/traits';
import type { Traits } from '../src/traits';
import { BEHAVIOUR } from './fakeBehaviour';

const TOWN: [number, number, number][] = [[1, 0, 1], [20, 0, 20], [40, 0, 40]];
const MIN = 60_000;

describe('WanderRole', () => {
  it('walks between town points, stands, sometimes plays a motion or takes combat stance, until its time is up', () => {
    let r = 0;
    const randoms = [0.1, 0.1, 0.9, 0.05, 0.5, 0.95, 0.3];
    const io = fakeIo(() => randoms[r++ % randoms.length]!);
    const role = new WanderRole(TOWN, io, () => 30 * MIN, [5, 6]);
    for (let t = 0; t < 30 * MIN; t += 5000) {
      io.t = t;
      expect(role.tick()).toBe('running');
    }
    io.t = 31 * MIN;
    let status = role.tick();
    for (let i = 0; i < 3 && status === 'running'; i++) status = role.tick();
    expect(status).toBe('done');
    expect(io.calls.some((c) => c.startsWith('walk'))).toBe(true);
    expect(io.calls.some((c) => c === 'combat' || c.startsWith('motion'))).toBe(true);
  });
});

describe('AfkRole', () => {
  it('stands at a town point, and every 2-6 minutes moves to another free one (owner 2026-11-24: not idle in one place)', () => {
    const io = fakeIo(() => 0.1);
    const role = new AfkRole([[50, 0, 50], [60, 0, 60]], io, () => 60 * MIN);
    for (let t = 0; t < 60 * MIN; t += 30_000) {
      io.t = t;
      role.tick();
    }
    const walks = io.calls.filter((c) => c.startsWith('walk')).length;
    expect(walks).toBeGreaterThanOrEqual(10);
    expect(walks).toBeLessThanOrEqual(30);
    expect(io.isCombat).toBe(true);
  });

  it('stays at least 2 minutes at a place', () => {
    const io = fakeIo(() => 0.1);
    const role = new AfkRole([[50, 0, 50], [60, 0, 60]], io, () => 60 * MIN);
    for (let t = 0; t <= 110_000; t += 10_000) {
      io.t = t;
      role.tick();
    }
    expect(io.calls.filter((c) => c.startsWith('walk'))).toHaveLength(1);
  });
});

describe('town habits through the book (2026-12-09, part 2; owner: not more than 1 bot doing the same habit at a time)', () => {
  const habits = (over: Partial<Traits> = {}) => ({ traits: { ...traitsOf('acc', BEHAVIOUR), ...over }, b: BEHAVIOUR.habits });
  const same = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[2] === b[2];
  /** A seeded random (Park-Miller). */
  const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  /** The times of the walks `io` is sent on. */
  const walkTimes = (io: ReturnType<typeof fakeIo>): number[] => {
    const times: number[] = [];
    const walk = io.walkTo;
    io.walkTo = (pos) => { times.push(io.t); walk(pos); };
    return times;
  };

  it('an AFK bot never stays where the book says no', () => {
    const io = fakeIo(seeded(11));
    const X = TOWN[1]!;
    io.habitOk = (habit, at) => !(habit === 'afk' && same(at, X));
    const role = new AfkRole(TOWN, io, () => 180 * MIN, habits());
    let since: number | null = null, longest = 0;
    for (let t = 0; t < 180 * MIN; t += 1000) {
      io.t = t;
      role.tick();
      if (same(io.pos, X)) { since ??= t; longest = Math.max(longest, t - since); } else since = null;
    }
    expect(io.asks.every((a) => a.habit === 'afk')).toBe(true);
    expect(io.asks.filter((a) => same(a.at, X)).length).toBeGreaterThan(0);
    // refused there: it stands 4-20 s as a wanderer does, never an AFK stay; then it asks again elsewhere
    expect(longest).toBeLessThan(20_000);
    io.asks.forEach((a, i) => { if (same(a.at, X) && i + 1 < io.asks.length) expect(same(io.asks[i + 1]!.at, X)).toBe(false); });
    expect(io.asks.some((a) => !same(a.at, X))).toBe(true);
  });

  it("an AFK bot stays its habit's time when the book says yes, then lets it go", () => {
    const io = fakeIo(() => 0.5);
    const times = walkTimes(io);
    const role = new AfkRole(TOWN, io, () => 60 * MIN, habits());
    let t = 0;
    for (; io.asks.length === 0 && t < 10 * MIN; t += 1000) { io.t = t; role.tick(); }
    // 4-12 minutes (the made-up behaviour): the middle at 0.5
    expect(io.asks[0]).toMatchObject({ habit: 'afk', holdMs: 8 * MIN });
    const askedAt = io.asks[0]!.t, walks = times.length;
    for (; t < askedAt + 8 * MIN; t += 1000) { io.t = t; role.tick(); }
    expect(times).toHaveLength(walks);
    expect(io.calls).not.toContain('habitDone');
    for (; t <= askedAt + 8 * MIN + 5000; t += 1000) { io.t = t; role.tick(); }
    const done = io.calls.indexOf('habitDone');
    expect(done).toBeGreaterThan(-1);
    expect(io.calls.slice(done).some((c) => c.startsWith('walk'))).toBe(true);
    // its time up, the last hold is let go too: one done for each yes
    for (; t <= 61 * MIN; t += 1000) { io.t = t; if (role.tick() === 'done') break; }
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(io.asks.length);
  });

  it('an AFK bot waits at its place for the answer; stopped while it waits, it tells the book', () => {
    const io = fakeIo(() => 0.5);
    io.habitLater = true;
    const times = walkTimes(io);
    const role = new AfkRole(TOWN, io, () => 60 * MIN, habits());
    let t = 0;
    for (; io.asks.length === 0 && t < 10 * MIN; t += 1000) { io.t = t; role.tick(); }
    for (const end = t + 4000; t < end; t += 1000) { io.t = t; role.tick(); }
    expect(times).toHaveLength(1);
    role.stop();
    expect(io.calls).toContain('habitDone');
    // a late answer after that changes nothing
    io.answers[0]!(true);
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
  });

  it('a wanderer takes a stand break when its clock is due and the book allows it', () => {
    const io = fakeIo(seeded(5));
    const times = walkTimes(io);
    const role = new WanderRole(TOWN, io, () => 180 * MIN, [5], habits({ breaksPerHour: 6 }));
    for (let t = 0; t < 180 * MIN; t += 1000) { io.t = t; role.tick(); }
    expect(io.asks.length).toBeGreaterThanOrEqual(5);
    for (const a of io.asks) {
      expect(a.habit).toBe('stand');
      expect(a.holdMs).toBeGreaterThanOrEqual(MIN);
      expect(a.holdMs).toBeLessThan(4 * MIN);
      // it stands where it asked for the whole break
      expect(times.filter((w) => w > a.t && w < a.t + a.holdMs)).toEqual([]);
    }
    expect(io.calls.filter((c) => c === 'habitDone').length).toBeGreaterThanOrEqual(io.asks.length - 1);
  });

  it('a wanderer the book refuses stops 4-20 s as usual, and asks again at a later place', () => {
    const io = fakeIo(seeded(5));
    io.habitOk = () => false;
    const times = walkTimes(io);
    const role = new WanderRole(TOWN, io, () => 60 * MIN, [5], habits({ breaksPerHour: 6 }));
    for (let t = 0; t < 60 * MIN; t += 1000) { io.t = t; role.tick(); }
    expect(io.asks.length).toBeGreaterThanOrEqual(2);
    const longest = Math.max(...times.slice(1).map((w, i) => w - times[i]!));
    expect(longest).toBeLessThanOrEqual(21_000);
    expect(io.calls).not.toContain('habitDone');
  });

  it('no habits given: no asks, AFK and wandering as before', () => {
    const io = fakeIo(() => 0.1);
    const afk = new AfkRole(TOWN, io, () => 30 * MIN);
    const wander = new WanderRole(TOWN, io, () => 30 * MIN, [5]);
    for (let t = 0; t < 30 * MIN; t += 5000) { io.t = t; afk.tick(); wander.tick(); }
    expect(io.asks).toEqual([]);
  });
});

describe('WanderRole: short stops (owner 2026-11-24: not idle too long)', () => {
  it('stands 4-20 s at a place, then walks on', () => {
    const io = fakeIo(() => 0.99);
    const role = new WanderRole([[1, 0, 1], [20, 0, 20], [40, 0, 40]], io, () => 30 * MIN, []);
    role.tick();
    const first = io.calls.filter((c) => c.startsWith('walk')).length;
    io.t = 21_000;
    role.tick();
    role.tick();
    expect(io.calls.filter((c) => c.startsWith('walk')).length).toBeGreaterThan(first);
  });
});

describe('UpgradeRole', () => {
  it('tries an upgrade of a spare with a material every one to three minutes, by the upgrade NPC', () => {
    const io = fakeIo(() => 0);
    io.items.set(1, item(1, 4000));
    io.items.set(2, item(2, 3000, 10));
    const role = new UpgradeRole([9, 0, 9], { materials: [3000], spares: [4000] }, io, () => 40 * MIN);
    role.tick();
    // a few metres from the NPC, not on it
    const off = Math.hypot(io.pos[0] - 9, io.pos[2] - 9);
    expect(off).toBeGreaterThanOrEqual(2.5);
    expect(off).toBeLessThanOrEqual(4);
    io.t = 61_000;
    role.tick();
    expect(io.calls).toContain('upgrade 1 2');
    expect(role.busy()).toBe(true);
    io.items.set(1, item(1, 4000, 1, 1)); // the answer: the spare is +1
    role.tick();
    expect(role.busy()).toBe(false);
  });

  it('upgraders stand round the NPC on sides of their own, not on top of each other', () => {
    const at = [0.1, 0.4, 0.7].map((r) => {
      const io = fakeIo(() => r);
      new UpgradeRole([9, 0, 9], { materials: [3000], spares: [4000] }, io, () => 40 * MIN).tick();
      return io.pos;
    });
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      expect(Math.hypot(at[i]![0] - at[j]![0], at[i]![2] - at[j]![2])).toBeGreaterThan(2);
    }
  });

  it('drops the role when it runs out of spares or materials', () => {
    const io = fakeIo(() => 0);
    io.items.set(1, item(1, 4000));
    const role = new UpgradeRole([9, 0, 9], { materials: [3000], spares: [4000] }, io, () => 40 * MIN);
    role.tick();
    io.t = 61_000;
    expect(role.tick()).toBe('done');
    expect(io.dropped).toEqual(['upgrading']);
  });
});

describe('town walks that get stuck', () => {
  /** Ticks every second from `from` for `seconds`. */
  function tickFor(role: { tick(): string }, io: { t: number }, from: number, seconds: number): string {
    let status = 'running';
    for (let s = 0; s <= seconds && status === 'running'; s++) {
      io.t = from + s * 1000;
      status = role.tick();
    }
    return status;
  }

  it('an AFK bot that cannot reach its place tries another a while later, not standing where it got stuck for the whole role', () => {
    const io = fakeIo(() => 0.1);
    io.stuck = true;
    const role = new AfkRole([[50, 0, 50], [60, 0, 60]], io, () => 60 * MIN);
    tickFor(role, io, 0, 25);
    expect(io.isCombat).toBe(false);
    const walks = io.calls.filter((c) => c.startsWith('walk')).length;
    tickFor(role, io, 30_000, 60);
    expect(io.calls.filter((c) => c.startsWith('walk')).length).toBeGreaterThan(walks);
    // once a walk gets there, it settles: no walk for the next 2 minutes (2026-11-24: then it moves on, 2-6 minutes)
    io.stuck = false;
    let at = 100_000;
    for (; at < 220_000 && !io.isCombat; at += 1000) { io.t = at; role.tick(); }
    expect(io.isCombat).toBe(true);
    const settled = io.calls.filter((c) => c.startsWith('walk')).length;
    tickFor(role, io, at, 110);
    expect(io.calls.filter((c) => c.startsWith('walk')).length).toBe(settled);
  });

  it('an upgrader stuck a few metres short of the NPC upgrades from there', () => {
    const io = fakeIo(() => 0);
    io.pos = [6, 0, 9];
    io.stuck = true;
    io.items.set(1, item(1, 4000));
    io.items.set(2, item(2, 3000, 10));
    const role = new UpgradeRole([9, 0, 9], { materials: [3000], spares: [4000] }, io, () => 40 * MIN);
    // 8 starts of about 20 s each (TownWalk), then it upgrades from where it is
    expect(tickFor(role, io, 0, 120)).toBe('running');
    tickFor(role, io, 121_000, 240);
    expect(io.calls.some((c) => c.startsWith('upgrade'))).toBe(true);
  });

  it('an upgrader that cannot reach the NPC gives the role up', () => {
    const io = fakeIo(() => 0);
    io.stuck = true;
    io.items.set(1, item(1, 4000));
    io.items.set(2, item(2, 3000, 10));
    const role = new UpgradeRole([9, 0, 9], { materials: [3000], spares: [4000] }, io, () => 40 * MIN);
    // 8 starts of about 20 s each (TownWalk)
    expect(tickFor(role, io, 0, 200)).toBe('done');
    expect(io.calls.some((c) => c.startsWith('upgrade'))).toBe(false);
  });

  it('a wanderer that cannot reach a place stands where it is, then tries another', () => {
    const io = fakeIo(() => 0.9);
    io.stuck = true;
    const role = new WanderRole([[50, 0, 50], [60, 0, 60]], io, () => 30 * MIN, [5]);
    tickFor(role, io, 0, 100);
    expect(io.calls.filter((c) => c.startsWith('walk')).length).toBeGreaterThan(1);
  });
});

describe('kill reactions (2026-11-25: only a real captain or boss kill)', () => {
  const SPOT: Spot = { id: 'rk', center: [100, 0, 100], radius: 15, kinds: [20], minLevel: 1, maxLevel: 99, route: 'rk', max: 2 };
  const ROUTE: [number, number, number][] = [[10, 0, 10], [100, 0, 100]];

  function farming() {
    const io = fakeIo();
    const farm = fakeFarm();
    const role = new FarmRole(SPOT, ROUTE, { potions: [], readySkills: [], buffs: [] }, io, () => farm, () => 40 * MIN);
    for (let i = 0; i < 8; i++) { io.t += 1000; role.tick(); }
    return { io, farm, role };
  }

  it('FarmRole: a captain kill reacts, a normal kill does not', () => {
    const { io, farm, role } = farming();
    expect(farm.started).toHaveLength(1);
    io.t += 1000; role.tick();
    expect(io.calls).not.toContain('react kill');
    farm.bigKills = 1;
    io.t += 1000; role.tick();
    expect(io.calls.filter((c) => c === 'react kill')).toHaveLength(1);
    io.t += 1000; role.tick();
    expect(io.calls.filter((c) => c === 'react kill')).toHaveLength(1);
  });

  it('GiantRole: a fight that ends with no kill (a player took the giant) does not react; a boss kill does', () => {
    const rnd = () => 0.1;
    const io = fakeIo(rnd);
    const farm = fakeFarm();
    let fight = false;
    farm.fighting = () => fight;
    const spots: Spot[] = [{ ...SPOT, id: 'g1', route: 'g1' }];
    const role = new GiantRole(spots, new SpotBook(spots, rnd), io, farm, () => 10_000 * MIN, { routes: { g1: ROUTE }, key: 'me' });
    const tick = (n: number) => { for (let i = 0; i < n; i++) { io.t += 1000; role.tick(); } };
    tick(8);
    fight = true; tick(3); fight = false; tick(6);
    expect(farm.stops).toContain('giant down');
    expect(io.calls).not.toContain('react kill');
    // a second round, ending with a boss kill
    tick(7 * 60);
    fight = true; tick(2); farm.bigKills = 1; tick(1);
    expect(io.calls.filter((c) => c === 'react kill')).toHaveLength(1);
  });
});
