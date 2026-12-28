/**
 * custom (owner 2026-12-15, "Elementor and Psykeeper auto always stopping and turning to normal attacks"): what Auto Play
 * asks of the game to fight with a staff or a wand, the Magician line's weapons (Elementor: staff, Psykeeper: wand). Kept
 * out of `WorldScreen` so that the test drives the same hooks over the real skill use and attack loop.
 */
import { ShortcutKind } from '@flyffweb/protocol';
import type { AttackLoop } from '../combat/attackLoop';
import type { OwnState } from '../OwnState';
import { Ik3, ObjSta } from '../sim/constants';
import type { SkillUse } from '../skills/skillUse';
import type { Mover } from '../WorldState';

export interface CasterHooks {
  /** A staff or a wand in the hand: the bot fights with its skills, normal attacks only with none to cast (none set, no MP). */
  castsSkills(): boolean;
  /** A skill of ours is cast now (its cast time, its shot, an Action Slot chain), or one waits for the World's answer. */
  casting(): boolean;
  /**
   * A skill is cast, or still on its way to be (reserved, walked up to). Not an Action Slot asked for whose skill the
   * client then dropped (`m_SkillTimer`, an object on the line): `chainBusy` stays true for that one until a press.
   */
  castUnderWay(): boolean;
  /** The Action Slot's skill slots in order, -1 for a place that holds no skill. */
  actionSlotSkills(): readonly number[];
  /** What is left of a skill slot's own cooldown, counted from its hit (ms). */
  skillLeftMs(skillIndex: number): number;
  /** The own MP and FP pay for a skill slot; a skill that takes all of both (`ALL_POINTS`) wants them full. */
  skillPayable(skillIndex: number): boolean;
  /** The normal attack on the target: on as a double click on it, off with the target kept. */
  normalAttack(on: boolean): void;
}

export interface CasterParts {
  self(): Mover | undefined;
  own(): OwnState | undefined;
  loop(): AttackLoop | undefined;
  skillUse(): SkillUse | undefined;
  focusId(): number | null;
  /** What a skill slot costs at its level, or undefined with none. */
  cost(skillIndex: number): { reqMp: number; reqFp: number } | undefined;
  /** `SkillCooldowns.leftMs` of a skill id now. */
  cooldownLeft(skillId: number): number;
  /** The clock of the attack loop's presses. */
  now(): number;
}

/** The `nReqMp` of the Hero skills: they go at full MP and FP only (`CMover::DoUseSkill`, MoverSkill.cpp:731-745, :796-810). */
const ALL_POINTS = 9_999_999;

/**
 * Whether the own MP and FP pay for a skill of this cost. 2026-12-28 (owner, "Ranger hero skills not working"): asked for
 * every class; only the casters' own check knew `ALL_POINTS`, so a Hero skill in the buff list (Eye of the Hawk) never went.
 */
export function paysFor(own: Pick<OwnState, 'mp' | 'fp' | 'maxMp' | 'maxFp'>, cost: { reqMp: number; reqFp: number }): boolean {
  if (cost.reqMp === ALL_POINTS) return own.mp >= own.maxMp() && own.fp >= own.maxFp();
  return own.mp >= cost.reqMp && own.fp >= cost.reqFp;
}

export function casterHooks(parts: CasterParts): CasterHooks {
  const casting = (): boolean => {
    const state = (parts.self()?.act.state ?? 0) & ObjSta.ATK_ALL, use = parts.skillUse();
    return use?.pending === true || use?.execute === 2
      || state === ObjSta.ATK_CASTING1 || state === ObjSta.ATK_CASTING2 || state === ObjSta.ATK_MAGICSKILL;
  };
  return {
    castsSkills: () => {
      const kind3 = parts.own()?.equipped.weapon?.kind3;
      return kind3 === Ik3.STAFF || kind3 === Ik3.WAND;
    },
    casting,
    castUnderWay: () => casting() || parts.skillUse()?.reserved === true || parts.skillUse()?.commanding === true,
    actionSlotSkills: () => (parts.own()?.taskBar?.queue ?? []).map((s) => (s.kind === ShortcutKind.SKILL ? s.id : -1)),
    skillLeftMs: (skillIndex) => {
      const skill = parts.own()?.skills[skillIndex]?.skill;
      return skill === undefined ? 0 : parts.cooldownLeft(skill);
    },
    skillPayable: (skillIndex) => {
      const own = parts.own(), cost = parts.cost(skillIndex);
      return own !== undefined && cost !== undefined && paysFor(own, cost);
    },
    normalAttack: (on) => {
      const loop = parts.loop(), id = parts.focusId();
      if (!on) {
        loop?.stop('target');
        loop?.onReleased(); // the press too, without a shot: held for this step, it would start the walk to a swing
      } else if (id !== null) loop?.onMoverPressed(id, parts.now(), true);
    },
  };
}
