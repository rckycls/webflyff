// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 9). The
// Assist's next move, from what its session and the main's screen see. Pure: the driver (assistDriver.ts) builds the view
// and carries the move out. It never attacks and never picks anything up: no such move exists here.
//
// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). The owner's order:
//   1. its own death (60 s for a resurrection, then town);
//   2. Resurrection on the main;
//   3. the full rebuff once the main is alive again (a round the driver starts);
//   4. the task bar's presses and the window's quick buttons, queued, at once (Rebuff All starts a round here);
//   5. heals of the main and the Assist only: Gvur Tialla, Heal, Circle Healing / Heal Rain on the main below their
//      percents, then Heal on the Assist below its own;
//   6. a buff missing (or ending) on its target, recast alone;
//   7. the timed full rebuff (every 15, 30 or 60 min);
//   8. items: `pickAssistItem`, apart from the casts, one at a time;
//   9. following the main past the Setup tab's distance, unless Stay.
// A harmful skill (`nEvildoing` < 0) is never chosen here, except Holy Cross pressed on the main's target, a monster.

import type { Vec3 } from '@flyffweb/protocol';
import type { BuffShown } from '../buffs';
import { itemBuffOn, skillBuffDue } from '../autoplay/buffs';
import type { Gauges } from '../autoplay/potions';
import { PARTY_MARGIN } from '../autoplay/support';
import type { SkillReach } from '../autoplay/support';
import { groundDistance } from '../autoplay/targets';
import { AssistSkill, buffSides } from './assistSkills';
import type { AssistHealAt, AssistItemRow, AssistSettings } from './assistSettings';

/** Dead this long with no resurrection, the Assist goes back to town (ms). */
export const ASSIST_DEATH_WAIT_MS = 60_000;

/** A mover as the Assist sees it. `inParty`: in the Assist's party. */
export interface AssistMover {
  objectId: number;
  hp: number;
  maxHp: number;
  pos: Vec3;
  dead: boolean;
  buffs: readonly BuffShown[];
  flying?: boolean;
  inParty?: boolean;
}

/** Whom a cast of a press or a round goes on: the main, the Assist itself, or the main's target (Holy Cross). */
export type AssistOn = 'main' | 'self' | 'target';

/** A task bar press or quick button, as the brain takes it. `target`: the main's target as the Assist sees it, if any. */
export interface AssistPressView {
  skill: number;
  on: AssistOn;
  target: (AssistMover & { monster: boolean }) | null;
}

/** One cast of a full rebuff. */
export interface AssistRoundItem {
  skill: number;
  on: 'main' | 'self';
}

/** A full rebuff under way: why it started (its place in the order) and the casts left. */
export interface AssistRoundView {
  why: 'revive' | 'press' | 'timer';
  left: readonly AssistRoundItem[];
}

/** Why a skill cannot be cast this moment: its MP or FP, its timer, or another cast still running. */
export type NotReady = 'mp' | 'fp' | 'cooldown' | 'busy';

export interface AssistView {
  /** The rules' clock (ms). */
  now: number;
  /** The Assist itself; `deadSince` when it died (the rules' clock), else null. */
  own: AssistMover & { deadSince: number | null };
  /** The main, when it is in the Assist's world and layer and in its view; else null (left behind). */
  main: AssistMover | null;
  /** By skill id: learned and one the Assist may cast; a buff at its learned level; harmful. */
  known(skill: number): boolean;
  isBuff(skill: number): boolean;
  hostile(skill: number): boolean;
  /** Why it cannot be cast now, or null when it can. */
  notReady(skill: number): NotReady | null;
  reach(skill: number): SkillReach;
  /** Cast on that target a moment ago and not shown yet: not again so soon (a buff the client never sees). */
  recent(skill: number, targetId: number): boolean;
  /** The main's weekly Auto Play hours are used up: presses only. */
  standBy: boolean;
  /** Stay: the Assist holds its place (a press still walks into range). */
  stay: boolean;
  /** The head of the press queue, or null. */
  press: AssistPressView | null;
  round: AssistRoundView | null;
}

export type AssistAction =
  | { kind: 'cast'; skill: number; targetId: number; why: 'res' | 'heal' | 'buff' | 'press' | 'round' }
  | { kind: 'follow'; targetId: number; pos: Vec3; fly: boolean }
  /** The press or the round's cast can never be done: dropped, with the reason for the Log (a round's needs none). */
  | { kind: 'drop'; what: 'press' | 'round'; skill: number; reason: string }
  | { kind: 'town' }
  | { kind: 'stand' };

const STAND: AssistAction = { kind: 'stand' };

