// What a hunting bot fights with (2026-11-24: the bots hunt with their job's skills, not plain attacks only): from the
// skills it has learned, the single-target attacks its level allows (the strongest first, at most Auto Play's four ready
// slots) and the buffs it can cast on itself (at most Auto Play's eight), each by its index in the bot's skill list.
// The skill's target kind (`dwExeTarget`, Resource/define.h EXT_*) and harm (`nEvildoing`) tell them apart. 2026-11-24
// (review): only skills the weapon in hand allows (`dwLinkKind`, as the World checks it), and only buffs that last a
// minute or more (Return teleports to town, Heal leaves no buff), never Ultimate Defense (it roots the caster).

/** Single-target attacks: EXT_MAGICATK 4, EXT_MAGICATKSHOT 14, EXT_MELEEATKSHOT 16, EXT_MELEEATK 17, EXT_RANGEATK 18. */
const ATTACK_TARGETS: ReadonlySet<number> = new Set([4, 14, 16, 17, 18]);
/** Buffs a bot casts on itself: EXT_SELFCHGPARAMET 1 (itself), EXT_ANOTHERWITH 9 (another or itself). */
const SELF_BUFF_TARGETS: ReadonlySet<number> = new Set([1, 9]);
/**
 * 2026-11-24 (the first live run): a skill whose level is `=` (`reqLevel` -1) is never picked: those are the Vagrant's
 * four event buffs (SI_GEN_EVE_QUICKSTEP 317 .. SI_GEN_EVE_ACCURACY 320), which an NPC gives (CDPSrvr::OnNPCBuff) and a
 * player cannot cast. Auto Play cast them again every 5 s, as they never showed, and the hunters never fought.
 */
/** Buffs never kept up: SI_BLD_HERO_DEFFENCE 237 (the caster cannot move while it lasts). */
const NO_BUFF: ReadonlySet<number> = new Set([237]);
/** A buff kept up lasts at least this long (ms): a shorter one would be cast again all the time. */
export const MIN_BUFF_MS = 60_000;
const MAX_ATTACKS = 4;
const MAX_BUFFS = 8;
/** IK3_* (Resource/defineItemkind.h): the wand and staff, the yoyo and bow, and the kinds a skill names for them. */
const IK3 = { WAND: 6, STAFF: 7, YOYO: 11, BOW: 12, YOBO: 13, SHIELD: 16, ENCHANTWEAPON: 51, MAGICBOTH: 54 } as const;

/** The skill data a pick needs (`WebSkill`'s). */
export interface CombatSkill {
  reqLevel: number; exeTarget: number; evildoing: number; handed: number;
  /** `dwLinkKind`: the weapon kind the skill needs (-1 for any). */
  linkKind?: number;
  /** Per learned level: how long its effect lasts (ms; -1 or 0 for none). */
  levels?: ReadonlyArray<{ skillTime?: number }>;
}

/** What the bot holds: its weapon's kind (`IK3_*`, undefined when not known) and whether a shield is on. */
export interface Gear { weapon?: number; shield: boolean }

/**
 * Whether a skill that needs weapon kind `linkKind` can be used with `gear` (`CMover::IsUseSkill`'s weapon test,
 * MoverSkill.cpp:490-570): a shield skill needs a shield on; wand-or-staff and yoyo-or-bow take either; an element
 * weapon's is never picked; another kind must be the weapon's own. An unknown weapon allows any but those two.
 */
export function weaponFits(linkKind: number | undefined, gear: Gear): boolean {
  if (linkKind === undefined || linkKind < 0) return true;
  if (linkKind === IK3.ENCHANTWEAPON) return false;
  if (linkKind === IK3.SHIELD) return gear.shield;
  const w = gear.weapon;
  if (w === undefined) return true;
  if (linkKind === IK3.MAGICBOTH) return w === IK3.WAND || w === IK3.STAFF;
  if (linkKind === IK3.YOBO) return w === IK3.YOYO || w === IK3.BOW;
  return linkKind === w;
}

/** Whether skill `prop` at `level` leaves an effect that lasts a minute or more. */
export function lasting(prop: Pick<CombatSkill, 'levels'>, level: number): boolean {
  return (prop.levels?.[level - 1]?.skillTime ?? 0) >= MIN_BUFF_MS;
}

export interface CombatPick {
  /** Skill list indexes for Auto Play's ready slots. */
  attacks: number[];
  /** Skill list indexes for Auto Play's buffs. */
  buffs: number[];
  /** 2026-12-09 (part 2): skill list indexes of its area attacks (`areaSkills`), strongest first; none without them. */
  areas: number[];
}

/**
 * `slots`: the bot's skill list (skill id and learned level); `level`: the bot's; `handed`: its weapon's hands (`HD_*`,
 * undefined when not known: any skill); `weapon`, `shield`: what it holds (`weaponFits`); `ignoreLevel`: a Master or
 * Hero, whom the game lets use any of its skills. `areaSkills` (2026-12-09, part 2): the skill ids that hit an area; those
 * the bot can use go to `areas`, never to `attacks`.
 */
export function pickCombatSkills(
  slots: ReadonlyArray<{ skill: number; level: number }>, data: ReadonlyMap<number, CombatSkill>, level: number,
  opts: { handed: number | undefined; weapon?: number; shield?: boolean; ignoreLevel: boolean; areaSkills?: readonly number[] },
): CombatPick {
  const gear: Gear = { weapon: opts.weapon, shield: opts.shield === true };
  const usable = slots.map((slot, index) => ({ index, slot, prop: data.get(slot.skill) }))
    .filter((s): s is { index: number; slot: { skill: number; level: number }; prop: CombatSkill } =>
      s.prop !== undefined && s.slot.level > 0 && s.prop.reqLevel >= 0 && (opts.ignoreLevel || s.prop.reqLevel <= level) && weaponFits(s.prop.linkKind, gear))
    .sort((a, b) => b.prop.reqLevel - a.prop.reqLevel);
  const area = new Set(opts.areaSkills ?? []);
  const inHand = (s: { prop: CombatSkill }): boolean => s.prop.handed === 0 || opts.handed === undefined || s.prop.handed === opts.handed;
  const areas = usable.filter((s) => area.has(s.slot.skill) && inHand(s));
  const attacks = usable.filter((s) => !area.has(s.slot.skill) && s.prop.evildoing < 0 && ATTACK_TARGETS.has(s.prop.exeTarget) && inHand(s));
  const buffs = usable.filter((s) => s.prop.evildoing >= 0 && SELF_BUFF_TARGETS.has(s.prop.exeTarget) && !NO_BUFF.has(s.slot.skill) && lasting(s.prop, s.slot.level));
  return { attacks: attacks.slice(0, MAX_ATTACKS).map((s) => s.index), buffs: buffs.slice(0, MAX_BUFFS).map((s) => s.index), areas: areas.map((s) => s.index) };
}
