// 2026-12-22: attacking other players on the PK channel (EVE_PK on, `PK` in the World's WorldServer.ini).
//
//   CMover::IsPKAttackAble, IsPKInspection   _Common/Mover.cpp        Neuz: PK on, neither player safe (IsPKPVPInspectionBase:
//                                                                     a safe region, up to the limit level, flying), and in a
//                                                                     penalty region (every PK map of this server) Ctrl held
//                                                                     unless the target is chaotic
//   CMover::GetHitType                       _Common/MoverAttack.cpp  the World's own say at each hit: the same, and no base job
//
// Two differences. The browser keeps Ctrl with the digits for its tabs, so a skill could never be used with it held: the
// press says it once instead (Ctrl and a click, or the phone's Attack button), for that target alone
// (`AttackLoop.forcedAttack`). And of the safe regions the client knows only the towns (townRegions.ts): elsewhere the
// World refuses the hit.

import { inTown } from './townRegions';
import type { Mover } from '../WorldState';

/** `LIMITE_LEVEL` (Resource/PKSetting.inc): up to this level nobody attacks or is attacked. */
export const PK_LIMIT_LEVEL = 20;

function pkSafe(mover: Mover, worldId: number): boolean {
  const player = mover.added.player;
  return player === undefined || player.level <= PK_LIMIT_LEVEL || player.job === 0 || mover.act.isFlying() ||
    inTown(worldId, mover.act.body.pos);
}

/** Whether `own` may attack the player `target` where PK is on; `forced`: the player chose to (Ctrl). */
export function pkAllows(own: Mover, target: Mover, worldId: number, forced: boolean): boolean {
  if (pkSafe(own, worldId) || pkSafe(target, worldId)) return false;
  return forced || (target.added.player?.pkPropensity ?? 0) > 0; // IsChaotic
}
