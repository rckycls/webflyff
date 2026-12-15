// custom (owner 2026-12-15, guild-buffs): the guild tiers, a guild name colour every 10 levels.
import { describe, expect, it } from 'vitest';
import { guildLevelText, guildTier } from '../src/world/guild/guildTier';

describe('guildTier', () => {
  it('a tier every 10 levels from 10, Royal Gold from 50 on', () => {
    const names = [0, 1, 9, 10, 19, 20, 30, 40, 49, 50, 60].map((level) => guildTier(level)?.name ?? null);
    expect(names).toEqual([null, null, null, 'Emerald', 'Emerald', 'Sapphire', 'Amethyst', 'Ruby', 'Ruby', 'Royal Gold', 'Royal Gold']);
  });
  it('the owner\'s colours, and a white outline for all but Royal Gold', () => {
    const tiers = [10, 20, 30, 40, 50].map((level) => guildTier(level)!);
    expect(tiers.map((tier) => tier.color)).toEqual([0xff1e8c3a, 0xff1f55d8, 0xff7d2cc9, 0xffc81d2b, 0xffd69a00]);
    expect(tiers.map((tier) => tier.whiteOutline)).toEqual([true, true, true, true, false]);
    expect(tiers.map((tier) => tier.from)).toEqual([10, 20, 30, 40, 50]);
  });
  it('the level as the guild window reads it', () => {
    expect([guildLevelText(9), guildLevelText(20), guildLevelText(50)]).toEqual(['9', '20 Sapphire', '50 Royal Gold']);
  });
});
