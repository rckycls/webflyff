// 2026-12-09 (bot service part 2): the hunter's next monster. Like Auto Play's `pickTarget` (a monster hitting us
// first, then the nearest clear one), but only inside the bot's field and its reach, never one another bot holds or a
// player fights, and captains only up to the bot's own level.
import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance, NEVER_CHOSEN_RANKS } from '@flyffweb/client/src/world/autoplay/targets';
import type { SkipList, TargetMover } from '@flyffweb/client/src/world/autoplay/targets';

/** The farthest a bot looks for its next monster (m). */
export const REACH_M = 20;
/** `RANK_CAPTAIN` (Resource/defineAttribute.h). */
const RANK_CAPTAIN = 3;

/** The bot's hunting field: a disc on the ground. */
export interface Field { center: Vec3; radius: number }

export interface ChoiceInput {
  self: TargetMover;
  /** The bot's level. */
  level: number;
  field: Field;
  movers: Iterable<TargetMover>;
  rankOf(m: TargetMover): number;
  levelOf(m: TargetMover): number;
  attackable(m: TargetMover): boolean;
  /** A real player fights it. */
  busy(m: TargetMover): boolean;
  /** Another bot holds it or its group (`MonsterBook.taken`). */
  taken(m: TargetMover): boolean;
  hittingUs: ReadonlySet<number>;
  skip: SkipList;
  now: number;
  /** The field's monster kinds (`added.index`); absent or empty: every kind. */
  kinds?: ReadonlySet<number>;
  indexOf?(m: TargetMover): number;
  /** An object on the straight line to it: such a one comes after the clear ones. */
  blocked?(m: TargetMover): boolean;
  /** Giants mode: bosses, mid-bosses and giants only. */
  giants?: boolean;
}

/**
 * Whether a monster not hitting us may be chosen (`dist`: from the bot): on the ground, not skipped, in reach and in the
 * field, of a rank the bot takes (captains up to its level; giants mode: giants only) and of the field's kinds, and free.
 */
export function huntable(i: ChoiceInput, m: TargetMover, dist: number): boolean {
  if (m.flying || i.skip.has(m.objectId, i.now) || dist > REACH_M) return false;
  if (groundDistance(i.field.center, m.act.body.pos) > i.field.radius) return false;
  const rank = i.rankOf(m);
  if (i.giants === true) {
    if (!NEVER_CHOSEN_RANKS.has(rank)) return false;
  } else {
    if (NEVER_CHOSEN_RANKS.has(rank)) return false;
    if (rank === RANK_CAPTAIN && i.levelOf(m) > i.level) return false;
    if (i.kinds !== undefined && i.kinds.size > 0 && (i.indexOf === undefined || !i.kinds.has(i.indexOf(m)))) return false;
  }
  return !i.busy(m) && !i.taken(m);
}

/** The next monster, or null: one hitting us first (any rank, any distance); else the nearest clear one that may be chosen. */
export function chooseTarget(i: ChoiceInput): TargetMover | null {
  const at = i.self.act.body.pos;
  let attacker: TargetMover | null = null, attackerDist = Infinity;
  const candidates: Array<{ m: TargetMover; dist: number }> = [];
  for (const m of i.movers) {
    if (m.objectId === i.self.objectId || m.kind !== 'monster' || !i.attackable(m)) continue;
    const dist = groundDistance(at, m.act.body.pos);
    if (i.hittingUs.has(m.objectId)) {
      if (dist < attackerDist) { attacker = m; attackerDist = dist; }
      continue;
    }
    if (huntable(i, m, dist)) candidates.push({ m, dist });
  }
  if (attacker !== null) return attacker;
  candidates.sort((a, b) => a.dist - b.dist);
  const clear = i.blocked === undefined ? candidates[0] : candidates.find(({ m }) => !i.blocked!(m));
  return (clear ?? candidates[0])?.m ?? null;
}
