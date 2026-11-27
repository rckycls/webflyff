// 2026-11-28 (graphics-presets, custom; docs/superpowers/specs/2026-11-28-graphics-presets-design.md): the Video page's
// Effects, which combat effects are drawn. A combat request says who made it (`by`) and whom it lands on (`on`):
//  - High: all of them (as before);
//  - Middle: those from or onto the own character, the own pet or the party, wherever they are, and the others' within
//    `EFFECT_NEAR_M` of the own character (on the ground plane: the weapon glow's reach);
//  - Low: only those from or onto the own character, pet or party.
// A request with neither (a world effect, a CREATESFXOBJ at a place) is always drawn.

import type { Vec3 } from '@flyffweb/formats';
import type { DetailLevel } from '../options/gameOptions';

/** Middle's reach for the others' effects, metres from the own character. */
export const EFFECT_NEAR_M = 25;

/** Who a combat effect comes from and lands on: object ids, or null. */
export interface EffectParties {
  by: number | null;
  on: number | null;
}

/**
 * Whether a combat effect at `at` (D3D) with `parties` is drawn under Effects `level`; `own.ids` are the own character,
 * own pets and party members, `own.at` the own character's place (D3D).
 */
export function effectShown(
  level: DetailLevel, parties: EffectParties, at: Vec3, own: { ids: ReadonlySet<number>; at: Vec3 },
): boolean {
  if (level === 0) return true;
  if (parties.by === null && parties.on === null) return true;
  if ((parties.by !== null && own.ids.has(parties.by)) || (parties.on !== null && own.ids.has(parties.on))) return true;
  if (level === 2) return false;
  return Math.hypot(at[0] - own.at[0], at[2] - own.at[2]) <= EFFECT_NEAR_M;
}
