/**
 * custom (owner 2026-11-15): Auto Play, the farm bot, auto pots and auto skills V15 does not have. One controller,
 * stepped once per rules step from `WorldScreen.step`; it drives only the V15 paths FlyffWeb already copies (item use,
 * the attack loop, skill use, pickup), through the narrow hooks below, so it sends nothing a player could not send by
 * hand (docs/superpowers/specs/2026-11-15-auto-play-design.md).
 */
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { buffOf, itemBuffOn, pickBuff, skillBuffDue } from './buffs';
import type { BuffShown } from '../buffs';
import { PotionPacer, countOf, findStack, gaugeOf, pickPotion } from './potions';
import { FAILS_TO_SKIP, SkillTimers, inTurn, pickReadySkill } from './skillTimers';
import type { Gauges } from './potions';
import { GAUGE_ROWS } from './settings';
import type { AutoPlaySettings, BuffEntry, GaugeRow } from './settings';
import { AutoPlayStats } from './stats';
import { lowHpStop, stopReason } from './stopRules';
import type { AutoPlayEvent } from './stopRules';
import { OthersFighting, SkipList, StuckWatch, groundDistance, pickTarget } from './targets';
import type { TargetMover } from './targets';
import { pickNearest } from '../combat/attackNearest';
import { WORLD_BOSS } from '../worldBossData';
import { farmBlocked, potsBlocked } from './zones';
import { healWaiting, partyOnlySlots, pickSupportAction, skillReach, supportBlocked } from './support';
import type { SupportInput } from './support';
import type { CasterHooks } from './casterHooks';

/** 2026-12-15 (autoplay-casters): `CasterHooks` may be left out: then every weapon fights the one way. */
export interface AutoPlayHooks extends Partial<CasterHooks> {
  now(): number;
  worldId(): number;
  inDuel(): boolean;
  /** 2026-12-10 (custom, the owner's request): the own account is an Event GM's, which may not use Auto Play. */
  eventGm?(): boolean;
  alive(): boolean;
  gauges(): Gauges;
  inventory(): ReadonlyMap<number, InventoryItem> | null;
  cooldownLeft(itemId: number): number;
  /** `ItemUse.use(objectId, 'bar')`: every Neuz refusal still applies. */
  useItem(objectId: number): boolean;
  /** A system-colour chat line. */
  say(text: string): void;
  /** Keeps the settings (per character). */
  save(s: AutoPlaySettings): void;
  // the farm bot (M2)
  self(): TargetMover | undefined;
  movers(): Iterable<TargetMover>;
  rankOf(m: TargetMover): number;
  attackable(m: TargetMover): boolean;
  isPlayer(objectId: number): boolean;
  /** The party's object ids (in view). */
  partyIds(): ReadonlySet<number>;
  flying(): boolean;
  /** As a double click on the monster: `AttackLoop.onMoverPressed(id, now, true)`. */
  engage(objectId: number): void;
  /** The attack loop's focus, or null. */
  focusId(): number | null;
  /** `OwnMover.walkTo`: a straight walk. */
  walkTo(pos: Vec3): void;
  /** `ItemActions.pick(id, now)`: walk to the item and pick it up. */
  pick(objectId: number): boolean;
  /** Whether the ground item is still there. */
  itemThere(objectId: number): boolean;
  bagFull(): boolean;
  holdsWand(): boolean;
  /** The attack button held (true) or let go (false): a wand's full-charge shots. */
  wandHold(on: boolean): void;
  /** A short alert sound (when the sound is on). */
  alert(): void;
  /** The page's title marks the stop while the tab is hidden. */
  flashTitle(reason: string): void;
  // the auto skills and buffs (M3)
  /** The task bar's Action Slot holds a skill. */
  actionSlotHasSkills(): boolean;
  /** An Action Slot chain runs, or a skill waits for the server (`execute`, `pending`). */
  chainBusy(): boolean;
  /** `SkillUse.useActionSlot()`, as the C key. */
  useActionSlot(): void;
  /** `SkillUse.useSlot(skillIndex)`: on the target, or on oneself for a skill on oneself. */
  useSkill(skillIndex: number): void;
  /** The skill slot holds a learned skill that Auto Play uses (2026-11-30, blinkpool: not Blinkpool, `autoPlayUses`). */
  skillKnown(skillIndex: number): boolean;
  /** The own MP and FP pay for it at its level. */
  skillCostOk(skillIndex: number): boolean;
  /** Its cooldown at its level (ms). */
  skillCooldownMs(skillIndex: number): number;
  /** The own buffs now. */
  buffs(): readonly BuffShown[];
  /** The own player stands (no walk). */
  standing(): boolean;
  /** The skill id in a skill slot (what a skill's buff is keyed by). */
  buffSkillId(skillIndex: number): number | undefined;
  // phone and AFK (M4)
  /** Keep the screen on (Wake Lock) while the farm bot runs. */
  keepAwake(on: boolean): void;
  /** Lets go of the attack loop's target and its auto attack (as Escape: the focus, the walk to it). */
  disengage(): void;
  // 2026-11-17 (owner): smarter farming
  /** A monster's kind (`added.index`), for the chosen kinds. */
  indexOf(m: TargetMover): number;
  /** Whether an object stands on the straight line from the own player to the monster (`sightBlocked`). */
  lineBlocked(m: TargetMover): boolean;
  // 2026-11-17 (owner): Support mode
  /** The partner (by player id) in view: its HP, place, death and buffs; null when out of view. */
  partner(playerId: number): SupportInput['partner'];
  /** A skill slot cast on a mover (the partner, or oneself): the focus set to it, then `SkillUse.useSlot`. */
  castOn(skillIndex: number, objectId: number): void;
  /** V15's walk to a mover, with no attack (`AttackLoop.followTo`). */
  follow(objectId: number): void;
  /**
   * 2026-11-30 (fly-follow): the screen's follow (social/follow.ts, the player menu's Follow) on the partner, which flies
   * after them, takes off under them and lands by them; null lets go of it (only of the one this hook started).
   */
  followInAir(objectId: number | null): void;
  /** The slot of the resurrection skill, or null when not learned. */
  resurrectSkill(): number | null;
  /**
   * 2026-12-02 (autoplay-rm): the catalog row of the skill in a slot (its id, name, `dwExeTarget`, `dwUseChance`), for
   * where its effect lands (`skillReach`: a party skill reaches party members near the caster only); undefined for none.
   */
  supportSkill(skillIndex: number): { id: number; name: string; exeTarget: number; useChance: number } | undefined;
  // 2026-11-17 (owner): the weekly hours, counted by the web service (usageLimit.ts)
  /** Minutes left this week; null: no limit, or not known (nothing held back). */
  usageLeftMin(): number | null;
  /** Running time for the server's count: `ms` ran since the last tick (a minute, or the part-minute at a stop). */
  usageTick(ms: number): void;
  // 2026-12-16 (autoplay-perin): the auto convert; left out (the town bots): nothing is converted
  /** The carried penya. */
  gold?(): number;
  /** The bag's Penya -> Perin uses left today: a count, null for no limit, undefined while the World has not said. */
  perinUsesLeft?(): number | null | undefined;
  /** Sends the bag button's convert; false, nothing sent, while the World would drop it (a trade, a shop). */
  convertPenya?(): boolean;
}

