// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 9). The
// Assist's next move, from what its session and the main's screen see. Pure: the driver (assistDriver.ts) builds the view
// and carries the move out. In order: its own death (60 s for a resurrection, then town), its potions, resurrecting the
// main then the party, healing the main then itself then the party (lowest first), the skill list by priority, following
// the main, else standing. It never attacks and never picks anything up: no such move exists here.

import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { BUFF_SKILL } from '../buffs';
import type { BuffShown } from '../buffs';
import { buffDue } from '../autoplay/buffs';
import { pickPotion } from '../autoplay/potions';
import type { Gauges, PotionPacer } from '../autoplay/potions';
import type { GaugeRow } from '../autoplay/settings';
import { FOLLOW_FAR, PARTY_MARGIN } from '../autoplay/support';
import type { SkillReach } from '../autoplay/support';
import { groundDistance } from '../autoplay/targets';
import { activeSkills } from './assistSettings';
import type { AssistSettings } from './assistSettings';

/** Dead this long with no resurrection, the Assist goes back to town (ms). */
export const ASSIST_DEATH_WAIT_MS = 60_000;
/** A party member farther than this from the Assist is not walked to for a buff (m). */
export const ASSIST_PARTY_REACH = 24;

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

export interface AssistView {
  /** The rules' clock (ms). */
  now: number;
  /** The Assist itself; `deadSince` when it died (the rules' clock), else null. */
  own: AssistMover & { deadSince: number | null };
  gauges: Gauges;
  bag: ReadonlyMap<number, InventoryItem> | null;
  itemCooldownLeft(itemId: number): number;
  pacer: PotionPacer;
  /** The main, when it is in the Assist's world and layer and in its view; else null (the Assist idles). */
  main: AssistMover | null;
  /** The Assist's other party members in view (the main and the Assist left out). */
  party: readonly AssistMover[];
  /** By skill id: learned; castable now (MP, FP, its timer, nothing else casting); where its effect lands. */
  known(skill: number): boolean;
  ready(skill: number): boolean;
  reach(skill: number): SkillReach;
  /** The resurrection skill's id when learned, else null. */
  resurrectSkill: number | null;
  /** Cast on that target a moment ago and not shown yet: not again so soon (a buff the client never sees). */
  recent(skill: number, targetId: number): boolean;
  /** The main's weekly Auto Play hours are used up: potions only. */
  standBy: boolean;
}

export type AssistAction =
  | { kind: 'pot'; row: GaugeRow; objectId: number }
  | { kind: 'cast'; skill: number; targetId: number; why: 'res' | 'heal' | 'buff' }
  | { kind: 'follow'; targetId: number; pos: Vec3; fly: boolean }
  | { kind: 'town' }
  | { kind: 'stand' };

const STAND: AssistAction = { kind: 'stand' };
const NO_FP = { itemIndex: 0, below: 10, on: false };

const below = (m: AssistMover, percent: number): boolean => !m.dead && m.maxHp > 0 && m.hp * 100 < m.maxHp * percent;
const share = (m: AssistMover): number => (m.maxHp > 0 ? m.hp / m.maxHp : 1);
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Whether skill `skill` cast now lands on `target`: yes, too far (a party skill: walk closer), or never. A skill on
 * oneself lands only on the Assist; a party skill only with both in the party, the Assist itself when its region takes
 * the caster in (`skillReach`).
 */
function lands(view: AssistView, skill: number, target: AssistMover): 'yes' | 'far' | 'never' {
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
  const pot = pickPotion({ enabled: true, rows: { hp: s.pots.hp, mp: s.pots.mp, fp: NO_FP } }, view.gauges, view.bag,
    (itemId) => view.itemCooldownLeft(itemId), view.pacer, view.now);
  if (pot !== null) return { kind: 'pot', row: pot.row, objectId: pot.objectId };
  if (main === null || view.standBy) return STAND;
  let closer = false;

  // resurrect: the main, then the party
  const res = view.resurrectSkill;
  if (res !== null && view.ready(res)) {
    if (s.heal.resurrect && main.dead) return { kind: 'cast', skill: res, targetId: main.objectId, why: 'res' };
    const dead = s.heal.resurrectParty ? view.party.find((m) => m.dead) : undefined;
    if (dead !== undefined) return { kind: 'cast', skill: res, targetId: dead.objectId, why: 'res' };
  }

  // heal: the main, then itself, then the party, lowest first
  const hurt: AssistMover[] = [];
  if (below(main, s.heal.mainBelow)) hurt.push(main);
  if (below(own, s.heal.selfBelow)) hurt.push(own);
  hurt.push(...view.party.filter((m) => m.inParty === true && below(m, s.heal.partyBelow)).sort((a, b) => share(a) - share(b)));
  let healWaits = false;
  for (const target of hurt) {
    for (const skill of s.heal.skills) {
      if (!view.known(skill)) continue;
      const where = lands(view, skill, target);
      if (where === 'never') continue;
      if (where === 'far') { closer ||= target === main; healWaits = true; continue; }
      if (!view.ready(skill)) { healWaits = true; continue; }
      return { kind: 'cast', skill, targetId: target.objectId, why: 'heal' };
    }
  }

  // the skill list by priority, while no heal for someone hurt waits for its MP, its timer or its reach
  if (!healWaits) {
    for (const row of activeSkills(s)) {
      if (!row.on || !view.known(row.skill) || !view.ready(row.skill)) continue;
      const mine = row.target === 'self' || view.reach(row.skill).kind === 'self';
      const targets: AssistMover[] = mine ? [own] : row.target === 'main' ? [main]
        : [main, ...view.party].filter((m) => m.inParty === true && groundDistance(own.pos, m.pos) <= ASSIST_PARTY_REACH);
      for (const target of targets) {
        if (target.dead || view.recent(row.skill, target.objectId)) continue;
        if (!buffDue(target.buffs.find((b) => b.buffType === BUFF_SKILL && b.id === row.skill))) continue;
        const where = lands(view, row.skill, target);
        if (where === 'never') continue;
        if (where === 'far') { closer ||= target === main; continue; }
        return { kind: 'cast', skill: row.skill, targetId: target.objectId, why: 'buff' };
      }
    }
  }

  if (closer || groundDistance(own.pos, main.pos) > FOLLOW_FAR) {
    return { kind: 'follow', targetId: main.objectId, pos: main.pos, fly: main.flying === true };
  }
  return STAND;
}
