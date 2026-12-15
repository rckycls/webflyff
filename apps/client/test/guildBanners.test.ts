// custom (owner 2026-12-15, guild-buffs): the three banners of the guild buffs, the Lord's 20019-20021 under their own names.

import type { WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { GUILD_BANNERS, withGuildBanners } from '../src/world/items/guildBanners';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { buildSearchIndex } from '../src/world/directory/directoryData';

const lord = (id: number, extra: Partial<WebItemProp> = {}): WebItemProp => ({
  id, name: `Lord's ${id}`, description: 'The Lord\'s', kind3: 50, destParams: [-1, -1, -1], adjParams: [-1, -1, -1],
  icon: 'ui/item/itm_sklking01.png', skillTime: 3_600_000, ...extra,
} as WebItemProp);

const catalog = (...props: WebItemProp[]): Map<number, WebItemProp> => new Map(props.map((prop) => [prop.id, prop]));

describe('the guild banners', () => {
  it('are 20590 to 20592, copies of the Lord\'s three with their own words and icons', () => {
    const props = withGuildBanners(catalog(lord(20019), lord(20020, { destParams: [66, 72, -1], adjParams: [10, 10, -1] }), lord(20021)));
    expect([20590, 20591, 20592].map((id) => props.get(id)?.name)).toEqual(['Harvest Banner', 'Battle Banner', 'Kinship Banner']);
    expect([20590, 20591, 20592].map((id) => props.get(id)?.description)).toEqual([
      'A buff for your whole guild. EXP +10% and item drops +10%.',
      'A buff for your whole guild. Attack +10% and defense +10%.',
      'A buff for your whole guild. STR, STA, DEX and INT +15.',
    ]);
    // the Blessing's effects and time stay
    expect(props.get(20591)).toMatchObject({ id: 20591, destParams: [66, 72, -1], adjParams: [10, 10, -1], skillTime: 3_600_000 });
    expect(props.get(20020)?.name).toBe("Lord's 20020");
  });

  it('a catalog without the original stays as it was, and a converted banner is kept', () => {
    const without = withGuildBanners(catalog(lord(20019)));
    expect([...without.keys()]).toEqual([20019, 20590]);
    const converted = lord(20591, { name: 'Converted' });
    expect(withGuildBanners(catalog(lord(20020), converted)).get(20591)).toBe(converted);
  });

  it('each icon is one of FlyffWeb\'s own', () => {
    expect(GUILD_BANNERS.map((banner) => banner.icon)).toEqual(['harvest', 'battle', 'kinship'].map((n) => `ui/ownitem/gbuff_${n}.png`));
    for (const { icon } of GUILD_BANNERS) expect(OWN_ICONS.get(icon)).toMatch(/gbuff_[a-z]+\.png$/);
  });

  it('are not in the Item Directory: nobody can own one', () => {
    const props = withGuildBanners(catalog(lord(20019), lord(20020), lord(20021)));
    expect(buildSearchIndex(props, null).map((entry) => entry.id)).toEqual([20019, 20020, 20021]);
  });
});
