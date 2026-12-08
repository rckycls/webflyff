// custom (owner 2026-12-08, "Make stat pets feeding easier for VIPs"): the pet feed's VIP line in the tooltip and on the
// VIP page. In the game, only the player's own level shows (the owner: "Do not include the amounts or limits for other vips").
import { describe, expect, it } from 'vitest';
import type { InventoryItem } from '@flyffweb/protocol';
import type { ClientText } from '../src/world/gameData';
import { itemTooltip } from '../src/world/items/itemTooltip';
import type { TooltipContext, TooltipLine } from '../src/world/items/itemTooltip';
import { vipPetFeedLine } from '../src/world/pets/vipPetFeed';
import { tierPerks } from '../src/site/vipPerks';
import { itemProp } from './helpers/ownState';

describe('vipPetFeedLine', () => {
  it("says only the player's own level: the feed's HP, the slower hunger and the bag feeding", () => {
    expect(vipPetFeedLine(0)).toBeNull();
    expect(vipPetFeedLine(1)).toBe('VIP 1: each feed fills 4 HP; your stat pet gets hungry 2x slower and eats feed from your bag by itself.');
    expect(vipPetFeedLine(2)).toBe('VIP 2: each feed fills 6 HP; your stat pet gets hungry 3x slower and eats feed from your bag by itself.');
    expect(vipPetFeedLine(3)).toBe('VIP 3: each feed fills 8 HP; your stat pet gets hungry 5x slower and eats feed from your bag by itself.');
    expect(vipPetFeedLine(4)).toBe('VIP 4: each feed fills 10 HP; your stat pet never gets hungry.');
    for (let level = 1; level <= 4; level++) {
      const line = vipPetFeedLine(level)!;
      for (const other of [1, 2, 3, 4].filter((each) => each !== level)) expect(line).not.toContain(`VIP ${other}`);
    }
  });
});

describe('the pet feed tooltip', () => {
  const FEED = itemProp({ id: 21037, name: 'Pet Feed', kind3: 0 });
  const texts = new Map<string, ClientText>();
  const DATA = { texts, itemProps: new Map([[21037, FEED]]) };
  const feed: InventoryItem = { objectId: 1, itemId: 21037, count: 50 };
  const textOf = (lines: TooltipLine[]): string => lines.map((line) => line.map((run) => run.text).join('')).join('\n');
  const ctx = (vipLevel?: number): TooltipContext => ({ flag: 'inventory', viewer: null, ...(vipLevel === undefined ? {} : { vipLevel }) });

  it("ends with the VIP line for a VIP player, and has none without VIP", () => {
    expect(textOf(itemTooltip(feed, FEED, DATA, ctx(2)))).toContain(vipPetFeedLine(2)!);
    expect(textOf(itemTooltip(feed, FEED, DATA, ctx(0)))).not.toContain('VIP');
    expect(textOf(itemTooltip(feed, FEED, DATA, ctx()))).not.toContain('VIP');
  });

  it('shows no VIP line on other items', () => {
    const other = itemProp({ id: 21035, name: 'Feed Bag' });
    expect(textOf(itemTooltip({ objectId: 2, itemId: 21035, count: 1 }, other, DATA, ctx(3)))).not.toContain('stat pet');
  });
});

describe("the VIP page's stat pet line", () => {
  it("gives each tier card its own pet line", () => {
    expect(tierPerks(1, 24)).toContain('Stat pets get hungry 2x slower, eat feed from the bag by themselves, 4 HP a feed');
    expect(tierPerks(2, 24)).toContain('Stat pets get hungry 3x slower, eat feed from the bag by themselves, 6 HP a feed');
    expect(tierPerks(3, 48)).toContain('Stat pets get hungry 5x slower, eat feed from the bag by themselves, 8 HP a feed');
    expect(tierPerks(4, null)).toContain('Stat pets never get hungry');
  });
});
