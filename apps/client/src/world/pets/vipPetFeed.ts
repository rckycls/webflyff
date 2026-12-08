// custom (owner 2026-12-08, "Make stat pets feeding easier for VIPs"): the pet feed tooltip's VIP line, for the player's own VIP level only
// (the owner: "Do not include the amounts or limits for other vips"). The World does the work (VipPerks.h).
import { vipPetFeedEnergy, vipPetFreeFeedBag, vipPetHungerSlow } from '@flyffweb/protocol';

/** The line for a VIP player (1-4), or null without VIP. */
export function vipPetFeedLine(vipLevel: number): string | null {
  if (!vipPetFreeFeedBag(vipLevel)) return null;
  const slow = vipPetHungerSlow(vipLevel);
  const hunger = slow === 0
    ? 'your stat pet never gets hungry'
    : `your stat pet gets hungry ${slow}x slower and eats feed from your bag by itself`;
  return `VIP ${vipLevel}: each feed fills ${vipPetFeedEnergy(vipLevel)} HP; ${hunger}.`;
}
