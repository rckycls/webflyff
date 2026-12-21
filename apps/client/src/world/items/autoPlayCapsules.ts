// custom (owner 2026-12-21): the Auto Play Time Capsules, four scrolls that add Auto Play hours to the account when used:
// 1 hour (20992), 2 hours (20993), 5 hours (20994) and 10 hours (20995). The weekly allowance is 14 / 24 / 36 / 48 hours (VIP4 none); the
// capsule time comes on top of it ("16h / 14h" for a normal account that used a 2 h capsule), is spent after the week's hours,
// and is kept past Monday. The World writes each used capsule to a file (Source/_Common/AutoPlayCapsuleRules.h, in
// MoverSkill.cpp's DoUseItemSystem) that the web service reads (apps/web/src/vip/autoPlayUsage.ts). A VIP4 account cannot
// use one (the World keeps it). The 1 and 2 hour capsules drop from the Azria monsters at the Obsidian Stone's rate; the
// 5 and 10 hour ones are sent by admins for now.
//
// The items live only in the server's Resource (defineItem.h, propItem.txt rows copied from the Scroll of Unlink without its
// item target, texts IDS_PROPITEM_TXT_014284-014291), so the game data adds them here when the converted catalog lacks
// them, as the vote scrolls (voteScrolls.ts): no convert is needed. The icons are drawn by scripts/drawCapsuleIcons.ts.

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_SCR_AUTOPLAY_1H, _2H, _5H and _10H (Resource/defineItem.h). */
export const AUTOPLAY_CAPSULE_1H = 20992;
export const AUTOPLAY_CAPSULE_2H = 20993;
export const AUTOPLAY_CAPSULE_5H = 20994;
export const AUTOPLAY_CAPSULE_10H = 20995;

/** The hours each capsule adds, by item id. */
export const AUTOPLAY_CAPSULE_HOURS: ReadonlyMap<number, number> = new Map([
  [AUTOPLAY_CAPSULE_1H, 1], [AUTOPLAY_CAPSULE_2H, 2], [AUTOPLAY_CAPSULE_5H, 5], [AUTOPLAY_CAPSULE_10H, 10],
]);

/** A scroll the player uses on himself: IK1_SYSTEM 5, IK2_SYSTEM 19, IK3_SCROLL 50, the scroll box model, stacking to 9999. */
const capsuleProp = (id: number, hours: number, icon: string): WebItemProp => ({
  id,
  name: `APT Capsule (${hours}h)`,
  description: `Auto Play Time (APT) Capsule. Use it to add ${hours} hour${hours === 1 ? '' : 's'} of Auto Play time to your account, `
    + 'for any of your characters. This extra time is spent only after your weekly Auto Play hours run out, and it stays until you use it '
    + '(it does not reset on Monday). VIP 4 already has unlimited Auto Play and cannot use it.',
  cost: 1000,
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

export const AUTOPLAY_CAPSULE_PROPS: readonly WebItemProp[] = [
  capsuleProp(AUTOPLAY_CAPSULE_1H, 1, 'ui/ownitem/itm_autoplaycapsule1.png'),
  capsuleProp(AUTOPLAY_CAPSULE_2H, 2, 'ui/ownitem/itm_autoplaycapsule2.png'),
  capsuleProp(AUTOPLAY_CAPSULE_5H, 5, 'ui/ownitem/itm_autoplaycapsule5.png'),
  capsuleProp(AUTOPLAY_CAPSULE_10H, 10, 'ui/ownitem/itm_autoplaycapsule10.png'),
];

/** The catalog with the four capsules, each added when the converted catalog lacks it. */
export function withAutoPlayCapsules(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of AUTOPLAY_CAPSULE_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}
