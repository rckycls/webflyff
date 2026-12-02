/**
 * custom (owner 2026-11-17): Auto Play's Support mode, for a buffer (Assist, Ringmaster, Billposter): it follows a partner
 * (any player the owner targets), heals them and itself, keeps buffs on them and raises them, and never starts a fight.
 * The next thing to do, from what the client sees: the partner's and the own HP (the partner's maximum is the client's
 * estimate, as the target bar's), the partner's buffs (sent for every mover in view), and which skills are ready.
 * Runs in the fields and in dungeons (owner 2026-11-17: "fields and dungeons"), never in PvP places.
 *
 * 2026-12-02 (autoplay-rm, owner: "on auto support my rm keep buffing my dps even without the range it is geburah", "RM
 * not autohealing as support"): a skill is cast for the partner only where its effect can land on them (`skillReach`).
 * The Ringmaster's Geburah Tiphreth and Heal Rain (and the Assist's Circle Healing) are party skills: cast on the caster
 * with no walk, the World gives them only to the caster's party members within the skill's range of it. Before, the bot
 * cast them on a partner out of the party or out of that range, the buff never showed, and it cast again for ever (with
 * the MP the heals needed) while the partner walked away. Now a party skill waits for the partner to be in the party and
 * near (the bot walks closer), and a hurt partner or self holds the buffs back while a heal for them waits.
 */
import type { Vec3 } from '@flyffweb/protocol';
import type { BuffShown } from '../buffs';
import { skillBuffDue } from './buffs';
import type { AutoPlaySettings } from './settings';
import { groundDistance } from './targets';
import { potsBlocked } from './zones';

/** Farther than this from the partner, the buffer follows (m). */
export const FOLLOW_FAR = 4;

/** `EXT_SELFCHGPARAMET`, `EXT_TROUPE`, `EXT_TROUPEWITH` and `WUI_NOW` (`Resource/define.h:10`, :39, :51, :58). */
const EXT_SELFCHGPARAMET = 1;
const EXT_TROUPE = 13;
const EXT_TROUPEWITH = 20;
const WUI_NOW = 1;

/**
 * 2026-12-02 (autoplay-rm): where a skill's effect lands, which decides whom Support casts it for.
 * - `target`: on its target, which the cast walks up to first (`CMD_SetUseSkill`, `GetAttackRange`): Heal, Protect...
 * - `self`: on the caster alone (`WUI_NOW`, `EXT_SELFCHGPARAMET`): never on the partner.
 * - `party`: a party skill (`EXT_TROUPE`, `EXT_TROUPEWITH`), used on the caster with no walk; the World gives it to the
 *   caster's party members closer than `range` m to the caster (`CCtrl::ApplySkillAroundTroupe`, `Ctrl.cpp:738-781`, a
 *   3D distance), the caster too when `self` (`SRO_REGION`; `SRO_AROUND` leaves it out, :764). Out of a party, no one.
 */
export type SkillReach = { kind: 'target' } | { kind: 'self' } | { kind: 'party'; range: number; self: boolean };

/**
 * The party skills' `dwSkillRange` (propSkillAdd.csv, the same at every level) and whether their region takes the caster
 * in, by skill id; the web catalog keeps neither. Every `EXT_TROUPE` / `EXT_TROUPEWITH` skill of V15 is here.
 */
const PARTY_SKILLS: ReadonlyMap<number, { range: number; self: boolean }> = new Map([
  [51, { range: 16, self: true }], // SI_ASS_CHEER_CIRCLEHEALING, SRO_REGION
  [144, { range: 8, self: true }], // SI_RIN_HEAL_HEALRAIN, SRO_REGION
  [150, { range: 10, self: false }], // SI_RIN_SQU_GEBURAHTIPHRETH, SRO_AROUND
  [316, { range: 8, self: true }], // SI_RIG_MASTER_BLESSING (EXT_TROUPEWITH), SRO_REGION
]);
/** Another party skill: the shortest range, the caster left out. */
const PARTY_SKILL_OTHER = { range: 8, self: false } as const;
/** A party skill is cast only this far inside its range: the partner may move on during the cast (m). */
export const PARTY_MARGIN = 1.5;

