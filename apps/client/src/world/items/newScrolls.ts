// custom (owner 2026-12-07): two scrolls only this server has (spec docs/superpowers/specs/2026-12-07-new-scrolls-design.md
// in the outer repo):
// - the Scroll of Triple Awakening, used exactly as the Scroll of Awakening (on an item, or in the Awaken window), whose
//   awakening always has 3 lines;
// - the Scroll of Greater Smelting, +20% upgrade success at every level, in its own slot of Safe Upgrade, Safe Accessory
//   Upgrade, Safe Piercing, Safe Element Upgrade and the Piercing window. One is used per try that rolls.
// Both trade (bCharged 0), stack to 9999 and are sold nowhere: admins send them (apps/web admin SERVER_ONLY_ITEMS).
//
// The server's side is the outer repo's Resource: II_SYS_SYS_SCR_AWAKE3 20288 (a copy of the Scroll of Awakening's row,
// texts IDS_PROPITEM_TXT_012342-012343) and II_SYS_SYS_SCR_GREATERSMELT 20289 (a copy of the Scroll of Smelting's row
// without its buff time, texts 012344-012345), and the World (patches/2026-12-07-new-scrolls.patch). The scrolls live
// only in the server's Resource, so the game data adds them here when the converted catalog lacks them, as the vote
// scrolls and the OSF Premium Gacha Box: no convert is needed. Their icons are their parents' recoloured (gold, red) by
// scripts/drawWindowIcons.ts, in src/icons/items/.

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_SCR_AWAKE3 (Resource/defineItem.h). */
export const TRIPLE_AWAKEN = 20288;
/** II_SYS_SYS_SCR_GREATERSMELT (Resource/defineItem.h). */
export const GREATER_SMELT = 20289;
/** II_SYS_SYS_SCR_UNLINK (Resource/defineItem.h): custom (owner 2026-12-17), frees one piece of worn, soul-linked gear. */
export const UNLINK = 20800;
/** II_SYS_SYS_SCR_TRANSFER_PIERCE and II_SYS_SYS_SCR_TRANSFER_AWAKE (Resource/defineItem.h): custom (owner 2026-12-21), a
 * double-click opens the Transfer Piercing / Transfer Awakening window (transferWindow.ts). 20998 and 20999, the last free ids
 * below 21000: V15's 21000 and 21001 are the Baby Lawolf and Baby Aibatt pets, which the converted catalog already holds. */
export const TRANSFER_PIERCE = 20998;
export const TRANSFER_AWAKEN = 20999;
/** custom (owner 2026-12-29): the Combine Stone, `II_SYS_SYS_SCR_COMBINE_BLESS`: joins the blessings of two fashion pieces
 * (items/combineWindow.ts). From the World Boss and Coral Isle on Hard, as rare as one Transfer Stone; sold in no shop. */
export const COMBINE_STONE = 20787;
/** II_SYS_SYS_SCR_EXPROT (Resource/defineItem.h): custom (owner 2026-12-23), what an EX armor upgrade takes in place of SProtect;
 * made from the four protection scrolls (exProtectWindow.ts). */
export const EX_PROTECT = 26971;

/** The Scroll of Triple Awakening: the Scroll of Awakening's catalog row (II_SYS_SYS_SCR_AWAKE 26461: IK3_SCROLL, aimed
 * at an item, exeTarget 21) with its own id, name, text, stack and icon. */
export const TRIPLE_AWAKEN_PROP: WebItemProp = {
  id: TRIPLE_AWAKEN,
  name: 'Scroll of Triple Awakening',
  description: 'Awakens an item with 3 lines every time. Use it like a Scroll of Awakening. '
    + 'An awakened item needs a Scroll of Reversion first.',
  cost: 20000000,
  packMax: 9999,
  kind1: 5,
  kind2: 19,
  kind3: 50,
  handed: -1,
  part: -1,
  abilityMin: -1,
  abilityMax: -1,
  weaponType: -1,
  attackSpeed: -1,
  attackRange: -1,
  destParams: [-1, -1, -1],
  adjParams: [-1, -1, -1],
  sfxHit: -1,
  sfxMissile: -1,
  linkKindBullet: -1,
  model: null,
  dropModel: 'models/item_genmatsuitbox.glb',
  icon: 'ui/ownitem/itm_syssysscrawake3.png',
  itemLevel: 190,
  exeTarget: 21,
};

/** The Scroll of Greater Smelting: the Scroll of Smelting's catalog row (II_SYS_SYS_SCR_SMELTING 10468) with its own id,
 * name, text, stack and icon, and no buff (no skillTime: it is used from an upgrade window's slot). */
export const GREATER_SMELT_PROP: WebItemProp = {
  id: GREATER_SMELT,
  name: 'Scroll of Greater Smelting',
  description: '+20% upgrade success. Put it in the Greater Smelting slot of Safe Upgrade, Safe Accessory Upgrade, '
    + 'Safe Piercing, Safe Element Upgrade or the Piercing window. Works at every level. One is used per try.',
  packMax: 9999,
  kind1: 5,
  kind2: 19,
  kind3: 50,
  handed: -1,
  part: -1,
  abilityMin: -1,
  abilityMax: -1,
  weaponType: -1,
  attackSpeed: -1,
  attackRange: -1,
  destParams: [-1, -1, -1],
  adjParams: [-1, -1, -1],
  sfxHit: 107,
  sfxMissile: -1,
  linkKindBullet: -1,
  model: 'models/item_syssysscrbxcom.glb',
  dropModel: 'models/item_syssysscrbxcom.glb',
  icon: 'ui/ownitem/itm_syssysscrgreatersmelt.png',
  itemLevel: 1,
};

