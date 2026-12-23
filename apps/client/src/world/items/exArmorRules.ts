// custom (owner 2026-12-20, "Extreme Armor"): which armor can be made Extreme (EX) and what its slot takes. The World's
// side is Source/_Common/ExArmorRules.h (patches/2026-12-20-extreme-armor.patch). An EX piece is an armor with an Ultimate
// jewel slot; its item id does not change.

import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';

/** II_GEN_MAT_ORICHALCUM02, II_GEN_MAT_DIAMOND, II_GEN_MAT_OBSIDIAN, II_SYS_SYS_SCR_SMELPROT3 (Resource/defineItem.h). */
export const SHINING_ORICALKUM = 2034;
export const DIAMOND = 2029;
export const OBSIDIAN = 26970;

/** Custom (owner 2026-12-23): what makes one EX Protection Scroll (newScrolls.ts EX_PROTECT), one of each: SProtect, XProtect, GProtect,
 * AProtect (the World's `ExArmorProtectPart`). */
export const EX_PROTECT_PARTS: ReadonlyArray<readonly [itemId: number, name: string]> = [
  [10464, 'SProtect'], [10488, 'XProtect'], [10465, 'GProtect'], [26473, 'AProtect'],
];
/** Said when a Sunstone or another scroll is tried on an EX piece (the World's `ExArmorUpgradeTakes`). */
export const EX_UPGRADE_NEEDS = 'Extreme Armor is upgraded in Safe Upgrade, with Shining Oricalkum and an EX Protection Scroll.';

const IK1_ARMOR = 2;
/** IK3_HELMET, SUIT, GAUNTLET, BOOTS. */
const EX_PARTS: ReadonlySet<number> = new Set([17, 18, 19, 20]);
const EX_LEVEL = 120;
/** From this level the gem is Obsidian Stone. */
const OBSIDIAN_LEVEL = 129;

/** A set suit, helmet, gauntlets or boots of level 120 or higher. */
export function isExPiece(prop: WebItemProp, inSet: boolean): boolean {
  return prop.kind1 === IK1_ARMOR && EX_PARTS.has(prop.kind3) && inSet && (prop.limitLevel ?? 0) >= EX_LEVEL;
}

/** The gem of a piece's level. */
export const exGem = (prop: WebItemProp): number => ((prop.limitLevel ?? 0) >= OBSIDIAN_LEVEL ? OBSIDIAN : DIAMOND);

/** The catalog with the Obsidian Stone (server-only, so the client packs lack it): the Diamond's row, its own name and
 * icon; added when the converted catalog lacks it. */
export function withObsidian(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  const from = props.get(DIAMOND);
  if (from !== undefined && !props.has(OBSIDIAN)) {
    props.set(OBSIDIAN, {
      ...from, id: OBSIDIAN, name: 'Obsidian Stone', icon: 'ui/ownitem/itm_genmatobsidian.png',
      description: 'The stone of Extreme Armor for level 129 sets.',
    });
  }
  return props;
}

/** An armor already made Extreme: it has a jewel slot. */
export const isExArmor = (item: InventoryItem, prop: WebItemProp): boolean =>
  prop.kind1 === IK1_ARMOR && (item.ultimate?.length ?? 0) > 0;

/** Whether the EX tag and the slot show: an Extreme piece from +10 (custom, owner 2026-12-21: it goes on to +15). */
export const showsExSlot = (item: InventoryItem, prop: WebItemProp): boolean =>
  isExArmor(item, prop) && (item.abilityOption ?? 0) >= 10;

/**
 * Custom (owner 2026-12-21, "EX up to +15"): an Extreme piece goes on from +10 to +15, every other piece stops at +10
 * (the World's `ExArmorMaxOption`, Source/_Common/ExArmorRules.h). The second jewel slot opens at +15.
 */
export const EX_PLAIN_MAX = 10;
export const EX_MAX_OPTION = 15;
export const exMaxOption = (item: InventoryItem, prop: WebItemProp): number => (isExArmor(item, prop) ? EX_MAX_OPTION : EX_PLAIN_MAX);
