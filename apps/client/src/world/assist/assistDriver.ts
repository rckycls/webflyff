// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 9). The
// Assist's driver, stepped by the main's screen after Auto Play: it builds the brain's view (assistBrain.ts) from the
// Assist's session and the main's own state, carries the move out the way Auto Play's hooks do (an item from the bar, a
// skill on the focus, a walk, the revival to the lodestar), keeps the Assist's party, counts the time on the main's weekly
// Auto Play hours, and says once what the player should know (standing by).
//
// Flying: the Assist has no flight controller, so under a main who flies it walks below them (`fly` is kept in the
// brain's move for a later version). Summon, or the main's landing, brings it back to its side.
//
// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). It also keeps the press queue (the
// task bar's Assist skills and quick buttons), the full rebuff rounds (after the main's revival, Rebuff All, and the timer
// of the Setup tab), Stay, the items' auto-use one at a time (each waits for its result or 3 s), the skill timers the task
// bar shows, and the Assist's status for the window (following, staying, casting X, dead, left behind).

import type { BuffShown } from '../buffs';
import type { Vec3, WorldMessage } from '@flyffweb/protocol';
import { itemBuffOn } from '../autoplay/buffs';
import { countOf, findStack } from '../autoplay/potions';
import { autoPlayUses } from '../autoplay/skillTimers';
import { PartyState } from '../party/partyState';
import { formatDefinedText } from '../hud/messages';
import { ObjSta } from '../sim/constants';
import { isDie } from '../WorldState';
import type { Mover } from '../WorldState';
import { pickAssistAction, pickAssistItem } from './assistBrain';
import type { AssistAction, AssistMover, AssistOn, AssistRoundItem, AssistView, NotReady } from './assistBrain';
import type { AssistBody } from './assistBody';
import type { AssistItemRule, AssistSettings } from './assistSettings';
import { assistItemUsable } from './assistSettings';
import { AssistSkill, assistSkillFacts, buffSides, isAssistBuff, isHostile } from './assistSkills';
import type { AssistSkillFacts } from './assistSkills';

/** `TID_GAME_SKILLWAITTIME` (WorldScreen's): the server's "not yet" for a skill. */
const TID_GAME_SKILLWAITTIME = 964;
/** A cast the server has not answered in this long past its cast time is given up (ms). */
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
/** A press not cast in this long is dropped; at most this many wait (ms, presses). */
export const PRESS_WAIT_MS = 10_000;
export const MAX_PRESSES = 4;
/** An item used waits this long at most for its result before the next (owner's call: 3 s). */
export const ITEM_WAIT_MS = 3_000;
/** After a refusal (CLEAR_USESKILL, TID_GAME_SKILLWAITTIME), this long before the skill is tried again (ms). */
const REFUSED_MS = 3_000;
/**
 * custom (owner 2026-12-08, "heal ... not work. Rebuff not working too"): a cast handed to the skill use is only done once
 * its USESKILL went out. The skill use takes it at the next step; idle again this long after with nothing sent, the cast
 * was dropped: it is tried again after `TRY_AGAIN_MS`, `MAX_TRIES` times in all, then given up with a line. A walk to the
 * target, or a skill held for the last motion's end, that lasts `TRY_STUCK_MS` counts as dropped too (ms).
 */
const TRY_SETTLE_MS = 300;
const TRY_AGAIN_MS = 1_000;
const MAX_TRIES = 3;
const TRY_STUCK_MS = 6_000;
/** A server text this soon before a CLEAR_USESKILL is the refusal's reason (the World sends both at once) (ms). */
const REFUSAL_TEXT_MS = 1_000;
/** The refusal's line when the server sent no text: its range check (`IsTargetInReach`) or a silent `DoUseSkill` fail. */
export const SERVER_REFUSED_TEXT = 'the server refused it (too far from the target, or not allowed here)';
export const NOT_CAST_TEXT = 'your Assist could not cast it';
export const NOT_IN_TIME_TEXT = 'your Assist could not cast it in time';
export const STUCK_TEXT = 'your Assist could not get to it in time';
export const HELD_TEXT = "your Assist's last skill motion did not end";

/** A line ending in a full stop, once (the game's texts often have their own). */
const sentence = (text: string): string => /[.!?]\s*$/.test(text) ? text.trim() : `${text}.`;

