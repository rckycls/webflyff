import { describe, expect, it } from 'vitest';
import type { AutoPlaySettings } from '@flyffweb/client/src/world/autoplay/settings';
import { FarmRole, SpotBook, farmSettings, favouriteSpot } from '../src/roles/farm';
import { pickRoute } from '../src/roles/route';
import type { Places, Spot } from '../src/settings';
import { fakeFarm, fakeIo, item } from './fakeIo';
import { traitsOf } from '../src/traits';
import type { Traits } from '../src/traits';
import { BEHAVIOUR } from './fakeBehaviour';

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

describe('FarmRole: field habits (2026-12-09, part 2: breaks, sitting, emotes, one bot per habit in an area)', () => {
  /** A hunter at its field with the Hunter (a fake: its pauses and level-ups), its habits and `over` traits. */
  function habitual(over: Partial<Traits> = {}, potion = true) {
    const io = fakeIo(() => 0.5);
    if (potion) io.items.set(5, item(5, 2000, 50));
    const farm = fakeFarm();
    const hunter = {
      paused: [] as boolean[], levelUps: 0,
      pause(on: boolean): void { hunter.paused.push(on); },
      takeLevelUps(): number { const n = hunter.levelUps; hunter.levelUps = 0; return n; },
    };
    const traits = { ...traitsOf('acc', BEHAVIOUR), breaksPerHour: 0, social: 0, ...over };
    const role = new FarmRole(SPOT, ROUTE, { potions: [2000], readySkills: [], buffs: [] }, io, () => farm, () => 600 * MIN,
      { roams: true, habits: { traits, b: BEHAVIOUR.habits, hunter: () => hunter } });
    for (let i = 0; i < 6; i++) role.tick();
    expect(farm.started).toHaveLength(1);
    let t = 0;
    /** Ticks a second apart until `until` (or until `stop` says so). */
    const runTo = (until: number, stop: () => boolean = () => false): void => {
      for (; t <= until && !stop(); t += 1000) { io.t = t; role.tick(); }
    };
    return { io, farm, hunter, role, runTo, now: () => t };
  }

  it('takes a break in the field when due and allowed, fighting back if hit', () => {
    const { io, farm, hunter, runTo } = habitual({ breaksPerHour: 6 });
    // due at about 6.9 minutes (0.5 here), but it is fighting then: no break until the fight is over
    farm.isFighting = true;
    runTo(10 * MIN);
    expect(io.asks).toEqual([]);
    farm.isFighting = false;
    runTo(11 * MIN, () => io.asks.length > 0);
    // a stand break 2 times in 3 (1-4 minutes here: the middle at 0.5)
    expect(io.asks[0]).toMatchObject({ habit: 'stand', holdMs: 2.5 * MIN });
    expect(hunter.paused).toEqual([true]);
    const at = io.asks[0]!.t;
    // hit during it: the Hunter still steps (paused, it fights what hits it)
    farm.isFighting = true;
    const steps = farm.steps;
    runTo(at + MIN);
    expect(farm.steps).toBeGreaterThan(steps);
    expect(hunter.paused).toEqual([true]);
    farm.isFighting = false;
    runTo(at + 2.5 * MIN + 1000);
    expect(hunter.paused).toEqual([true, false]);
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
  });

  it('skips the break when the book says no', () => {
    const { io, hunter, runTo } = habitual({ breaksPerHour: 6 });
    io.habitOk = () => false;
    runTo(40 * MIN);
    expect(io.asks.length).toBeGreaterThanOrEqual(2);
    expect(hunter.paused).toEqual([]);
    expect(io.calls).not.toContain('habitDone');
    // skipped, not asked again at once: the next one from its clock
    expect(io.asks[1]!.t - io.asks[0]!.t).toBeGreaterThanOrEqual(3 * MIN);
  });

  it('sits to heal when low with no potion and stands up when hit', () => {
    const count = (call: string): number => io.calls.filter((c) => c === call).length;
    // with a potion it never sits
    const potioned = habitual();
    potioned.io.hp = 0.3;
    potioned.runTo(MIN);
    expect(potioned.io.asks).toEqual([]);

    const { io, farm, hunter, runTo, now } = habitual({}, false);
    io.hp = 0.4;
    runTo(5000);
    expect(io.asks).toHaveLength(1);
    expect(io.asks[0]).toMatchObject({ habit: 'sit', holdMs: 3 * MIN });
    expect([count('sit'), count('stand'), io.isSitting]).toEqual([1, 0, true]);
    expect(hunter.paused).toEqual([true]);
    io.hp = 0.7;
    runTo(now() + 20_000);
    expect([count('sit'), count('stand')]).toEqual([1, 0]);
    // hit: it stands up and fights
    farm.isFighting = true;
    runTo(now());
    expect([count('sit'), count('stand'), io.isSitting]).toEqual([1, 1, false]);
    expect(hunter.paused).toEqual([true, false]);
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
    // low again after the fight: it sits, and stands up at 95 % HP
    farm.isFighting = false;
    io.hp = 0.4;
    runTo(now() + 2000);
    expect([count('sit'), count('stand'), io.isSitting]).toEqual([2, 1, true]);
    io.hp = 0.95;
    runTo(now() + 2000);
    expect([count('sit'), count('stand'), io.isSitting]).toEqual([2, 2, false]);
  });

  it('hit while hurt, it stands up as soon as it may (final review)', () => {
    const { io, farm, hunter, runTo, now } = habitual({}, false);
    io.hp = 0.4;
    runTo(5000);
    expect(io.isSitting).toBe(true);
    // hurt: the stand-up is refused at first
    io.sitRefused = true;
    farm.isFighting = true;
    runTo(now() + 2000);
    expect(io.isSitting).toBe(true);
    expect(hunter.paused).toEqual([true, false]);
    io.sitRefused = false;
    runTo(now() + 1000);
    expect(io.isSitting).toBe(false);
    expect(io.calls.filter((c) => c === 'stand')).toHaveLength(1);
  });

  it('a refused sit is tried again, and the rest ends standing (final review)', () => {
    const { io, runTo, now } = habitual({}, false);
    io.sitRefused = true;
    io.hp = 0.4;
    runTo(5000);
    expect(io.asks.map((a) => a.habit)).toEqual(['sit']);
    expect(io.isSitting).toBe(false);
    io.sitRefused = false;
    runTo(now() + 3000);
    expect(io.isSitting).toBe(true);
    io.hp = 0.95;
    runTo(now() + 5000);
    expect(io.isSitting).toBe(false);
    expect(io.calls.filter((c) => c === 'sit')).toHaveLength(1);
  });

  it('cheers after a level-up only when the book allows', () => {
    // never, with no social odds
    const shy = habitual({ social: 0 });
    shy.hunter.levelUps = 1;
    shy.runTo(5000);
    expect(shy.io.asks).toEqual([]);

    const { io, hunter, runTo, now } = habitual({ social: 1 });
    io.habitOk = () => false;
    hunter.levelUps = 1;
    runTo(5000);
    expect(io.asks.map((a) => a.habit)).toEqual(['emote']);
    expect(io.calls.some((c) => c.startsWith('motion'))).toBe(false);
    io.habitOk = () => true;
    hunter.levelUps = 1;
    runTo(now() + 2000);
    expect(io.asks[1]).toMatchObject({ habit: 'emote', holdMs: 10_000 });
    // one of the behaviour's emotes (20 or 10: the second at 0.5)
    expect(io.calls).toContain('motion 10');
    expect(hunter.paused).toEqual([true]);
    runTo(io.asks[1]!.t + 11_000);
    expect(hunter.paused).toEqual([true, false]);
    expect(io.calls.filter((c) => c === 'habitDone')).toHaveLength(1);
  });

  it('a death during a break lets the habit go', () => {
    const { io, hunter, runTo } = habitual({ breaksPerHour: 6 });
    runTo(11 * MIN, () => io.asks.length > 0);
    expect(hunter.paused).toEqual([true]);
    io.isDead = true;
    runTo(io.t + 2000);
    expect(io.calls).toContain('revive');
    expect(io.calls).toContain('habitDone');
    expect(hunter.paused).toEqual([true, false]);
  });
});