/** The Scroll of Unlink: an item aimed at an item as the Scroll of Awakening's row (IK3_SCROLL, exeTarget 21), with its own id,
 * name, text, stack and icon (the Awakening icon in cyan). The World frees only gear that is bind-on-equip and was worn
 * (DoUseItemTarget_Unlink); upgradeRefusal says the same before the packet is sent. */
export const UNLINK_PROP: WebItemProp = {
  ...TRIPLE_AWAKEN_PROP,
  id: UNLINK,
  name: 'Scroll of Unlink',
  description: 'Frees one piece of soul-linked gear you have worn, so it can be traded again. Use it, then click the item. '
    + 'Wearing the item again links it again.',
  icon: 'ui/ownitem/itm_syssysscrunlink.png',
  // custom (owner 2026-12-17): sold at Dior's Premiums tab for 100,000,000 (propItem.txt: dwItemRare 209, dwShopAble 1)
  cost: 100000000,
  itemLevel: 1,
};

/** The Transfer Stone (Piercing): opens a window, so no target (not the Scroll of Awakening's exeTarget 21), stacks to 9999,
 * trades, is sold nowhere; its own icon (a pierced stone with a ring and a gem). */
export const TRANSFER_PIERCE_PROP: WebItemProp = {
  ...GREATER_SMELT_PROP,
  id: TRANSFER_PIERCE,
  name: 'Transfer Stone (Piercing)',
  description: 'Double-click to open the Transfer Piercing window. Moves the piercing slots and cards of one item to another '
    + 'item of the same kind (weapon to weapon, suit to suit, wings to wings).',
  icon: 'ui/ownitem/itm_syssysscrtransferpierce.png',
  sfxHit: -1,
};

/** The Transfer Stone (Awakening, Same Kind): as above for awakening (a stone with a glowing star). */
export const TRANSFER_AWAKEN_PROP: WebItemProp = {
  ...GREATER_SMELT_PROP,
  id: TRANSFER_AWAKEN,
  name: 'Transfer Stone (Awakening, Same Kind)',
  description: 'Double-click to open the Transfer Awakening window. Moves the awakening of one item to another item of the '
    + 'same kind (sword to sword, axe to axe, helmet to helmet, suit to suit, shield to shield, and so on).',
  icon: 'ui/ownitem/itm_syssysscrtransferawake.png',
  sfxHit: -1,
};

/** The Combine Stone: opens a window as the Transfer Stones do, stacks to 9999, trades, is sold nowhere; its own icon (two
 * crystals grown into one on a rock). */
export const COMBINE_STONE_PROP: WebItemProp = {
  ...GREATER_SMELT_PROP,
  id: COMBINE_STONE,
  name: 'Combine Stone',
  description: 'Double-click to open the Combine window. Joins the blessings of two fashion pieces of the same kind (suit with '
    + 'suit, hat with hat) on the first piece. The second piece and one stone are used up.',
  icon: 'ui/ownitem/itm_syssysscrcombinebless.png',
  sfxHit: -1,
};

/** The EX Protection Scroll: a scroll for one slot of Safe Upgrade, so no use of its own; its icon has the four scrolls' colours
 * (scripts/drawExProtectIcon.ts). */
export const EX_PROTECT_PROP: WebItemProp = {
  ...GREATER_SMELT_PROP,
  id: EX_PROTECT,
  name: 'EX Protection Scroll',
  description: 'Protects Extreme (EX) armor when you upgrade it from +10 to +15. Put it in Safe Upgrade with a Shining Oricalkum. '
    + 'One is used per try. Made from one Scroll of SProtect, XProtect, GProtect and AProtect at the Jewel Manager.',
  icon: 'ui/ownitem/itm_syssysscrexprot.png',
  sfxHit: -1,
};

/** The catalog with the new scrolls, each added when the converted catalog lacks it. */
export function withNewScrolls(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  if (!props.has(TRIPLE_AWAKEN)) props.set(TRIPLE_AWAKEN, TRIPLE_AWAKEN_PROP);
  if (!props.has(GREATER_SMELT)) props.set(GREATER_SMELT, GREATER_SMELT_PROP);
  if (!props.has(UNLINK)) props.set(UNLINK, UNLINK_PROP);
  if (!props.has(TRANSFER_PIERCE)) props.set(TRANSFER_PIERCE, TRANSFER_PIERCE_PROP);
  if (!props.has(TRANSFER_AWAKEN)) props.set(TRANSFER_AWAKEN, TRANSFER_AWAKEN_PROP);
  if (!props.has(COMBINE_STONE)) props.set(COMBINE_STONE, COMBINE_STONE_PROP);
  if (!props.has(EX_PROTECT)) props.set(EX_PROTECT, EX_PROTECT_PROP);
  return props;
}
