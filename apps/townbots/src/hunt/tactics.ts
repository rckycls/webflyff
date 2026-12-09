// 2026-12-09 (bot service part 2; owner: "they die a lot", "look like actual players"): how a hunter fights. Skills
// with plain hits between them and never the same skill twice in a row, backing off from a crowd when low, a ranged
// bot stepping back from a monster in its face, melee bots circling a little, and gathering a few monsters for an area
// skill. Pure: the hunter (`hunter.ts`) acts on what these say.
import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance } from '@flyffweb/client/src/world/autoplay/targets';
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import type { Field } from './targets';

/** The next attack: null for a plain hit (about `plainHits` of the time, or no skill usable); else a usable slot, not `last` when another is. */
export function pickAttack(ready: readonly number[], usable: (slot: number) => boolean, last: number | null, plainHits: number, random: () => number): number | null {
  if (random() < plainHits) return null;
  const ok = ready.filter(usable);
  if (ok.length === 0) return null;
  const pool = ok.length > 1 && last !== null ? ok.filter((s) => s !== last) : ok;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
}

/** Whether to back off: two or more monsters on us and HP below `backOffAt` %. */
export function backOff(hpPercent: number, attackers: number, backOffAt: number): boolean {
  return attackers >= 2 && hpPercent < backOffAt;
}

/** A field's points stay this share of its radius from the centre. */
const INSIDE = 0.9;

function inside(p: Vec3, field: Field): Vec3 {
  const dx = p[0] - field.center[0], dz = p[2] - field.center[2], d = Math.hypot(dx, dz), max = INSIDE * field.radius;
  if (d <= max) return p;
  return [field.center[0] + (dx / d) * max, p[1], field.center[2] + (dz / d) * max];
}

/** Turns of the away way tried when the field's edge cuts it short, the nearest first, up to a quarter turn (along the edge). */
const AWAY_TURNS = [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2];

/**
 * `dist` m away from the mean of `from`, kept inside 0.9 × the field's radius. 2026-12-10 (final review): where the edge
 * cuts that way under half of `dist` (a bot near the edge with its monsters inside barely moved), the nearest turn of
 * it that goes at least half and ends farther from them; none: the straight way, cut short.
 */
export function awayPoint(at: Vec3, from: readonly Vec3[], field: Field, dist: number): Vec3 {
  let dx = 0, dz = 0;
  let mean: [number, number] | undefined;
  if (from.length > 0) {
    mean = [from.reduce((s, p) => s + p[0], 0) / from.length, from.reduce((s, p) => s + p[2], 0) / from.length];
    dx = at[0] - mean[0]; dz = at[2] - mean[1];
  }
  if (Math.hypot(dx, dz) < 1e-6) { dx = field.center[0] - at[0]; dz = field.center[2] - at[2]; }
  if (Math.hypot(dx, dz) < 1e-6) { dx = 1; dz = 0; }
  const d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
  const fromThem = (p: Vec3): number => (mean === undefined ? Infinity : Math.hypot(p[0] - mean[0], p[2] - mean[1]));
  const start = fromThem(at);
  let straight: Vec3 | undefined;
  for (const turn of AWAY_TURNS) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const p = inside([at[0] + (ux * c - uz * s) * dist, at[1], at[2] + (ux * s + uz * c) * dist], field);
    straight ??= p;
    if (Math.hypot(p[0] - at[0], p[2] - at[2]) >= dist / 2 && (mean === undefined || fromThem(p) > start)) return p;
  }
  return straight!;
}

/** A ranged bot steps back from a monster this close (m). */
export const KITE_NEAR_M = 3;
const KITE_TO: [number, number] = [5, 7];
const KITE_SPREAD = Math.PI / 6;

/** With the target within 3 m: a point 5-7 m from it on our side, turned up to 30° either way; else null. */
export function kitePoint(at: Vec3, target: Vec3, random: () => number): Vec3 | null {
  if (groundDistance(at, target) > KITE_NEAR_M) return null;
  const dx = at[0] - target[0], dz = at[2] - target[2];
  const base = Math.hypot(dx, dz) < 1e-6 ? random() * 2 * Math.PI : Math.atan2(dz, dx);
  const a = base + (random() * 2 - 1) * KITE_SPREAD, r = KITE_TO[0] + random() * (KITE_TO[1] - KITE_TO[0]);
  return [target[0] + r * Math.cos(a), at[1], target[2] + r * Math.sin(a)];
}

const CIRCLE_MIN_M = 1.2;
const CIRCLE_TURN: [number, number] = [40, 80];

/** A step around the target: the same distance (at least 1.2 m), turned 40-80° either way. */
export function circlePoint(at: Vec3, target: Vec3, random: () => number): Vec3 {
  const dx = at[0] - target[0], dz = at[2] - target[2];
  const r = Math.max(CIRCLE_MIN_M, Math.hypot(dx, dz));
  const base = Math.hypot(dx, dz) < 1e-6 ? 0 : Math.atan2(dz, dx);
  const turn = ((CIRCLE_TURN[0] + random() * (CIRCLE_TURN[1] - CIRCLE_TURN[0])) * Math.PI) / 180;
  const a = base + (random() < 0.5 ? -turn : turn);
  return [target[0] + r * Math.cos(a), at[1], target[2] + r * Math.sin(a)];
}

/** Monsters tagged for a gather are this close (m). */
export const GATHER_M = 10;
/** The longest gather: then blast with two or more, or give up (ms). */
export const GATHER_MS = 12_000;

export interface GatherView { hittingUs: ReadonlySet<number>; candidates: readonly TargetMover[]; at: Vec3; now: number }

/**
 * A gather for an area skill: tag (hit once) the nearest monster within 10 m not yet on us, one at a time, until `want`
 * hit us ('blast'), or 12 s pass (two or more: 'blast'; fewer: null, give up). Nothing left to tag: 'blast' with two
 * or more, else null.
 */
export class Gatherer {
  private current: number | null = null;

  constructor(private readonly want: number, private readonly started: number) {}

  next(o: GatherView): { tag: number } | 'blast' | null {
    const on = o.hittingUs.size;
    if (on >= this.want) return 'blast';
    if (o.now - this.started >= GATHER_MS) return on >= 2 ? 'blast' : null;
    const near = o.candidates.filter((m) => !o.hittingUs.has(m.objectId) && groundDistance(o.at, m.act.body.pos) <= GATHER_M);
    if (this.current !== null && near.some((m) => m.objectId === this.current)) return { tag: this.current };
    near.sort((a, b) => groundDistance(o.at, a.act.body.pos) - groundDistance(o.at, b.act.body.pos));
    const next = near[0];
    if (next === undefined) {
      this.current = null;
      return on >= 2 ? 'blast' : null;
    }
    this.current = next.objectId;
    return { tag: next.objectId };
  }
}