const below = (m: AssistMover, percent: number): boolean => !m.dead && m.maxHp > 0 && m.hp * 100 < m.maxHp * percent;
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const NOT_READY_TEXT: Readonly<Record<Exclude<NotReady, 'busy'>, string>> = {
  mp: 'not enough MP', fp: 'not enough FP', cooldown: 'still cooling down',
};

/**
 * Whether skill `skill` cast now lands on `target`: yes, too far (a party skill: walk closer), or never. A skill on
 * oneself lands only on the Assist; a party skill only with both in the party, the Assist itself when its region takes
 * the caster in (`skillReach`). A skill on a target lands (the cast walks up to it).
 */
export function lands(view: AssistView, skill: number, target: AssistMover): 'yes' | 'far' | 'never' {
  const r = view.reach(skill);
  const self = target.objectId === view.own.objectId;
  if (r.kind === 'target') return 'yes';
  if (r.kind === 'self') return self ? 'yes' : 'never';
  if (view.own.inParty !== true) return 'never';
  if (self) return r.self ? 'yes' : 'never';
  if (target.inParty !== true) return 'never';
  return distance(view.own.pos, target.pos) < r.range - PARTY_MARGIN ? 'yes' : 'far';
}

/** The next move. */
export function pickAssistAction(view: AssistView, s: AssistSettings): AssistAction {
  const { own, main } = view;
  if (own.dead) {
    return own.deadSince !== null && view.now - own.deadSince >= ASSIST_DEATH_WAIT_MS ? { kind: 'town' } : STAND;
  }
  if (main === null) {
    return view.press === null ? STAND : { kind: 'drop', what: 'press', skill: view.press.skill, reason: 'your Assist is not with you' };
  }
  const walk = (): AssistAction => ({ kind: 'follow', targetId: main.objectId, pos: main.pos, fly: main.flying === true });

  // 2. Resurrection on the main
  const res = AssistSkill.RESURRECTION;
  if (!view.standBy && s.heal.resurrect && main.dead && view.known(res) && view.notReady(res) === null) {
    return { kind: 'cast', skill: res, targetId: main.objectId, why: 'res' };
  }

  // 3. the full rebuff once the main is alive again
  if (!view.standBy && view.round?.why === 'revive') {
    const move = roundMove(view, view.round, walk);
    if (move !== null) return move;
  }

  // 4. a press, at once
  if (view.press !== null) {
    const move = pressMove(view, view.press, walk);
    if (move !== null) return move;
  }
  if (!view.standBy && view.round?.why === 'press') {
    const move = roundMove(view, view.round, walk);
    if (move !== null) return move;
  }
  if (view.standBy) return STAND;

  // 5. heals: the main (Gvur Tialla, Heal, the party heals), then the Assist
  let closer = false;
  let healWaits = false;
  const tryHeal = (skill: number, target: AssistMover): AssistAction | null => {
    if (!view.known(skill)) return null;
    const where = lands(view, skill, target);
    if (where === 'never') return null;
    if (where === 'far') { closer ||= target === main && !view.stay; healWaits = true; return null; }
    if (view.notReady(skill) !== null) { healWaits = true; return null; }
    return { kind: 'cast', skill, targetId: target.objectId, why: 'heal' };
  };
  const at = (h: AssistHealAt): boolean => h.on && below(main, h.below);
  const mainHeals: Array<[boolean, number]> = [
    [at(s.heal.gvur), AssistSkill.GVUR_TIALLA],
    [s.heal.heal && below(main, s.heal.mainBelow), AssistSkill.HEAL],
    [at(s.heal.circle), AssistSkill.CIRCLE_HEALING],
    [at(s.heal.rain), AssistSkill.HEAL_RAIN],
  ];
  for (const [due, skill] of mainHeals) {
    const cast = due ? tryHeal(skill, main) : null;
    if (cast !== null) return cast;
  }
  if (s.heal.heal && below(own, s.heal.selfBelow)) {
    const cast = tryHeal(AssistSkill.HEAL, own);
    if (cast !== null) return cast;
  }

  if (!healWaits) {
    // 6. a buff missing or ending, recast alone
    for (const row of s.buffs) {
      if (!view.known(row.skill) || !view.isBuff(row.skill) || view.hostile(row.skill)) continue;
      const sides = buffSides(view.reach(row.skill));
      const targets: AssistMover[] = [];
      if (row.onMain && sides.main) targets.push(main);
      if (row.onSelf && sides.self) targets.push(own);
      for (const target of targets) {
        if (target.dead || view.recent(row.skill, target.objectId) || !skillBuffDue(target.buffs, row.skill)) continue;
        const where = lands(view, row.skill, target);
        if (where === 'never') continue;
        if (where === 'far') { closer ||= target === main && !view.stay; continue; }
        if (view.notReady(row.skill) !== null) continue;
        return { kind: 'cast', skill: row.skill, targetId: target.objectId, why: 'buff' };
      }
    }
    // 7. the timed full rebuff
    if (view.round?.why === 'timer') {
      const move = roundMove(view, view.round, walk);
      if (move !== null) return move;
    }
  }

  // 9. follow
  if (!view.stay && (closer || groundDistance(own.pos, main.pos) > s.followDistance)) return walk();
  return STAND;
}