/** custom (owner 2026-12-08): a cast handed to the skill use, not sent yet (`AssistDriver.trying`). */
interface CastTry {
  skill: number;
  index: number;
  targetId: number;
  why: 'res' | 'heal' | 'buff' | 'press' | 'round';
  /** The press's or the round item's side, to take it off once sent. */
  on: AssistOn;
  at: number;
  tries: number;
  /** Dropped and waiting to be picked again. */
  missed: boolean;
  /** The skill use's own refusal (`SkillUse.onText`), said if it is given up. */
  reason: string | null;
}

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
export const WEARABLE_TEXT = 'Your Assist does not change its equipment.';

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
  /** custom (owner 2026-12-07): the main's focus (its current target), for Holy Cross; null for none. */
  targetId?: number | null;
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
  /** custom (owner 2026-12-07): the driver's clock (ms): `performance.now()`, which a world change does not start over. */
  clock?: () => number;
}

/** A skill's cooldown as the task bar draws it: ms left and in all; none: 0 and 0. */
export interface AssistCooldown {
  leftMs: number;
  totalMs: number;
}

/** The Assist's own skill timers, started by the server's confirmation (`SkillTimers` with the time left). */
class AssistTimers {
  private readonly until = new Map<number, { at: number; total: number }>();

  ok(skill: number, now: number, cooldownMs: number): void {
    this.until.set(skill, { at: now + Math.max(0, cooldownMs), total: Math.max(0, cooldownMs) });
  }

  refused(skill: number, now: number): void {
    const was = this.until.get(skill);
    if (was === undefined || was.at < now + REFUSED_MS) this.until.set(skill, { at: now + REFUSED_MS, total: REFUSED_MS });
  }

  left(skill: number, now: number): AssistCooldown {
    const t = this.until.get(skill);
    return t === undefined || now >= t.at ? { leftMs: 0, totalMs: 0 } : { leftMs: t.at - now, totalMs: t.total };
  }

  clear(): void {
    this.until.clear();
  }
}

/** A press waiting: the skill, on whom, and when it came. */
interface Press {
  skill: number;
  on: AssistOn;
  at: number;
}

/** An item used, waiting for its result. */
interface ItemWait {
  itemIndex: number;
  count: number;
  rule: AssistItemRule | null;
  gauge: number;
  until: number;
}

export class AssistDriver {
  /** The Assist's own party (its session's party messages). */
  readonly party: PartyState;
  /** What the window shows: working, standing by, or idle (dead, or the main away). */
  state: 'working' | 'standBy' | 'idle' = 'idle';
  /** custom (owner 2026-12-07): Stay holds the Assist where it is (Follow/Stay). */
  stay = false;
  private readonly timers = new AssistTimers();
  private readonly recent = new Map<string, number>();
  private deadSince: number | null = null;
  private townAsked = false;
  private castUntil = -Infinity;
  private lastSkill: number | null = null;
  private walkAt = -Infinity;
  private walkPos: Vec3 | null = null;
  private usageFrom: number | null = null;
  private wasStandBy = false;
  private presses: Press[] = [];
  private round: { why: 'revive' | 'press' | 'timer'; left: AssistRoundItem[] } | null = null;
  private rebuffAt: number | null = null;
  private mainWasDead = false;
  private itemWait: ItemWait | null = null;
  private status_ = '';
  /** custom (owner 2026-12-08): the cast handed to the skill use and not sent yet, and the last one sent (for its refusal). */
  private trying: CastTry | null = null;
  private sentSkill: number | null = null;
  /** The last server text the Assist got, for a refusal that follows it. */
  private lastText: { text: string; at: number } | null = null;

  constructor(private readonly deps: AssistDriverDeps) {
    this.party = new PartyState({
      ownPlayerId: () => deps.supportPlayerId(),
      inView: (playerId) => deps.body()?.world()?.moverByPlayerId(playerId) !== undefined,
      nameInView: (playerId) => deps.body()?.world()?.moverByPlayerId(playerId)?.name ?? null,
      skillName: () => '',
      defaultName: () => 'Advance Party',
    });
  }

