// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). The skills the Assist's window and
// brain name, and what each one is. Its cooldown, cast time, duration, MP and range are read from the client's skill data
// at the Assist's learned level, at run time (`assistSkillFacts`); nothing here holds a number of the skill table.

import type { WebSkill } from '@flyffweb/formats';
import { skillReach } from '../autoplay/support';
import type { SkillReach } from '../autoplay/support';
import { attackRangeOf } from '../combat/attackLoop';

/** `SI_*` (`Resource/defineSkill.h`) of the skills the Assist treats apart. */
export const AssistSkill = {
  HEAL: 44, // SI_ASS_HEAL_HEALING
  RESURRECTION: 45, // SI_ASS_HEAL_RESURRECTION
  PREVENTION: 48, // SI_ASS_HEAL_PREVENTION
  CIRCLE_HEALING: 51, // SI_ASS_CHEER_CIRCLEHEALING
  HEAL_RAIN: 144, // SI_RIN_HEAL_HEALRAIN
  HOLY_CROSS: 145, // SI_RIN_SUP_HOLYCROSS
  GVUR_TIALLA: 149, // SI_RIN_HEAL_GVURTIALLA
  BLESSING: 316, // SI_RIG_MASTER_BLESSING
} as const;

/** The Heal tab's skills: never in the Buffs tab. */
const HEAL_TAB: ReadonlySet<number> = new Set([44, 45, 51, 144, 149]);
/** By a task bar slot only, never auto (owner: Prevention and Blessing of the Wise Man). */
export const SLOT_ONLY: ReadonlySet<number> = new Set([48, 316]);

type SkillRow = Pick<WebSkill, 'id' | 'exeTarget' | 'useChance' | 'evildoing' | 'attackRange' | 'levels'>;

/** A skill's numbers at a level, from the skill data (`-1` there, "none", reads 0). */
export interface AssistSkillFacts {
  reqMp: number;
  reqFp: number;
  cooldownMs: number;
  castMs: number;
  /** How long its effect lasts; 0 for none (a heal, a resurrection). */
  durationMs: number;
  /** How near the Assist walks to cast it on another (m), or a party skill's reach around the Assist; 0 on itself. */
  rangeM: number;
  reach: SkillReach;
}

export function assistSkillFacts(skill: SkillRow | undefined, level: number): AssistSkillFacts | undefined {
  if (skill === undefined || level < 1) return undefined;
  const row = skill.levels[Math.min(level, skill.levels.length) - 1];
  if (row === undefined) return undefined;
  const reach = skillReach(skill);
  const ms = (v: number | undefined): number => (v === undefined || v < 0 ? 0 : v);
  return {
    reqMp: Math.max(0, row.reqMp), reqFp: Math.max(0, row.reqFp), cooldownMs: ms(row.cooldown), castMs: ms(row.castingTime),
    durationMs: ms(row.skillTime),
    rangeM: reach.kind === 'party' ? reach.range : reach.kind === 'self' ? 0 : attackRangeOf(skill.attackRange),
    reach,
  };
}

/** A harmful skill (`nEvildoing` < 0): never cast by the brain; Holy Cross alone, by a slot press. */
export function isHostile(skill: Pick<WebSkill, 'evildoing'> | undefined): boolean {
  return skill !== undefined && skill.evildoing < 0;
}

/**
 * A skill the Buffs tab lists, learned at `level`: not harmful, not a heal or a resurrection, not one for the slots only,
 * and its effect lasts at that level (`dwSkillTime` > 0).
 */
export function isAssistBuff(skill: SkillRow | undefined, level: number): boolean {
  if (skill === undefined || isHostile(skill) || HEAL_TAB.has(skill.id) || SLOT_ONLY.has(skill.id)) return false;
  return (assistSkillFacts(skill, level)?.durationMs ?? 0) > 0;
}

/**
 * Whom a buff can be kept on: a skill on its caster alone (Prevention's kind) only "on the Assist"; a party skill whose
 * region leaves the caster out (Geburah Tiphreth) only "on me"; anything else both.
 */
export function buffSides(reach: SkillReach): { main: boolean; self: boolean } {
  if (reach.kind === 'self') return { main: false, self: true };
  if (reach.kind === 'party') return { main: true, self: reach.self };
  return { main: true, self: true };
}

/** "1.5 s", "5 min", "2 h": a duration for a tooltip. */
export function spanText(ms: number): string {
  if (ms <= 0) return '-';
  if (ms < 60_000) return `${Math.round(ms / 100) / 10} s`;
  if (ms < 3_600_000) return `${Math.round(ms / 6_000) / 10} min`;
  return `${Math.round(ms / 360_000) / 10} h`;
}

/** The tooltip's lines of a skill at the learned level, and what the owner's rules say of it. */
export function assistSkillTip(name: string, skill: SkillRow | undefined, level: number): string {
  const facts = assistSkillFacts(skill, level);
  if (facts === undefined) return name;
  const lines = [`${name} (Lv ${level})`, `MP ${facts.reqMp}${facts.reqFp > 0 ? ` · FP ${facts.reqFp}` : ''} · cast ${spanText(facts.castMs)}`,
    `Cooldown ${spanText(facts.cooldownMs)} · lasts ${spanText(facts.durationMs)}`,
    facts.reach.kind === 'self' ? 'On the Assist itself only.' : facts.reach.kind === 'party'
      ? `Party members within ${facts.rangeM} m of the Assist.` : `Range ${facts.rangeM} m.`];
  const id = skill?.id;
  if (id === AssistSkill.PREVENTION) lines.push('Self only: the Assist casts it on itself.');
  if (id === AssistSkill.CIRCLE_HEALING || id === AssistSkill.HEAL_RAIN) lines.push('Also heals party members near the Assist.');
  if (id === AssistSkill.HOLY_CROSS) lines.push('On your current target, a monster only. Never cast by itself.');
  if (id !== undefined && SLOT_ONLY.has(id)) lines.push('By a task bar slot only, never by itself.');
  return lines.join('\n');
}
