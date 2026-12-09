import { describe, expect, it } from 'vitest';
import type { AutoPlaySettings } from '@flyffweb/client/src/world/autoplay/settings';
import { FarmRole, SpotBook, farmSettings } from '../src/roles/farm';
import type { Spot } from '../src/settings';
import { fakeFarm, fakeIo, item } from './fakeIo';

const SPOT: Spot = { id: 'north', center: [100, 0, 100], radius: 15, kinds: [20, 21], minLevel: 1, maxLevel: 14, route: 'north', max: 2 };
const ROUTE: [number, number, number][] = [[10, 0, 10], [100, 0, 100]];
const MIN = 60_000;

function farmRole() {
  const io = fakeIo();
  io.items.set(5, item(5, 2000, 50));
  const farm = fakeFarm();
  const role = new FarmRole(SPOT, ROUTE, { potions: [2000], readySkills: [], buffs: [] }, io, () => farm, () => 40 * MIN);
  return { io, farm, role };
}

describe('farmSettings', () => {
  it("fights with the bot's attack skills and keeps its own buffs up (2026-11-24)", () => {
    const s = farmSettings(SPOT, 7, [3, 1, 0, 2, 9], [4, 5]);
    expect(s.skills).toEqual({ actionSlot: false, ready: [3, 1, 0, 2], buffs: [{ kind: 'skill', index: 4 }, { kind: 'skill', index: 5 }] });
    expect(s.pots.rows.hp).toEqual({ itemIndex: 7, below: 50, on: true });
  });

  it('drinks MP and FP potions for its skills when it holds them', () => {
    const s = farmSettings(SPOT, 0, [], [], 2535, 2548);
    expect(s.pots.enabled).toBe(true);
    expect(s.pots.rows.mp).toEqual({ itemIndex: 2535, below: 30, on: true });
    expect(s.pots.rows.fp).toEqual({ itemIndex: 2548, below: 30, on: true });
    expect(farmSettings(SPOT, 7, [], []).pots.rows.mp.on).toBe(false);
  });
});

/** Ticks until the role says done, or `max` ticks. */
function run(role: { tick(): string }, max = 50): string {
  let status = role.tick();
  for (let i = 0; i < max && status === 'running'; i++) status = role.tick();
  return status;
}

describe('FarmRole', () => {
  it('walks out, then runs Auto Play with no looting, the spot\'s kinds and its potion', () => {
    const { farm, role, io } = farmRole();
    for (let i = 0; i < 6; i++) role.tick();
    // 2026-11-24 (owner: hunters stacked): from the centre to a point of its own in the field, 3-10 m away
    const off = Math.hypot(io.pos[0] - 100, io.pos[2] - 100);
    expect(off).toBeGreaterThanOrEqual(3);
    expect(off).toBeLessThanOrEqual(10);
    expect(farm.started).toHaveLength(1);
    const settings = farm.started[0] as AutoPlaySettings;
    expect(settings.farm.loot).toBe(false);
    expect(settings.farm.only).toEqual([20, 21]);
    // its own radius: the spot's times 0.9-1.3 (2026-12-02, was 0.8-1.2), 1.1 at this random
    expect(settings.farm.radius).toBe(17);
    expect(settings.farm.center).toBe('start');
    expect(settings.farm.avoidGiants).toBe(true);
    expect(settings.pots.enabled).toBe(true);
    expect(settings.pots.rows.hp.itemIndex).toBe(2000);
  });

  it('stops Auto Play when its time is up and walks the route back', () => {
    const { farm, role, io } = farmRole();
    for (let i = 0; i < 5; i++) role.tick();
    io.t = 41 * MIN;
    expect(run(role)).toBe('done');
    expect(farm.stops).toHaveLength(1);
    expect(io.pos).toEqual([10, 0, 10]);
  });

  it('dead bot revives and restarts in town', () => {
    const { role, io } = farmRole();
    for (let i = 0; i < 5; i++) role.tick();
    io.isDead = true;
    role.tick();
    expect(io.calls).toContain('revive');
    io.isDead = false;
    expect(run(role)).toBe('done');
  });

  it('leaves the spot to a real player who fights there for a minute', () => {
    const { role, io, farm } = farmRole();
    for (let i = 0; i < 5; i++) role.tick();
    io.playersNear = true;
    io.t = 30_000;
    role.tick();
    expect(farm.stops).toHaveLength(0);
    io.t = 91_000;
    expect(run(role)).toBe('done');
    expect(farm.stops).toHaveLength(1);
  });
});

