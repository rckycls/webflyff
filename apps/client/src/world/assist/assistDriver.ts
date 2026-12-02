// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 9). The
// Assist's driver, stepped by the main's screen after Auto Play: it builds the brain's view (assistBrain.ts) from the
// Assist's session and the main's own state, carries the move out the way Auto Play's hooks do (an item from the bar, a
// skill on the focus, a walk, the revival to the lodestar), keeps the Assist's party, counts the time on the main's weekly
// Auto Play hours, and says once what the player should know (out of potions, standing by).
//
// Flying: the Assist has no flight controller, so under a main who flies it walks below them (`fly` is kept in the
// brain's move for a later version). Summon, or the main's landing, brings it back to its side.

import type { BuffShown } from '../buffs';
import type { Vec3, WorldMessage } from '@flyffweb/protocol';
import { PotionPacer, countOf } from '../autoplay/potions';
import type { GaugeRow } from '../autoplay/settings';
import { skillReach } from '../autoplay/support';
import type { SkillReach } from '../autoplay/support';
import { SkillTimers, autoPlayUses } from '../autoplay/skillTimers';
import { PartyState } from '../party/partyState';
import { Si } from '../sim/constants';
import { isDie } from '../WorldState';
import type { Mover } from '../WorldState';
import { pickAssistAction } from './assistBrain';
import type { AssistAction, AssistMover, AssistView } from './assistBrain';
import type { AssistBody } from './assistBody';
import type { AssistSettings } from './assistSettings';

/** `TID_GAME_SKILLWAITTIME` (WorldScreen's): the server's "not yet" for a skill. */
const TID_GAME_SKILLWAITTIME = 964;
/** A cast the server has not answered in this long is given up (ms). */
const CAST_WAIT_MS = 4_000;
/** A buff cast on a target is not cast on it again for this long, shown or not (ms). */
export const ASSIST_RECENT_MS = 5_000;
/** The weekly hours are ticked once a minute, with the time the Assist really worked (Auto Play's `USAGE_TICK_MS`). */
const USAGE_TICK_MS = 60_000;
/** A new walk to the main at most this often, unless it moved farther than `WALK_MOVED` (ms, m). */
const WALK_EVERY_MS = 800;
const WALK_MOVED = 1.5;
/** The Assist walks to this far short of the main (m). */
const WALK_SHORT = 2;

/**
 * `dwExeTarget` values of attack skills (`Resource/define.h:41-56`): EXT_MAGICSHOT 3, EXT_MAGICATK 4, EXT_AROUNDATK 11,
 * EXT_MAGICATKSHOT 14, EXT_MENTALATK 15, EXT_MELEEATKSHOT 16, EXT_MELEEATK 17, EXT_RANGEATK 18.
 */
const ATTACK_EXT: ReadonlySet<number> = new Set([3, 4, 11, 14, 15, 16, 17, 18]);

/** A skill the Assist may cast: one Auto Play uses (not Blinkpool) and no attack (the Assist never fights). */
export function assistUses(skill: { useChance: number; exeTarget: number } | undefined): boolean {
  return skill !== undefined && autoPlayUses(skill) && !ATTACK_EXT.has(skill.exeTarget);
}

export const STAND_BY_TEXT = 'Your weekly Auto Play hours are used up: your Assist stands by.';
export const BACK_TO_WORK_TEXT = 'Your Assist is back at work.';
export const outOfText = (name: string): string => `Your Assist is out of ${name}.`;

/** The main as its own screen sees it. */
export interface AssistMainView {
  objectId: number;
  playerId: number;
  worldId: number;
  hp: number;
  maxHp: number;
  pos: Vec3;
  dead: boolean;
  flying: boolean;
  buffs: readonly BuffShown[];
}

export interface AssistDriverDeps {
  body(): AssistBody | undefined;
  supportPlayerId(): number;
  settings(): AssistSettings;
  /** The main, or undefined while its world loads. */
  main(): AssistMainView | undefined;
  /** The page's weekly Auto Play limit, signed in with the main (`autoPlayLimit`). */
  limit: { leftMin(): number | null; tick(ms: number): void };
  notice(text: string): void;
}

export class AssistDriver {
  /** The Assist's own party (its session's party messages). */
  readonly party: PartyState;
  /** What the window shows: working, standing by, or idle (dead, or the main away). */
  state: 'working' | 'standBy' | 'idle' = 'idle';
  private readonly pacer = new PotionPacer();
  private readonly timers: SkillTimers;
  private readonly recent = new Map<string, number>();
  private deadSince: number | null = null;
  private townAsked = false;
  private castUntil = -Infinity;
  private lastSkill: number | null = null;
  private walkAt = -Infinity;
  private walkPos: Vec3 | null = null;
  private usageFrom: number | null = null;
  private wasStandBy = false;
  private readonly outOf = new Set<GaugeRow>();