export type FarmState = 'off' | 'running' | 'stopped';
export type FarmPhase = 'seeking' | 'fighting' | 'looting' | 'buffing' | 'returning' | 'supporting' | 'healing' | 'following';
/** 2026-11-17 (owner): the partner out of view this long stops Support mode (ms). */
const PARTNER_GONE_MS = 10_000;
/** 2026-11-17 (owner): the weekly hours are ticked once a minute while the farm bot or Support mode runs (ms). */
const USAGE_TICK_MS = 60_000;
/** 2026-12-16 (autoplay-perin): a convert after which the penya did not move (no bag room) is tried again after this (ms). */
export const PENYA_AGAIN_MS = 60_000;
/** `PERIN_VALUE` (Resource/define.h): a convert that went through took at least this. */
const PERIN_PENYA = 100_000_000;

const ROW_NAMES: Record<GaugeRow, string> = { hp: 'HP', mp: 'MP', fp: 'FP' };
/** The values of the spec (6.3, 6.5). */
const SCAN_MS = 500;
const ENGAGE_AGAIN_MS = 500;
const WALK_AGAIN_MS = 1000;
const STUCK_SKIP_MS = 60_000;
const STUCK_IN_ROW = 3;
const HOME_RANGE = 3;
const LEASH_EXTRA = 5;
const HITTING_US_MS = 5000;
const LOOT_RANGE = 5;
const LOOT_AFTER_KILL_MS = 3000;
const LOOT_GIVE_UP_MS = 6000;
const LOOT_SKIP_MS = 180_000;
/** After a chain ends or a skill is answered, this long before the next skill (ms, spec 6.4). */
const CAST_GAP_MS = 1000;
/**
 * 2026-12-15 (autoplay-casters): a staff's or wand's cast is no standstill for at most this long since it was asked for or
 * the World began it: the Action Slot's cast times run all up front (`GetQueueCastingTime`), 7 s and more (ms).
 */
const CASTING_MOST_MS = 15_000;
/** No answer from the server: try again after this long (ms). */
const CAST_SAFETY_MS = 5000;
/**
 * 2026-12-02 (resurrection-confirm): after a Resurrection the World took, Support leaves the dead partner this long to answer
 * the confirm box it opens on them (the World asks once and ignores more casts until they answer, `Ctrl.cpp:806`; each one
 * would only cost MP), and to get up (ms).
 */
export const RESURRECT_AGAIN_MS = 10_000;
/** A buff item's buff is looked for this long after its use; none: the entry is skipped (ms). */
const ITEM_BUFF_SEEN_MS = 3000;
/**
 * 2026-12-03 (autoplay-support-16, owner: an FSRM "always spam buff the first buff on the slot"): the World puts a skill's
 * buff on at the cast's hit (`OnMagicSkill`, `ApplySkill`), after the casting time (1 s for every Assist and Ringmaster
 * buff, 5 s for the longest of V15) and the release, well after its USESKILL answer; the next decision came 1 s after the
 * answer (CAST_GAP_MS), saw the buff still missing and cast the same slot again. A buff the World took waits this long
 * to show (the next slots go meanwhile); not shown by then, it may be cast again, and after FAILS_TO_SKIP such casts in a
 * row its slot is skipped for the run, said once (ms).
 */
export const BUFF_LANDS_MS = 8000;
/** 2026-11-17 (owner, "avoid obstacles"): no step closer and no attack for this long, still farther than SIDE_FAR: blocked (ms). */
const BLOCKED_MS = 1500;
/** Farther than this from the target the bot walks; nearer, a standstill is a fight, not an obstacle (m). */
const SIDE_FAR = 4;
/** A side step: this far across the line to the target (m), for this long (ms), at most SIDE_STEPS times a target. */
const SIDE_STEP = 4;
const SIDE_STEP_MS = 1200;
const SIDE_STEPS = 2;
/** A move of this much is a step closer (or away): the bot is not blocked (m). */
const MOVED = 0.3;

/** 2026-12-03 (autoplay-support-16): a buff awaited (`AutoPlay.landing`): the skill slot's on the mover. */
const landingKey = (skillIndex: number, targetId: number): string => `${skillIndex}@${targetId}`;

export class AutoPlay {
  private readonly pacer = new PotionPacer();
  /** The rows whose "no items left" line was said, until their item is back in the bag. */
  private readonly emptySaid = new Set<GaugeRow>();
  /** Items used by the auto pots since the page loaded the world. */
  potionsUsed = 0;

  farm: FarmState = 'off';
  /** Which mode runs (or ran last): the farm bot or Support mode (2026-11-17). */
  mode: 'farm' | 'support' = 'farm';
  /** Since when the partner is out of view, or null. */
  private partnerLostSince: number | null = null;
  /** 2026-11-30 (fly-follow): Support follows the partner with the screen's follow (`followInAir`). */
  private airFollow = false;
  /** 2026-12-02 (autoplay-rm): the party-skill slots whose "party members only" line was said this run. */
  private readonly partyOnlySaid = new Set<number>();
  /** 2026-12-16 (autoplay-perin): the convert sent and not seen in the penya yet. */
  private penyaSent: { gold: number; at: number } | null = null;
  /** "No uses left today" was said this run. */
  private penyaOutSaid = false;
  /** The last weekly-hours tick (2026-11-17). */
  private lastUsageTick = 0;
  phase: FarmPhase = 'seeking';
  lastStop: string | null = null;
  stats = new AutoPlayStats(0);
  /** Looting stopped: the bag is full. */
  bagIsFull = false;

  private anchor: Vec3 = [0, 0, 0];
  private startedAt = 0;
  private target: number | null = null;
  private lastEngage = -Infinity;
  /** 2026-11-17: the side steps around an obstacle: where the bot last moved from, when, how many for this target. */
  private stillAt: Vec3 = [0, 0, 0];
  private stillSince = 0;
  private sideSteps = 0;
  private sideUntil = 0;
  private lastWalk = -Infinity;
  private nextScan = 0;
  private stuckInRow = 0;
  private returning = false;
  private wandHeld = false;
  private readonly skip = new SkipList();
  private readonly lootSkip = new SkipList();
  private readonly stuck = new StuckWatch();
  private readonly fighting = new OthersFighting();
  private readonly hittingUs = new Map<number, number>();
  private lastKill: { pos: Vec3; at: number } | null = null;
  private loot: Array<{ id: number; pos: Vec3 }> = [];
  private looting: { id: number; since: number } | null = null;
  private readonly timers: SkillTimers;
  /** No skill, chain or buff is cast before this (ms). */
  private castWait = -Infinity;
  /** A buff was cast and has not been answered: the bot stands. */
  private buffing = false;
  /** The last skill the bot cast by itself, for a refusal without a skill (CLEAR_USESKILL). */
  private lastSkill: number | null = null;
  /** 2026-12-20: the last ready skill the World took, whose next in the list is up (`inTurn`). */
  private lastReady: number | null = null;
  /** 2026-12-02 (resurrection-confirm): the Resurrection slot cast and not answered yet, and no other before this (ms). */
  private resurrectCast: number | null = null;
  private resurrectHold = -Infinity;
  /** A buff item used, whose buff should show by `at` + ITEM_BUFF_SEEN_MS. */
  private itemBuff: { index: number; at: number } | null = null;
  /** Buff items that showed no buff: skipped while this controller lives. */
  private readonly noBuffItems = new Set<number>();
  /** 2026-11-30 (blinkpool): the bot's own casts the client refused in a row, by skill slot, until the server takes one. */
  private readonly clientFails = new Map<number, number>();
  /** 2026-11-30 (blinkpool): skill slots refused FAILS_TO_SKIP times in a row: never cast again this run. */
  private readonly failedSkills = new Set<number>();
  /** 2026-12-03 (autoplay-support-16): the buff slot cast last and on whom, until the server answers it. */
  private buffCast: { skillIndex: number; targetId: number } | null = null;
  /** 2026-12-03: the buffs the World took that have not shown yet (`landingKey`), and since when (BUFF_LANDS_MS). */
  private readonly landing = new Map<string, { skillIndex: number; targetId: number; at: number }>();
  /** 2026-12-03: the buff slots taken and never shown, in a row (FAILS_TO_SKIP of them skip the slot). */
  private readonly noShows = new Map<number, number>();
  /** 2026-12-15 (autoplay-casters): the last cast asked for or begun (ms), and whether the World has answered it. */
  private castAt = -Infinity;
  private castAnswered = true;
  /** The last cast is neither answered nor under way since then (ms): the client dropped it. */
  private castIdleSince: number | null = null;
  /** Casts refused in a row with a staff or a wand. */
  private refusals = 0;
  /** The target was engaged as a caster (no normal attack), and a staff's normal attack turned on since. */
  private engagedAsCaster = false;
  private normalOn = false;
  /** An error inside Auto Play (WorldScreen reports it once). */
  onError: (error: unknown) => void = () => {};

