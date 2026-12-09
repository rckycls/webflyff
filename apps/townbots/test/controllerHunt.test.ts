// 2026-12-09 (bot service part 2): with the behaviour settings a hunter hunts with the Hunter (no Auto Play, no jumps
// while it looks: it walks to another part of its field); without them, or as its party's support, Auto Play as before.
// The real controller on a rig with a world of its own (the bot alone, no monster); made-up places, every walk clear.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { PartyBook } from '../src/party';
import type { BotSpec, Region, Spot } from '../src/settings';
import { behaviour } from './fakeBehaviour';
import { controllerRig } from './fakeBody';
import type { RigOptions } from './fakeBody';

const LODESTAR: Vec3 = [500, 20, 500];
const SPOT: Spot = { id: 'f1', center: [540, 20, 500], radius: 20, kinds: [], minLevel: 1, maxLevel: 999, route: 'r1', max: 4 };
const region = {
  world: 1, homeItem: 4806, roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0 },
  places: { town: [[510, 20, 500], [490, 20, 510]], lodestar: LODESTAR, shopSpots: [], spots: [SPOT], routes: { r1: [LODESTAR, [520, 20, 500]] } },
} as unknown as Region;

function hunter(o: Partial<RigOptions> = {}) {
  const c = controllerRig({ at: LODESTAR, worldId: 1, region, clear: () => true, world: true, spec: { role: 'hunter', level: 50, job: 1 }, ...o });
  // out to its field and hunting there
  c.run(60_000, () => c.controller.role() === 'farming' && Math.hypot(c.pos[0] - SPOT.center[0], c.pos[2] - SPOT.center[2]) <= SPOT.radius);
  c.run(5000);
  return c;
}

/** The region with a shop NPC: a town trip has a stop. */
const tripRegion = { ...region, places: { ...region.places, npcs: [{ pos: [505, 20, 520], kind: 'shop' }] } } as unknown as Region;

describe('BotController: town trips between hunts (behaviour)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-09T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });
  const trips = (logs: string[]): string[] => logs.filter((l) => /: (town trip|farming)/.test(l)).map((l) => (l.includes('town trip') ? 'trip' : 'farm'));

  it('the first role after entering is a trip', () => {
    const c = controllerRig({ at: LODESTAR, worldId: 1, region: tripRegion, clear: () => true, world: true, spec: { role: 'hunter', level: 50, job: 1 }, behaviour: behaviour() });
    c.run(1000);
    expect(trips(c.logs)).toEqual(['trip']);
    expect(c.controller.role()).toBe('wandering');
    // to the shop NPC, then out to its field
    c.run(120_000, () => c.controller.role() === 'farming');
    expect(c.controller.role()).toBe('farming');
    expect(c.walks.some((w) => { const [x, , z] = w.split(',').map(Number) as [number, number, number]; return Math.hypot(x - 505, z - 520) <= 3.5; })).toBe(true);
    // without behaviour: farming at once, as before
    const plain = controllerRig({ at: LODESTAR, worldId: 1, region: tripRegion, clear: () => true, world: true, spec: { role: 'hunter', level: 50, job: 1 } });
    plain.run(1000);
    expect(trips(plain.logs)).toEqual(['farm']);
  });

  it('a hunter goes trip, farm, trip', () => {
    const b = behaviour();
    b.hunt.runMin = [2, 2];
    const c = controllerRig({ at: LODESTAR, worldId: 1, region: tripRegion, clear: () => true, world: true, spec: { role: 'hunter', level: 50, job: 1 }, behaviour: b });
    c.run(10 * 60_000, () => trips(c.logs).length >= 4);
    expect(trips(c.logs).slice(0, 4)).toEqual(['trip', 'farm', 'trip', 'farm']);
  });
});

describe('BotController: hunting with the Hunter (behaviour)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-09T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('with behaviour a hunter hunts with the Hunter and never jumps', () => {
    const c = hunter({ behaviour: behaviour() });
    expect(c.controller.role()).toBe('farming');
    const walks = c.walks.length;
    c.run(60_000);
    expect(c.jumps()).toBe(0);
    // nothing near: it walks to other parts of its field
    expect(c.walks.length - walks).toBeGreaterThanOrEqual(3);
    for (const w of c.walks.slice(walks)) {
      const [x, , z] = w.split(',').map(Number) as [number, number, number];
      expect(Math.hypot(x - SPOT.center[0], z - SPOT.center[2])).toBeLessThanOrEqual(SPOT.radius);
    }
    expect(c.logs.join('\n')).not.toContain('would not start');
  });

  it("the Hunter's walks are sent to the World, as every bot walk (final review)", () => {
    const c = hunter({ behaviour: behaviour() });
    const walks = c.walks.length;
    c.run(60_000);
    expect(c.walks.length - walks).toBeGreaterThanOrEqual(3);
    expect(c.unsent).toEqual([]);
  });

  it('without behaviour it hunts with Auto Play and jumps while it looks, as before', () => {
    const c = hunter();
    expect(c.controller.role()).toBe('farming');
    c.run(60_000);
    expect(c.jumps()).toBeGreaterThanOrEqual(2);
  });

  it("a party's support keeps Auto Play", () => {
    const support = { account: 'tester', party: 'p1' }, mate = { account: 'mate', party: 'p1' };
    const spec: Partial<BotSpec> = { role: 'hunter', level: 50, job: 1, party: 'p1', support: true };
    const c = hunter({ behaviour: behaviour(), spec, parties: new PartyBook([mate, support]) });
    expect(c.controller.role()).toBe('farming');
    // it waits 30 s for a mate, then hunts on its own with Auto Play
    c.run(90_000);
    expect(c.jumps()).toBeGreaterThanOrEqual(2);
  });

  it('its party mate that is not the support hunts with the Hunter', () => {
    const spec: Partial<BotSpec> = { role: 'hunter', level: 50, job: 1, party: 'p1', support: false };
    const c = hunter({ behaviour: behaviour(), spec, parties: new PartyBook([{ account: 'tester', party: 'p1' }, { account: 'mate', party: 'p1' }]) });
    expect(c.controller.role()).toBe('farming');
    c.run(60_000);
    expect(c.jumps()).toBe(0);
  });

  it('its traits are made once, with a mood', () => {
    const c = controllerRig({ at: LODESTAR, worldId: 1, region, clear: () => true, behaviour: behaviour() });
    expect(c.controller.traits).toBeDefined();
    expect(c.controller.traits!.potionAt).toBeGreaterThanOrEqual(40);
    expect(c.controller.traits!.potionAt).toBeLessThanOrEqual(60);
    expect(controllerRig({ at: LODESTAR, worldId: 1, region, clear: () => true }).controller.traits).toBeUndefined();
  });
});
