// custom (owner 2026-12-15, guild-buffs): the guild tiers, a solid guild name colour every 10 guild levels
// (docs/superpowers/specs/2026-12-15-guild-buffs-design.md, outer repo). A look only, no power.

export interface GuildTier {
  name: string;
  /** The first guild level of the tier. */
  from: number;
  /** The guild line's colour over the players' heads (ARGB). */
  color: number;
  /** A white outline round the line, as the dark colours need; Royal Gold keeps the usual dark one. */
  whiteOutline: boolean;
}

/** The highest first. */
const TIERS: readonly GuildTier[] = [
  { name: 'Royal Gold', from: 50, color: 0xffd69a00, whiteOutline: false },
  { name: 'Ruby', from: 40, color: 0xffc81d2b, whiteOutline: true },
  { name: 'Amethyst', from: 30, color: 0xff7d2cc9, whiteOutline: true },
  { name: 'Sapphire', from: 20, color: 0xff1f55d8, whiteOutline: true },
  { name: 'Emerald', from: 10, color: 0xff1e8c3a, whiteOutline: true },
];

/** The tier of a guild level, or null below 10. */
export const guildTier = (level: number): GuildTier | null => TIERS.find((tier) => level >= tier.from) ?? null;

/** The level as the guild window reads it: `20 Sapphire`, or `9` without a tier. */
export function guildLevelText(level: number): string {
  const tier = guildTier(level);
  return tier === null ? String(level) : `${level} ${tier.name}`;
}