describe('FarmRole: route variants (2026-12-09, part 2)', () => {
  it('takes a route variant and walks the same one home', () => {
    const variant: [number, number, number][] = [[10, 0, 10], [60, 0, 40], [100, 0, 100]];
    const places = { town: [], lodestar: [0, 0, 0], shopSpots: [], spots: [SPOT], routes: { north: ROUTE }, routeVariants: { north: [variant] } } as unknown as Places;
    // the route or one of its variants, each now and then
    expect(pickRoute(places, 'north', () => 0)).toEqual(ROUTE);
    expect(pickRoute(places, 'north', () => 0.99)).toEqual(variant);
    expect(pickRoute({ ...places, routeVariants: undefined }, 'north', () => 0.99)).toEqual(ROUTE);
    const io = fakeIo();
    io.items.set(5, item(5, 2000, 50));
    const farm = fakeFarm();
    const role = new FarmRole(SPOT, pickRoute(places, 'north', () => 0.99), { potions: [2000], readySkills: [], buffs: [] }, io, () => farm, () => 40 * MIN);
    for (let i = 0; i < 6; i++) role.tick();
    expect(farm.started).toHaveLength(1);
    io.t = 41 * MIN;
    expect(run(role)).toBe('done');
    // out along the variant, home along it backwards
    const walks = io.calls.filter((c) => c.startsWith('walk '));
    const mid = walks.map((w, i) => (w === 'walk 60,0,40' ? i : -1)).filter((i) => i >= 0);
    expect(mid).toHaveLength(2);
    expect(walks.slice(mid[1]!)).toContain('walk 10,0,10');
    expect(walks.indexOf('walk 100,0,100', mid[1]!)).toBe(-1);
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
  it('prefers its favourite spot when it has room (2026-12-09, part 2)', () => {
    const a: Spot = { ...SPOT, id: 'a', max: 1 }, b: Spot = { ...SPOT, id: 'b', max: 1 }, c: Spot = { ...SPOT, id: 'c', max: 1 };
    const high: Spot = { ...SPOT, id: 'h', minLevel: 50, maxLevel: 60 };
    const book = new SpotBook([a, b, c, high], () => 0);
    expect(book.take('x', 5, undefined, 1, 'c')?.id).toBe('c');
    // full: as before (the least held, then by random)
    expect(book.take('y', 5, undefined, 1, 'c')?.id).toBe('a');
    // a favourite that does not fit its level is not given
    expect(book.take('z', 5, undefined, 1, 'h')?.id).toBe('b');
    // the favourite: a fixed pick by the key among the spots that fit its level (and its own spots, as a hunter)
    const all = [a, b, c, high];
    expect(favouriteSpot(all, 'acc1', 5)).toBe(favouriteSpot(all, 'acc1', 5));
    const picks = new Set(Array.from({ length: 20 }, (_, i) => favouriteSpot(all, `acc${i}`, 5)));
    expect([...picks].every((id) => id === 'a' || id === 'b' || id === 'c')).toBe(true);
    expect(picks.size).toBeGreaterThan(1);
    expect(favouriteSpot(all, 'acc1', 5, ['b'])).toBe('b');
    expect(favouriteSpot([high], 'acc1', 5)).toBeUndefined();
    // a hunter whose own spots do not fit its level: any of them
    expect(favouriteSpot(all, 'acc1', 5, ['h'])).toBe('h');
  });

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