/** Where the effect of `skill` (its catalog row) lands; an unknown skill, as before, on its target. */
export function skillReach(skill: { id: number; exeTarget: number; useChance: number } | undefined): SkillReach {
  if (skill === undefined) return { kind: 'target' };
  if (skill.exeTarget === EXT_TROUPE || skill.exeTarget === EXT_TROUPEWITH) {
    return { kind: 'party', ...(PARTY_SKILLS.get(skill.id) ?? PARTY_SKILL_OTHER) };
  }
  if (skill.useChance === WUI_NOW || skill.exeTarget === EXT_SELFCHGPARAMET) return { kind: 'self' };
  return { kind: 'target' };
}

export interface SupportInput {
  /**
   * The own player. 2026-12-02 (autoplay-rm): `buffs`, its own buffs (a skill on oneself in the partner's list is kept up
   * on oneself); `inParty`, in a party (a party heal reaches oneself only then).
   */
  self: { objectId: number; hp: number; maxHp: number; pos: Vec3; buffs?: readonly BuffShown[]; inParty?: boolean };
  /**
   * The partner in view, or null. 2026-11-30 (fly-follow): `flying`, on a ride (the controller then only follows).
   * 2026-12-02 (autoplay-rm): `inParty`, in the own party (a party skill reaches them only then).
   */
  partner: {
    objectId: number; hp: number; maxHp: number; pos: Vec3; dead: boolean; buffs: readonly BuffShown[]; flying?: boolean;
    inParty?: boolean;
  } | null;
  settings: AutoPlaySettings['support'];
  /** A skill slot learned, off its timer and paid for. */
  ready: (skillIndex: number) => boolean;
  /** 2026-12-02 (autoplay-rm): a skill slot learned and not skipped, maybe waiting for its MP or timer; none: `ready`. */
  usable?: (skillIndex: number) => boolean;
  /** 2026-12-02 (autoplay-rm): where a skill slot's effect lands (`skillReach`); none: on its target. */
  reach?: (skillIndex: number) => SkillReach;
  /** The slot of the resurrection skill (SI_ASS_HEAL_RESURRECTION), or null when not learned. */
  resurrectSkill: number | null;
  /** The skill id in a slot (a skill's buff is keyed by it). */
  buffSkillId: (skillIndex: number) => number | undefined;
  /**
   * 2026-12-03 (autoplay-support-16): a buff of slot `skillIndex` on mover `targetId` the World took (its USESKILL came
   * back) and that has not shown yet: the World puts it on at the cast's hit, after the casting time, so it is not cast
   * again meanwhile and the next slot goes. None: nothing waits.
   */
  landing?: (skillIndex: number, targetId: number) => boolean;
}

export type SupportAction =
  | { kind: 'none' }
  | { kind: 'follow'; targetId: number }
  | { kind: 'cast'; skillIndex: number; targetId: number; why: 'resurrect' | 'heal' | 'buff' };

const below = (hp: number, max: number, percent: number): boolean => max > 0 && hp * 100 < max * percent;
const ON_TARGET: SkillReach = { kind: 'target' };

/** The straight distance, height in, as the World measures a party skill's (`D3DXVec3LengthSq`). */
function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** What `input` says, read the way the choices below need it. */
function reading(input: SupportInput) {
  const { self, partner, settings } = input;
  const reach = (i: number): SkillReach => input.reach?.(i) ?? ON_TARGET;
  /** Whether slot `i` lands on the partner now: yes, too far (a party skill: walk closer), or never. */
  const onPartner = (i: number): 'yes' | 'far' | 'never' => {
    const r = reach(i);
    if (r.kind === 'target') return 'yes';
    if (r.kind === 'self' || partner === null || partner.inParty !== true) return 'never';
    return distance(self.pos, partner.pos) < r.range - PARTY_MARGIN ? 'yes' : 'far';
  };
  /** Whether slot `i` lands on oneself: a party skill only one whose region takes the caster in, in a party. */
  const onSelf = (i: number): boolean => {
    const r = reach(i);
    return r.kind !== 'party' || (r.self && self.inParty === true);
  };
  const partnerHurt = partner !== null && !partner.dead && below(partner.hp, partner.maxHp, settings.partnerBelow);
  const selfHurt = below(self.hp, self.maxHp, settings.selfBelow);
  return { reach, onPartner, onSelf, partnerHurt, selfHurt };
}

