// 2026-11-30 (blinkpool): where the Magician's Blinkpool (`SI_MAG_MAG_BLINKPOOL`, `WUI_TARGETCURSORPTZ`) blinks the player
// to. Neuz takes the point of the ground under the mouse as the skill is used and keeps it in `CWndWorld::m_vTelePos`:
//
//   CMover::CMD_SetUseSkill   _Common/MoverMsg.cpp:227-358     the point, shortened to the range, off land that forbids it
//   ProcessMoveArrival        _Common/MoverMove.cpp:106-125    the line to it, the mark, then USESKILL
//   CMover::OnMagicSkill      _Common/MoverActEvent.cpp:541-564  at the hit, the line again, then TELESKILL with the point
//   CDPSrvr::OnTeleSkill      WORLDSERVER/DPSrvr.cpp:2180-2225  the World: once per Blinkpool begun, within 10 s, within the
//                                                               range + 5 m on the ground, then REPLACE (SETPOS)
//
// The phone has no mouse, and a tap on the ground is awkward with a thumb on the stick: there the point is the skill's whole
// range ahead of the way the player faces (`blinkAhead`), on the floor there, and Neuz's rules take it from that point on.

import type { Vec3 } from '@flyffweb/protocol';
import { HAttr, NO_FLOOR, processUnderCollision } from '../sim/collision';
import type { Ground } from '../sim/collision';

const f32 = Math.fround;

/**
 * `dwSkillRange` of `SA_BLINKPOOL_L01` to `L20` (`Resource/propSkillAdd.csv:1063-1082`): how far Blinkpool blinks at each
 * level (m), which the World checks too (`pBlinkAdd->dwSkillRange + 5.0F`). The web catalog keeps no skill range.
 */
export const BLINKPOOL_RANGES: readonly number[] = [14, 14, 14, 15, 15, 15, 15, 16, 16, 16, 16, 17, 17, 17, 18, 18, 18, 19, 19, 20];

/** Blinkpool's range at `level`: `GetAddSkillProp` reads level 0 as level 1; past the 20th, the 20th. */
export function blinkRange(level: number): number {
  const i = Math.min(BLINKPOOL_RANGES.length, Math.max(1, Math.trunc(level))) - 1;
  return BLINKPOOL_RANGES[i]!;
}

/** `a + dir * length`, in floats as `D3DXVECTOR3`'s operators. */
const along = (a: Vec3, dir: Vec3, length: number): Vec3 =>
  [f32(a[0] + f32(dir[0] * length)), f32(a[1] + f32(dir[1] * length)), f32(a[2] + f32(dir[2] * length))];

/** `D3DXVec3LengthSq( a - b )`. */
function distSq(a: Vec3, b: Vec3): number {
  const x = f32(a[0] - b[0]), y = f32(a[1] - b[1]), z = f32(a[2] - b[2]);
  return f32(f32(f32(x * x) + f32(y * y)) + f32(z * z));
}

/** `D3DXVec3Normalize`: (0, 0, 0) for no length. */
function normalized(v: Vec3): Vec3 {
  const length = f32(Math.hypot(v[0], v[1], v[2]));
  return length === 0 ? [0, 0, 0] : [f32(v[0] / length), f32(v[1] / length), f32(v[2] / length)];
}

/**
 * `CMD_SetUseSkill`'s `WUI_TARGETCURSORPTZ` (`MoverMsg.cpp:251-334`): the point Blinkpool blinks the player standing at
 * `from` to, for the point `picked`, `range` being the level's `dwSkillRange` and `landAttr` the land's `HATTR_*`
 * (`GetHeightAttribute`). Copied as it is, its oddities too:
 * - farther than the range (in 3D): the point the range along the way to it, at its height; on land that is not plain
 *   (`HATTR_NONE`), a metre nearer at a time until it is (or no-fly land), then a metre nearer still, and if that is not
 *   plain land the player stays where it stands;
 * - within the range: on land that is not plain, a metre *behind* the player at a time (`fLength -= 1.0f` from 0) until it
 *   is, or no-fly land; past the range behind, the player stays where it stands.
 * Not Neuz's: a `picked` at `from` itself (no way to go) gives `from`, where Neuz would loop for ever on land that is not
 * plain. The school event's line test (`EVE_SCHOOL`) is left out: the event is off.
 */
export function blinkDestination(from: Vec3, picked: Vec3, range: number, landAttr: (x: number, z: number) => number): Vec3 {
  const maxDistSq = f32(range * range);
  const way: Vec3 = [f32(picked[0] - from[0]), f32(picked[1] - from[1]), f32(picked[2] - from[2])];
  const dir = normalized(way);
  if (dir[0] === 0 && dir[1] === 0 && dir[2] === 0) return [...from];
  const attrAt = (p: Vec3): number => landAttr(p[0], p[2]);
  let pos: Vec3 = [...picked];
  if (distSq(picked, from) > maxDistSq) {
    let length = f32(range);
    pos = along(from, dir, length);
    pos[1] = picked[1];
    let attr = attrAt(pos);
    if (attr !== HAttr.NONE) {
      while (attr !== HAttr.NONE) {
        if (attr === HAttr.NOFLY) break;
        length = f32(length - 1);
        pos = along(from, dir, length);
        attr = attrAt(pos);
        if (distSq(pos, from) > maxDistSq) {
          pos = [...from];
          break;
        }
      }
      // once more a metre nearer, whatever the loop found (Neuz's `vPos = GetPos()` above is lost here too)
      length = f32(length - 1);
      pos = along(from, dir, length);
      if (attrAt(pos) !== HAttr.NONE) pos = [...from];
    }
    return pos;
  }
  let attr = attrAt(pos);
  let length = 0;
  while (attr !== HAttr.NONE) {
    if (attr === HAttr.NOFLY) break;
    length = f32(length - 1);
    pos = along(from, dir, length);
    attr = attrAt(pos);
    if (distSq(pos, from) > maxDistSq) {
      pos = [...from];
      break;
    }
  }
  return pos;
}

/** How far over the higher of the feet and the land there the phone's point looks down for a floor (m). */
const FLOOR_LOOK = 1;

/**
 * The phone's point for Blinkpool (no mouse; owner's report "blinkpool not working mobile mode"): `range` ahead of `from`
 * on the ground along `angle` (the way the player faces, `AngleToVectorXZ`: x sin, z -cos), at the height of the floor
 * there: the highest the movers' own test finds under a point a metre over the higher of the feet and the land
 * (`processUnderCollision`: an object's top within 1.5 m, else the land), so a bridge the player is on stays under it and a
 * slope up or down is followed. No land loaded and nothing there: the feet's height.
 */
export function blinkAhead(from: Vec3, angle: number, range: number, ground: Ground): Vec3 {
  const rad = f32(f32(angle) * f32(Math.PI / 180));
  const x = f32(from[0] + f32(f32(Math.sin(rad)) * range));
  const z = f32(from[2] + f32(f32(-Math.cos(rad)) * range));
  const land = ground.terrainHeight(x, z);
  const top = Math.max(from[1], land ?? from[1]);
  const floor = processUnderCollision([0, 0, 0], [x, f32(top + FLOOR_LOOK), z], ground);
  return [x, floor > NO_FLOOR ? floor : from[1], z];
}
