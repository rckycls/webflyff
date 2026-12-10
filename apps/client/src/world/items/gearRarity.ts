// custom (owner 2026-12-10, docs/superpowers/specs/2026-12-10-gear-rarity-glow-design.md): the inventory's rarity light.
// V15 has no rarity, so one rule makes it, with no per-item list:
//   Ultimate: referStat1 2 (WEAPON_ULTIMATE), purple.
//   Unique:   referStat1 1 (WEAPON_UNIQUE: Guardian, Historic, Angel, Legendary Golden, Bloody), green.
//   Rare:     no NPC shop sells it (only drops, boxes, quests, ...), blue.
//   Common:   an NPC shop sells it, no mark.
// Only weapons, armour (shields, helmets, gauntlets, boots too) and jewellery; cloaks and fashion stay plain. Without
// `data/shopSold.json` (an older bundle) Unique and Ultimate still show and nothing is Rare.

import type { WebItemProp } from '@flyffweb/formats';

export type GearRarity = 'common' | 'rare' | 'unique' | 'ultimate';

/** IK2_WEAPON_DIRECT, IK2_WEAPON_MAGIC, IK2_ARMOR, IK2_ARMORETC, IK2_JEWELRY (Resource/defineItemkind.h). */
const GEAR_KIND2: ReadonlySet<number> = new Set([2, 3, 7, 8, 13]);
const WEAPON_UNIQUE = 1;
const WEAPON_ULTIMATE = 2;

/** The rarity of a worn weapon, armour piece or jewel; null for anything else (cloaks, fashion, the hand, not worn). */
export function gearRarity(
  prop: Pick<WebItemProp, 'id' | 'kind2' | 'part' | 'referStat1'>,
  shopSold: ReadonlySet<number> | undefined,
): GearRarity | null {
  if (prop.part < 0 || !GEAR_KIND2.has(prop.kind2)) return null;
  if (prop.referStat1 === WEAPON_ULTIMATE) return 'ultimate';
  if (prop.referStat1 === WEAPON_UNIQUE) return 'unique';
  if (shopSold === undefined || shopSold.has(prop.id)) return 'common';
  return 'rare';
}
