// The VIP perks' numbers (2026-11-19, docs/superpowers/specs/2026-11-19-vip-perks-design.md): the shop discount and the
// death EXP rule. The World server's _Common/VipPerks.h holds the same numbers and is checked against the same table.
import { describe, expect, it } from 'vitest';
import {
  PERIN_ITEM_ID, SETTABLE_AUTHORITIES, VIP_ASSIST_MINUTE_COST, VIP_BAG_DAILY_USES, VIP_SHOP_PERCENT, VIP_TELEPORT_COST, vipAssistMinuteCost,
  vipBagDailyUses, vipDeathExpFactor, vipLevelOf, vipShopPrice, vipTeleportCost,
} from '../src';

describe('vipLevelOf', () => {
  it('reads VIP1-VIP4 from A, B, C, E (letters or char codes), and 0 for anything else, lower case too', () => {
    expect([vipLevelOf('A'), vipLevelOf('B'), vipLevelOf('C'), vipLevelOf('E'), vipLevelOf('F'), vipLevelOf('P'), vipLevelOf(0x41), vipLevelOf('a')])
      .toEqual([1, 2, 3, 4, 0, 0, 1, 0]);
  });
});

describe('vipShopPrice', () => {
  it('takes 5, 10, 15 or 20 whole percent off, in integers', () => {
    expect(VIP_SHOP_PERCENT).toEqual([0, 5, 10, 15, 20]);
    expect([0, 1, 2, 3, 4].map((v) => vipShopPrice(1000, 250, 1, v))).toEqual([1000, 950, 900, 850, 800]);
    expect(vipShopPrice(999, 249, 1, 4)).toBe(800);
  });

  it('never discounts Perin', () => {
    expect(PERIN_ITEM_ID).toBe(26456);
    expect(vipShopPrice(100_000_000, 25_000_000, PERIN_ITEM_ID, 4)).toBe(100_000_000);
  });

  it('keeps the full price when the VIP price would be at or below what an NPC pays back', () => {
    expect(vipShopPrice(10, 9, 1, 4)).toBe(10);
    expect(vipShopPrice(10, 8, 1, 4)).toBe(10);
    expect(vipShopPrice(10, 7, 1, 4)).toBe(8);
    expect(vipShopPrice(1, 1, 1, 4)).toBe(1);
  });

  it('gives no discount for an unknown level', () => {
    expect(vipShopPrice(1000, 250, 1, 5)).toBe(1000);
    expect(vipShopPrice(1000, 250, 1, -1)).toBe(1000);
  });
});

describe('vipDeathExpFactor', () => {
  it('halves the loss for VIP1-2, takes none for VIP3-4, and leaves chaotic players and others as they are', () => {
    expect([vipDeathExpFactor(1, false), vipDeathExpFactor(2, false), vipDeathExpFactor(3, false), vipDeathExpFactor(4, false), vipDeathExpFactor(0, false), vipDeathExpFactor(4, true)])
      .toEqual([0.5, 0.5, 0, 0, 1, 1]);
  });
});

// custom (owner 2026-12-08): the Teleport window's price, Advance Assist's price a minute and the bag buttons' uses a day,
// by VIP level (the World's _Common/VipPerks.h holds the same tables)
describe('the 2026-12-08 prices and limits', () => {
  it('charges 100,000 a teleport, 80,000 for VIP1-2 and 50,000 for VIP3-4', () => {
    expect(VIP_TELEPORT_COST).toEqual([100_000, 80_000, 80_000, 50_000, 50_000]);
    expect([0, 1, 2, 3, 4].map(vipTeleportCost)).toEqual([100_000, 80_000, 80_000, 50_000, 50_000]);
  });

  it('charges the main 100,000 a minute of Advance Assist, 80,000 / 60,000 / 40,000 for VIP1-3, nothing for VIP4', () => {
    expect(VIP_ASSIST_MINUTE_COST).toEqual([100_000, 80_000, 60_000, 40_000, 0]);
    expect([0, 1, 2, 3, 4].map(vipAssistMinuteCost)).toEqual([100_000, 80_000, 60_000, 40_000, 0]);
  });

  it('gives each bag button 5 uses a day, 10 for VIP1, 20 for VIP2, no limit (null) for VIP3-4', () => {
    expect(VIP_BAG_DAILY_USES).toEqual([5, 10, 20, null, null]);
    expect([0, 1, 2, 3, 4].map(vipBagDailyUses)).toEqual([5, 10, 20, null, null]);
  });

  it('reads an unknown level as no VIP (the full price, the fewest uses), and a VIP letter through vipLevelOf', () => {
    for (const level of [5, -1, 1.5, Number.NaN]) {
      expect(vipTeleportCost(level), String(level)).toBe(100_000);
      expect(vipAssistMinuteCost(level), String(level)).toBe(100_000);
      expect(vipBagDailyUses(level), String(level)).toBe(5);
    }
    // a game master's letter is no VIP's
    expect(vipTeleportCost(vipLevelOf('P'))).toBe(100_000);
    expect(vipAssistMinuteCost(vipLevelOf('E'))).toBe(0);
    expect(vipBagDailyUses(vipLevelOf('C'))).toBeNull();
  });
});

it('no longer lets the panel set VIP letters by hand (they come from the VIP tab)', () => {
  for (const letter of ['A', 'B', 'C', 'E']) expect(SETTABLE_AUTHORITIES).not.toContain(letter);
});
