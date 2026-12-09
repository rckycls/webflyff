// 2026-12-09 (bot service): what a bot's controller tells the manager (through its worker): a death, once a death, and
// a bot stuck (trapped with no walk out, or sent home after its walks did not work out); and whether it is mid-fight,
// so a logout waits for the fight to end. Made-up places; no straight walk longer than 3 m is clear.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import type { Region, Spot } from '../src/settings';
import { controllerRig } from './fakeBody';

const LODESTAR: Vec3 = [500, 20, 500];
const SPOT: Spot = { id: 'g1', center: [700, 20, 600], radius: 25, kinds: [900], minLevel: 1, maxLevel: 999, route: 'r1', max: 2 };
const TOWN: Vec3[] = [[510, 20, 500], [590, 20, 560], [440, 20, 430]];
const region = {
  world: 1, homeItem: 4806, roleTargets: { farming: 0, wandering: 1, upgrading: 0, shop: 0, afk: 0, giants: 0 },
  places: { town: TOWN, lodestar: LODESTAR, shopSpots: [], spots: [SPOT], routes: { r1: [LODESTAR, [600, 20, 550], [700, 20, 600]] } },
} as unknown as Region;
const WING = { objectId: 7, itemId: 4806, count: 3 } as unknown as InventoryItem;
const near = (a: Vec3, b: Vec3): boolean => Math.hypot(a[0] - b[0], a[2] - b[2]) <= 3;

describe('BotController: what it reports to the manager', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-09T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('reports a death once, with the bot\'s account', () => {
    const c = controllerRig({ at: TOWN[0]!, worldId: 1, region, clear: near, spec: { role: 'idle' } });
    c.run(5_000);
    c.self.hp = 0;
    c.run(40_000); // dead all along: revived (and logged) every 10 s
    expect(c.logs.filter((l) => l === 'Tester died: revived at the lodestar').length).toBeGreaterThan(1);
    expect(c.reports).toEqual(['tester died: revived at the lodestar']);
    c.self.hp = 100;
    c.run(5_000);
    c.self.hp = 0;
    c.run(10_000);
    expect(c.reports).toHaveLength(2);
  });

  it('reports a trap with no walk out as stuck', () => {
    const c = controllerRig({ at: TOWN[0]!, worldId: 1, region, clear: near, spec: { role: 'patrol' } });
    c.run(15 * 60_000, () => c.reports.length > 0);
    expect(c.reports).toHaveLength(1);
    expect(c.reports[0]).toMatch(/^tester stuck: trapped at \d+,\d+ \(no walk gets out\)/);
  });

  it('reports a hunter sent home after its walks out got stuck', () => {
    const c = controllerRig({ at: LODESTAR, worldId: 1, region, clear: near, spec: { role: 'giants', level: 129, job: 24, group: 'hero' }, bag: [WING] });
    c.run(5 * 60_000, () => c.used.length > 0);
    expect(c.reports).toEqual(['tester stuck: two walks out to giants got stuck: a Blinkwing home, then rests']);
  });

  it('is fighting only while its role is mid-fight', () => {
    const c = controllerRig({ at: TOWN[0]!, worldId: 1, region, clear: near, spec: { role: 'idle' } });
    expect(c.controller.fighting()).toBe(false);
    const role = c.controller as unknown as { runner: { role: string; tick(): string; busy(): boolean; stop(): void } | undefined };
    let busy = true;
    role.runner = { role: 'farming', tick: () => 'running', busy: () => busy, stop: () => {} };
    expect(c.controller.fighting()).toBe(true);
    expect(c.controller.role()).toBe('farming');
    busy = false;
    expect(c.controller.fighting()).toBe(false);
  });
});
