// custom (owner 2026-12-15): skill times the server's Resource changed and the client packs don't have. Stone Hand's buff
// lasts 5 minutes (propSkillAdd.csv SA_STONEHAND_*, V15: 9 s), which Advance Assist prints ("lasts ...").

import type { WebSkill } from '@flyffweb/formats';

/** `SI_ASS_CHEER_STONEHAND` (`Resource/defineSkill.h`). */
const STONEHAND = 113;
const STONEHAND_BUFF_MS = 300000;

export function withCustomSkillTimes(skills: readonly WebSkill[]): WebSkill[] {
  return skills.map((skill) => (skill.id !== STONEHAND
    ? skill
    : { ...skill, levels: skill.levels.map((level) => ({ ...level, skillTime: STONEHAND_BUFF_MS })) }));
}
