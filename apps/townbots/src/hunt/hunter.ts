// 2026-12-09 (bot service part 2; owner: "Don't use autoplay to hunt so hunting is slow and look slow when you watch
// them", "they just jump a lot on their position", "they die a lot"): a bot's hunt without Auto Play's farm bot. It
// drives the same hooks (`headlessHooks`, so it sends nothing a player could not send by hand) and takes Auto Play's
// place in the farm role (`FarmControl`). Each step, in order: the hits on it, its potion at its own HP, backing off
// from a crowd when low, its target (ranged bots step back, melee bots move round it, skills with plain hits between),
// its buffs, a gather for an area skill, the next monster (its party leader's first; never one another bot holds), and
// with none in reach a walk to another part of its field and a short stand. It never jumps.
import type { Vec3 } from '@flyffweb/protocol';
import type { AutoPlayHooks, FarmState } from '@flyffweb/client/src/world/autoplay/controller';
import { BUFF_LANDS_MS } from '@flyffweb/client/src/world/autoplay/controller';
import { buffOf, pickBuff } from '@flyffweb/client/src/world/autoplay/buffs';
import { countOf, gaugeOf, pickPotion, PotionPacer } from '@flyffweb/client/src/world/autoplay/potions';
import type { AutoPlaySettings, BuffEntry } from '@flyffweb/client/src/world/autoplay/settings';
import { FAILS_TO_SKIP, SkillTimers } from '@flyffweb/client/src/world/autoplay/skillTimers';
import { lowHpStop, stopReason } from '@flyffweb/client/src/world/autoplay/stopRules';
import type { AutoPlayEvent } from '@flyffweb/client/src/world/autoplay/stopRules';
import { groundDistance, OthersFighting, SkipList, StuckWatch } from '@flyffweb/client/src/world/autoplay/targets';
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import { farmBlocked, potsBlocked } from '@flyffweb/client/src/world/autoplay/zones';
import { between } from '../roles/types';
import type { FarmControl } from '../roles/types';
import type { Traits } from '../traits';
import type { MonsterBook } from './monsters';
import { roamPoint } from './roam';
import { awayPoint, backOff, circlePoint, Gatherer, kitePoint, pickAttack } from './tactics';
import { chooseTarget, huntable, REACH_M } from './targets';
import type { ChoiceInput, Field } from './targets';

export interface HuntSetup {
  /** The bot's account: its claims in the region's `MonsterBook`. */
  key: string;
  level(): number;
  traits: Traits;
  /** Its field; none: a circle of Auto Play's radius round where it starts. */
  field?: Field;
  /** Giants mode: bosses, mid-bosses and giants only. */
  giants?: boolean;
  monsters: MonsterBook;
  levelOf(m: TargetMover): number;
  /** A bow, wand or staff: it steps back from a monster in its face. */
  ranged: boolean;
  /** The skill ids that hit an area (`behaviour.hunt.areaSkills`). */
  areaSkills: readonly number[];
  gatherFrom: number;
  /** Its party leader's target, helped first when in reach. */
  leaderTarget?(): number | null;
  /** Where the other bots of its field stand (it roams away from them). */
  othersAt(): Vec3[];
}

/** The values of Auto Play's farm bot it keeps (controller.ts). */
const SCAN_MS = 500;
const ENGAGE_AGAIN_MS = 500;
const STUCK_SKIP_MS = 60_000;
const HITTING_US_MS = 5000;
const CAST_GAP_MS = 1000;
const CAST_SAFETY_MS = 5000;
/** A plain hit's turn: no skill before this (ms). */
const PLAIN_MS = 1500;
/** Backing off: this far (m), for this long (ms), and not again for this long after (it then fights) (ms). */
const BACK_OFF_M = 8;
const BACK_OFF_MS: [number, number] = [3000, 5000];
const BACK_OFF_AGAIN_MS = 15_000;
/** A ranged bot's step back: at most once in this long (ms), walking this long (ms). */
const KITE_AGAIN_MS = 5000;
const KITE_MOVE_MS = 1500;
/** A melee bot looks at moving round its target this often (ms), does so 1 time in 3, walking this long (ms), within 4 m. */
const CIRCLE_EVERY_MS: [number, number] = [4000, 8000];
const CIRCLE_ODDS = 1 / 3;
const CIRCLE_MOVE_MS = 900;
const CIRCLE_NEAR_M = 4;
/** A gather only above this HP %, and not again for this long after one (ms). */
const GATHER_HP = 70;
const GATHER_AGAIN_MS = 30_000;
/** A roam: arrived within this (m), given up after this long (ms); then a stand of this long (ms). */
const ROAM_ARRIVE_M = 2;
const ROAM_GIVE_UP_MS = 20_000;
const STAND_MS: [number, number] = [1000, 4000];
/** Captains, bosses, mid-bosses and giants (`RANK_*`): a kill of one is a big kill. */
const BIG_RANKS: ReadonlySet<number> = new Set([3, 4, 5, 7]);

