// custom (owner 2026-12-08, "Make stat pets feeding easier for VIPs"): a stat pet's hunger and feeds by VIP level. The
// World server's _Common/VipPerks.h (VipPetHungerSlow, VipPetFreeFeedBag, VipPetFeedEnergy) holds the same numbers.
import { describe, expect, it } from 'vitest';
import { vipPetFeedEnergy, vipPetFreeFeedBag, vipPetHungerSlow } from '../src';

describe('the VIP stat pet numbers', () => {
  it('slows the hunger 2x, 3x, 5x for VIP1-3 and stops it for VIP4', () => {
    expect([0, 1, 2, 3, 4].map(vipPetHungerSlow)).toEqual([1, 2, 3, 5, 0]);
  });

  it('feeds from the bag by itself for every VIP level only', () => {
    expect([0, 1, 2, 3, 4].map(vipPetFreeFeedBag)).toEqual([false, true, true, true, true]);
  });

  it('fills 2 HP a feed without VIP (V15) and 4, 6, 8, 10 for VIP1-4', () => {
    expect([0, 1, 2, 3, 4].map(vipPetFeedEnergy)).toEqual([2, 4, 6, 8, 10]);
  });

  it('reads an unknown level as no VIP', () => {
    expect([vipPetHungerSlow(5), vipPetFeedEnergy(-1), vipPetFreeFeedBag(1.5), vipPetFeedEnergy(Number.NaN)]).toEqual([1, 2, false, 2]);
  });
});
