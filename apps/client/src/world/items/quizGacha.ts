// custom (owner 2026-11-30): the OSF Premium Gacha Box (first named Quiz Gacha Box), the Quiz Event's reward (5 per win,
// apps/web/sql/quiz.sql). Opening one gives 1 of 25 items, each with the same chance (4%). The box and its items trade
// (owner 2026-11-30): neither is bound (the quiz's rewardBound is off) nor a paid item (the server's bCharged 0, GiftBox3
// flag 4).
//
// The server's side is the outer repo's Resource: II_SYS_SYS_SCR_QUIZGACHA 20283, a copy of the Gacha Gacha Box's row
// (II_SYS_SYS_EVE_COMMERGIFTBOX64 30331: a scroll, its icon), texts IDS_PROPITEM_TXT_012332-012333, and its GiftBox3
// list in propGiftbox.inc (the World opens it: no World change). The box lives only in the server's Resource, so the
// game data adds it here when the converted catalog lacks it, as the vote scrolls (voteScrolls.ts): no convert is needed.
// The game uses it as any scroll; the World sends the item it gave.

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_SCR_QUIZGACHA (Resource/defineItem.h). */
export const QUIZ_GACHA_BOX = 20283;

/** The box, as propItem.txt and propItem.txt.txt have it: the Gacha Gacha Box's catalog row (IK1_SYSTEM 5, IK2_SYSTEM 19,
 * IK3_SCROLL 50) with its own name and text, dropped as the scroll box (mdlDyna.inc SysSysScrBxCom). It stacks to 9999
 * since all consumables do (owner 2026-12-08, the outer repo's `all-stacks`): the bag places pieces as the World does. */
export const QUIZ_GACHA_PROP: WebItemProp = {
  id: QUIZ_GACHA_BOX,
  name: 'OSF Premium Gacha Box',
  description: 'A Quiz Event prize. Open it for 1 of 25 items, each with the same chance (4%): Refresher Hold, Vital Drink X, '
    + 'Bull Hamstern, Grilled Eel, Re-Stat, Full Shout, Activition, Common Bank, Party Skill and Party EXP scrolls, Extra Bag, '
    + 'name change and Guild House scrolls, Azria and Coral Island tickets.',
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
  icon: 'ui/item/itm_evebalpbox.png',
  itemLevel: 1,
};

/** The catalog with the box, added when the converted catalog lacks it. */
export function withQuizGacha(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  if (!props.has(QUIZ_GACHA_BOX)) props.set(QUIZ_GACHA_BOX, QUIZ_GACHA_PROP);
  return props;
}