export class Hunter implements FarmControl {
  farm: FarmState = 'off';
  private settings: AutoPlaySettings | null = null;
  private field: Field = { center: [0, 0, 0], radius: 0 };
  /** Its attack slots and its area slots (of the ready list). */
  private attacks: number[] = [];
  private areas: number[] = [];
  private target: number | null = null;
  private targetRank = 0;
  private lastEngage = -Infinity;
  private nextScan = 0;
  private readonly skip = new SkipList();
  private readonly stuck = new StuckWatch();
  private readonly others = new OthersFighting();
  private readonly hittingUs = new Map<number, number>();
  private readonly pacer = new PotionPacer();
  private readonly timers: SkillTimers;
  private castWait = -Infinity;
  /** The slot cast last (any), and the attack slot cast last (for the order). */
  private lastSkill: number | null = null;
  private lastAttack: number | null = null;
  private readonly fails = new Map<number, number>();
  private readonly failed = new Set<number>();
  /** Buff slots the World took, by when: not cast again until their buff shows or BUFF_LANDS_MS pass. */
  private readonly landing = new Map<number, number>();
  private buffing = false;
  private wandHeld = false;
  /** A step back or round the target runs until this (0: none). */
  private moveUntil = 0;
  private kiteAgainAt = 0;
  private circleAt = 0;
  private backingUntil = 0;
  private backOffAgainAt = 0;
  private gather: Gatherer | null = null;
  private gatherAgainAt = 0;
  private roam: { to: Vec3; since: number } | null = null;
  private standUntil = 0;
  private paused = false;
  private bigKills = 0;
  private levelUps = 0;
  private lastLevel: number | null = null;

  constructor(private readonly hooks: AutoPlayHooks, private readonly setup: HuntSetup, private readonly random: () => number) {
    this.timers = new SkillTimers((i) => hooks.skillCooldownMs(i));
  }

  start(settings: AutoPlaySettings): boolean {
    const h = this.hooks;
    if (this.farm === 'running') return true;
    const self = h.self();
    if (farmBlocked(h.worldId(), h.inDuel(), settings.openWorlds) || h.flying() || !h.alive() || self === undefined) return false;
    this.settings = settings;
    this.field = this.setup.field ?? { center: [...self.act.body.pos] as Vec3, radius: settings.farm.radius };
    const area = new Set(this.setup.areaSkills);
    const isArea = (slot: number): boolean => { const id = h.buffSkillId(slot); return id !== undefined && area.has(id); };
    this.areas = settings.skills.ready.filter(isArea);
    this.attacks = settings.skills.ready.filter((slot) => !isArea(slot));
    this.target = null;
    this.stuck.clear();
    this.skip.clear();
    this.hittingUs.clear();
    this.castWait = -Infinity;
    this.lastSkill = this.lastAttack = null;
    this.fails.clear();
    this.failed.clear();
    this.landing.clear();
    this.buffing = false;
    this.moveUntil = this.backingUntil = this.standUntil = 0;
    this.gather = null;
    this.roam = null;
    this.nextScan = h.now();
    this.lastLevel = this.setup.level();
    this.farm = 'running';
    return true;
  }

  stop(_reason: string): void {
    if (this.farm !== 'running') return;
    this.farm = 'stopped';
    this.drop();
    this.gather = null;
    this.roam = null;
    this.backingUntil = 0;
    this.hooks.disengage();
  }

  fighting(): boolean {
    return this.farm === 'running' && (this.target !== null || this.backingUntil > 0 || this.gather !== null || this.hittingUs.size > 0);
  }

