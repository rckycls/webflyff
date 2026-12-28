// The VIP perks' numbers (2026-11-19, the owner's picks, docs/superpowers/specs/2026-11-19-vip-perks-design.md): the
// NPC shop discount and how much of the death EXP loss a VIP keeps; since 2026-12-08 also the Teleport window's price,
// Advance Assist's price a minute and the bag buttons' uses a day. The World server's `_Common/VipPerks.h` (outer repo
// patch 2026-11-19-vip-perks) does the same sums in the same integers; both are checked against the same table.

import { Authority } from './authority';

/** II_SYS_SYS_SCR_PERIN: bought for 100,000,000 penya and sold back for as much, so never discounted. */
export const PERIN_ITEM_ID = 26456;

/** Whole percent off an NPC shop's penya price, by VIP level (0 = not VIP). */
export const VIP_SHOP_PERCENT = Object.freeze([0, 5, 10, 15, 20] as const);

const VIP_LETTERS: readonly string[] = [Authority.VIP1, Authority.VIP2, Authority.VIP3, Authority.VIP4];

/** The VIP level of an authority letter (or its char code): A 1, B 2, C 3, E 4, anything else 0. Lower case is not VIP. */
export function vipLevelOf(authority: number | string): 0 | 1 | 2 | 3 | 4 {
  const letter = typeof authority === 'string' ? authority.charAt(0) : String.fromCharCode(authority);
  return (VIP_LETTERS.indexOf(letter) + 1) as 0 | 1 | 2 | 3 | 4;
}

/**
 * An NPC shop's penya price for one unit, as a VIP pays it: `cost - floor(cost * percent / 100)`. The full `cost` stays
 * for Perin, for an unknown level, and whenever the VIP price would be at or below `sellBack` (what an NPC pays for one
 * unit), so nobody makes penya by buying and selling back.
 */
export function vipShopPrice(cost: number, sellBack: number, itemId: number, vipLevel: number): number {
  const percent = VIP_SHOP_PERCENT[vipLevel as 0 | 1 | 2 | 3 | 4];
  if (percent === undefined || percent === 0 || itemId === PERIN_ITEM_ID) return cost;
  const price = cost - Math.floor((cost * percent) / 100);
  return price <= sellBack ? cost : price;
}

/** How much of the EXP lost on death a player loses: half for VIP1-2, none for VIP3-4; all for others and chaotic ones. */
export function vipDeathExpFactor(vipLevel: number, chaotic: boolean): number {
  if (chaotic) return 1;
  if (vipLevel === 1 || vipLevel === 2) return 0.5;
  if (vipLevel === 3 || vipLevel === 4) return 0;
  return 1;
}

// custom (owner 2026-12-08, "Make stat pets feeding easier for VIPs"): a stat pet's hunger and feeds, by VIP level. The World's
// `_Common/VipPerks.h` (VipPetHungerSlow, VipPetFreeFeedBag, VipPetFeedEnergy) holds the same and does the work.

/** How many times slower a stat pet gets hungry, by VIP level; 0: never (VIP4). */
export const VIP_PET_HUNGER_SLOW = Object.freeze([1, 2, 3, 5, 0] as const);

/** The pet HP one feed fills, by VIP level: 2 without VIP (V15's own). */
export const VIP_PET_FEED_ENERGY = Object.freeze([2, 4, 6, 8, 10] as const);

const vipIndex = (vipLevel: number): 0 | 1 | 2 | 3 | 4 =>
  (Number.isInteger(vipLevel) && vipLevel >= 0 && vipLevel <= 4 ? vipLevel : 0) as 0 | 1 | 2 | 3 | 4;

/** How many times slower the pet gets hungry: 1 without VIP, 2 VIP1, 3 VIP2, 5 VIP3; 0 (never) VIP4. */
export function vipPetHungerSlow(vipLevel: number): number {
  return VIP_PET_HUNGER_SLOW[vipIndex(vipLevel)];
}

/** Whether the pet eats feed from the bag by itself, as with the Feed Bag on, without the Feed Bag: VIP1-4. */
export function vipPetFreeFeedBag(vipLevel: number): boolean {
  return vipIndex(vipLevel) > 0;
}