/** A round's next cast that can go now, a walk into its range, a cast that never lands dropped; null: none now. */
function roundMove(view: AssistView, round: AssistRoundView, walk: () => AssistAction): AssistAction | null {
  const { main, own } = view;
  for (const item of round.left) {
    const target = item.on === 'main' ? main : own;
    if (target === null || !view.known(item.skill) || view.hostile(item.skill)) {
      return { kind: 'drop', what: 'round', skill: item.skill, reason: '' };
    }
    if (target.dead) continue;
    const where = lands(view, item.skill, target);
    if (where === 'never') return { kind: 'drop', what: 'round', skill: item.skill, reason: '' };
    if (where === 'far') {
      if (view.stay) continue;
      return walk();
    }
    const why = view.notReady(item.skill);
    if (why === 'busy' || why === 'cooldown') continue;
    if (why !== null) return { kind: 'drop', what: 'round', skill: item.skill, reason: NOT_READY_TEXT[why] };
    return { kind: 'cast', skill: item.skill, targetId: target.objectId, why: 'round' };
  }
  return null;
}

/** The press's cast, a walk into range, or its refusal; null while another cast runs (it waits). */
function pressMove(view: AssistView, press: AssistPressView, walk: () => AssistAction): AssistAction | null {
  const { main, own } = view;
  const drop = (reason: string): AssistAction => ({ kind: 'drop', what: 'press', skill: press.skill, reason });
  if (!view.known(press.skill)) return drop('your Assist has not learned it');
  let target: AssistMover | null;
  if (press.on === 'target') {
    // Holy Cross only (owner): on the main's current target, and only a monster
    if (press.skill !== AssistSkill.HOLY_CROSS) return drop('your Assist never attacks');
    if (press.target === null) return drop('you have no target');
    if (!press.target.monster) return drop('your target is not a monster');
    if (press.target.dead) return drop('your target is dead');
    target = press.target;
  } else {
    if (view.hostile(press.skill)) return drop('your Assist never attacks');
    target = press.on === 'main' ? main : own;
  }
  if (target === null) return drop('your Assist is not with you');
  const res = press.skill === AssistSkill.RESURRECTION;
  if (res && !target.dead) return drop('you are not dead');
  if (!res && target.dead) return drop(target === own ? 'your Assist is dead' : 'you are dead');
  const where = lands(view, press.skill, target);
  if (where === 'never') return drop(view.own.inParty === true ? 'it does not reach you' : 'your Assist is not in your party');
  if (where === 'far') return walk();
  const why = view.notReady(press.skill);
  if (why === 'busy') return null;
  if (why !== null) return drop(NOT_READY_TEXT[why]);
  return { kind: 'cast', skill: press.skill, targetId: target.objectId, why: 'press' };
}

/** What the item step sees: the Assist's gauges and buffs, its bag, the item rules' answers. */
export interface AssistItemView {
  dead: boolean;
  gauges: Gauges;
  buffs: readonly BuffShown[];
  /** The bag's first stack of the item, or null when it has none left. */
  stack(itemIndex: number): number | null;
  /** The item can be used from here (no wearable) and its own cooldown is over. */
  usable(itemIndex: number): boolean;
}

/** 8. The first item row due (all off by default): its stat below its percent, or its effect gone; null for none. */
export function pickAssistItem(view: AssistItemView, rows: readonly AssistItemRow[]): { row: AssistItemRow; objectId: number } | null {
  if (view.dead) return null;
  const g = view.gauges;
  for (const row of rows) {
    if (!row.on) continue;
    const due = row.rule === 'effect' ? !itemBuffOn(view.buffs, row.itemIndex)
      : row.rule === 'hp' ? g.maxHp > 0 && g.hp * 100 < g.maxHp * row.below
        : row.rule === 'mp' ? g.maxMp > 0 && g.mp * 100 < g.maxMp * row.below
          : g.maxFp > 0 && g.fp * 100 < g.maxFp * row.below;
    if (!due || !view.usable(row.itemIndex)) continue;
    const objectId = view.stack(row.itemIndex);
    if (objectId !== null) return { row, objectId };
  }
  return null;
}
