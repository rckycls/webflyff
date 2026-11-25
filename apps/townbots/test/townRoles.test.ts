import { describe, expect, it } from 'vitest';
import { AfkRole, UpgradeRole, WanderRole } from '../src/roles/town';
import { fakeFarm, fakeIo, item } from './fakeIo';
import { FarmRole, SpotBook } from '../src/roles/farm';
import { GiantRole } from '../src/roles/giants';
import type { Spot } from '../src/settings';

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