  constructor(private readonly hooks: AutoPlayHooks, public settings: AutoPlaySettings) {
    this.timers = new SkillTimers((i) => hooks.skillCooldownMs(i));
  }

  /** The window changed `settings`: keep them. */
  saved(): void {
    this.hooks.save(this.settings);
  }

  /**
   * custom (owner 2026-11-20): the phone Attack button's nearest monster (combat/attackNearest.ts), by the farm bot's own
   * hooks and its record of who hits what (kept whether the bot runs or not); `lineCheck` false leaves out the obstacle
   * check, for the button's enabled state each frame. Whether the button may pick at all (town, selection) is the caller's.
   */
  nearestMonster(lineCheck: boolean): TargetMover | null {
    const h = this.hooks, self = h.self();
    if (self === undefined) return null;
    const now = h.now(), party = h.partyIds();
    return pickNearest({
      self, movers: h.movers(), rankOf: (m) => h.rankOf(m), attackable: (m) => h.attackable(m),
      busy: (m) => this.othersFight(m, now, self.objectId, party), now,
      ...(lineCheck ? { blocked: (m: TargetMover) => h.lineBlocked(m) } : {}),
    });
  }

  /** Where Start was pressed (the radius is around it) while the farm bot runs; null otherwise. */
  get anchorAt(): Vec3 | null {
    return this.farm === 'running' ? this.anchor : null;
  }

  /** The ground item the farm bot is walking to, or null. */
  get lootingId(): number | null {
    return this.looting?.id ?? null;
  }

  /** Starts the farm bot where the player stands; false, with the reason said, where it may not run. */
  start(): boolean {
    const h = this.hooks;
    if (this.farm === 'running' && this.mode === 'farm') return true;
    if (this.eventGmRefused()) return false;
    const refused = farmBlocked(h.worldId(), h.inDuel(), this.settings.openWorlds) ? 'not allowed here' : h.flying() ? 'flying' : !h.alive() ? 'you died'
      : this.outOfHours() ? 'weekly limit reached' : null;
    const self = h.self();
    if (refused !== null || self === undefined) {
      h.say(`Auto Play stopped: ${refused ?? 'not allowed here'}.`);
      return false;
    }
    if (this.farm === 'running') this.dispose(); // the other mode ends quietly
    this.begin('farm', self);
    h.say('Auto Play started.');
    h.keepAwake(true);
    return true;
  }

  /**
   * 2026-11-17 (owner): Support mode: follow the partner, heal and buff them, raise them; never attack. Refused with no
   * partner, in PvP places and in a duel; dungeons allow it. 2026-11-30 (fly-follow): flying allows it (it follows).
   */
  startSupport(): boolean {
    const h = this.hooks;
    if (this.farm === 'running' && this.mode === 'support') return true;
    if (this.eventGmRefused()) return false;
    const refused = supportBlocked(h.worldId(), h.inDuel()) ? 'not allowed here' : !h.alive() ? 'you died'
      : this.outOfHours() ? 'weekly limit reached' : this.settings.support.partnerPlayerId === 0 ? 'no partner' : null;
    const self = h.self();
    if (refused !== null || self === undefined) {
      h.say(`Auto Play stopped: ${refused ?? 'not allowed here'}.`);
      return false;
    }
    if (this.farm === 'running') this.dispose();
    this.begin('support', self);
    this.phase = 'supporting';
    h.say('Support started.');
    h.keepAwake(true);
    return true;
  }

  private eventGmRefused(): boolean {
    if (this.hooks.eventGm?.() !== true) return false;
    this.hooks.say("Event GMs can't use Auto Play.");
    return true;
  }

  /** No minutes left this week (a known limit). */
  private outOfHours(): boolean {
    const left = this.hooks.usageLeftMin();
    return left !== null && left <= 0;
  }

  /**
   * 2026-11-18 (owner bug "still counting even when stopped"): the run ends: the stats' time stops, and the part-minute
   * since the last weekly tick is sent (nothing for under a second), so the server counts only time that really ran.
   */
  private endRun(): void {
    const h = this.hooks, now = h.now();
    this.stats.end(now);
    const ran = now - this.lastUsageTick;
    this.lastUsageTick = now;
    if (ran >= 1000) h.usageTick(Math.min(ran, USAGE_TICK_MS));
  }

  /** 2026-11-17 (owner): the weekly hours: a tick a minute (the time it ran); none left stops it. False when it stopped. */
  private stepUsage(): boolean {
    const h = this.hooks, now = h.now();
    if (now - this.lastUsageTick >= USAGE_TICK_MS) {
      h.usageTick(Math.min(now - this.lastUsageTick, USAGE_TICK_MS));
      this.lastUsageTick = now;
    }
    if (!this.outOfHours()) return true;
    this.stop('weekly limit reached');
    return false;
  }

  /** The AUTO button: the mode last started (the settings keep it). */
  startMode(): boolean {
    return this.settings.mode === 'support' ? this.startSupport() : this.start();
  }