  /** Every message of the Assist's session: its party, and the server's answer to its casts. */
  message(objectId: number, message: WorldMessage): void {
    this.party.apply(message);
    const body = this.deps.body(), self = body?.self(), now = this.now();
    // custom (owner 2026-12-08, "check messages for errors or fails or rejected commands"): the Assist's session is not
    // drawn, so the World's texts to it went nowhere. A refusal of its cast is said with the text that came with it.
    if (message.type === 'definedText' && body !== undefined) {
      const text = formatDefinedText(body.data.texts, message.textId, message.args).text;
      if (text !== '') this.lastText = { text, at: now };
    }
    if (message.type === 'clearUseSkill' && objectId === self?.objectId && this.sentSkill !== null) {
      const text = this.lastText !== null && now - this.lastText.at <= REFUSAL_TEXT_MS ? this.lastText.text : SERVER_REFUSED_TEXT;
      this.deps.notice(`${this.skillName(this.sentSkill)}: ${sentence(text)}`);
      this.sentSkill = null;
    }
    const refused = (message.type === 'clearUseSkill' && objectId === self?.objectId)
      || (message.type === 'definedText' && message.textId === TID_GAME_SKILLWAITTIME);
    if (refused && this.lastSkill !== null) {
      this.timers.refused(this.lastSkill, now);
      this.castUntil = -Infinity;
    }
  }

  /** A USESKILL the server confirmed for the Assist (`AssistBody.onOwnSkill`). */
  skillOk(skill: number): void {
    this.timers.ok(skill, this.now(), this.facts(skill)?.cooldownMs ?? 0);
    if (skill === this.lastSkill) this.castUntil = -Infinity;
    if (skill === this.sentSkill) this.sentSkill = null;
  }

  /**
   * custom (owner 2026-12-08): the Assist's USESKILL went out (`AssistBody.onSkillSent`): the cast is done here, and the
   * press or the round's item it was is taken off (until now it stayed, so a dropped cast is tried again).
   */
  skillSent(skillIndex: number): void {
    const t = this.trying;
    if (t === null || t.index !== skillIndex) return;
    this.trying = null;
    this.sentSkill = t.skill;
    if (t.why === 'buff' || t.why === 'round' || t.why === 'press') this.recent.set(`${t.skill}:${t.targetId}`, this.now() + ASSIST_RECENT_MS);
    this.finish(t);
  }

  /** custom (owner 2026-12-08): the skill use's own refusal text (`SkillUse.onText`, a TID name), kept for its line. */
  skillText(id: string): void {
    const entry = this.deps.body()?.data.texts.get(id);
    if (this.trying !== null && !this.trying.missed) this.trying.reason = entry !== undefined && entry.text !== '' ? entry.text : id;
  }

  /** custom (owner 2026-12-08): the skill use dropped the cast (`SkillUse.onRefused`) with nothing sent. */
  skillRefused(skillIndex: number): void {
    const t = this.trying;
    if (t !== null && !t.missed && t.index === skillIndex) this.missed(t, this.now(), null);
  }

  /** The Assist left or changed worlds: its moves start over. */
  reset(): void {
    this.flushUsage(this.now());
    this.castUntil = -Infinity;
    this.walkPos = null;
    this.deadSince = null;
    this.townAsked = false;
    this.presses = [];
    this.itemWait = null;
    this.trying = null;
    this.sentSkill = null;
    this.state = 'idle';
  }

  /** The Assist's party is gone with its session. */
  loggedOut(): void {
    this.reset();
    this.party.reset();
    this.round = null;
    this.rebuffAt = null;
    this.mainWasDead = false;
    this.stay = false;
    this.timers.clear();
    this.status_ = '';
  }

  // ---- custom (owner 2026-12-07): the task bar's presses and the window's quick buttons

  /** A cast pressed: queued, cast at once by the next steps (after Resurrection), dropped after 10 s. */
  press(skill: number, on: AssistOn = this.pressOn(skill)): void {
    if (this.presses.length >= MAX_PRESSES) this.presses.shift();
    this.presses.push({ skill, on, at: this.now() });
  }

  /** Rebuff All: every enabled buff recast now, even those still on. */
  rebuffAll(): void {
    this.startRound('press');
  }

  /**
   * Whom a pressed skill goes on: Holy Cross on the main's target; a skill on its caster alone (Prevention) on the
   * Assist; anything else on the main (a party skill reaches the main when it is in the party and near).
   */
  pressOn(skill: number): AssistOn {
    if (skill === AssistSkill.HOLY_CROSS) return 'target';
    return this.facts(skill)?.reach.kind === 'self' ? 'self' : 'main';
  }

  /** The skill's cooldown left (from the server's confirmation and the skill data at the learned level). */
  cooldown(skill: number): AssistCooldown {
    return this.timers.left(skill, this.now());
  }