  seeking(): boolean {
    return this.farm === 'running' && this.target === null && this.backingUntil === 0 && this.gather === null;
  }

  takeBigKills(): number {
    const n = this.bigKills;
    this.bigKills = 0;
    return n;
  }

  /** Level-ups seen since the last call (for an emote, part 2). */
  takeLevelUps(): number {
    const n = this.levelUps;
    this.levelUps = 0;
    return n;
  }

  /** A break (part 2): no new target and no roam; it still fights what hits it. */
  pause(on: boolean): void {
    this.paused = on;
    if (!on || this.farm !== 'running') return;
    this.gather = null;
    if (this.roam !== null) {
      this.roam = null;
      const self = this.hooks.self();
      if (self !== undefined) this.hooks.walkTo(self.act.body.pos);
    }
    if (this.target !== null && !this.hittingUs.has(this.target)) {
      this.drop();
      this.hooks.disengage();
    }
  }

  step(): void {
    if (this.farm !== 'running' || this.settings === null) return;
    const h = this.hooks, now = h.now();
    if (farmBlocked(h.worldId(), h.inDuel(), this.settings.openWorlds)) { this.stop('not allowed here'); return; }
    const level = this.setup.level();
    if (this.lastLevel !== null && level > this.lastLevel) this.levelUps += level - this.lastLevel;
    this.lastLevel = level;
    if (!h.alive()) return; // the died event stops it
    if (lowHpStop(h.gauges(), this.hpPotionLeft())) { this.stop('low HP, no potions'); return; }
    const self = h.self();
    if (self === undefined) return;
    for (const [id, at] of this.hittingUs) if (now - at > HITTING_US_MS) this.hittingUs.delete(id);
    this.potions(now);
    if (this.backingOff(self, now)) return;
    if (this.target !== null && this.fight(self, now)) return;
    if (this.target === null && this.hittingUs.size === 0 && !this.paused && this.buffStep(now)) return;
    if ((this.gather !== null || this.mayGather(now)) && this.gatherStep(self, now)) return;
    if (now >= this.nextScan) {
      this.nextScan = now + SCAN_MS;
      const next = this.choose(self, now);
      if (next !== null) { this.take(next, self, now); return; }
    }
    if (!this.paused) this.roamStep(self, now);
  }

  onEvent(e: AutoPlayEvent): void {
    const h = this.hooks, now = h.now(), self = h.self();
    if (e.kind === 'hit') {
      this.others.onHit(e.attackerId, e.victimId, now);
      if (self !== undefined && e.victimId === self.objectId && !h.isPlayer(e.attackerId)) this.hittingUs.set(e.attackerId, now);
      if (self !== undefined && e.attackerId === self.objectId && e.victimId === this.target) this.stuck.attacked(now);
    }
    if (e.kind === 'swing' && self !== undefined && e.attackerId === self.objectId && e.targetId === this.target) this.stuck.attacked(now);
    if (this.farm !== 'running') return;
    switch (e.kind) {
      case 'kill':
        this.others.forget(e.targetId);
        this.hittingUs.delete(e.targetId);
        if (e.targetId === this.target) {
          if (BIG_RANKS.has(this.targetRank)) this.bigKills++;
          this.drop();
          this.nextScan = now;
        }
        break;
      case 'skillOk':
        if (this.target !== null) this.stuck.attacked(now);
        if (this.buffing && e.skillIndex === this.lastSkill) this.landing.set(e.skillIndex, now);
        this.timers.ok(e.skillIndex, now);
        this.fails.delete(e.skillIndex);
        this.answered(now);
        break;
      case 'skillRefused':
        this.timers.refused(e.skillIndex >= 0 ? e.skillIndex : this.lastSkill ?? -1, now);
        this.answered(now);
        break;
      case 'skillFailed': {
        if (e.skillIndex !== this.lastSkill) break;
        this.timers.refused(e.skillIndex, now);
        this.answered(now);
        const n = (this.fails.get(e.skillIndex) ?? 0) + 1;
        this.fails.set(e.skillIndex, n);
        if (n >= FAILS_TO_SKIP) this.failed.add(e.skillIndex);
        break;
      }
      case 'chainEnded':
        this.answered(now);
        break;
      default:
        break;
    }
    const reason = stopReason(e, h.partyIds());
    if (reason !== null) this.stop(reason);
  }

