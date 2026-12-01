// 2026-11-24 (vip-bag-slots, the owner's numbers; see 2026-12-01 below): the bag holds `MAX_INVENTORY` 102 places, and how many of them a
// character may fill depends on its account's letter: Regular 54, VIP1 66, VIP2 78, VIP3 90, VIP4 102; staff (GM and
// up) all 102. The places at and above that limit are locked: what is in them stays and can be taken out, used, sold,
// traded or dropped, but nothing goes into them (the server's `CItemContainer::Add`, `IsFull`, `GetEmptyCount` and
// `UnEquip` look only below the limit, and it refuses a move into one). The World server's `_Common/VipBagSlots.h`
// (outer repo patch 2026-11-24-vip-bag-slots) has the same table; the server is the authority and sends its number in
// the own ADD_OBJ (the short after `m_nRemainGP`, which was always 0 before).
//
// 2026-12-01 (owner: "102 for all"): every character gets the whole bag, VIP or not: `bagSlotsOf` is `BAG_PLACES` for
// every letter. The old table (Regular 54, VIP1 66, VIP2 78, VIP3 90, VIP4 102, staff 102) is kept below as
// `BAG_SLOTS_REGULAR` and `BAG_SLOTS_PER_VIP`, which nothing counts with any more. The World and Database servers send
// 102 in the own ADD_OBJ too; the lock (`isLockedPlace`) stays for a server that still sends a lower number.

/** `MAX_INVENTORY` (`_Common/ProjectCmn.h`): the bag's places, `m_dwIndexNum` of the inventory (42 before 2026-11-24). */
export const BAG_PLACES = 102;
/** `MAX_HUMAN_PARTS`: the equipment's parts, the places after the bag's (part p is at `BAG_PLACES + p`). */
export const EQUIPMENT_PARTS = 31;
/** `m_Inventory`'s `m_dwItemMax`: its slots, the bag's places plus one per part. */
export const INVENTORY_SLOTS = BAG_PLACES + EQUIPMENT_PARTS;
/** 2026-11-24 to 2026-11-30: a regular character's usable places (since 2026-12-01 every character has `BAG_PLACES`). */
export const BAG_SLOTS_REGULAR = 54;
/** 2026-11-24 to 2026-11-30: the places each VIP level added (since 2026-12-01 every character has `BAG_PLACES`). */
export const BAG_SLOTS_PER_VIP = 12;

/**
 * The usable places of a character with this authority letter (or its char code), as the server counts them: since
 * 2026-12-01 (owner: "102 for all") the whole bag for every letter, regular, VIP and staff alike.
 */
export function bagSlotsOf(_authority: number | string): number {
  return BAG_PLACES;
}

/**
 * The usable places to draw and to count with: the number the server sent when it is one (1 to `BAG_PLACES`), else what
 * the letter gives (a server that sent none).
 */
export function usableBagSlots(sent: number | undefined, authority: number | string): number {
  if (sent !== undefined && Number.isInteger(sent) && sent >= 1 && sent <= BAG_PLACES) return sent;
  return bagSlotsOf(authority);
}

/** True when bag place `place` is locked for a character with `limit` usable places. */
export function isLockedPlace(place: number, limit: number): boolean {
  return place >= limit && place < BAG_PLACES;
}
