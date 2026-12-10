// 2026-12-09 (owner: "vendors vend expensive and change their position sometimes", their titles too): a vendor's
// controller with the vendor play settings prices its list up, opens with its own title first, moves to another free
// shop spot now and then, and holds its spot through its break; without them it does as before. Made-up places,
// items, titles and prices; every walk is clear.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { encodePVendorOpen, encodeRegisterPVendorItem } from '@flyffweb/protocol';
import type { ItemPlan, Region } from '../src/settings';
import { playerPrice, pricesInNines } from '../src/roles/vendorPlay';
import { controllerRig } from './fakeBody';

const MIN = 60_000;
const SHOP_SPOTS: Vec3[] = [[100, 20, 100], [130, 20, 100], [160, 20, 100]];
const TOWN: Vec3[] = [[100, 20, 140]];
const region = {
  world: 1, roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0, giants: 0 },
  places: { town: TOWN, lodestar: [100, 20, 150], shopSpots: SHOP_SPOTS, spots: [], routes: {} },
} as unknown as Region;
const GOODS = { objectId: 5, itemId: 9001, count: 7 } as unknown as InventoryItem;
const STOCK = { mats: [{ itemId: 9001, count: 50, price: 10_000 }] };
const vendor = { role: 'vendor' as const, shopSpot: 0, title: 'my own title', stock: 'mats', rename: false };
const rig = (items: Partial<ItemPlan>) => controllerRig({ at: SHOP_SPOTS[0]!, worldId: 1, region, clear: () => true, spec: vendor, bag: [GOODS], items: { vendorStock: STOCK, ...items } });
const bytes = (b: Uint8Array): string => Array.from(b).join(',');

describe('BotController: a vendor playing its shop', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-09T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('prices its list at its markup and opens with its own title first', () => {
    const c = rig({ vendorPlay: { markup: [2, 2], retitle: 1, move: 0 }, vendorTitles: { mats: ['another title'] } });
    c.run(10_000);
    // the rig's random is 0.5: the run's factor is the markup itself
    const price = playerPrice(20_000, pricesInNines('tester'));
    expect(c.vendor.map(bytes)).toContain(bytes(encodeRegisterPVendorItem(0, 5, 7, price)));
    expect(c.vendor.map(bytes)).toContain(bytes(encodePVendorOpen('my own title')));
  });

  it('a later run changes its title when the odds say so', () => {
    const c = rig({ vendorPlay: { markup: [2, 2], retitle: 1, move: 0 }, vendorTitles: { mats: ['another title'] } });
    c.run(10_000);
    c.run(35 * MIN);
    expect(c.vendor.map(bytes)).toContain(bytes(encodePVendorOpen('another title')));
  });

  it('a later run moves its shop to another free spot, and says so', () => {
    const c = rig({ vendorPlay: { markup: [1, 1], retitle: 0, move: 1 } });
    c.run(10_000);
    expect(c.walks).not.toContain(SHOP_SPOTS[1]!.join(','));
    c.run(35 * MIN);
    expect(c.logs.some((l) => /^Tester: moves its shop to 1\d0,100$/.test(l))).toBe(true);
    expect(c.pos[0]).not.toBe(100);
  });

  it('holds its spot through its break: nobody else takes it meanwhile', () => {
    const c = rig({ vendorPlay: { markup: [1, 1], retitle: 0, move: 0 } });
    c.run(10_000);
    // its run is 30 minutes (random 0.5), then a 60 s break
    c.run(30 * MIN + 20_000);
    expect(c.controller.role()).not.toBe('shop');
    expect(c.places.take('someone', [SHOP_SPOTS[0]!], () => 0)).toBeUndefined();
  });

  it('without the vendor play settings: its list price, its own title, its own spot every run (as before)', () => {
    const c = rig({});
    c.run(10_000);
    c.run(35 * MIN);
    const opens = c.vendor.map(bytes).filter((b) => b === bytes(encodePVendorOpen('my own title')));
    expect(opens.length).toBe(2);
    expect(c.vendor.map(bytes)).toContain(bytes(encodeRegisterPVendorItem(0, 5, 7, 10_000)));
    expect(c.pos).toEqual(SHOP_SPOTS[0]);
  });
});