  private begin(mode: 'farm' | 'support', self: TargetMover): void {
    const h = this.hooks, now = h.now();
    this.mode = mode;
    if (this.settings.mode !== mode) {
      this.settings.mode = mode;
      this.saved();
    }
    this.partnerLostSince = null;
    this.lastUsageTick = h.now();
    this.penyaSent = null;
    this.penyaOutSaid = false;
    this.farm = 'running';
    this.phase = 'seeking';
    this.lastStop = null;
    this.anchor = [...self.act.body.pos] as Vec3;
    this.startedAt = now;
    this.stats = new AutoPlayStats(now);
    this.target = null;
    this.lastEngage = this.lastWalk = -Infinity;
    this.nextScan = now;
    this.stuckInRow = 0;
    this.returning = false;
    this.skip.clear();
    this.lootSkip.clear();
    this.stuck.clear();
    this.hittingUs.clear();
    this.lastKill = null;
    this.loot = [];
    this.looting = null;
    this.castWait = -Infinity;
    this.buffing = false;
    this.resurrectCast = null;
    this.resurrectHold = -Infinity;
    this.bagIsFull = h.bagFull();
    this.castAt = -Infinity;
    this.castAnswered = true;
    this.castIdleSince = null;
    this.refusals = 0;
    this.engagedAsCaster = this.normalOn = false;
    this.clientFails.clear();
    this.failedSkills.clear();
    this.partyOnlySaid.clear();
    this.buffCast = null;
    this.landing.clear();
    this.noShows.clear();
  }

  /** Stops the farm bot and says why (once). */
  stop(reason: string): void {
    if (this.farm !== 'running') return;
    const h = this.hooks;
    this.endRun();
    this.farm = 'stopped';
    this.lastStop = reason;
    this.target = null;
    this.looting = null;
    this.letGoWand();
    this.letGoAirFollow();
    h.keepAwake(false);
    h.say(`Auto Play stopped: ${reason}.`);
    h.alert();
    h.flashTitle(reason);
  }

  /** The world goes (log out, travel): the screen may sleep again; nothing is said. */
  dispose(): void {
    if (this.farm !== 'running') return;
    this.endRun();
    this.farm = 'off';
    this.target = null;
    this.looting = null;
    this.letGoWand();
    this.letGoAirFollow();
    this.hooks.keepAwake(false);
  }

  /** Once per rules step. An error inside stops Auto Play, never the game's step. */
  step(): void {
    try {
      this.stepPots();
      if (this.farm === 'running' && this.stepUsage()) {
        this.stepPenya();
        if (this.mode === 'support') this.stepSupport();
        else this.stepFarm();
      }
    } catch (error) {
      this.failed(error);
    }
  }

  /**
   * 2026-12-16 (owner, "add autoplay instant convert penya to perin ... only works when autplay is started"): in either
   * mode, the carried penya at the threshold is sent to the World's own Penya -> Perin (`OnVipPerinConvert`, the bag's
   * button): as many Perins as the penya buys, each convert one of the day's uses. The World checks everything again.
   */
  private stepPenya(): void {
    const h = this.hooks, { convert, at } = this.settings.penya;
    if (!convert || h.gold === undefined || h.convertPenya === undefined) return;
    const gold = h.gold(), now = h.now(), sent = this.penyaSent;
    if (sent !== null) {
      if (gold <= sent.gold - PERIN_PENYA) this.penyaSent = null;
      else if (now - sent.at < PENYA_AGAIN_MS) return;
    }
    if (gold < at) return;
    if (h.perinUsesLeft?.() === 0) {
      if (!this.penyaOutSaid) h.say('Auto convert: no Penya to Perin uses left today.');
      this.penyaOutSaid = true;
      return;
    }
    if (h.convertPenya()) this.penyaSent = { gold, at: now };
  }

  onEvent(e: AutoPlayEvent): void {
    try {
      this.handle(e);
    } catch (error) {
      this.failed(error);
    }
  }

  private failed(error: unknown): void {
    this.onError(error);
    try {
      this.stop('error');
    } catch {
      this.farm = 'stopped';
      this.lastStop = 'error';
    }
  }

  private handle(e: AutoPlayEvent): void {
    const h = this.hooks, now = h.now();
    if (e.kind === 'hit') {
      this.fighting.onHit(e.attackerId, e.victimId, now);
      const self = h.self();
      if (self !== undefined && e.victimId === self.objectId && !h.isPlayer(e.attackerId)) this.hittingUs.set(e.attackerId, now);
      if (self !== undefined && e.attackerId === self.objectId && e.victimId === this.target) this.stuck.attacked(now);
    }
    if (e.kind === 'swing') {
      const self = h.self();
      if (self !== undefined && e.attackerId === self.objectId && e.targetId === this.target) this.stuck.attacked(now);
    }
    if (this.farm !== 'running') return;
    this.stats.onEvent(e);
    switch (e.kind) {
      case 'kill':
        this.fighting.forget(e.targetId);
        this.hittingUs.delete(e.targetId);
        if (e.targetId === this.target) {
          this.target = null;
          this.stuck.clear();
          this.stuckInRow = 0;
          this.lastKill = { pos: [...e.pos] as Vec3, at: now };
          this.letGoWand();
          // 2026-11-18 (owner): "extend radius from where the player kills the last monster"
          if (this.settings.farm.center === 'lastKill') this.anchor = [...e.pos] as Vec3;
        }
        break;
      case 'itemAppeared':
        if (this.settings.farm.loot && this.lastKill !== null && now - this.lastKill.at <= LOOT_AFTER_KILL_MS &&
          groundDistance(e.pos, this.lastKill.pos) <= LOOT_RANGE) this.loot.push({ id: e.id, pos: e.pos });
        break;
      case 'pickRefused':
        this.lootSkip.add(e.id, now, LOOT_SKIP_MS);
        this.dropLoot(e.id);
        break;
      case 'picked':
        this.dropLoot(e.id);
        break;
      case 'bagFull':
        this.bagIsFull = true;
        this.loot = [];
        this.looting = null;
        break;
      case 'bagChanged':
        if (!h.bagFull()) this.bagIsFull = false;
        break;
      case 'skillOk':
        if (this.target !== null) this.stuck.attacked(now);
        // 2026-12-02 (resurrection-confirm): the partner now has the confirm box: no Resurrection again for a while
        if (e.skillIndex === this.resurrectCast) this.resurrectHold = now + RESURRECT_AGAIN_MS;
        this.resurrectCast = null;
        // 2026-12-03 (autoplay-support-16): a buff taken: it shows at the cast's hit, not cast again before (BUFF_LANDS_MS)
        if (this.buffCast?.skillIndex === e.skillIndex) {
          const { skillIndex, targetId } = this.buffCast;
          this.landing.set(landingKey(skillIndex, targetId), { skillIndex, targetId, at: now });
          this.buffCast = null;
        }
        this.timers.ok(e.skillIndex, now);
        if (this.settings.skills.ready.includes(e.skillIndex)) this.lastReady = e.skillIndex;
        this.clientFails.delete(e.skillIndex);
        this.castAt = now;
        this.refusals = 0;
        this.answered(now);
        break;
      case 'skillRefused':
        if (this.casts() && this.buffCast === null) this.casterRefused(e.skillIndex, now);
        else this.timers.refused(e.skillIndex >= 0 ? e.skillIndex : this.lastSkill ?? -1, now);
        this.buffCast = null;
        this.answered(now);
        break;
      case 'skillFailed':
        this.clientFailed(e.skillIndex, e.name, now);
        break;
      case 'chainEnded':
        this.answered(now);
        break;
      default:
        break;
    }
    // Support mode: the partner's whispers are talk between the two, not a check
    if (this.mode === 'support' && e.kind === 'whisper' && e.from === this.settings.support.partnerName) return;
    // 2026-11-30 (fly-follow): Support follows its partner into the air (its own take-off, or the player's)
    if (this.mode === 'support' && e.kind === 'flying') return;
    const reason = stopReason(e, h.partyIds());
    if (reason !== null) this.stop(reason);
  }