describe('FarmRole: hunters that do not look alike (owner 2026-11-24)', () => {
  it('each starts Auto Play at a point of its own and with a radius of its own', () => {
    const at = (r: number) => {
      const io = fakeIo(() => r);
      const farm = fakeFarm();
      const role = new FarmRole(SPOT, ROUTE, { potions: [], readySkills: [], buffs: [] }, io, () => farm, () => 40 * MIN);
      for (let i = 0; i < 6; i++) role.tick();
      return { pos: io.pos, radius: (farm.started[0] as AutoPlaySettings).farm.radius };
    };
    const a = at(0.1), b = at(0.8);
    expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2])).toBeGreaterThan(3);
    expect(a.radius).not.toBe(b.radius);
    expect(a.radius).toBeGreaterThanOrEqual(12);
    expect(b.radius).toBeLessThanOrEqual(18);
  });

  it('a stuck walk to its own point starts Auto Play where it stands', () => {
    const { farm, role, io } = farmRole();
    for (let i = 0; i < 3; i++) role.tick(); // at the centre
    io.stuck = true;
    for (let t = 0; t <= 45_000; t += 1000) {
      io.t = t;
      role.tick();
    }
    expect(farm.started).toHaveLength(1);
  });

  it('jumps now and then while Auto Play looks for monsters, never while it fights', () => {
    const { farm, role, io } = farmRole();
    for (let i = 0; i < 6; i++) role.tick();
    expect(farm.started).toHaveLength(1);
    const jumps = () => io.calls.filter((c) => c === 'jump').length;
    for (let t = 0; t <= 60_000; t += 500) { io.t = t; role.tick(); }
    expect(jumps()).toBe(0);
    farm.isSeeking = true;
    for (let t = 60_000; t <= 120_000; t += 500) { io.t = t; role.tick(); }
    expect(jumps()).toBeGreaterThanOrEqual(3);
    expect(jumps()).toBeLessThanOrEqual(13);
  });
});

describe('FarmRole: a hunter that roams (2026-12-09, part 2: the Hunter)', () => {
  function roamer(random: () => number = () => 0.5) {
    const io = fakeIo(random);
    io.items.set(5, item(5, 2000, 50));
    const farm = fakeFarm();
    const role = new FarmRole(SPOT, ROUTE, { potions: [2000], readySkills: [], buffs: [] }, io, () => farm, () => 40 * MIN, { roams: true });
    return { io, farm, role };
  }

  it('never jumps while it looks for monsters', () => {
    const { farm, role, io } = roamer();
    for (let i = 0; i < 6; i++) role.tick();
    expect(farm.started).toHaveLength(1);
    farm.isSeeking = true;
    for (let t = 0; t <= 120_000; t += 500) { io.t = t; role.tick(); }
    expect(io.calls.filter((c) => c === 'jump')).toHaveLength(0);
  });

  it("spreads to 0.3-0.8 of the field's radius when it roams", () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const { farm, role, io } = roamer(() => r);
      for (let i = 0; i < 6; i++) role.tick();
      expect(farm.started).toHaveLength(1);
      const off = Math.hypot(io.pos[0] - 100, io.pos[2] - 100);
      expect(off).toBeGreaterThanOrEqual(0.3 * SPOT.radius - 1e-9);
      expect(off).toBeLessThanOrEqual(0.8 * SPOT.radius + 1e-9);
    }
  });
});

describe('FarmRole: how long it farmed (2026-11-24, for the recovery)', () => {
  it('counts the time Auto Play ran at the spot', () => {
    const { role, io } = farmRole();
    for (let i = 0; i < 5; i++) role.tick();
    io.t = 41 * MIN;
    expect(run(role)).toBe('done');
    expect(role.farmedMs()).toBe(41 * MIN);
  });

  it('none when Auto Play would not start there', () => {
    const { role, farm } = farmRole();
    farm.start = () => false;
    expect(run(role)).toBe('done');
    expect(role.farmedMs()).toBe(0);
  });

  it('none when the walk out failed', () => {
    const { role, io } = farmRole();
    io.stuck = true;
    for (let i = 0; i < 400 && role.tick() !== 'done'; i++) io.t += 1_000;
    expect(role.farmedMs()).toBe(0);
  });
});

