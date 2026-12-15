// 2026-12-15 (owner: "armor glows not showing", the +10 sets): the glow of a worn armor set, as Neuz V15 draws it.
//
//   CMover::GetSetItemClient     _Common/Mover.cpp:8984-8998    the set's level: the smallest upgrade of the body armor, gloves,
//                                                              boots and helmet, 0 (no glow) if one of the four is missing
//                                                              or +0 (:8962-8982: the own item's upgrade, another's
//                                                              `m_aEquipInfo[].nOption & 0xFF`)
//   CMover::ProcessETC           Mover.cpp:3293-3300            from +3, once (`MVRF_SETITEMSFX`), `CreateAbilityOption_SetItemSFX`
//   CMover::CreateAbilityOption_SetItemSFX  Mover.cpp:4352-4640  per level, effects (XI_GEN_ITEM_SETITEM03 to 10, and from
//                                                              +8 XI_SETIEM_EFFECTHAND) each hung on a bone of the body
//   CSfxPartsLinkShoulder        _Common/Sfx.cpp:3866-3990      at that bone, 0.05 lower less its offset (CSfx::Render lifts
//                                                              0.2); it ends when the level is no longer the one it was
//                                                              made for, and is not drawn while invisible
//
// The effects loop (`nSec` -1) for as long as the set is worn at that level.

import type { Object3D } from 'three';
import { Vector3 } from 'three';
import type { Vec3 } from '@flyffweb/formats';
import { toWebPosition } from '@flyffweb/formats';

/** `PARTS_UPPER_BODY`, `PARTS_HAND`, `PARTS_FOOT`, `PARTS_CAP` (`Resource/defineNeuz.h`): the four parts of a set. */
export const SET_PARTS: readonly number[] = [2, 4, 5, 6];
/** The level the glow starts at, and the highest it has an effect for. */
export const SET_GLOW_MIN = 3;
export const SET_GLOW_MAX = 10;

/** `XI_GEN_ITEM_SETITEM03` to `10` (`Resource/defineObj.h`) by level; `XI_SETIEM_EFFECTHAND`, the hands' extra. */
const LEVEL_XI = [1719, 1720, 1721, 1722, 1723, 1724, 1725, 1726];
const HAND_XI = 1735;

/**
 * `GetSetItemClient`: the upgrades of the four parts (`undefined` for one not worn), the set's level: the smallest, 0 when
 * a part is missing or +0, and under +3 no glow. Past +10 it draws as +10.
 */
export function setItemLevel(upgrades: ReadonlyArray<number | undefined>): number {
  if (upgrades.length < SET_PARTS.length) return 0;
  let level = SET_GLOW_MAX;
  for (const upgrade of upgrades) {
    if (upgrade === undefined || upgrade <= 0) return 0;
    level = Math.min(level, upgrade);
  }
  return level < SET_GLOW_MIN ? 0 : level;
}

/**
 * Where an effect hangs (`m_nPartsLink`): 0 and 1 the right and left shoulder (bones 15 and 11), 2 and 3 the elbows (16, 12),
 * 4 and 5 the shoulder to the elbow at 0.6 (15-16, 11-12), 6 and 7 the body's middle and lower (2, 3), 8 and 9 the right and
 * left hand (`GetRHandIdx`, `GetLHandIdx`), 26 and 29 the feet.
 */
export interface SetPoint {
  xi: number;
  link: number;
  /** `m_v3Offset.y`: how much lower. */
  offset: number;
  /** `SetScale`: none keeps the effect's own (1). */
  scale?: Vec3;
}

const pt = (xi: number, link: number, offset = 0, scale?: Vec3): SetPoint => ({ xi, link, offset, ...(scale === undefined ? {} : { scale }) });
const uniform = (s: number): Vec3 => [s, s, s];

/** `CreateAbilityOption_SetItemSFX`'s effects for a level (3 to 10); none for any other. */
export function setItemPoints(level: number): SetPoint[] {
  if (level < SET_GLOW_MIN || level > SET_GLOW_MAX) return [];
  const xi = LEVEL_XI[level - SET_GLOW_MIN]!;
  const arms = [pt(xi, 0), pt(xi, 1), pt(xi, 4), pt(xi, 5)];
  const elbows = [pt(xi, 2, 0.1), pt(xi, 3, 0.1)];
  const hands = [pt(xi, 8, 0.1), pt(xi, 9, 0.1)];
  switch (level) {
    case 3: return [pt(xi, 0, 0.1), pt(xi, 1, 0.1)];
    case 4: return [pt(xi, 6, 0, uniform(3))];
    case 5: return [pt(xi, 0, 0.1), pt(xi, 1, 0.1), pt(xi, 4), pt(xi, 5)];
    case 6: return [...arms, ...elbows];
    case 7: return [...arms, ...elbows, ...hands];
    case 8: return [...arms, ...elbows, ...hands, pt(HAND_XI, 9, 0.2)];
    case 9: return [...arms, ...elbows, ...hands, pt(xi, 26, 0, uniform(1.5)), pt(xi, 29, 0, uniform(1.5)), pt(HAND_XI, 9, 0.2)];
    default: return [
      ...arms, pt(xi, 6, 0, [3, 4.5, 3]), pt(xi, 7, 0, uniform(3)), ...hands, pt(xi, 2), pt(xi, 3), pt(xi, 26), pt(xi, 29),
      pt(HAND_XI, 8, 0.2), pt(HAND_XI, 9, 0.2),
    ];
  }
}