  /** The skill at its learned level, when the Assist has learned it and may cast it. */
  facts(skill: number): AssistSkillFacts | undefined {
    const level = this.levelOf(skill);
    return level > 0 ? assistSkillFacts(this.deps.body()?.data.skills.get(skill), level) : undefined;
  }

  /** The learned level of a skill the Assist may cast, else 0. */
  levelOf(skill: number): number {
    const body = this.deps.body();
    const slot = body?.own()?.skills.find((s) => s.skill === skill && s.level > 0);
    return slot !== undefined && assistUses(body?.data.skills.get(skill)) ? slot.level : 0;
  }

  /** Why the skill cannot be cast now (MP, FP, its timer, another cast), or null. */
  notReady(skill: number): NotReady | null {
    const body = this.deps.body(), own = body?.own(), facts = this.facts(skill);
    if (body === undefined || own === undefined || facts === undefined) return 'cooldown';
    const now = this.now();
    if (own.mp < facts.reqMp) return 'mp';
    if (own.fp < facts.reqFp) return 'fp';
    if (this.timers.left(skill, now).leftMs > 0) return 'cooldown';
    if (this.busy(body, now)) return 'busy';
    return null;
  }

  /** The window's status line: following, staying, casting X, dead, left behind (or standing by). */
  get status(): string {
    return this.status_;
  }

  /** The Assist's distance to the main (m), or null when they are not in one world. */
  distance(): number | null {
    const body = this.deps.body(), main = this.deps.main(), self = body?.self();
    if (body === undefined || main === undefined || self === undefined || main.worldId !== body.worldId()) return null;
    const a = self.act.body.pos, b = main.pos;
    return Math.hypot(a[0] - b[0], a[2] - b[2]);
  }

  /** The Items tab's use: a consumable from the Assist's bag; never a wearable. False when refused (with the reason). */
  useItem(itemIndex: number): boolean {
    const body = this.deps.body(), own = body?.own(), prop = body?.data.itemProps.get(itemIndex);
    if (body === undefined || own === undefined || prop === undefined) return false;
    if (!assistItemUsable(prop)) { this.deps.notice(prop.part >= 0 ? WEARABLE_TEXT : `Your Assist cannot use ${prop.name}.`); return false; } // custom (owner 2026-12-08): Advance Assist 3
    if (own.hp <= 0) { this.deps.notice('Your Assist is dead.'); return false; }
    const stack = findStack(own.inventory ?? null, itemIndex);
    if (stack === undefined) { this.deps.notice(`Your Assist has no ${prop.name} left.`); return false; }
    if ((body.itemUse()?.cooldownLeft(itemIndex) ?? 0) > 0) { this.deps.notice(`${prop.name} is still cooling down.`); return false; }
    if (body.itemUse()?.use(stack.objectId, 'bar') !== true) { this.deps.notice(`Your Assist cannot use ${prop.name} from here.`); return false; }
    this.waitFor(itemIndex, null);
    return true;
  }

