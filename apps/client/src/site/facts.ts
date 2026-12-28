// custom (owner 2026-12-22, the public pages): the server's numbers and features as the site says them. Only what players
// have today (the news posts). Change a number here when the game's changes: test/siteFacts.test.ts holds the upgrade and
// piercing chances against the server's Resource/ItemUpgrade.lua.

import type { IconName } from './vipIcons';

export const RATES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'x100', label: 'EXP' },
  { value: 'x100', label: 'Penya' },
  { value: 'x100', label: 'Item drops' },
  { value: 'Free', label: 'to play' },
];

/** What a player has without paying (the home page's and the VIP page's lists). */
export const FREE_PERKS: readonly string[] = [
  'All jobs up to Master and Hero', 'Every dungeon, including 2 Dark Ivillis runs and 1 Coral Isle run a day', '14 hours of Auto Play a week',
  'Advance Assist, Teleport and Awaken for penya', 'Pets, guilds, housing and trade', 'A reward for voting every day',
];

export interface Feature { icon: IconName; title: string; text: string; points: string[] }

export const FEATURES: readonly Feature[] = [
  {
    icon: 'dungeon', title: 'Dungeons worth running',
    text: 'Two daily dungeons and two weekly ones, every clear graded C to SSS.',
    points: [
      'Dark Ivillis every day: Easy (60+), Medium (80+) and Hard (120+)',
      'Coral Isle every day: Easy (100+), Medium and Hard (120+)',
      'Frozen Kebaras and Saint Morning Circus every week',
      'Chests where the gear comes already upgraded',
      'Rankings of the best 10 grades and times, and a picture of your run to share',
      'Forsaken Tower EX Floor 1 for level 120 and up',
    ],
  },
  {
    icon: 'pet', title: 'Pets that matter',
    text: 'Stronger raised pets, Pet Rebirth and a looter pet from every giant.',
    points: [
      'Raised pets give double the bonus, plus a second bonus',
      'Pet Rebirth: grow an S pet up to twice its old maximum, in a new colour each rank',
      '84 mini giants to collect as looter pets (1 in 300 a kill)',
      'Looter pets fetch your drops from 64 m',
    ],
  },
  {
    icon: 'autoPlay', title: 'Play your way',
    text: 'Auto Play and a support character that follows you, built into the game.',
    points: [
      '14 free hours of Auto Play every week',
      'Advance Assist: log your support character in from your own tab to follow, heal, buff and resurrect',
      'Pet Filter, Quick Sell and Item Directory in the Start menu',
      'Auto Play can turn your penya into Perin for you',
    ],
  },
  {
    icon: 'guild', title: 'Guilds with a purpose',
    text: 'Guild Siege, buffs the whole guild shares and homes of your own.',
    points: [
      'Guild Siege with weekly rankings',
      'Guild banners: EXP and drops +10%, attack and defense +10%, or stats +15',
      'Guild Finder and Party Finder',
      'Housing, personal shops and trade',
    ],
  },
  {
    icon: 'star', title: 'New gear to chase',
    text: 'Weapons and sets you will not find on an old server.',
    points: [
      '13 Iced Vampire weapons, 10% stronger than Vampire',
      'Aurora sets, level 129, for all 8 jobs',
      'Six new Sacred Beads in Azria',
      'Cards give twice their original value',
    ],
  },
  {
    icon: 'phone', title: 'Made for your phone',
    text: 'The whole game in a phone browser, with nothing to install.',
    points: [
      'Touch controls and the game’s own keyboard',
      'Windows that fit a small screen',
      'Add it to your home screen and play full screen',
      'The same character on PC, tablet and phone',
    ],
  },
];

/** `tGeneral` and the World's 10% cut from +4 up (ItemUpgrade.cpp GetGeneralEnchantProb): percent for +1 ... +10. */
export const UPGRADE_CHANCES: readonly number[] = [100, 100, 100, 72, 57.6, 43.2, 28.8, 14.4, 7.2, 2.88];
/** `tWeaponProb`: percent for socket 1 ... 10. */
export const WEAPON_PIERCING: readonly number[] = [80, 40, 20, 10, 5, 2.49, 1.24, 0.62, 0.32, 0.16];
/** `tSuitProb`: percent for socket 1 ... 4. */
export const SUIT_PIERCING: readonly number[] = [100, 80, 32, 8];