  /**
   * The server answered a skill or ended a chain: the next one a second later. 2026-12-15 (autoplay-casters): with a staff
   * or a wand the second counts from the cast's first answer (`m_SkillTimer` asks no more), so the next chain goes as soon
   * as the last one ends.
   */
  private answered(now: number): void {
    if (!this.casts() || !this.castAnswered) this.castWait = now + CAST_GAP_MS;
    this.castAnswered = true;
    this.buffing = false;
  }

  /** 2026-12-15 (autoplay-casters): the farm bot fights with a staff or a wand: its skills, not its normal attack. */
  private casts(): boolean {
    return this.mode === 'farm' && this.hooks.castsSkills?.() === true;
  }

  /**
   * 2026-12-15 (autoplay-casters): a cast of a staff or a wand refused. One refusal may be told twice (its text and
   * CLEAR_USESKILL): the first counts. The first in a row is only tried again a second later; from the second on, the skill
   * (the Action Slot's first, for a chain) waits its 3 s, and the others go.
   */
  private casterRefused(skillIndex: number, now: number): void {
    if (this.castAnswered || ++this.refusals < 2) return;
    this.timers.refused(skillIndex >= 0 ? skillIndex : this.lastSkill ?? this.hooks.actionSlotSkills?.()[0] ?? -1, now);
  }

  /**
   * 2026-11-30 (blinkpool; the owner's screenshot: one refused skill's red line over and over): the client refused the
   * bot's own cast of slot `skillIndex` and sent nothing. It used to wait CAST_SAFETY_MS for an answer that never comes and
   * cast it again, for ever. Now: answered at once (the next skill a second later), this slot 3 s later, and after
   * FAILS_TO_SKIP refusals in a row, never again this run, said once. A press that is not the bot's last cast is not its own.
   */
  private clientFailed(skillIndex: number, name: string, now: number): void {
    if (skillIndex !== this.lastSkill) return;
    this.buffCast = null;
    // 2026-12-15 (autoplay-casters): an object on the line is the place's fault, not the skill's: the side step gets past it
    if (this.casts() && this.targetBehindObject()) {
      this.answered(now);
      return;
    }
    this.timers.refused(skillIndex, now);
    this.answered(now);
    const fails = (this.clientFails.get(skillIndex) ?? 0) + 1;
    this.clientFails.set(skillIndex, fails);
    if (fails < FAILS_TO_SKIP || this.failedSkills.has(skillIndex)) return;
    this.failedSkills.add(skillIndex);
    this.hooks.say(`Auto Play: ${name} cannot be used, so it is skipped.`);
  }

  private targetBehindObject(): boolean {
    for (const m of this.hooks.movers()) if (m.objectId === this.target) return this.hooks.lineBlocked(m);
    return false;
  }

  /** 2026-11-30 (blinkpool): a skill slot the bot may cast: learned, one Auto Play uses, not skipped this run. */
  private skillUsable(skillIndex: number): boolean {
    return this.hooks.skillKnown(skillIndex) && !this.failedSkills.has(skillIndex);
  }

  private dropLoot(id: number): void {
    this.loot = this.loot.filter((item) => item.id !== id);
    if (this.looting?.id === id) this.looting = null;
  }

  private letGoWand(): void {
    if (!this.wandHeld) return;
    this.wandHeld = false;
    this.hooks.wandHold(false);
  }

  /** 2026-11-30 (fly-follow): the screen's follow of the partner let go, if Support started it. */
  private letGoAirFollow(): void {
    if (!this.airFollow) return;
    this.airFollow = false;
    this.hooks.followInAir(null);
  }

  private potsAllowed(): boolean {
    const h = this.hooks;
    return this.settings.pots.enabled && h.alive() && !potsBlocked(h.worldId(), h.inDuel());
  }

  private stepPots(): void {
    if (!this.potsAllowed()) return;
    const h = this.hooks, now = h.now(), pots = this.settings.pots, inventory = h.inventory();
    for (const row of GAUGE_ROWS) {
      const set = pots.rows[row];
      if (!set.on || set.itemIndex <= 0) continue;
      if (countOf(inventory, set.itemIndex) > 0) this.emptySaid.delete(row);
      else if (!this.emptySaid.has(row)) {
        this.emptySaid.add(row);
        h.say(`Auto pots: no ${ROW_NAMES[row]} items left.`);
      }
    }
    const gauges = h.gauges();
    const pick = pickPotion(pots, gauges, inventory, (id) => h.cooldownLeft(id), this.pacer, now);
    if (!pick) return;
    // paced whether or not the use went through, so a refused item is not retried every step
    this.pacer.used(pick.row, now, gaugeOf(gauges, pick.row).value);
    if (h.useItem(pick.objectId)) {
      this.potionsUsed++;
      if (this.farm === 'running') this.stats.potionUsed();
    }
  }

  /** Whether the HP row can still heal: pots on, the row on, and its item in the bag. */
  private hpRowHasItem(): boolean {
    const pots = this.settings.pots, row = pots.rows.hp;
    return pots.enabled && row.on && countOf(this.hooks.inventory(), row.itemIndex) > 0;
  }

  private stepFarm(): void {
    const h = this.hooks, now = h.now();
    if (farmBlocked(h.worldId(), h.inDuel(), this.settings.openWorlds)) { this.stop('not allowed here'); return; }
    if (!h.alive()) return; // the died event stops it
    const stopAfter = this.settings.farm.stopAfterMin;
    if (stopAfter > 0 && now - this.startedAt >= stopAfter * 60_000) { this.stop('time limit'); return; }
    if (lowHpStop(h.gauges(), this.hpRowHasItem())) { this.stop('low HP, no potions'); return; }
    const self = h.self();
    if (self === undefined) return;
    for (const [id, at] of this.hittingUs) if (now - at > HITTING_US_MS) this.hittingUs.delete(id);
    const at = self.act.body.pos;
    this.settleLanding(now, self.objectId, (id) => (id === self.objectId ? h.buffs() : null));

    if (this.target !== null && this.fight(self, now)) return;
    if (this.hittingUs.size === 0 && this.lootStep(now)) return;
    if (this.hittingUs.size === 0 && this.buffStep(now, self.objectId)) return;

    const fromHome = groundDistance(at, this.anchor);
    // 2026-11-18 (owner): with the centre at the last kill the bot never walks back ("not go back to original position")
    const walksBack = this.settings.farm.center === 'start';
    if (this.hittingUs.size > 0 || !walksBack) this.returning = false;
    else if (this.returning || fromHome > this.settings.farm.radius + LEASH_EXTRA) {
      if (fromHome <= HOME_RANGE) this.returning = false;
      else { this.walkHome(now); return; }
    }

    if (now < this.nextScan) return;
    const party = h.partyIds();
    const next = pickTarget({
      self, anchor: this.anchor, radius: this.settings.farm.radius, movers: h.movers(), rankOf: (m) => h.rankOf(m),
      hittingUs: new Set(this.hittingUs.keys()), attackable: (m) => h.attackable(m),
      busy: (m) => this.othersFight(m, now, self.objectId, party), skip: this.skip, now,
      avoidGiants: this.settings.farm.avoidGiants, only: new Set(this.settings.farm.only), indexOf: (m) => h.indexOf(m),
      blocked: (m) => h.lineBlocked(m),
    });
    if (next === null) {
      this.nextScan = now + SCAN_MS;
      if (walksBack && fromHome > HOME_RANGE) this.walkHome(now);
      else this.phase = 'seeking';
      return;
    }
    this.target = next.objectId;
    this.stuck.choose(next.objectId, now, groundDistance(at, next.act.body.pos));
    this.stillAt = [...at] as Vec3;
    this.stillSince = now;
    this.sideSteps = 0;
    this.sideUntil = 0;
    this.engage(next.objectId, now);
  }

