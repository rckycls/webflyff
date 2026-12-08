// custom (owner 2026-11-19, VIP perks): the bag's VIP buttons, for VIP1-VIP4 only (the World server checks the letter).
// custom (owner 2026-12-08, "Always show sort and penya convert to non vip but add limits"): for everyone now, so many
// uses a day per account by VIP level (vipPerks.ts `vipBagDailyUses`); the World counts them and refuses past the limit.
// Not in V15: the outer repo's patches/2026-11-19-vip-bag-buttons.patch adds them (`CDPSrvr::OnVipSortInventory`,
// `CDPSrvr::OnVipPerinConvert`, `CUser::AddVipInventorySort`). A World server without the patch ignores both packets.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

/**
 * VIP_SORT_INVENTORY: sort the main bag by item kind, part, job and item (the removed __BB_INVENTORY_SORT's order), empty
 * slots after them. Nothing more: the server answers with SNAPSHOTTYPE_VIP_INVENTORY_SORT.
 */
export function encodeVipSortInventory(): Uint8Array {
  return clientPacket(PacketType.VIP_SORT_INVENTORY).toBytes();
}

/**
 * VIP_PERIN_CONVERT: as many Perins as the penya buys at 100,000,000 each (as many as the bag takes), the rest kept.
 * Nothing more: the new Perins and penya come back as the usual CREATEITEM and gold messages.
 */
export function encodeVipPerinConvert(): Uint8Array {
  return clientPacket(PacketType.VIP_PERIN_CONVERT).toBytes();
}

/** The bag's new order after the VIP sort (`CUser::AddVipInventorySort`), and the buttons' uses left today. */
export type VipBagMessage = { type: 'vipInventorySort'; slots: number[] } | VipBagUsesMessage;

/** SNAPSHOTTYPE_VIP_INVENTORY_SORT 0x8870: a BYTE count, then each slot's object id (`m_apIndex`), NULL_ID for an empty one. */
export const VIP_INVENTORY_SORT = 0x8870;

export function readVipInventorySort(r: ArReader): VipBagMessage {
  const count = r.u8();
  return { type: 'vipInventorySort', slots: Array.from({ length: count }, () => r.u32()) };
}

/**
 * custom (owner 2026-12-09, "instead of saying "5 uses a day" just saying "Uses left: 5""): the bag's Sort and Penya -> Perin
 * uses left today for the account (`CUser::AddVipBagUses`, outer repo patches/2026-12-09-vote-redeem.patch), sent at the
 * join and after each press of either button. null: no limit (VIP3-4, game masters). resetSec: the seconds until the
 * World's next day, when both start again at the VIP level's uses a day. A World without the patch never sends it.
 */
export type VipBagUsesMessage = { type: 'vipBagUses'; sort: number | null; perin: number | null; resetSec: number };

/** SNAPSHOTTYPE_VIP_BAG_USES 0x9A13: int Sort left, int Penya -> Perin left (-1: no limit), DWORD seconds to the next day. */
export const VIP_BAG_USES = 0x9a13;

export function readVipBagUses(r: ArReader): VipBagUsesMessage {
  const sort = r.i32(), perin = r.i32();
  return { type: 'vipBagUses', sort: sort < 0 ? null : sort, perin: perin < 0 ? null : perin, resetSec: r.u32() };
}