/**
 * 2026-12-02 (autoplay-rm, owner: "Healing must come before buffing when someone is hurt"): the partner or oneself under
 * the percent, and a heal of the list that can reach them learned but not castable this moment (its MP, its timer, or a
 * party heal out of its range): no buff takes the MP or the cast it needs.
 */
export function healWaiting(input: SupportInput): boolean {
  const { onPartner, onSelf, partnerHurt, selfHurt } = reading(input);
  if (!partnerHurt && !selfHurt) return false;
  const usable = input.usable ?? input.ready;
  return input.settings.heals.some((i) => usable(i) && (
    (partnerHurt && (onPartner(i) === 'far' || (onPartner(i) === 'yes' && !input.ready(i))))
    || (selfHurt && onSelf(i) && !input.ready(i))));
}

/**
 * 2026-12-02 (autoplay-rm): the heal and buff slots holding a party skill while the partner is out of the own party: they
 * cannot reach the partner, so Support passes them over (the controller says so once).
 */
export function partyOnlySlots(input: SupportInput): number[] {
  if (input.partner === null || input.partner.inParty === true) return [];
  const reach = (i: number): SkillReach => input.reach?.(i) ?? ON_TARGET;
  return [...new Set([...input.settings.heals, ...input.settings.buffs])].filter((i) => reach(i).kind === 'party');
}

/**
 * In order: raise the dead partner; heal the partner under its percent; heal oneself under its percent; recast a partner
 * buff that is missing or ending (`buffDue`); follow a partner farther than 4 m; else nothing.
 * 2026-12-02 (autoplay-rm): a heal or buff only where it lands (`skillReach`): a party skill with the partner in the party
 * and closer than its range less `PARTY_MARGIN` (farther: follow first), never one out of the party, a skill on oneself
 * kept up on oneself; no buff while a heal for someone hurt waits (`healWaiting`).
 * 2026-12-03 (autoplay-support-16): a buff cast and not shown yet (`landing`) is passed over, and an event buff of the NPC
 * buffer counts as the Assist buff it stands for (`skillBuffDue`).
 */
export function pickSupportAction(input: SupportInput): SupportAction {
  const { self, partner, settings, ready } = input;
  const { reach, onPartner, onSelf, partnerHurt, selfHurt } = reading(input);
  let closer = false;
  if (partner !== null && partner.dead) {
    if (settings.resurrect && input.resurrectSkill !== null && ready(input.resurrectSkill)) {
      return { kind: 'cast', skillIndex: input.resurrectSkill, targetId: partner.objectId, why: 'resurrect' };
    }
  } else if (partner !== null && partnerHurt) {
    for (const i of settings.heals) {
      if (!ready(i)) continue;
      const lands = onPartner(i);
      if (lands === 'yes') return { kind: 'cast', skillIndex: i, targetId: partner.objectId, why: 'heal' };
      if (lands === 'far') closer = true;
    }
  }
  if (selfHurt) {
    const heal = settings.heals.find((i) => ready(i) && onSelf(i));
    if (heal !== undefined) return { kind: 'cast', skillIndex: heal, targetId: self.objectId, why: 'heal' };
  }
  if (partner === null || partner.dead) return { kind: 'none' };
  if (!healWaiting(input)) {
    for (const skillIndex of settings.buffs) {
      const id = input.buffSkillId(skillIndex);
      if (id === undefined || !ready(skillIndex)) continue;
      const r = reach(skillIndex);
      const mine = r.kind === 'self';
      const lands = mine ? 'yes' : onPartner(skillIndex);
      const list = mine ? self.buffs : partner.buffs;
      const targetId = mine ? self.objectId : partner.objectId;
      if (lands === 'never' || list === undefined || input.landing?.(skillIndex, targetId) === true) continue;
      if (!skillBuffDue(list, id)) continue;
      if (lands === 'far') { closer = true; continue; }
      return { kind: 'cast', skillIndex, targetId, why: 'buff' };
    }
  }
  if (closer || groundDistance(self.pos, partner.pos) > FOLLOW_FAR) return { kind: 'follow', targetId: partner.objectId };
  return { kind: 'none' };
}

/** Support mode is off where the auto pots are (the Arena, the siege, 1:1 guild war) and in a duel; dungeons allow it. */
export function supportBlocked(worldId: number, inDuel: boolean): boolean {
  return potsBlocked(worldId, inDuel);
}