  /**
   * 2026-11-17 (owner): a Support step: the urgent casts first (raise the partner, heal them, heal oneself), then the own
   * buffs of the Skills tab, then the partner's buffs, then the follow; one cast at a time, each waiting for its answer.
   */
  private stepSupport(): void {
    const h = this.hooks, now = h.now();
    if (supportBlocked(h.worldId(), h.inDuel())) { this.stop('not allowed here'); return; }
    if (!h.alive()) return;
    const stopAfter = this.settings.farm.stopAfterMin;
    if (stopAfter > 0 && now - this.startedAt >= stopAfter * 60_000) { this.stop('time limit'); return; }
    const self = h.self();
    if (self === undefined) return;
    const partner = h.partner(this.settings.support.partnerPlayerId);
    if (partner === null) {
      this.partnerLostSince ??= now;
      if (now - this.partnerLostSince >= PARTNER_GONE_MS) this.stop('partner gone');
      else this.phase = 'supporting';
      return;
    }
    this.partnerLostSince = null;
    // 2026-11-30 (fly-follow): CUSTOM, with either of the two flying, Support only follows, with the screen's follow (its
    // flight, its take-off under the partner, its landing by them): no skill goes in the air (skills/skillUse.ts refuses a
    // flier), and a partner in the air travels rather than fights. Both on the ground again, it lets go and works as before
    if (h.flying() || partner.flying === true) {
      this.airFollow = true;
      h.followInAir(partner.objectId);
      this.phase = 'following';
      return;
    }
    this.letGoAirFollow();
    // 2026-12-02 (autoplay-rm): where each skill lands (a party skill: party members near the caster only), the own buffs
    // (a skill on oneself in the partner's list), and who is in the own party
    const g = h.gauges(), party = h.partyIds();
    const input: SupportInput = {
      self: { objectId: self.objectId, hp: g.hp, maxHp: g.maxHp, pos: self.act.body.pos, buffs: h.buffs(), inParty: party.size > 0 },
      partner: { ...partner, inParty: party.has(partner.objectId) }, settings: this.settings.support,
      ready: (i) => this.skillUsable(i) && h.skillCostOk(i) && this.timers.ready(i, now),
      usable: (i) => this.skillUsable(i),
      reach: (i) => skillReach(h.supportSkill(i)),
      // 2026-12-02 (resurrection-confirm): none while the partner has a Resurrection's box to answer
      resurrectSkill: now < this.resurrectHold ? null : h.resurrectSkill(), buffSkillId: (i) => h.buffSkillId(i),
      // 2026-12-03 (autoplay-support-16): a buff taken and not shown yet is not cast again; the next slot goes
      landing: (i, targetId) => this.landing.has(landingKey(i, targetId)),
    };
    this.settleLanding(now, self.objectId,
      (id) => (id === self.objectId ? input.self.buffs ?? [] : id === partner.objectId && !partner.dead ? partner.buffs : null));
    this.sayPartyOnly(input);
    const action = pickSupportAction(input);
    const canCast = now >= this.castWait && !h.chainBusy();
    if (action.kind === 'cast' && action.why !== 'buff') {
      this.phase = 'healing';
      if (canCast) {
        this.resurrectCast = action.why === 'resurrect' ? action.skillIndex : null;
        this.cast(now, () => h.castOn(action.skillIndex, action.targetId), action.skillIndex);
      }
      return;
    }
    // 2026-12-02 (autoplay-rm): a heal for someone hurt waits (MP, timer, range): no own buff takes its MP or its cast
    // 2026-12-03 (autoplay-support-16): the own buffs cast on oneself (`aimSelf`), the partner being the focus here
    if (this.buffStep(now, self.objectId, !healWaiting(input), true)) return;
    if (action.kind === 'cast') {
      this.phase = 'buffing';
      if (canCast) this.cast(now, () => h.castOn(action.skillIndex, action.targetId), action.skillIndex, action.targetId);
      return;
    }
    if (action.kind === 'follow') {
      this.phase = 'following';
      if (now - this.lastWalk >= WALK_AGAIN_MS) {
        this.lastWalk = now;
        h.follow(action.targetId);
      }
      return;
    }
    this.phase = 'supporting';
  }

  /**
   * 2026-12-02 (autoplay-rm): a learned party skill in the Support lists while the partner is out of the own party reaches
   * no one but the party (Geburah Tiphreth, Heal Rain, Circle Healing): Support passes it over, and says so once a run.
   */
  private sayPartyOnly(input: SupportInput): void {
    for (const i of partyOnlySlots(input)) {
      if (this.partyOnlySaid.has(i) || !this.skillUsable(i)) continue;
      this.partyOnlySaid.add(i);
      const name = this.hooks.supportSkill(i)?.name ?? 'A party skill';
      const partner = this.settings.support.partnerName || 'your partner';
      this.hooks.say(`Auto Play: ${name} reaches party members only, so it waits until ${partner} is in your party.`);
    }
  }

  /** The current target: keep at it; false when it is gone or given up. */
  private fight(self: TargetMover, now: number): boolean {
    const h = this.hooks, id = this.target!;
    let target: TargetMover | undefined;
    for (const m of h.movers()) if (m.objectId === id) { target = m; break; }
    if (target === undefined || !h.attackable(target)) {
      this.target = null;
      this.stuck.clear();
      this.letGoWand();
      return false;
    }
    // 2026-12-15 (autoplay-casters, owner: "Elementor and Psykeeper auto always stopping and turning to normal attacks"): a
    // caster stands far off with no hit until its cast times are over: that was taken for an obstacle after 1.5 s (a side
    // step, which ends the cast and the chain) and for a stuck target after 5 s. Casting is neither
    const caster = this.casts();
    if (caster && now - this.castAt < CASTING_MOST_MS && h.casting?.() === true) {
      this.stillSince = now;
      if (!this.stuck.onTheWay) this.stuck.attacked(now);
    }
    // a wand's normal shot charges for 1.6 s (`MAX_POWER_GAUGE`): the side step let it go each time just before it went
    if (caster && this.wandHeld && !h.lineBlocked(target)) this.stillSince = now;
    // 2026-11-30 (autoplay-target): a step closer on the way keeps the target (the 5 s rule counts from it)
    this.stuck.approach(groundDistance(self.act.body.pos, target.act.body.pos), now);
    if (this.stuck.onTheWay && this.leaveOnTheWay(self, target, now)) {
      this.target = null;
      this.stuck.clear();
      this.letGoWand();
      h.disengage();
      return false;
    }
    if (this.stuck.stuck(now)) {
      this.skip.add(id, now, STUCK_SKIP_MS);
      this.target = null;
      this.stuck.clear();
      this.letGoWand();
      h.disengage(); // else V15's auto attack goes on chasing it
      if (++this.stuckInRow >= STUCK_IN_ROW) {
        this.stuckInRow = 0;
        this.returning = true;
      }
      return false;
    }
    this.phase = 'fighting';
    if (this.sideStep(self, target, now)) return true;
    if (h.focusId() !== id) {
      if (now - this.lastEngage >= ENGAGE_AGAIN_MS) this.engage(id, now);
      return true;
    }
    if (caster) {
      this.casterStep(target, now);
      return true;
    }
    if (this.engagedAsCaster) this.engage(id, now); // the staff was changed for another weapon: its auto attack on
    if (this.skillStep(now)) return true;
    // not while a fired skill waits for its answer: the press would drop it (clearCmd, worldPressed)
    if (h.holdsWand() && !this.wandHeld && !h.chainBusy() && now >= this.castWait) {
      this.wandHeld = true;
      h.wandHold(true);
    }
    return true;
  }