  private answered(now: number): void {
    this.castWait = now + CAST_GAP_MS;
    this.buffing = false;
  }

  private hpPotionLeft(): boolean {
    const pots = this.settings!.pots, row = pots.rows.hp;
    return pots.enabled && row.on && countOf(this.hooks.inventory(), row.itemIndex) > 0;
  }

  /** Its HP potion below its own `potionAt`; MP and FP as the settings say. */
  private potions(now: number): void {
    const h = this.hooks, pots = this.settings!.pots;
    if (!pots.enabled || potsBlocked(h.worldId(), h.inDuel())) return;
    const own = { ...pots, rows: { ...pots.rows, hp: { ...pots.rows.hp, below: this.setup.traits.potionAt } } };
    const gauges = h.gauges();
    const pick = pickPotion(own, gauges, h.inventory(), (id) => h.cooldownLeft(id), this.pacer, now);
    if (pick === null) return;
    this.pacer.used(pick.row, now, gaugeOf(gauges, pick.row).value);
    h.useItem(pick.objectId);
  }

  /** Two or more on it and its HP low: away from them for a few seconds; true while it backs off. */
  private backingOff(self: TargetMover, now: number): boolean {
    if (this.backingUntil > 0) {
      if (now < this.backingUntil) return true;
      this.backingUntil = 0;
      this.backOffAgainAt = now + BACK_OFF_AGAIN_MS;
      this.nextScan = now;
      return false;
    }
    if (now < this.backOffAgainAt) return false;
    const h = this.hooks, g = h.gauges();
    const hp = g.maxHp > 0 ? (g.hp * 100) / g.maxHp : 100;
    const from: Vec3[] = [];
    for (const m of h.movers()) if (m.objectId !== self.objectId && this.hittingUs.has(m.objectId)) from.push(m.act.body.pos);
    if (!backOff(hp, from.length, this.setup.traits.backOffAt)) return false;
    this.drop();
    this.gather = null;
    this.roam = null;
    h.disengage();
    h.walkTo(awayPoint(self.act.body.pos, from, this.field, BACK_OFF_M));
    this.backingUntil = now + between(this.random, BACK_OFF_MS[0], BACK_OFF_MS[1]);
    return true;
  }

  private input(self: TargetMover, now: number): ChoiceInput {
    const h = this.hooks, party = h.partyIds(), { key, monsters } = this.setup;
    return {
      self, level: this.setup.level(), field: this.field, movers: h.movers(),
      rankOf: (m) => h.rankOf(m), levelOf: (m) => this.setup.levelOf(m), attackable: (m) => h.attackable(m),
      busy: (m) => this.others.busy(m, now, self.objectId, party, (id) => h.isPlayer(id)),
      taken: (m) => monsters.taken(key, m.objectId, m.act.body.pos, now),
      hittingUs: new Set(this.hittingUs.keys()), skip: this.skip, now,
      kinds: new Set(this.settings!.farm.only), indexOf: (m) => h.indexOf(m), blocked: (m) => h.lineBlocked(m),
      giants: this.setup.giants === true,
    };
  }

  /** The next monster: paused, only one hitting it; else its leader's target in reach, else `chooseTarget`. */
  private choose(self: TargetMover, now: number): TargetMover | null {
    const h = this.hooks, i = this.input(self, now);
    if (this.paused) {
      if (i.hittingUs.size === 0) return null;
      return chooseTarget({ ...i, movers: [...h.movers()].filter((m) => i.hittingUs.has(m.objectId)) });
    }
    const leader = this.setup.leaderTarget?.() ?? null;
    if (leader !== null && i.hittingUs.size === 0) {
      for (const m of h.movers()) {
        if (m.objectId === leader && m.kind === 'monster' && !m.flying && h.attackable(m)
          && groundDistance(self.act.body.pos, m.act.body.pos) <= REACH_M) return m;
      }
    }
    return chooseTarget(i);
  }

