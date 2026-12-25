// custom (owner 2026-12-07): Hide and Seek's prizes (outer repo docs/superpowers/specs/2026-12-07-hide-and-seek-design.md).
// After the event the World mails each account that scored 3, 4 or 5 points a Tier 3, 2 or 1 box. A box and everything in
// it is bound to the character (the server's rows carry IP_FLAG_BINDS). Tier 1 holds the OSF Premium Gacha Box (Bound), a
// copy of the Quiz Event's box (items/quizGacha.ts) whose items come out bound.
//
// The server's side is the outer repo's Resource: II_SYS_SYS_SCR_HIDESEEK1-3 20284-20286 and
// II_SYS_SYS_SCR_QUIZGACHA_BOUND 20287 (defineItem.h), texts IDS_PROPITEM_TXT_012334-012341, propPackItem.inc and
// propGiftbox.inc. The items live only there, so the game data adds them here when the converted catalog lacks them, as
// the vote scrolls (voteScrolls.ts): no convert is needed. The game uses them as any scroll; the World opens them.

import type { WebItemProp } from '@flyffweb/formats';

export const HIDE_SEEK_BOX_1 = 20284;
export const HIDE_SEEK_BOX_2 = 20285;
export const HIDE_SEEK_BOX_3 = 20286;
export const QUIZ_GACHA_BOUND = 20287;
export const HIDE_SEEK_BOXES: readonly number[] = [HIDE_SEEK_BOX_1, HIDE_SEEK_BOX_2, HIDE_SEEK_BOX_3, QUIZ_GACHA_BOUND];

const BOUND = ' Everything inside is bound to your character.';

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

const TIER_ICON = 'ui/item/itm_syssysscrbxluck.png';

/** The four boxes, as propItem.txt and propItem.txt.txt (IDS_PROPITEM_TXT_012334-012341) have them. */
export const HIDE_SEEK_BOX_PROPS: readonly WebItemProp[] = [
  boxProp(HIDE_SEEK_BOX_1, 'Hide and Seek Box (Tier 1)', 'A Hide and Seek prize for 5 points. Open it for 6 Scroll of '
    + 'Amplification ES (2h), 6 Scroll of Acquisition Low (2h), 3 OSF Premium Gacha Box (Bound), 1 Scroll of Awakening and 1 APT '
    + 'Capsule (1h).'
    + BOUND + ' Needs 5 free bag slots.', TIER_ICON),
  boxProp(HIDE_SEEK_BOX_2, 'Hide and Seek Box (Tier 2)', 'A Hide and Seek prize for 4 points. Open it for 4 Scroll of '
    + 'Amplification ES (2h), 4 Scroll of Acquisition Low (2h), 1 OSF Premium Gacha Box (Bound) and 1 '
    + 'APT Capsule (1h).' + BOUND
    + ' Needs 4 free bag slots.', TIER_ICON),
  boxProp(HIDE_SEEK_BOX_3, 'Hide and Seek Box (Tier 3)', 'A Hide and Seek prize for 3 points. Open it for 2 Scroll of '
    + 'Amplification ES (2h), 2 Scroll of Acquisition Low (2h) and 1 APT Capsule (1h).' + BOUND + ' Needs 3 free bag slots.', TIER_ICON),
  boxProp(QUIZ_GACHA_BOUND, 'OSF Premium Gacha Box (Bound)', 'A Quiz Event prize. Open it for 1 of 25 items, each with the '
    + 'same chance (4%): Refresher Hold, Vital Drink X, Bull Hamstern, Grilled Eel, Re-Stat, Full Shout, Activition, Common '
    + 'Bank, Party Skill and Party EXP scrolls, Extra Bag, name change and Guild House scrolls, Azria and Coral Island '
    + 'tickets.' + BOUND, 'ui/item/itm_evebalpbox.png'),
];

/** The catalog with the four boxes, each added when the converted catalog lacks it. */
export function withHideSeekBoxes(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of HIDE_SEEK_BOX_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}
