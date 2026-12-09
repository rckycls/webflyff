// 2026-12-09 (bot service part 2; owner: "they just jump a lot on their position"): with no monster in reach, a hunter
// walks to another part of its field, away from the other bots, instead of jumping where it stands.
import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance } from '@flyffweb/client/src/world/autoplay/targets';
import type { Field } from './targets';

/** The shortest roam, when the field allows it (m). */
export const ROAM_MIN_M = 10;
/** Roam points stay this share of the field's radius from its centre. */
const ROAM_SHARE = 0.85;
const TRIES = 8;

/** A point to walk to: of 8 tries in the field, those at least `ROAM_MIN_M` away (none: all), the one farthest from its nearest other bot. */
export function roamPoint(field: Field, at: Vec3, others: readonly Vec3[], random: () => number): Vec3 {
  const tries: Vec3[] = [];
  for (let n = 0; n < TRIES; n++) {
    const r = ROAM_SHARE * field.radius * Math.sqrt(random()), a = random() * 2 * Math.PI;
    tries.push([field.center[0] + r * Math.cos(a), field.center[1], field.center[2] + r * Math.sin(a)]);
  }
  const far = tries.filter((p) => groundDistance(p, at) >= ROAM_MIN_M);
  const pool = far.length > 0 ? far : tries;
  const room = (p: Vec3): number => others.reduce((least, o) => Math.min(least, groundDistance(p, o)), Infinity);
  let best = pool[0]!, bestRoom = room(best);
  for (const p of pool.slice(1)) {
    const r = room(p);
    if (r > bestRoom) { best = p; bestRoom = r; }
  }
  return best;
}