  private take(m: TargetMover, self: TargetMover, now: number): void {
    this.roam = null;
    this.standUntil = 0;
    this.target = m.objectId;
    this.targetRank = this.hooks.rankOf(m);
    this.moveUntil = 0;
    this.stuck.choose(m.objectId, now, groundDistance(self.act.body.pos, m.act.body.pos));
    this.setup.monsters.claim(this.setup.key, m.objectId, m.act.body.pos, now);
    this.circleAt = now + between(this.random, CIRCLE_EVERY_MS[0], CIRCLE_EVERY_MS[1]);
    this.engage(m.objectId, now);
  }

  /** The target let go: its claim released. */
  private drop(): void {
    this.setup.monsters.release(this.setup.key);
    this.target = null;
    this.stuck.clear();
    this.moveUntil = 0;
    this.letGoWand();
  }

  /** The fight on its target; false when the target was let go. */
  private fight(self: TargetMover, now: number): boolean {
    const h = this.hooks, id = this.target!;
    let target: TargetMover | undefined;
    for (const m of h.movers()) if (m.objectId === id) { target = m; break; }
    if (target === undefined || !h.attackable(target)) { this.drop(); return false; }
    const at = self.act.body.pos, to = target.act.body.pos, dist = groundDistance(at, to);
    this.stuck.approach(dist, now);
    if (this.stuck.stuck(now)) {
      this.skip.add(id, now, STUCK_SKIP_MS);
      this.drop();
      h.disengage();
      return false;
    }
    if (this.paused && !this.hittingUs.has(id)) {
      this.drop();
      h.disengage();
      return false;
    }
    this.setup.monsters.claim(this.setup.key, id, to, now);
    if (this.moveUntil > 0) {
      if (now < this.moveUntil) return true;
      this.moveUntil = 0;
      this.engage(id, now);
      return true;
    }
    if (!this.stuck.onTheWay && this.moveStep(at, to, dist, now)) return true;
    if (h.focusId() !== id) {
      if (now - this.lastEngage >= ENGAGE_AGAIN_MS) this.engage(id, now);
      return true;
    }
    this.attackStep(now);
    return true;
  }

  /** A ranged bot steps back from a monster in its face; a melee bot moves round its target now and then. */
  private moveStep(at: Vec3, to: Vec3, dist: number, now: number): boolean {
    let point: Vec3 | null = null, ms = 0;
    if (this.setup.ranged) {
      if (now >= this.kiteAgainAt) {
        point = kitePoint(at, to, this.random);
        if (point !== null) { this.kiteAgainAt = now + KITE_AGAIN_MS; ms = KITE_MOVE_MS; }
      }
    } else if (dist <= CIRCLE_NEAR_M && now >= this.circleAt) {
      this.circleAt = now + between(this.random, CIRCLE_EVERY_MS[0], CIRCLE_EVERY_MS[1]);
      if (this.random() < CIRCLE_ODDS) { point = circlePoint(at, to, this.random); ms = CIRCLE_MOVE_MS; }
    }
    if (point === null) return false;
    this.letGoWand();
    this.hooks.disengage();
    this.hooks.walkTo(point);
    this.moveUntil = now + ms;
    return true;
  }

  /** A skill (never the last one when another is ready), or a plain hit's turn. */
  private attackStep(now: number): void {
    const h = this.hooks;
    if (now < this.castWait || h.chainBusy()) return;
    // 2026-12-10 (final review): two or more on it, its area skill when ready (not only at a gather's end; not in giants mode)
    const area = this.setup.giants !== true && this.hittingUs.size >= 2 ? this.areaSlot(now) : null;
    const slot = area ?? pickAttack(this.attacks, (i) => this.usable(i, now), this.lastAttack, this.setup.traits.plainHits, this.random);
    if (slot === null) {
      this.castWait = now + PLAIN_MS;
      if (h.holdsWand() && !this.wandHeld) {
        this.wandHeld = true;
        h.wandHold(true);
      }
      return;
    }
    this.lastAttack = slot;
    this.cast(now, slot);
  }

  private usable(slot: number, now: number): boolean {
    const h = this.hooks;
    return h.skillKnown(slot) && !this.failed.has(slot) && this.timers.ready(slot, now) && h.skillCostOk(slot);
  }