  constructor(private readonly deps: AssistDriverDeps) {
    this.party = new PartyState({
      ownPlayerId: () => deps.supportPlayerId(),
      inView: (playerId) => deps.body()?.world()?.moverByPlayerId(playerId) !== undefined,
      nameInView: (playerId) => deps.body()?.world()?.moverByPlayerId(playerId)?.name ?? null,
      skillName: () => '',
      defaultName: () => 'Advance Party',
    });
    this.timers = new SkillTimers((skill) => this.levelOf(skill)?.cooldown ?? 0);
  }

  /** Every message of the Assist's session: its party, and the server's answer to its casts. */
  message(objectId: number, message: WorldMessage): void {
    this.party.apply(message);
    const self = this.deps.body()?.self();
    const refused = (message.type === 'clearUseSkill' && objectId === self?.objectId)
      || (message.type === 'definedText' && message.textId === TID_GAME_SKILLWAITTIME);
    if (refused && this.lastSkill !== null) {
      this.timers.refused(this.lastSkill, this.now());
      this.castUntil = -Infinity;
    }
  }

  /** A USESKILL the server confirmed for the Assist (`AssistBody.onOwnSkill`). */
  skillOk(skill: number): void {
    this.timers.ok(skill, this.now());
    if (skill === this.lastSkill) this.castUntil = -Infinity;
  }

  /** The Assist left or changed worlds: its moves start over. */
  reset(): void {
    this.flushUsage(this.now());
    this.castUntil = -Infinity;
    this.walkPos = null;
    this.deadSince = null;
    this.townAsked = false;
    this.state = 'idle';
  }

  /** The Assist's party is gone with its session. */
  loggedOut(): void {
    this.reset();
    this.party.reset();
  }

  /** One rules step of the main's screen. */
  step(): void {
    const body = this.deps.body(), world = body?.world(), own = body?.own(), self = body?.self();
    if (body === undefined || !body.playing || world === undefined || own === undefined || self === undefined) {
      this.state = 'idle';
      return;
    }
    const now = world.nowMs();
    const s = this.deps.settings();
    const main = this.mainInView(body);
    const left = this.deps.limit.leftMin();
    const standBy = left !== null && left <= 0;
    const dead = isDie(self);
    if (dead) this.deadSince ??= now;
    else { this.deadSince = null; this.townAsked = false; }

    const partyIds = new Set<number>();
    for (const m of this.party.members) {
      if (m.removed) continue;
      const mover = world.moverByPlayerId(m.playerId);
      if (mover !== undefined && !mover.isSelf) partyIds.add(mover.objectId);
    }
    body.stepsAlso = (m) => m.objectId === main?.objectId || partyIds.has(m.objectId);

    const view: AssistView = {
      now,
      own: { ...this.moverOf(self, now, true), dead, deadSince: this.deadSince, inParty: this.party.size() > 0 },
      gauges: { hp: own.hp, maxHp: own.maxHp(), mp: own.mp, maxMp: own.maxMp(), fp: own.fp, maxFp: own.maxFp() },
      bag: own.inventory ?? null,
      itemCooldownLeft: (itemId) => body.itemUse()?.cooldownLeft(itemId) ?? 0,
      pacer: this.pacer,
      main: main === null ? null : { ...main, inParty: this.party.isMember(main.playerId) },
      party: [...partyIds].filter((id) => id !== main?.objectId)
        .map((id) => world.movers.get(id)).filter((m): m is Mover => m !== undefined).map((m) => this.moverOf(m, now, true)),
      known: (skill) => this.slotOf(skill) >= 0,
      ready: (skill) => this.ready(skill, now),
      reach: (skill): SkillReach => skillReach(body.data.skills.get(skill)),
      resurrectSkill: this.slotOf(Si.ASS_HEAL_RESURRECTION) >= 0 ? Si.ASS_HEAL_RESURRECTION : null,
      recent: (skill, targetId) => (this.recent.get(`${skill}:${targetId}`) ?? -Infinity) > now,
      standBy,
    };
    const action = pickAssistAction(view, s);
    this.state = dead || main === null ? 'idle' : standBy ? 'standBy' : 'working';
    this.say(standBy, s, view);
    this.stepUsage(now, this.state === 'working');
    this.carryOut(action, body, view, now);
  }

  private carryOut(action: AssistAction, body: AssistBody, view: AssistView, now: number): void {
    switch (action.kind) {
      case 'pot': {
        if (body.itemUse()?.use(action.objectId, 'bar') === true) {
          this.pacer.used(action.row, now, action.row === 'hp' ? view.gauges.hp : view.gauges.mp);
        }
        return;
      }
      case 'cast': {
        if (this.busy(body, now)) return;
        const index = this.slotOf(action.skill);
        if (index < 0) return;
        body.focus()?.select(action.targetId === view.own.objectId ? null : action.targetId);
        body.skillUse()?.useSlot(index);
        this.lastSkill = action.skill;
        this.castUntil = now + CAST_WAIT_MS;
        if (action.why === 'buff') this.recent.set(`${action.skill}:${action.targetId}`, now + ASSIST_RECENT_MS);
        return;
      }
      case 'follow': {
        const own = view.own.pos, to = action.pos;
        if (this.walkPos !== null && now - this.walkAt < WALK_EVERY_MS
          && Math.hypot(to[0] - this.walkPos[0], to[2] - this.walkPos[2]) < WALK_MOVED) return;
        const dx = own[0] - to[0], dz = own[2] - to[2], length = Math.hypot(dx, dz) || 1;
        const short = Math.min(WALK_SHORT, length);
        // flying: below the main, at the Assist's own height (the walk keeps it on the ground)
        body.walkTo([to[0] + (dx / length) * short, action.fly ? own[1] : to[1], to[2] + (dz / length) * short]);
        this.walkAt = now;
        this.walkPos = [to[0], to[1], to[2]];
        return;
      }
      case 'town': {
        if (this.townAsked) return;
        this.townAsked = true;
        body.session?.sendRevivalToLodestar();
        return;
      }
      case 'stand':
        this.walkPos = null;
        return;
    }
  }

