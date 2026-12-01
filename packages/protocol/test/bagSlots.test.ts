// 2026-11-24 (vip-bag-slots): the bag's 102 places and each letter's usable ones, the same table as the World server's
// _Common/VipBagSlots.h (outer repo patch 2026-11-24-vip-bag-slots). 2026-12-01 (owner: "102 for all"): every letter
// has the whole bag.
import { describe, expect, it } from 'vitest';
import {
  BAG_PLACES, BAG_SLOTS_PER_VIP, BAG_SLOTS_REGULAR, EQUIPMENT_PARTS, INVENTORY_SLOTS, bagSlotsOf, isLockedPlace, usableBagSlots,
} from '../src';

describe('bag slots (vip-bag-slots)', () => {
  it('the bag is 102 places and the parts follow them: 133 slots', () => {
    expect([BAG_PLACES, EQUIPMENT_PARTS, INVENTORY_SLOTS]).toEqual([102, 31, 133]);
    // the old table's numbers, kept documented: Regular 54 and 12 more a VIP level, VIP4 the whole bag
    expect(BAG_SLOTS_REGULAR + 4 * BAG_SLOTS_PER_VIP).toBe(BAG_PLACES);
  });

  it('2026-12-01 ("102 for all"): Regular, VIP1-VIP4 and staff all get the whole bag', () => {
    // Regular F, VIP1-VIP4 A B C E (until 2026-11-30: 54, 66, 78, 90, 102)
    for (const letter of ['F', 'A', 'B', 'C', 'E']) expect(bagSlotsOf(letter), letter).toBe(102);
    // the char codes the ADD_OBJ carries
    expect([0x46, 0x41, 0x42, 0x43, 0x45].map(bagSlotsOf)).toEqual([102, 102, 102, 102, 102]);
    // staff (GM and up, lower case too); D the town bots' letter, G H J the chat logger, journalist and helper, K and 1-3
    // removed custom letters (until 2026-11-30: 54)
    for (const letter of ['L', 'M', 'N', 'O', 'P', 'z', 'D', 'G', 'H', 'J', 'K', '1', '3']) expect(bagSlotsOf(letter), letter).toBe(102);
  });

  it("the server's number wins; a missing or impossible one falls back to the letter's (the whole bag)", () => {
    expect(usableBagSlots(78, 'F')).toBe(78); // a server that still sends a lower limit: its number counts
    expect(usableBagSlots(102, 'F')).toBe(102);
    expect(usableBagSlots(undefined, 'F')).toBe(102);
    expect(usableBagSlots(undefined, 'C')).toBe(102);
    for (const bad of [0, -1, 103, 54.5]) expect(usableBagSlots(bad, 'A'), String(bad)).toBe(102);
  });

  it('a place is locked from the limit to the end of the bag; the parts are not bag places', () => {
    expect(isLockedPlace(53, 54)).toBe(false);
    expect(isLockedPlace(54, 54)).toBe(true);
    expect(isLockedPlace(101, 54)).toBe(true);
    expect(isLockedPlace(101, 102)).toBe(false);
    expect(isLockedPlace(102, 54)).toBe(false);
  });
});
