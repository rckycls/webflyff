// 2026-11-19 (VIP perks): what the VIP page says each tier gives, and where the latest gift box went
// (docs/superpowers/specs/2026-11-19-vip-perks-design.md §6). The shop discount and the death rule are the shared numbers
// (packages/protocol vipPerks.ts, the World server's VipPerks.h); the Auto Play hours come with the tiers from the site.

import {
  VIP_CHEST_PEEKS, VIP_CHEST_SHOW_FROM, VIP_CORAL_ISLE_RUNS, VIP_DAILY_DUNGEON_RUNS, VIP_SHOP_PERCENT, VIP_STALL_HOURS, VIP_STALL_SLOTS,
  VIP_WEEKLY_DUNGEON_RUNS,
  vipAssistMinuteCost, vipBagDailyUses, vipDeathExpFactor, vipPetFeedEnergy, vipPetFreeFeedBag, vipPetHungerSlow, vipTeleportCost,
} from '@flyffweb/protocol';

const STARS = ['Bronze', 'Silver', 'Gold', 'Purple'];

const penya = (amount: number): string => amount.toLocaleString('en-US');

/** The tier card's lines, in order. `autoPlayHours`: the weekly hours, null for no limit. */
export function tierPerks(level: number, autoPlayHours: number | null): string[] {
  const star = STARS[level - 1];
  const percent = VIP_SHOP_PERCENT[level as 0 | 1 | 2 | 3 | 4] ?? 0;
  const death = vipDeathExpFactor(level, false);
  const uses = vipBagDailyUses(level), assist = vipAssistMinuteCost(level);
  return [
    ...(star === undefined ? [] : [`${star} star by your name`]),
    autoPlayHours === null ? 'Auto Play with no weekly limit' : `Auto Play ${autoPlayHours} h a week`,
    'Gift box every month',
    ...(percent > 0 ? [`${percent}% off NPC shops`] : []),
    ...(death === 0 ? ['No EXP lost on death'] : death < 1 ? ['Half EXP lost on death'] : []),
    // custom (owner 2026-12-08, "Make stat pets feeding easier for VIPs")
    ...(vipPetFreeFeedBag(level) ? [petLine(level)] : []),
    // custom (owner 2026-12-08 ... 12-19): the dungeon runs, the chest peeks (chest-peek), the Vendor Stall (vendor-stall) and
    // the mounts' cast time (vip-mount-cast, the World's VipSkipsMountCast: every VIP level)
    ...(level >= 1 && level <= 4 ? extraLines(level as 1 | 2 | 3 | 4) : []),
    // custom (owner 2026-12-08, "Remove vip for teleporting. Make it 100k per teleport 80k for vip1 and 2 the. 50k for 3 and
    // 4 / Always show sort and penya convert to non vip but add limits / ... / Advance assist cost: Non vip 100k per minute /
    // Vip 1 80k / Vip 2 60k / Vip 3 40k / Vip 4 free"): the tier's own teleport price, bag button uses (the buttons are
    // everyone's now, 5 uses a day without VIP) and Advance Assist minute price; it said "Bag sort and Penya to Perin buttons"
    `Teleport for ${penya(vipTeleportCost(level))} penya`,
    uses === null ? 'Bag Sort and Penya to Perin with no daily limit' : `Bag Sort and Penya to Perin ${uses} uses a day each`,
    assist === 0 ? 'Advance Assist for free' : `Advance Assist for ${penya(assist)} penya a minute`,
  ];
}

function extraLines(level: 1 | 2 | 3 | 4): string[] {
  const peeks = VIP_CHEST_PEEKS[level], slots = VIP_STALL_SLOTS[level], hours = VIP_STALL_HOURS[level];
  return [
    `Dark Ivillis ${VIP_DAILY_DUNGEON_RUNS[level]} runs a day, Coral Isle ${VIP_CORAL_ISLE_RUNS[level]} a day, Frozen Kebaras and Saint Morning Circus ${VIP_WEEKLY_DUNGEON_RUNS[level]} runs a week each`,
    `Look into ${peeks} closed dungeon chest${peeks === 1 ? '' : 's'} before you pick${level >= VIP_CHEST_SHOW_FROM ? ', and see the other chests after' : ''}`,
    `Vendor Stall with ${slots} items, ${hours === 0 ? 'open until you close it' : `open ${hours} h a day`}`,
    'Mounts with no cast time',
  ];
}

/** custom (owner 2026-12-08): the tier's stat pet line (VipPerks.h's VipPetHungerSlow, VipPetFeedEnergy). */
function petLine(level: number): string {
  const slow = vipPetHungerSlow(level);
  return slow === 0
    ? 'Stat pets never get hungry'
    : `Stat pets get hungry ${slow}x slower, eat feed from the bag by themselves, ${vipPetFeedEnergy(level)} HP a feed`;
}

export interface GiftStatus { level: number; createdAt: string; sentAt: string | null; characterName: string | null; cancelled?: boolean }

/**
 * The "Your VIP" panel's gift line, or null without any box. The game deletes a mail 15 days after it was sent
 * (`post.cpp`), so a sent box says to collect it in time.
 */
export function giftLine(gift: GiftStatus | null | undefined): string | null {
  if (gift === null || gift === undefined) return null;
  if (gift.cancelled === true) return `Your VIP ${gift.level} gift box was cancelled.`;
  if (gift.sentAt === null) return `Your VIP ${gift.level} gift box is waiting: it goes by in-game mail to your character within 5 minutes once you have one.`;
  const when = new Date(gift.sentAt);
  const day = Number.isNaN(when.getTime()) ? gift.sentAt : when.toLocaleDateString();
  return `Your VIP ${gift.level} gift box was sent to ${gift.characterName ?? 'your character'} on ${day}: collect it from your in-game mail within 15 days.`;
}