/** The pet HP one feed fills: 2 without VIP, 4 VIP1, 6 VIP2, 8 VIP3, 10 VIP4. */
export function vipPetFeedEnergy(vipLevel: number): number {
  return VIP_PET_FEED_ENERGY[vipIndex(vipLevel)];
}

// custom (owner 2026-12-08, "Remove vip for teleporting. Make it 100k per teleport 80k for vip1 and 2 the. 50k for 3 and
// 4 / Always show sort and penya convert to non vip but add limits / Non vip 5 uses of each button per day / Vip 1 - 10 /
// Vip 2 - 20 / Vip 3 and 4 unlimited / Advance assist cost: Non vip 100k per minute / Vip 1 80k / Vip 2 60k / Vip 3 40k /
// Vip 4 free"): the three prices and limits by VIP level. The World's `_Common/VipPerks.h` holds the same tables, takes the penya
// and counts the uses; the client only shows them. An unknown level reads as level 0 (the full price, the fewest uses).

/** The Teleport window's penya per teleport, by VIP level: every place is open to everyone. */
export const VIP_TELEPORT_COST = Object.freeze([100_000, 80_000, 80_000, 50_000, 50_000] as const);

/** Advance Assist's penya a minute, by the main's VIP level (the main pays): free for VIP4. */
export const VIP_ASSIST_MINUTE_COST = Object.freeze([100_000, 80_000, 60_000, 40_000, 0] as const);

/** The bag's Sort and Penya -> Perin uses a day, each button on its own, per account, by VIP level; null: no limit. */
export const VIP_BAG_DAILY_USES = Object.freeze([5, 10, 20, null, null] as const);

/** The table's entry for a VIP level 0-4, level 0's for anything else (not `??`: a null entry is "no limit"). */
const byLevel = <T>(table: readonly T[], vipLevel: number): T =>
  table[Number.isInteger(vipLevel) && vipLevel >= 0 && vipLevel < table.length ? vipLevel : 0]!;

/** One teleport of the Teleport window: 100,000 penya; 80,000 for VIP1-2; 50,000 for VIP3-4. */
export function vipTeleportCost(vipLevel: number): number {
  return byLevel<number>(VIP_TELEPORT_COST, vipLevel);
}

/** One minute of Advance Assist: 100,000 penya; 80,000 for VIP1, 60,000 for VIP2, 40,000 for VIP3, 0 for VIP4. */
export function vipAssistMinuteCost(vipLevel: number): number {
  return byLevel<number>(VIP_ASSIST_MINUTE_COST, vipLevel);
}

/**
 * custom (owner 2026-12-08, 2026-12-15): the runs of Dark Ivillis a day and of each weekly dungeon (Frozen Kebaras, Saint
 * Morning Circus) a week, VIP 0 to 4 (Resource/RunDungeon.lua's SetVipClears).
 */
export const VIP_DAILY_DUNGEON_RUNS = Object.freeze([2, 3, 3, 4, 4] as const);
export const VIP_WEEKLY_DUNGEON_RUNS = Object.freeze([1, 2, 2, 2, 3] as const);
/** custom (owner 2026-12-28): the runs of Coral Isle, the second daily dungeon, a day, VIP 0 to 4 (its own SetVipClears). */
export const VIP_CORAL_ISLE_RUNS = Object.freeze([1, 1, 2, 2, 2] as const);

/** custom (owner 2026-12-16, chest peek): closed dungeon chests to look into before the pick (RunDungeon.lua's SetVipChestPeeks). */
export const VIP_CHEST_PEEKS = Object.freeze([0, 1, 1, 1, 2] as const);

/** custom (owner 2026-12-08): from this VIP level up, the other chests are shown after the pick (RunDungeon.lua's SetVipChestPeek). */
export const VIP_CHEST_SHOW_FROM = 3;

/** The uses a day of each bag button: 5; 10 for VIP1, 20 for VIP2; null (no limit) for VIP3-4. */
export function vipBagDailyUses(vipLevel: number): number | null {
  return byLevel<number | null>(VIP_BAG_DAILY_USES, vipLevel);
}
