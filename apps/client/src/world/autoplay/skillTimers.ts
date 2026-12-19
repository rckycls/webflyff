/**
 * custom (owner 2026-11-15): Auto Play's "ready skills": the client's own cooldown timers for the few skills the bot casts
 * by itself (FlyffWeb leaves skill cooldowns to the server, skillUse.ts). A timer starts when the server confirms the
 * skill, from the skill level's `cooldown` (`dwSkillReady`), and a refusal waits 3 s.
 */

/** After a refusal (CLEAR_USESKILL, TID_GAME_SKILLWAITTIME), this long before the skill is tried again (ms). */
export const SKILL_REFUSED_MS = 3000;

export class SkillTimers {
  private readonly until = new Map<number, number>();

  /** `cooldownMs`: a skill slot's cooldown at its level now (ms). */
  constructor(private readonly cooldownMs: (skillIndex: number) => number) {}

  ok(skillIndex: number, now: number): void {
    this.until.set(skillIndex, now + Math.max(0, this.cooldownMs(skillIndex)));
  }

  refused(skillIndex: number, now: number): void {
    this.until.set(skillIndex, Math.max(this.until.get(skillIndex) ?? 0, now + SKILL_REFUSED_MS));
  }

  ready(skillIndex: number, now: number): boolean {
    return now >= (this.until.get(skillIndex) ?? -Infinity);
  }
}

/** `WUI_TARGETCURSORPTZ` (`Resource/define.h:21`): a skill used at a point of the ground, Blinkpool's. */
const AT_A_POINT = 12;

/**
 * 2026-11-30 (blinkpool; owner's report of "Blinkpool is not in the browser yet." over and over under Auto Play): whether
 * Auto Play may use the skill at all. Not a skill that moves the player to a point (Blinkpool, `WUI_TARGETCURSORPTZ`):
 * a bot blinking at the mouse or ahead would leave its partner or its radius. Its pick lists leave such a skill out, and
 * a slot that holds one from before is never cast.
 */
export function autoPlayUses(skill: { useChance: number } | undefined): boolean {
  return skill !== undefined && skill.useChance !== AT_A_POINT;
}

/** 2026-11-30 (blinkpool): refused by the client this many times in a row, a skill is skipped for the rest of the run. */
export const FAILS_TO_SKIP = 3;

/**
 * 2026-12-20 (owner, "Ready Skill 3 and 4 not working properly"): the ready skills take turns, so `list` from the one
 * after `last`, the last of them that went. Always from the top, one with no cooldown kept the ones after it out for good.
 */
export function inTurn(list: readonly number[], last: number | null): number[] {
  const at = last === null ? -1 : list.indexOf(last);
  return [...list.slice(at + 1), ...list.slice(0, at + 1)];
}

/** The first skill of `list` that is learned, off its timer and paid for (MP, FP), or null. */
export function pickReadySkill(list: readonly number[], timers: SkillTimers, costOk: (skillIndex: number) => boolean,
  known: (skillIndex: number) => boolean, now: number): number | null {
  for (const skillIndex of list) {
    if (known(skillIndex) && timers.ready(skillIndex, now) && costOk(skillIndex)) return skillIndex;
  }
  return null;
}