  /** Whether another player's fight keeps us off `m`; never the World Boss, which is everyone's (owner 2026-12-25). */
  private othersFight(m: TargetMover, now: number, us: number, party: ReadonlySet<number>): boolean {
    return this.hooks.indexOf(m) !== WORLD_BOSS && this.fighting.busy(m, now, us, party, (id) => this.hooks.isPlayer(id));
  }

  /**
   * 2026-11-30 (autoplay-target, owner bug "autoplay will change target while you are on the way to that enemy"): on the
   * way (no attack of ours on the target yet) it is let go, with no skip, only when another player claims it, it strays
   * past the radius and the leash's 5 m, or another monster hits us (self-defence: `pickTarget` takes that one next, so
   * there is no back and forth). Once our attack has landed, the fight goes on as before.
   */
  private leaveOnTheWay(self: TargetMover, target: TargetMover, now: number): boolean {
    const h = this.hooks;
    if (this.othersFight(target, now, self.objectId, h.partyIds())) return true;
    if (groundDistance(this.anchor, target.act.body.pos) > this.settings.farm.radius + LEASH_EXTRA) return true;
    if (this.hittingUs.size === 0 || this.hittingUs.has(target.objectId)) return false;
    for (const m of h.movers()) {
      if (m.objectId !== self.objectId && m.kind === 'monster' && this.hittingUs.has(m.objectId) && h.attackable(m)) return true;
    }
    return false;
  }

  /** A ready skill, else the Action Slot, on the target; false when none goes now. */
  private skillStep(now: number): boolean {
    const h = this.hooks, skills = this.settings.skills;
    if (now < this.castWait || h.chainBusy()) return false;
    const ready = pickReadySkill(inTurn(skills.ready, this.lastReady), this.timers, (i) => h.skillCostOk(i), (i) => this.skillUsable(i), now);
    if (ready !== null) {
      this.cast(now, () => h.useSkill(ready), ready);
      return true;
    }
    if (skills.actionSlot && h.actionSlotHasSkills()) {
      this.cast(now, () => h.useActionSlot(), null);
      return true;
    }
    return false;
  }

  /**
   * 2026-12-15 (autoplay-casters): a step of the fight with a staff or a wand: skill after skill, the normal attack only
   * with none to cast (none set or usable, no MP for any). The ready skills first, then the Action Slot; its
   * first skill cooling down or not paid for, which the World answers by refusing the whole chain, the next one of it that
   * can go is cast by itself.
   * 2026-12-16 (owner: "Still doing basic attacks"): every skill cooling down is waited for as well. The big spells alone
   * (Meteo Shower, Blizzard) are off together for 10 to 15 s, with Activition too, and the bot ran in and swung till then.
   */
  private casterStep(target: TargetMover, now: number): void {
    const id = target.objectId, h = this.hooks, skills = this.settings.skills, busy = h.castUnderWay?.() ?? h.chainBusy();
    if (busy || this.castAnswered) this.castIdleSince = null;
    else this.castIdleSince ??= now;
    // asked for, not under way and not answered: dropped by the client (the target died, a swing was on, its skill timer)
    if (this.castIdleSince !== null && now - this.castIdleSince >= CAST_GAP_MS) {
      this.castWait = Math.min(this.castWait, now);
      this.castAnswered = true;
      if (h.chainBusy()) this.engage(id, now); // the press ends the Action Slot that was asked for
    }
    if (busy || h.chainBusy() || now < this.castWait) return;
    const slot = skills.actionSlot ? h.actionSlotSkills?.() ?? [] : [];
    let next: number | null = null, waiting = false, cooling = false;
    for (const i of [...inTurn(skills.ready, this.lastReady), ...slot]) {
      if (i < 0 || !this.skillUsable(i) || !this.payable(i)) continue;
      const cooldown = h.skillLeftMs?.(i) ?? 0;
      if (cooldown <= 0 && this.timers.ready(i, now)) { next = i; break; }
      waiting = true;
      cooling ||= cooldown > 0;
    }
    if ((next !== null || waiting) && this.normalOn) {
      this.normalOn = false;
      h.normalAttack?.(false);
    }
    if (next !== null) {
      const chain = !skills.ready.includes(next) && next === slot[0], skill = next;
      this.cast(now, () => (chain ? h.useActionSlot() : h.useSkill(skill)), chain ? null : skill);
    } else if (waiting) {
      this.letGoWand();
      // a cooldown is no standstill; a refused skill's 3 s are (the 5 s rule then leaves the target), and so is an object
      if (cooling && !h.lineBlocked(target)) {
        this.stillSince = now;
        this.stuck.hold(now);
      }
    } else {
      if (!h.holdsWand()) {
        if (!this.normalOn) h.normalAttack?.(true);
        this.normalOn = true;
      } else if (!this.wandHeld) {
        this.wandHeld = true;
        h.wandHold(true);
      }
    }
  }

  private payable(skillIndex: number): boolean {
    return this.hooks.skillPayable?.(skillIndex) ?? this.hooks.skillCostOk(skillIndex);
  }

  /**
   * Casts (a wand's held press let go first: a press during a chain ends it) and waits for the server's answer.
   * 2026-12-03 (autoplay-support-16): `buffOn`, the mover a buff cast is for (its buff is then awaited there, `landing`).
   */
  private cast(now: number, use: () => void, skill: number | null, buffOn: number | null = null): void {
    this.letGoWand();
    this.lastSkill = skill;
    this.buffCast = skill !== null && buffOn !== null ? { skillIndex: skill, targetId: buffOn } : null;
    this.castWait = now + CAST_SAFETY_MS;
    this.castAt = now;
    this.castAnswered = false;
    this.castIdleSince = null;
    use();
  }

