// custom (owner 2026-11-27): two 2-hour scrolls for the GTOP100 vote reward (world/vote/, apps/web/src/vote/voteStore.ts):
// "Scroll of Amplification ES (2h)" and "Scroll of Acquisition Low (2h)", copies of Scroll of Amplification ES (10473, x1.5
// EXP) and Scroll of Acquisition (Low) (30115, one more drop roll per kill), with the same effect for 2 hours instead of 1.
//
// The server's side is the outer repo's Resource (II_SYS_SYS_SCR_AMPES_2H 20281, II_SYS_SYS_SCR_GET01_2H 20282, the
// originals' propItem rows with dwSkillTime 7200000) and patch 2026-11-27-vote-scrolls (the World gives each copy its
// original's effect and lets none run beside its original or the other scrolls the original blocks). The items live only
// in the server's Resource, so the game data adds them here when the converted catalog lacks them, as the Craft Stone
// (craftCardRules.ts) and the wing cards (wingCards.ts): no convert is needed. Their buff's time comes from the server.

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_SCR_AMPES_2H and II_SYS_SYS_SCR_GET01_2H (Resource/defineItem.h). */
export const AMPLIFICATION_ES_2H = 20281;
export const ACQUISITION_LOW_2H = 20282;
/** Their buff's length: dwSkillTime 7200000 (2 hours), the originals' 3600000 doubled. */
export const VOTE_SCROLL_MS = 7_200_000;

/**
 * The originals' catalog row (IK1_SYSTEM 5, IK2_SYSTEM 19, IK3_SCROLL 50, the scroll box model), stacking to 9999 (custom,
 * owner 2026-12-02: scrolls stack 9999, as the server's rows; the bag stacks by this number, as the World does).
 */
const scrollProp = (id: number, name: string, description: string, icon: string): WebItemProp => ({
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
  skillTime: VOTE_SCROLL_MS,
});

/** The two scrolls, as propItem.txt and propItem.txt.txt (IDS_PROPITEM_TXT_012328-012331) have them. */
export const VOTE_SCROLL_PROPS: readonly WebItemProp[] = [
  scrollProp(AMPLIFICATION_ES_2H, 'Scroll of Amplification ES (2h)',
    'x1.5 Exp. for 2 hours. Cannot be used with another Amplification scroll.', 'ui/item/itm_syssysscrampes.png'),
  scrollProp(ACQUISITION_LOW_2H, 'Scroll of Acquisition Low (2h)',
    'Each monster you kill rolls its drops one more time, for 2 hours. Cannot be used with another Acquisition scroll.',
    'ui/item/itm_syssysscrampdrop.png'),
];

/** The catalog with the two scrolls, each added when the converted catalog lacks it. */
export function withVoteScrolls(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of VOTE_SCROLL_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}