  private cast(now: number, slot: number): void {
    this.letGoWand();
    this.lastSkill = slot;
    this.castWait = now + CAST_SAFETY_MS;
    this.hooks.useSkill(slot);
  }

  private letGoWand(): void {
    if (!this.wandHeld) return;
    this.wandHeld = false;
    this.hooks.wandHold(false);
  }

  private engage(id: number, now: number): void {
    this.lastEngage = now;
    this.hooks.engage(id);
  }

  /** Its own buffs (skills), standing, between fights; true while one is cast. */
  private buffStep(now: number): boolean {
    const h = this.hooks, list = this.settings!.skills.buffs.filter((e) => e.kind === 'skill');
    if (this.buffing && now < this.castWait) return true;
    this.buffing = false;
    if (list.length === 0 || now < this.castWait || h.chainBusy() || !h.standing()) return false;
    for (const [slot, at] of this.landing) if (now - at >= BUFF_LANDS_MS) this.landing.delete(slot);
    const usable = (e: BuffEntry): boolean => this.usable(e.index, now) && !this.landing.has(e.index);
    const entry = pickBuff(list, h.buffs(), (e) => buffOf(e, (i) => h.buffSkillId(i)), usable, now);
    if (entry === null) return false;
    this.buffing = true;
    this.roam = null;
    this.cast(now, entry.index);
    return true;
  }

  private areaSlot(now: number): number | null {
    return this.areas.find((slot) => this.usable(slot, now)) ?? null;
  }

  /** A gather may start: not paused nor in giants mode, no target, its level, an area skill ready, HP above 70 %. */
  private mayGather(now: number): boolean {
    if (this.paused || this.setup.giants === true || this.target !== null || now < this.gatherAgainAt) return false;
    if (this.setup.level() < this.setup.gatherFrom) return false;
    const g = this.hooks.gauges();
    if (g.maxHp <= 0 || g.hp * 100 <= g.maxHp * GATHER_HP) return false;
    return this.areaSlot(now) !== null;
  }

  /** The gather's next tag, or its blast; false when it is over (the fight goes on as usual). */
  private gatherStep(self: TargetMover, now: number): boolean {
    const h = this.hooks;
    this.gather ??= new Gatherer(this.setup.traits.gather, now);
    const i = this.input(self, now), at = self.act.body.pos;
    const candidates: TargetMover[] = [];
    for (const m of h.movers()) {
      if (m.objectId !== self.objectId && m.kind === 'monster' && h.attackable(m) && huntable(i, m, groundDistance(at, m.act.body.pos))) candidates.push(m);
    }
    const next = this.gather.next({ hittingUs: i.hittingUs, candidates, at, now });
    if (next === null) {
      this.endGather(now);
      return false;
    }
    if (next === 'blast') {
      const slot = this.areaSlot(now);
      this.endGather(now);
      const attacker = chooseTarget(i);
      if (attacker !== null) this.take(attacker, self, now);
      if (slot !== null && now >= this.castWait && !h.chainBusy()) this.cast(now, slot);
      return true;
    }
    this.roam = null;
    if (h.focusId() !== next.tag && now - this.lastEngage >= ENGAGE_AGAIN_MS) {
      const tagged = candidates.find((m) => m.objectId === next.tag);
      if (tagged !== undefined) this.setup.monsters.claim(this.setup.key, tagged.objectId, tagged.act.body.pos, now);
      this.engage(next.tag, now);
    }
    return true;
  }

  private endGather(now: number): void {
    this.gather = null;
    this.gatherAgainAt = now + GATHER_AGAIN_MS;
  }

  /** No monster in reach: a walk to another part of its field, then a short stand. */
  private roamStep(self: TargetMover, now: number): void {
    const at = self.act.body.pos;
    if (this.roam !== null) {
      if (groundDistance(at, this.roam.to) > ROAM_ARRIVE_M && now - this.roam.since < ROAM_GIVE_UP_MS) return;
      this.roam = null;
      this.standUntil = now + between(this.random, STAND_MS[0], STAND_MS[1]);
      return;
    }
    if (now < this.standUntil) return;
    const to = roamPoint(this.field, at, this.setup.othersAt(), this.random);
    this.roam = { to, since: now };
    if (this.hooks.focusId() !== null) this.hooks.disengage();
    this.hooks.walkTo(to);
  }
}
