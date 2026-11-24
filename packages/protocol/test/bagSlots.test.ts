// 2026-11-24 (vip-bag-slots): the bag's 102 places and each letter's usable ones, the same table as the World server's
// _Common/VipBagSlots.h (outer repo patch 2026-11-24-vip-bag-slots).
import { describe, expect, it } from 'vitest';
import {
  BAG_PLACES, BAG_SLOTS_PER_VIP, BAG_SLOTS_REGULAR, EQUIPMENT_PARTS, INVENTORY_SLOTS, bagSlotsOf, isLockedPlace, usableBagSlots,
} from '../src';

describe('bag slots (vip-bag-slots)', () => {
  it('the bag is 102 places and the parts follow them: 133 slots', () => {
    expect([BAG_PLACES, EQUIPMENT_PARTS, INVENTORY_SLOTS]).toEqual([102, 31, 133]);
    expect(BAG_SLOTS_REGULAR + 4 * BAG_SLOTS_PER_VIP).toBe(BAG_PLACES);
  });

  it("the owner's numbers: Regular 54, VIP1 66, VIP2 78, VIP3 90, VIP4 102", () => {
    expect(bagSlotsOf('F')).toBe(54);
    expect(bagSlotsOf('A')).toBe(66);
    expect(bagSlotsOf('B')).toBe(78);
    expect(bagSlotsOf('C')).toBe(90);
    expect(bagSlotsOf('E')).toBe(102);
    // the char codes the ADD_OBJ carries
    expect([0x46, 0x41, 0x42, 0x43, 0x45].map(bagSlotsOf)).toEqual([54, 66, 78, 90, 102]);
  });

  it('staff (GM and up, lower case too) get the whole bag; the other letters are regular', () => {
    for (const letter of ['L', 'M', 'N', 'O', 'P', 'z']) expect(bagSlotsOf(letter), letter).toBe(102);
    // D the town bots' letter, G H J the chat logger, journalist and helper, K and 1-3 removed custom letters
    for (const letter of ['D', 'G', 'H', 'J', 'K', '1', '3']) expect(bagSlotsOf(letter), letter).toBe(54);
  });

  it("the server's number wins; a missing or impossible one falls back to the letter", () => {
    expect(usableBagSlots(78, 'F')).toBe(78);
    expect(usableBagSlots(undefined, 'C')).toBe(90);
    for (const bad of [0, -1, 103, 54.5]) expect(usableBagSlots(bad, 'A'), String(bad)).toBe(66);
  });

  it('a place is locked from the limit to the end of the bag; the parts are not bag places', () => {
    expect(isLockedPlace(53, 54)).toBe(false);
    expect(isLockedPlace(54, 54)).toBe(true);
    expect(isLockedPlace(101, 54)).toBe(true);
    expect(isLockedPlace(101, 102)).toBe(false);
    expect(isLockedPlace(102, 54)).toBe(false);
  });
});