describe('FarmRole: a party support (2026-11-24)', () => {
  const support = (inView: () => boolean) => ({
    settings: () => ({ partnerPlayerId: 1, partnerName: '', heals: [0], partnerBelow: 70, selfBelow: 50, buffs: [2], resurrect: true }),
    mateInView: inView,
  });
  const supportRole = (inView: () => boolean) => {
    const io = fakeIo();
    const farm = fakeFarm();
    const role = new FarmRole(SPOT, ROUTE, { potions: [], readySkills: [3], buffs: [], support: support(inView) }, io, () => farm, () => 40 * MIN);
    return { io, farm, role };
  };

  it('supports its party at the spot once a mate is in view: Support mode, its heals and partner buffs', () => {
    let seen = false;
    const { io, farm, role } = supportRole(() => seen);
    for (let i = 0; i < 5; i++) role.tick();
    expect(farm.started).toHaveLength(0);
    io.t = 20_000;
    seen = true;
    role.tick();
    expect(farm.started).toHaveLength(1);
    const s = farm.started[0] as AutoPlaySettings;
    expect(s.mode).toBe('support');
    expect(s.support.heals).toEqual([0]);
    expect(s.support.buffs).toEqual([2]);
    expect(s.support.partnerPlayerId).toBe(1);
  });

  it('hunting alone, it looks every 30 s and switches to Support mode once a mate is in view (2026-11-24 review)', () => {
    let seen = false;
    const { io, farm, role } = supportRole(() => seen);
    for (let i = 0; i < 5; i++) role.tick();
    io.t = 61_000;
    role.tick();
    expect((farm.started[0] as AutoPlaySettings).mode).toBe('farm');
    seen = true;
    io.t = 75_000;
    role.tick();
    expect(farm.started).toHaveLength(1);
    io.t = 92_000;
    role.tick();
    expect(farm.stops).toEqual(['its party is here']);
    expect(farm.started).toHaveLength(2);
    expect((farm.started[1] as AutoPlaySettings).mode).toBe('support');
  });

  it('with no mate in view for 30 s (2026-12-02, was a minute), it hunts on its own', () => {
    const { io, farm, role } = supportRole(() => false);
    for (let i = 0; i < 5; i++) role.tick();
    io.t = 29_999;
    role.tick();
    expect(farm.started).toHaveLength(0);
    expect(role.hunting()).toBe(false);
    io.t = 30_000;
    role.tick();
    expect(role.hunting()).toBe(true);
    expect(farm.started).toHaveLength(1);
    expect((farm.started[0] as AutoPlaySettings).mode).toBe('farm');
  });
});

describe('SpotBook', () => {
  it('gives a spot that fits the level, at most two bots each', () => {
    const book = new SpotBook([SPOT]);
    expect(book.take('a', 9)?.id).toBe('north');
    expect(book.take('b', 9)?.id).toBe('north');
    expect(book.take('c', 9)).toBeUndefined();
    book.release('a');
    expect(book.take('c', 9)?.id).toBe('north');
  });

  it('gives a veteran no spot', () => {
    expect(new SpotBook([SPOT]).take('v', 70)).toBeUndefined();
  });

  it("holds as many bots as a spot's max", () => {
    const book = new SpotBook([{ ...SPOT, max: 3 }]);
    expect(['a', 'b', 'c', 'd'].map((bot) => book.take(bot, 9)?.id)).toEqual(['north', 'north', 'north', undefined]);
  });

  it('a party takes room for all its members (2026-11-24)', () => {
    const book = new SpotBook([{ ...SPOT, max: 3 }]);
    expect(book.take('party:p', 9, undefined, 3)?.id).toBe('north');
    expect(book.take('a', 9)).toBeUndefined();
    book.release('party:p');
    expect(book.take('a', 9)?.id).toBe('north');
    expect(book.take('party:q', 9, undefined, 3)).toBeUndefined();
  });

  it('a party bigger than a spot takes the whole spot when it is free, and only then', () => {
    const book = new SpotBook([SPOT]);
    expect(book.take('party:p', 9, undefined, 3)?.id).toBe('north');
    expect(book.take('a', 9)).toBeUndefined();
    book.release('party:p');
    expect(book.take('a', 9)?.id).toBe('north');
    expect(book.take('party:p', 9, undefined, 3)).toBeUndefined();
  });

  it('gives a hunter only its own spots, by level when one fits, else any of them', () => {
    const SOUTH = { ...SPOT, id: 'south', minLevel: 20, maxLevel: 30 };
    const book = new SpotBook([SPOT, SOUTH], () => 0);
    expect(book.take('a', 9, ['south'])?.id).toBe('south');
    expect(book.take('b', 25, ['north', 'south'])?.id).toBe('south');
    expect(book.take('c', 9, ['nowhere'])).toBeUndefined();
  });
});