  /**
   * 2026-12-03 (autoplay-support-16): the buffs the World took, looked for on their movers (`buffsOn`: its buffs, or null
   * when it is out of view or dead, which says nothing): shown, the wait is over; not shown in BUFF_LANDS_MS, the slot may
   * be cast again, and after FAILS_TO_SKIP such casts in a row it is skipped for the run, said once.
   */
  private settleLanding(now: number, selfId: number, buffsOn: (objectId: number) => readonly BuffShown[] | null): void {
    for (const [key, { skillIndex, targetId, at }] of this.landing) {
      const id = this.hooks.buffSkillId(skillIndex), buffs = buffsOn(targetId);
      if (id === undefined || buffs === null) {
        this.landing.delete(key);
        continue;
      }
      if (!skillBuffDue(buffs, id)) {
        this.landing.delete(key);
        this.noShows.delete(skillIndex);
        continue;
      }
      if (now - at < BUFF_LANDS_MS) continue;
      this.landing.delete(key);
      // a party skill (Geburah Tiphreth) reaches only who stands in its range at the hit: missed, it is just cast again
      if (skillReach(this.hooks.supportSkill(skillIndex)).kind === 'party') continue;
      const times = (this.noShows.get(skillIndex) ?? 0) + 1;
      this.noShows.set(skillIndex, times);
      if (times < FAILS_TO_SKIP || this.failedSkills.has(skillIndex)) continue;
      this.failedSkills.add(skillIndex);
      const name = this.hooks.supportSkill(skillIndex)?.name ?? 'A buff';
      const on = targetId === selfId ? '' : ` on ${this.settings.support.partnerName || 'your partner'}`;
      this.hooks.say(`Auto Play: ${name} showed no buff${on}, so it is skipped.`);
    }
  }

  /**
   * Between fights: the first buff of the list that is missing or ending, standing still; true while one is cast.
   * 2026-12-02 (autoplay-rm): `castNew` false only waits for a buff already cast (Support holding the buffs for a heal).
   * 2026-12-03 (autoplay-support-16, owner: an FSRM "always spam buff the first buff on the slot"): `aimSelf`, Support's:
   * the buff is cast on oneself (`castOn`). A skill pressed goes at the focus (`SkillUse.useSlot`), and in Support that is
   * the partner (targeted for "Use target", and by each cast on them): Cannon Ball (`WUI_TARGETINGOBJ`, `EXT_ANOTHERWITH`)
   * went on the partner, the own buff never showed, and the first one was cast again for ever, the partner's list never
   * reached. A buff cast and not shown yet (`landing`) is not cast again; its slot `selfId`'s.
   */
  private buffStep(now: number, selfId: number, castNew = true, aimSelf = false): boolean {
    const h = this.hooks;
    if (this.buffing && now < this.castWait) { this.phase = 'buffing'; return true; }
    this.buffing = false;
    const item = this.itemBuff;
    if (item !== null && now - item.at >= ITEM_BUFF_SEEN_MS) {
      this.itemBuff = null;
      if (!itemBuffOn(h.buffs(), item.index)) {
        this.noBuffItems.add(item.index);
        h.say('Auto Play: a buff item showed no buff, so it is skipped.');
      }
    }
    const list = this.settings.skills.buffs;
    if (!castNew || list.length === 0 || now < this.castWait || h.chainBusy() || !h.standing()) return false;
    const usable = (e: BuffEntry): boolean => (e.kind === 'skill'
      ? this.skillUsable(e.index) && h.skillCostOk(e.index) && this.timers.ready(e.index, now)
        && !this.landing.has(landingKey(e.index, selfId))
      : !this.noBuffItems.has(e.index) && this.itemBuff === null && findStack(h.inventory(), e.index) !== undefined
        && h.cooldownLeft(e.index) === 0);
    const entry = pickBuff(list, h.buffs(), (e) => buffOf(e, (i) => h.buffSkillId(i)), usable, now);
    if (entry === null) return false;
    if (entry.kind === 'skill') {
      this.phase = 'buffing';
      this.buffing = true;
      this.cast(now, aimSelf ? () => h.castOn(entry.index, selfId) : () => h.useSkill(entry.index), entry.index, selfId);
      return true;
    }
    // an item: used at once (nothing answers it), its buff looked for 3 s later; the bot does not stand for it
    const stack = findStack(h.inventory(), entry.index);
    if (stack) h.useItem(stack.objectId);
    this.itemBuff = { index: entry.index, at: now };
    this.castWait = now + CAST_GAP_MS;
    return true;
  }

  /**
   * 2026-11-17 (owner, "avoid obstacles"): FlyffWeb walks in straight lines, so an object between the bot and its target
   * stops it. Still farther than 4 m, with no step and no attack for 1.5 s, it lets the target go, steps 4 m across the
   * line (one side, then the other), and after 1.2 s goes at it again; at most twice a target, then the 5 s rule
   * chooses another. True while a side step runs.
   */
  private sideStep(self: TargetMover, target: TargetMover, now: number): boolean {
    const h = this.hooks, at = self.act.body.pos, to = target.act.body.pos;
    if (this.sideUntil > 0) {
      if (now < this.sideUntil) return true;
      this.sideUntil = 0;
      this.stillAt = [...at] as Vec3;
      this.stillSince = now;
      this.engage(target.objectId, now);
      return true;
    }
    if (groundDistance(at, this.stillAt) > MOVED) {
      this.stillAt = [...at] as Vec3;
      this.stillSince = now;
      return false;
    }
    const dist = groundDistance(at, to);
    if (dist <= SIDE_FAR || this.sideSteps >= SIDE_STEPS || now - this.stillSince < BLOCKED_MS
      || now - this.stuck.lastAttack < BLOCKED_MS) return false;
    this.sideSteps++;
    const side = this.sideSteps % 2 === 1 ? 1 : -1;
    const dx = (to[0] - at[0]) / dist, dz = (to[2] - at[2]) / dist;
    this.letGoWand();
    h.disengage();
    h.walkTo([at[0] - dz * SIDE_STEP * side, at[1], at[2] + dx * SIDE_STEP * side]);
    this.sideUntil = now + SIDE_STEP_MS;
    return true;
  }

  private engage(id: number, now: number): void {
    this.lastEngage = now;
    this.phase = 'fighting';
    this.hooks.engage(id);
    // 2026-12-15 (autoplay-casters): the target only selected: a staff's auto attack would run in and swing between casts
    this.normalOn = false;
    this.engagedAsCaster = this.casts();
    if (this.engagedAsCaster) this.hooks.normalAttack?.(false);
  }

  private walkHome(now: number): void {
    this.phase = 'returning';
    if (now - this.lastWalk < WALK_AGAIN_MS) return;
    this.lastWalk = now;
    if (this.hooks.focusId() !== null) this.hooks.disengage(); // the auto attack would walk the other way each step
    this.hooks.walkTo(this.anchor);
  }

  /** Picks up the items of our last kill, one by one; false when there is nothing to pick. */
  private lootStep(now: number): boolean {
    const h = this.hooks;
    if (!this.settings.farm.loot || this.bagIsFull) return false;
    if (this.looting !== null) {
      const { id, since } = this.looting;
      if (!h.itemThere(id)) this.dropLoot(id);
      else if (now - since > LOOT_GIVE_UP_MS) {
        this.lootSkip.add(id, now, LOOT_SKIP_MS);
        this.dropLoot(id);
      } else {
        this.phase = 'looting';
        return true;
      }
    }
    while (this.loot.length > 0) {
      const next = this.loot[0]!;
      if (!h.itemThere(next.id) || this.lootSkip.has(next.id, now)) { this.loot.shift(); continue; }
      this.looting = { id: next.id, since: now };
      this.phase = 'looting';
      h.pick(next.id);
      return true;
    }
    return false;
  }
}