  /** The main in the Assist's world and in its view, with the main's own numbers; else null. */
  private mainInView(body: AssistBody): (AssistMover & { playerId: number }) | null {
    const main = this.deps.main();
    if (main === undefined || main.worldId !== body.worldId() || body.world()?.movers.get(main.objectId) === undefined) return null;
    return { objectId: main.objectId, playerId: main.playerId, hp: main.hp, maxHp: main.maxHp, pos: main.pos, dead: main.dead,
      buffs: main.buffs, flying: main.flying };
  }

  private moverOf(m: Mover, now: number, inParty: boolean): AssistMover {
    return { objectId: m.objectId, hp: m.hp, maxHp: m.maxHp ?? m.hp, pos: m.act.body.pos, dead: isDie(m),
      buffs: m.buffs.list(now), flying: m.act.isFlying(), inParty };
  }

  /** The Assist's skill slot holding `skill` learned, and one the Assist may use (`assistUses`); else -1. */
  private slotOf(skill: number): number {
    const body = this.deps.body();
    const index = body?.own()?.skills.findIndex((slot) => slot.skill === skill && slot.level > 0) ?? -1;
    return index >= 0 && assistUses(body?.data.skills.get(skill)) ? index : -1;
  }

  private levelOf(skill: number): { reqMp: number; reqFp: number; cooldown: number } | undefined {
    const body = this.deps.body(), index = this.slotOf(skill);
    const slot = index >= 0 ? body?.own()?.skills[index] : undefined;
    return slot === undefined ? undefined : body?.data.skills.get(skill)?.levels[slot.level - 1];
  }

  private ready(skill: number, now: number): boolean {
    const body = this.deps.body(), own = body?.own(), level = this.levelOf(skill);
    if (body === undefined || own === undefined || level === undefined || this.busy(body, now)) return false;
    return own.mp >= level.reqMp && own.fp >= level.reqFp && this.timers.ready(skill, now);
  }

  /** A cast sent and not answered, or a chain running (`chainBusy` of Auto Play's hooks). */
  private busy(body: AssistBody, now: number): boolean {
    const use = body.skillUse();
    return now < this.castUntil || (use !== undefined && (use.execute !== 0 || use.pending || use.reserved || use.commanding));
  }

  /** The notices, each once: standing by (and back), out of a potion set in its row (until the bag has it again). */
  private say(standBy: boolean, s: AssistSettings, view: AssistView): void {
    if (standBy !== this.wasStandBy) this.deps.notice(standBy ? STAND_BY_TEXT : BACK_TO_WORK_TEXT);
    this.wasStandBy = standBy;
    for (const row of ['hp', 'mp'] as const) {
      const set = s.pots[row];
      const value = row === 'hp' ? view.gauges.hp : view.gauges.mp, max = row === 'hp' ? view.gauges.maxHp : view.gauges.maxMp;
      const empty = set.on && set.itemIndex > 0 && countOf(view.bag, set.itemIndex) === 0;
      if (!empty) { this.outOf.delete(row); continue; }
      if (this.outOf.has(row) || max <= 0 || value * 100 >= max * set.below) continue;
      this.outOf.add(row);
      this.deps.notice(outOfText(this.deps.body()?.data.itemProps.get(set.itemIndex)?.name ?? 'potions'));
    }
  }

  /** The weekly hours: the working time, a tick a minute, the part-minute when it stops working (as Auto Play's `endRun`). */
  private stepUsage(now: number, working: boolean): void {
    if (!working) { this.flushUsage(now); return; }
    this.usageFrom ??= now;
    if (now - this.usageFrom >= USAGE_TICK_MS) {
      this.deps.limit.tick(Math.min(now - this.usageFrom, USAGE_TICK_MS));
      this.usageFrom = now;
    }
  }

  private flushUsage(now: number): void {
    if (this.usageFrom !== null && now - this.usageFrom >= 1000) this.deps.limit.tick(Math.min(now - this.usageFrom, USAGE_TICK_MS));
    this.usageFrom = null;
  }

  private now(): number {
    return this.deps.body()?.world()?.nowMs() ?? 0;
  }
}
