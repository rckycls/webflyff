// 2026-12-12 (lag batch 1): which movers the world screen steps in full. A town holds hundreds, and each full step walks
// one through the collision of the land and the objects, 60 times a second. One the frame does not draw
// (`MoverViews.cull`: off screen, or beyond the crowd's limit) is put where it is going instead (`settleMover`), unless
// something the player does could turn on where it is in between: a monster close by, anything fighting, in the air,
// following something, or walking with nowhere it is going to (only its own steps move that one).

import type { Vec3 } from '@flyffweb/protocol';
import type { Mover } from '../WorldState';
import { ObjSta, ObjStaF } from './constants';

/** A monster this near the own character (metres, on the ground plane) is stepped in full, drawn or not. */
export const FULL_STEP_RANGE_M = 64;

const BUSY = ObjSta.ATK_ALL | ObjSta.DMG_ALL | ObjSta.ACTION_ALL | ObjSta.JUMP_ALL;

/** Whether `m`, which the frame does not draw, is still stepped in full; `own` is where the own character is. */
export function needsFullStep(m: Mover, own: Vec3 | null): boolean {
  const { act, dest } = m;
  if (act.state & BUSY) return true;
  if (m.flying || act.stateFlag & ObjStaF.FLY) return true;
  if (m.ai !== undefined || (dest !== null && dest.targetId !== null)) return true;
  if (m.kind === 'monster' && own !== null) {
    const x = act.body.pos[0] - own[0], z = act.body.pos[2] - own[2];
    if (x * x + z * z <= FULL_STEP_RANGE_M * FULL_STEP_RANGE_M) return true;
  }
  const move = act.state & ObjSta.MOVE_ALL;
  return (move === ObjSta.FMOVE || move === ObjSta.BMOVE) && (dest === null || dest.pos === null);
}