  /** One rules step of the main's screen. */
  step(): void {
    const body = this.deps.body(), world = body?.world(), own = body?.own(), self = body?.self();
    if (body === undefined || !body.playing || world === undefined || own === undefined || self === undefined) {
      this.state = 'idle';
      this.status_ = '';
      return;
    }
    const now = this.now(), worldNow = world.nowMs();
    const s = this.deps.settings();
    const main = this.mainInView(body);
    const left = this.deps.limit.leftMin();
    const standBy = left !== null && left <= 0;
    const dead = isDie(self);
    if (dead) this.deadSince ??= now;
    else { this.deadSince = null; this.townAsked = false; }
    this.rebuffAt ??= now;

    // the main alive again: a full rebuff (owner: "always after Resurrection once I'm alive")
    if (main !== null) {
      if (this.mainWasDead && !main.dead) this.startRound('revive');
      this.mainWasDead = main.dead;
    }
    if (this.round === null && now - this.rebuffAt >= s.rebuffMin * 60_000) this.startRound('timer');
    this.checkTry(body, now);
    // custom (owner 2026-12-08): a press that waited too long is said, not lost without a word
    for (const p of this.presses) {
      if (now - p.at < PRESS_WAIT_MS) continue;
      const t = this.trying;
      const reason = t !== null && t.why === 'press' && t.skill === p.skill && t.reason !== null ? t.reason : NOT_IN_TIME_TEXT;
      this.deps.notice(`${this.skillName(p.skill)}: ${sentence(reason)}`);
    }
    this.presses = this.presses.filter((p) => now - p.at < PRESS_WAIT_MS);

    const partyIds = new Set<number>();
    for (const m of this.party.members) {
      if (m.removed) continue;
      const mover = world.moverByPlayerId(m.playerId);
      if (mover !== undefined && !mover.isSelf) partyIds.add(mover.objectId);
    }
    const targetId = this.deps.main()?.targetId ?? null;
    body.stepsAlso = (m) => m.objectId === main?.objectId || partyIds.has(m.objectId) || m.objectId === targetId;

    const head = this.presses[0];
    const target = head?.on === 'target' && targetId !== null ? world.movers.get(targetId) : undefined;
    const view: AssistView = {
      now,
      own: { ...this.moverOf(self, worldNow), dead, deadSince: this.deadSince, inParty: this.party.size() > 0 },
      main: main === null ? null : { ...main, inParty: this.party.isMember(main.playerId) },
      known: (skill) => this.levelOf(skill) > 0,
      isBuff: (skill) => isAssistBuff(body.data.skills.get(skill), this.levelOf(skill)),
      hostile: (skill) => isHostile(body.data.skills.get(skill)),
      notReady: (skill) => this.notReady(skill),
      reach: (skill) => this.facts(skill)?.reach ?? { kind: 'target' },
      recent: (skill, id) => (this.recent.get(`${skill}:${id}`) ?? -Infinity) > now,
      standBy,
      stay: this.stay,
      press: head === undefined ? null : {
        skill: head.skill, on: head.on,
        target: target === undefined ? null : { ...this.moverOf(target, worldNow), monster: target.kind === 'monster' },
      },
      round: this.round,
    };
    const action = pickAssistAction(view, s);
    this.state = dead || main === null ? 'idle' : standBy ? 'standBy' : 'working';
    if (standBy !== this.wasStandBy) this.deps.notice(standBy ? STAND_BY_TEXT : BACK_TO_WORK_TEXT);
    this.wasStandBy = standBy;
    this.stepUsage(now, this.state === 'working');
    this.carryOut(action, body, view, now);
    if (!standBy) this.stepItems(body, s, dead, now, worldNow);
    this.status_ = this.statusOf(body, dead, main === null, standBy, action, now);
  }

  /** A full rebuff: every buff of the Buffs tab that is on, on each of its sides, in the list's order. */
  private startRound(why: 'revive' | 'press' | 'timer'): void {
    const body = this.deps.body(), s = this.deps.settings();
    const left: AssistRoundItem[] = [];
    for (const row of s.buffs) {
      const level = this.levelOf(row.skill);
      if (level <= 0 || !isAssistBuff(body?.data.skills.get(row.skill), level)) continue;
      const sides = buffSides(this.facts(row.skill)?.reach ?? { kind: 'target' });
      if (row.onMain && sides.main) left.push({ skill: row.skill, on: 'main' });
      if (row.onSelf && sides.self) left.push({ skill: row.skill, on: 'self' });
    }
    this.round = left.length === 0 ? null : { why, left };
    this.rebuffAt = this.now();
    if (why === 'press' && left.length === 0) this.deps.notice('Rebuff All: no buff is on in the Buffs tab.');
  }

  private dropRound(skill: number, on?: 'main' | 'self'): void {
    const round = this.round;
    if (round === null) return;
    const at = round.left.findIndex((r) => r.skill === skill && (on === undefined || r.on === on));
    if (at >= 0) round.left.splice(at, 1);
    if (round.left.length === 0) { this.round = null; this.rebuffAt = this.now(); }
  }

  /**
   * custom (owner 2026-12-08): the cast handed to the skill use, at each step: still being taken (a walk to the target, or
   * a skill held for the last motion's end), or dropped with nothing sent (`skillSent` takes a sent one off), which is
   * tried again or given up (`missed`). A walk or a hold that lasts `TRY_STUCK_MS` is ended and counts as dropped.
   */
  private checkTry(body: AssistBody, now: number): void {
    const t = this.trying, use = body.skillUse();
    if (t === null || t.missed || use === undefined || use.pending) return;
    if (use.commanding || use.reserved) {
      if (now - t.at < TRY_STUCK_MS) return;
      const self = body.self();
      const held = use.reserved && self !== undefined && (self.act.state & ObjSta.ATK_ALL) !== 0;
      use.clearCmd();
      use.worldPressed();
      this.missed(t, now, held ? HELD_TEXT : STUCK_TEXT);
      return;
    }
    if (now - t.at >= TRY_SETTLE_MS) this.missed(t, now, null);
  }

