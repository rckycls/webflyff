// 2026-11-25 (final review I2): a giant hunter whose walks out get stuck twice in a row ends its role, and the real
// controller sends it home with its town's Blinkwing and lets it rest (as a hunter after two hunts that did not work
// out), instead of walking the circuit's stuck walks for good. Made-up points; no straight walk longer than 3 m is clear.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import type { Region, Spot } from '../src/settings';
import { controllerRig } from './fakeBody';

const LODESTAR: Vec3 = [500, 20, 500];
const SPOT: Spot = { id: 'g1', center: [700, 20, 600], radius: 25, kinds: [900], minLevel: 1, maxLevel: 999, route: 'r1', max: 2 };
const region = {
  world: 1, homeItem: 4806, roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0 },
  places: { town: [[510, 20, 500], [490, 20, 510]], lodestar: LODESTAR, shopSpots: [], spots: [SPOT], routes: { r1: [LODESTAR, [600, 20, 550], [700, 20, 600]] } },
} as unknown as Region;
const WING = { objectId: 7, itemId: 4806, count: 3 } as unknown as InventoryItem;

describe('BotController: giant hunters stuck on their walks out', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('two walks out stuck in a row: its town Blinkwing home, then it rests', () => {
    const c = controllerRig({ at: LODESTAR, worldId: 1, region, clear: (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) <= 3, spec: { role: 'giants', level: 129, job: 24, group: 'hero' }, bag: [WING] });
    c.run(5 * 60_000, () => c.used.length > 0);
    expect(c.used).toEqual([7]);
    expect(c.logs).toContain('Tester: two walks out to giants got stuck: a Blinkwing home, then rests');
  });
});