/** A mover's body, as the glow looks at it: the joint of a bone index and the hands' bone indices. */
export interface SetBones {
  joint(index: number): Object3D | null;
  hands: { right: number; left: number } | null;
}

/** What the glow makes: a looping effect that follows a bone (the effect manager's `play`, with `whileTrue` and `place`). */
export interface SetEffect {
  xi: number;
  pos: Vec3;
  scale?: Vec3;
  whileTrue: () => boolean;
  place: () => { pos: Vec3; angle: number } | null;
  batched: true;
}

/** What `tick` is given for a mover: its set's level (0 for none) and its body (null while it has none to look at; one object a model). */
export interface SetMover {
  objectId: number;
  level: number;
  bones: SetBones | null;
}

const a = new Vector3();
const b = new Vector3();
/** CSfx::Render's lift, and `CSfxPartsLinkShoulder::Render`'s drop. */
const LIFT = 0.2 - 0.05;
const ELBOW_SHARE = 0.6;

/**
 * The glows of the sets in view: `tick` with the movers that wear one now. A mover's effects are made when it has a level and
 * go (the next tick they run) when it has none, another level, or is not given.
 */
export class SetItemGlows {
  private readonly made = new Map<number, { level: number; bones: SetBones; alive: { on: boolean }; count: number }>();

  /**
   * @param play    Plays an effect (the effect manager's `play`).
   * @param stepOf  The rules step now: a joint's world matrix is worked out once a step for all the effects on it.
   */
  constructor(private readonly play: (effect: SetEffect) => void, private readonly stepOf: () => number = () => Number.NaN) {}

  /** For the test hooks: the effects of the sets glowing now. */
  get glowing(): number {
    let count = 0;
    for (const made of this.made.values()) count += made.count;
    return count;
  }

  tick(movers: Iterable<SetMover>): void {
    const seen = new Set<number>();
    for (const mover of movers) {
      if (mover.level < SET_GLOW_MIN || mover.bones === null) continue;
      seen.add(mover.objectId);
      const kept = this.made.get(mover.objectId);
      if (kept !== undefined && kept.level === mover.level && kept.bones === mover.bones) continue; // its body: the same, or a new model's
      if (kept !== undefined) kept.alive.on = false;
      const alive = { on: true };
      const points = setItemPoints(mover.level);
      this.made.set(mover.objectId, { level: mover.level, bones: mover.bones, alive, count: points.length });
      for (const point of points) this.make(point, alive, mover.bones);
    }
    for (const [id, made] of this.made) {
      if (seen.has(id)) continue;
      made.alive.on = false;
      this.made.delete(id);
    }
  }

  private make(point: SetPoint, alive: { on: boolean }, bones: SetBones): void {
    const placed = new WeakMap<Object3D, number>();
    const world = (index: number | undefined, into: Vector3): boolean => {
      const joint = index === undefined ? null : bones.joint(index);
      if (joint === null || joint.parent === null) return false;
      const step = this.stepOf();
      if (placed.get(joint) !== step) {
        joint.updateWorldMatrix(true, false);
        placed.set(joint, step);
      }
      into.setFromMatrixPosition(joint.matrixWorld);
      return true;
    };
    const place = (): { pos: Vec3; angle: number } | null => {
      if (!alive.on) return null;
      const { link } = point;
      let ok: boolean;
      switch (link) {
        case 0: ok = world(15, a); break;
        case 1: ok = world(11, a); break;
        case 2: ok = world(16, a); break;
        case 3: ok = world(12, a); break;
        case 4: ok = world(15, a) && world(16, b); if (ok) a.lerp(b, ELBOW_SHARE); break;
        case 5: ok = world(11, a) && world(12, b); if (ok) a.lerp(b, ELBOW_SHARE); break;
        case 6: ok = world(2, a); break;
        case 7: ok = world(3, a); break;
        case 8: ok = world(bones.hands?.right, a); break;
        case 9: ok = world(bones.hands?.left, a); break;
        default: ok = world(link, a); break; // 26 and 29, the feet
      }
      if (!ok) return null;
      return { pos: toWebPosition([a.x, a.y + LIFT - point.offset, a.z]), angle: 0 };
    };
    const start = place();
    if (start === null) return;
    this.play({ xi: point.xi, pos: start.pos, ...(point.scale === undefined ? {} : { scale: point.scale }), whileTrue: () => alive.on, place, batched: true });
  }
}