  /** A cast dropped with nothing sent: tried again after `TRY_AGAIN_MS`, or after `MAX_TRIES` given up with its reason. */
  private missed(t: CastTry, now: number, reason: string | null): void {
    t.missed = true;
    t.reason ??= reason;
    if (t.tries < MAX_TRIES) {
      this.castUntil = now + TRY_AGAIN_MS;
      return;
    }
    this.trying = null;
    this.castUntil = -Infinity;
    this.timers.refused(t.skill, now);
    this.giveUp(t, t.reason ?? NOT_CAST_TEXT);
  }

  /** A sent cast's press or round item, taken off; a kept-up buff sent takes the same buff off a running rebuff. */
  private finish(t: Pick<CastTry, 'skill' | 'why' | 'on'>): void {
    if (t.why === 'press') {
      const at = this.presses.findIndex((p) => p.skill === t.skill && p.on === t.on);
      if (at >= 0) this.presses.splice(at, 1);
    } else if (t.why === 'round' || t.why === 'buff') this.dropRound(t.skill, t.on === 'self' ? 'self' : 'main');
  }

  /** A cast that could not be done: its press or round item taken off, and the reason said. */
  private giveUp(t: Pick<CastTry, 'skill' | 'why' | 'on'>, reason: string): void {
    this.finish(t);
    const name = this.skillName(t.skill);
    this.deps.notice(t.why === 'round' ? `Rebuff: ${name}, ${sentence(reason)}` : `${name}: ${sentence(reason)}`);
  }

