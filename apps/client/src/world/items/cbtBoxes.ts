// custom (owner 2026-12-09): the CBT carry-over boxes (outer repo docs/superpowers/specs/2026-12-09-cbt-carryover-design.md).
// When the closed beta ends, deploy\BB_CbtCarryOver.ps1 gives every character at level 100 or more one CBT Special Box:
// the (M) box for a man, the (F) box for a woman. It opens into the wing cape, looter pet, mask and Starter Fashion gacha
// boxes, the CBT Scroll Pack, the Grey Wolf mount, the Air Shark Board and 100 each of 9 stones, drinks and foods. Nothing
// in them is bound.
//
// The server's side is the outer repo's Resource: II_SYS_SYS_SCR_CBTBOX_M/_F, _CBTWINGGACHA, _CBTPETGACHA,
// _CBTMASKGACHA, _CBTFASHION_M/_F and _CBTSCROLLPACK 20308-20315 (defineItem.h), texts IDS_PROPITEM_TXT_012346-012361,
// propPackItem.inc and propGiftbox.inc. The items live only there, so the game data adds them here when the converted
// catalog lacks them, as Hide and Seek's boxes (hideSeekBoxes.ts): no convert is needed. The game uses them as any
// scroll; the World opens them.

import type { WebItemProp } from '@flyffweb/formats';

export const CBT_BOX_M = 20308;
export const CBT_BOX_F = 20309;
export const CBT_WING_GACHA = 20310;
export const CBT_PET_GACHA = 20311;
export const CBT_MASK_GACHA = 20312;
export const CBT_FASHION_M = 20313;
export const CBT_FASHION_F = 20314;
export const CBT_SCROLL_PACK = 20315;

/** A scroll-like box (IK1_SYSTEM 5, IK2_SYSTEM 19, IK3_SCROLL 50, the scroll box model), stacking to 9999 as the server's rows. */
const boxProp = (id: number, name: string, description: string, icon: string): WebItemProp => ({
  id,
  name,
  description,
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
  icon,
  itemLevel: 1,
});

const PACK_ICON = 'ui/item/itm_syssysscrbxluck.png';
const GACHA_ICON = 'ui/item/itm_evebalpbox.png';

const specialBox = (sex: 'M' | 'F') => 'Thank you for testing the closed beta! Opens into: wing cape, looter pet, mask and '
  + `Starter Fashion (${sex}) gacha boxes, a CBT Scroll Pack, Grey Wolf Mount, Air Shark Board and 100 each of 9 stones, `
  + 'drinks and foods. All tradeable. Needs 16 bag slots.';

/** The eight boxes, as propItem.txt and propItem.txt.txt (IDS_PROPITEM_TXT_012346-012361) have them. */
export const CBT_BOX_PROPS: readonly WebItemProp[] = [
  boxProp(CBT_BOX_M, 'CBT Special Box (M)', specialBox('M'), PACK_ICON),
  boxProp(CBT_BOX_F, 'CBT Special Box (F)', specialBox('F'), PACK_ICON),
  boxProp(CBT_WING_GACHA, 'Wing Cape Gacha Box', 'Open it for 1 of the 11 wing capes, each with the same chance. Can be '
    + 'traded.', GACHA_ICON),
  boxProp(CBT_PET_GACHA, 'Looter Pet Gacha Box', 'Open it for 1 of 10 looter pets, each with the same chance: Baby Blue '
    + 'Dragon, Baby Black Dragon, Tiger Cub, Baby Panda, Cheshire Cat, The White Rabbit, Lumia, Baby Tiger, Red Armored '
    + 'Tigar and Tommy Toucan. Can be traded.', GACHA_ICON),
  boxProp(CBT_MASK_GACHA, 'Mask & Glasses Gacha Box', 'Open it for 1 of 33 masks and glasses, each with the same chance. Can '
    + 'be traded.', GACHA_ICON),
  boxProp(CBT_FASHION_M, 'Starter Fashion Gacha Box (M)', 'Open it for 1 of 56 men\'s fashion set boxes, each with the same '
    + 'chance. The set\'s pieces can be traded.', GACHA_ICON),
  boxProp(CBT_FASHION_F, 'Starter Fashion Gacha Box (F)', 'Open it for 1 of 62 women\'s fashion set boxes, each with the same '
    + 'chance. The set\'s pieces can be traded.', GACHA_ICON),
  boxProp(CBT_SCROLL_PACK, 'CBT Scroll Pack', 'Open it for 10 Scroll of SProtect, 10 Scroll of Resurrection and 1 Re-Stat. '
    + 'Everything inside can be traded. Needs 3 free bag slots.', PACK_ICON),
];

/** The catalog with the eight boxes, each added when the converted catalog lacks it. */
export function withCbtBoxes(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of CBT_BOX_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}
