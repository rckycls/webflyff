// custom (owner 2026-12-28, "Create new scroll to max all skills. Scroll of Max Skills 100M to Dior"): the Scroll of Max Skills.
// A double-click sends DOUSEITEM; the World raises every skill the player has to its highest level, the Master and Hero skill
// too, and answers with DOUSESKILLPOINT (the 45 slots and the skill points, which stay as they are), as for spent points
// (Source/_Common/MaxSkillsRules.h, CMover::DoUseItemSystem). With nothing to raise it says so and keeps the scroll. Dior sells
// it at her Premiums tab.
//
// The server's side is the outer repo's Resource: II_SYS_SYS_SCR_MAXSKILLS 20786, a copy of the Re-Skill's row (10434), texts
// IDS_PROPITEM_TXT_014384-014385. It lives only in the server's Resource, so the game data adds it here when the converted
// catalog lacks it, as the Scrolls of Pet Revival: no convert is needed. Its icon is the Re-Skill's recoloured, with an arrow
// up (scripts/drawMaxSkillsIcon.ts, src/icons/items/).

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_SCR_MAXSKILLS (Resource/defineItem.h). */
export const MAX_SKILLS = 20786;
const ICON = 'ui/ownitem/maxskills.png';

/** The scroll's row, as propItem.txt has it: IK1_SYSTEM 5, IK2_SYSTEM 19, IK3_SCROLL 50, XI_SYS_EXCHAN01 108. */
export const MAX_SKILLS_PROP: WebItemProp = {
  id: MAX_SKILLS,
  name: 'Scroll of Max Skills',
  description: 'Raises every skill you have to its highest level, Master and Hero skills too. '
    + 'Skills you get from a later job change are not included.',
  cost: 100000000,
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
  sfxHit: 108,
  sfxMissile: -1,
  linkKindBullet: -1,
  model: 'models/item_syssysscrbxcom.glb',
  dropModel: 'models/item_syssysscrbxcom.glb',
  icon: ICON,
  itemLevel: 1,
  charged: 1,
};

/** The catalog with the scroll. A row the catalog already holds (the data sync adds it from Resource) takes only its icon. */
export function withMaxSkillsScroll(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  const held = props.get(MAX_SKILLS);
  props.set(MAX_SKILLS, held !== undefined ? { ...held, icon: ICON } : MAX_SKILLS_PROP);
  return props;
}
