// custom (owner 2026-12-15, guild-buffs): the three banners of the guild buffs (hud/guild/guildBuffPage.ts), a feature of
// this server with no Neuz rule. Each is the buff a whole guild wears for an hour: a copy of one of the Lord's three
// (20019-20021) under its own id, name and icon, so a Lord's blessing and a guild's run side by side. The rows live only in
// the server's Resource (propItem.txt 20590-20592), so the game data adds them here when the converted catalog lacks
// them, as the wing cards (wingCards.ts): no convert is needed.

import type { WebItemProp } from '@flyffweb/formats';

export interface GuildBanner {
  item: number;
  /** The Lord's item it copies. */
  original: number;
  name: string;
  description: string;
  /** What the Buffs tab says of it, two lines. */
  effect: readonly [string, string];
  /** FlyffWeb's own icon (src/icons/items/, hud/ownIcons.ts); only the key, since this module runs in Node too. */
  icon: string;
}

/** In the order of the buffs on the wire (0 Harvest, 1 Battle, 2 Kinship). */
export const GUILD_BANNERS: readonly GuildBanner[] = [
  {
    item: 20590, original: 20019, name: 'Harvest Banner',
    description: 'A buff for your whole guild. EXP +10% and item drops +10%.',
    effect: ['EXP +10%', 'Item drops +10%'], icon: 'ui/ownitem/gbuff_harvest.png',
  },
  {
    item: 20591, original: 20020, name: 'Battle Banner',
    description: 'A buff for your whole guild. Attack +10% and defense +10%.',
    effect: ['Attack +10%', 'Defense +10%'], icon: 'ui/ownitem/gbuff_battle.png',
  },
  {
    item: 20592, original: 20021, name: 'Kinship Banner',
    description: 'A buff for your whole guild. STR, STA, DEX and INT +15.',
    effect: ['All stats +15', ''], icon: 'ui/ownitem/gbuff_kinship.png',
  },
];

/** The catalog with the banners, each added when the catalog lacks it and has the original. */
export function withGuildBanners(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, original, name, description, icon } of GUILD_BANNERS) {
    const from = props.get(original);
    if (from !== undefined && !props.has(item)) props.set(item, { ...from, id: item, name, description, icon });
  }
  return props;
}
