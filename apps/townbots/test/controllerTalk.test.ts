// 2026-11-25 (final review M1): a vendor with its shop open takes part in its cluster's conversations (it only chats,
// and stays at its shop); dead or out of the game it is busy as before. Made-up points.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import type { Region } from '../src/settings';
import { controllerRig } from './fakeBody';

const SPOT: Vec3 = [300, 10, 300];
const region = {
  world: 1, roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0 },
  places: { town: [[320, 10, 300]], lodestar: [310, 10, 310], shopSpots: [SPOT], spots: [], routes: {} },
} as unknown as Region;
const GOODS = { objectId: 9, itemId: 500, count: 5 } as unknown as InventoryItem;

describe('BotController.talker: a vendor at its open shop', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('is free to chat while its shop is open', () => {
    const c = controllerRig({
      at: SPOT, worldId: 1, region, clear: () => true, bag: [GOODS], shop: [{ itemId: 500, price: 10 }],
      spec: { role: 'vendor', shopSpot: 0, title: 'cheap stuff', lang: 'en' },
    });
    c.run(5_000);
    expect(c.logs).toContain('Tester: shop');
    expect(c.controller.talker().busy).toBe(false);
  });
});