  private carryOut(action: AssistAction, body: AssistBody, view: AssistView, now: number): void {
    switch (action.kind) {
      case 'cast': {
        // never a harmful skill but a pressed Holy Cross (the World refuses the rest too: the 2026-12-07 patch)
        if (view.hostile(action.skill) && !(action.why === 'press' && action.skill === AssistSkill.HOLY_CROSS)) return;
        const on: AssistOn = action.why === 'press' ? this.presses[0]?.on ?? 'main' : action.targetId === view.own.objectId ? 'self' : 'main';
        const index = this.slotOf(action.skill), use = body.skillUse();
        if (index < 0 || use === undefined) {
          // custom (owner 2026-12-08): said, where it used to wait without a word
          if (action.why === 'press' || action.why === 'round') this.giveUp({ skill: action.skill, why: action.why, on }, NOT_CAST_TEXT);
          return;
        }
        // custom (owner 2026-12-08): no key is ever held for the Assist, so Neuz's hold timer (`m_SkillTimer`, 1 s, which
        // only a key let go stops) is off: with it, a cast that came within 1 s of the last USESKILL, or of the world
        // opening, was dropped on arrival without a word (a press right after the world opened, or after a refusal)
        use.keyUp();
        const was = this.trying;
        const again = was !== null && was.missed && was.skill === action.skill && was.targetId === action.targetId;
        this.trying = {
          skill: action.skill, index, targetId: action.targetId, why: action.why, on, at: now,
          tries: again ? was.tries + 1 : 1, missed: false, reason: again ? was.reason : null,
        };
        this.lastSkill = action.skill;
        this.castUntil = now + CAST_WAIT_MS + (this.facts(action.skill)?.castMs ?? 0);
        // last: a refusal the skill use says at once (`skillRefused`) sets the wait before the next try
        body.focus()?.select(action.targetId === view.own.objectId ? null : action.targetId);
        use.useSlot(index);
        // the press or the round's item stays until its USESKILL goes out (`skillSent`)
        return;
      }
      case 'drop': {
        if (action.what === 'press') {
          this.presses.shift();
          this.deps.notice(`${this.skillName(action.skill)}: ${action.reason}.`);
        } else {
          this.dropRound(action.skill);
          if (action.reason !== '') this.deps.notice(`Rebuff: ${this.skillName(action.skill)}, ${action.reason}.`);
        }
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

  /** 8. The items' auto-use: one at a time, each waiting for its result (the count drops and it shows) or 3 s. */
  private stepItems(body: AssistBody, s: AssistSettings, dead: boolean, now: number, worldNow: number): void {
    const own = body.own(), self = body.self();
    if (own === undefined || self === undefined) return;
    const bag = own.inventory ?? null;
    const gauges = { hp: own.hp, maxHp: own.maxHp(), mp: own.mp, maxMp: own.maxMp(), fp: own.fp, maxFp: own.maxFp() };
    const buffs = self.buffs.list(worldNow);
    const wait = this.itemWait;
    if (wait !== null) {
      const used = countOf(bag, wait.itemIndex) < wait.count;
      const shows = wait.rule === 'effect' ? itemBuffOn(buffs, wait.itemIndex)
        : wait.rule === null ? true : this.gaugeOf(gauges, wait.rule) > wait.gauge;
      if (!(used && shows) && now < wait.until) return;
      this.itemWait = null;
    }
    const pick = pickAssistItem({
      dead, gauges, buffs,
      stack: (itemIndex) => findStack(bag, itemIndex)?.objectId ?? null,
      usable: (itemIndex) => assistItemUsable(body.data.itemProps.get(itemIndex)) && (body.itemUse()?.cooldownLeft(itemIndex) ?? 0) <= 0, // custom (owner 2026-12-08): Advance Assist 3
    }, s.items);
    if (pick === null) return;
    if (body.itemUse()?.use(pick.objectId, 'bar') === true) this.waitFor(pick.row.itemIndex, pick.row.rule);
    else this.itemWait = { itemIndex: pick.row.itemIndex, count: -1, rule: null, gauge: 0, until: now + ITEM_WAIT_MS };
  }

  private waitFor(itemIndex: number, rule: AssistItemRule | null): void {
    const own = this.deps.body()?.own();
    const gauges = own === undefined ? null : { hp: own.hp, mp: own.mp, fp: own.fp };
    this.itemWait = {
      itemIndex, count: countOf(own?.inventory ?? null, itemIndex), rule,
      gauge: rule === null || rule === 'effect' || gauges === null ? 0 : this.gaugeOf(gauges, rule), until: this.now() + ITEM_WAIT_MS,
    };
  }

  private gaugeOf(g: { hp: number; mp: number; fp: number }, rule: 'hp' | 'mp' | 'fp'): number {
    return rule === 'hp' ? g.hp : rule === 'mp' ? g.mp : g.fp;
  }

  private statusOf(body: AssistBody, dead: boolean, away: boolean, standBy: boolean, action: AssistAction, now: number): string {
    if (dead) return 'Dead';
    if (away) return 'Left behind';
    const use = body.skillUse();
    if (this.lastSkill !== null && (now < this.castUntil || (use !== undefined && use.execute !== 0))) {
      return `Casting ${this.skillName(this.lastSkill)}`;
    }
    if (standBy) return 'Standing by';
    if (this.stay) return 'Staying';
    return 'Following';
  }

  /** The main in the Assist's world and in its view, with the main's own numbers; else null. */
  private mainInView(body: AssistBody): (AssistMover & { playerId: number }) | null {
    const main = this.deps.main();
    if (main === undefined || main.worldId !== body.worldId() || body.world()?.movers.get(main.objectId) === undefined) return null;
    return { objectId: main.objectId, playerId: main.playerId, hp: main.hp, maxHp: main.maxHp, pos: main.pos, dead: main.dead,
      buffs: main.buffs, flying: main.flying };
  }

  private moverOf(m: Mover, now: number): AssistMover {
    return { objectId: m.objectId, hp: m.hp, maxHp: m.maxHp ?? m.hp, pos: m.act.body.pos, dead: isDie(m),
      buffs: m.buffs.list(now), flying: m.act.isFlying(), inParty: true };
  }

  /** The Assist's skill slot holding `skill` learned, and one the Assist may use (`assistUses`); else -1. */
  private slotOf(skill: number): number {
    const body = this.deps.body();
    const index = body?.own()?.skills.findIndex((slot) => slot.skill === skill && slot.level > 0) ?? -1;
    return index >= 0 && assistUses(body?.data.skills.get(skill)) ? index : -1;
  }

  private skillName(skill: number): string {
    return this.deps.body()?.data.skills.get(skill)?.name ?? 'That skill';
  }

  /** A cast sent and not answered, or a chain running (`chainBusy` of Auto Play's hooks). */
  private busy(body: AssistBody, now: number): boolean {
    const use = body.skillUse();
    return now < this.castUntil || (use !== undefined && (use.execute !== 0 || use.pending || use.reserved || use.commanding));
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
    return (this.deps.clock ?? (() => performance.now()))();
  }
}
