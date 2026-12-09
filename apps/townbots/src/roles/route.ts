// A walk along way points, each a straight walk (V15 has no path finding: the routes are drawn so that each leg is
// clear). A walk that makes no progress is asked again every few seconds; one stuck for 20 s turns back the way it came
// and then reports `failed`.
import type { Vec3 } from '@flyffweb/protocol';
import type { Places } from '../settings';
import { between, groundDistance } from './types';
import type { RoleIo, WalkStyle } from './types';

/** Within this of a point, the bot is there (m). */
export const ARRIVE_M = 2;
/** No progress of a metre for this long: the walk is asked again (ms). */
const ASK_AGAIN_MS = 5_000;
/** No progress of a metre for this long: stuck (ms). */
const STUCK_MS = 20_000;
/**
 * Ticks this far apart mean the program stood still in between (it ticks many times a second): that time is not counted
 * as time without progress (2026-11-24, first run of 120: every walking bot of a program said "stuck" in the same few
 * seconds) (ms).
 */
const STOOD_STILL_MS = 5_000;

export type WalkStatus = 'walking' | 'arrived' | 'failed';

/** 2026-12-09 (bot service part 2): a walk with a style (`WalkStyle`). A fight this near the bot is one it watches (m). */
export const WATCH_M = 15;
/** It watches a fight at most this often (ms), and looks for one this often (ms). */
const WATCH_EVERY_MS = 2 * 60_000;
const WATCH_LOOK_MS = 1000;
/** Toward the fight it watches, a step this long (m). */
const WATCH_STEP_M = 0.3;
/** A stop on the way (ms); 1 in 2 a look round: a step this long (m), this far off the way (degrees). */
const PAUSE_MS: [number, number] = [1000, 4000];
const LOOK_STEP_M = 0.5;
const LOOK_DEG: [number, number] = [60, 120];
/** A hop only when the last second made this much way (m); hops and stops at least this far apart (ms). */
const HOP_MOVED_M = 1;
const HOP_GAP_MS = 2000;
const PAUSE_GAP_MS = 3000;
/** Stuck, with a style: a step this long across the way (m), the walk asked again after it (ms). */
const SIDE_STEP_M = 0.8;
const SIDE_STEP_MS = 1000;

/** The route `name` or one of its variants (`Places.routeVariants`), each as likely: a hunt walks out and home along it. */
export function pickRoute(places: Pick<Places, 'routes' | 'routeVariants'>, name: string, random: () => number): Vec3[] {
  const all = [places.routes[name] ?? [], ...(places.routeVariants?.[name] ?? [])];
  return all[Math.min(all.length - 1, Math.floor(random() * all.length))]!;
}

export class RouteWalker {
  private points: Vec3[];
  private index = 0;
  private asked = false;
  private best = Infinity;
  private progressAt: number;
  private askedAt: number;
  private returning = false;
  private status: WalkStatus = 'walking';
  private lastTickAt: number;
  /** The World's put-backs of the bot when the leg began (`RoleIo.putBacks`), and where the leg began. */
  private legPutBacks = 0;
  private legFrom: Vec3 | undefined;
  /** 2026-12-09 (part 2): its style (given, or the bot's own: `RoleIo.walkStyle`), and what it keeps for it. */
  private readonly style: WalkStyle | undefined;
  /** A stop under way (a stop, a watch, a side step): until when, and whether its time counts as time without progress. */
  private stopped: { until: number; counted: boolean } | null = null;
  /** Where the bot was a second ago, and whether it made a metre of way in the last second. */
  private secAt = 0;
  private secPos: Vec3 | undefined;
  private running = false;
  private hopAt = Infinity;
  private pauseAt = Infinity;
  private lookAt = 0;
  private watchedAt = -Infinity;

  constructor(points: readonly Vec3[], private readonly io: RoleIo, opts: { reverse?: boolean; style?: WalkStyle } = {}) {
    this.points = opts.reverse === true ? [...points].reverse() : [...points];
    this.progressAt = io.now();
    this.askedAt = io.now();
    this.lastTickAt = io.now();
    this.style = opts.style ?? io.walkStyle;
    if (this.style !== undefined) {
      this.secAt = io.now();
      this.hopAt = io.now() + this.gap(this.style.hopsPerMin, HOP_GAP_MS);
      this.pauseAt = io.now() + this.gap(this.style.pausesPerMin, PAUSE_GAP_MS);
      this.lookAt = io.now();
    }
  }

  tick(): WalkStatus {
    if (this.status !== 'walking') return this.status;
    const at = this.io.now(), gap = at - this.lastTickAt;
    this.lastTickAt = at;
    if (gap > STOOD_STILL_MS || (this.stopped !== null && !this.stopped.counted)) {
      this.progressAt += gap;
      this.askedAt += gap;
    }
    const pos = this.io.position();
    if (pos === undefined) return this.status;
    if (this.stopped !== null) {
      if (at < this.stopped.until) return this.status;
      // the stop is over: the walk asked again, the way of the next second measured from here
      this.stopped = null;
      this.asked = false;
      this.secAt = at;
      this.secPos = pos;
      this.running = false;
    }
    // past every point already within reach
    while (this.index < this.points.length && groundDistance(pos, this.points[this.index]!) <= ARRIVE_M) this.next();
    if (this.index >= this.points.length) {
      this.status = this.returning ? 'failed' : 'arrived';
      return this.status;
    }
    const target = this.points[this.index]!;
    const now = this.io.now();
    if (!this.asked) {
      this.ask(target, now);
      return this.status;
    }
    if (this.style !== undefined && this.styleStep(this.style, pos, target, now)) return this.status;
    const distance = groundDistance(pos, target);
    if (distance < this.best - 1) {
      this.best = distance;
      this.progressAt = now;
    } else if (now - this.progressAt > STUCK_MS) {
      this.turnBack(pos, now);
    } else if (now - this.askedAt > ASK_AGAIN_MS) {
      // no progress for a while: a jump first (2026-11-24, owner: jump when stuck), then the walk asked again; with a
      // style (2026-12-09) a step across the way instead, the walk asked again after it
      if (now - this.progressAt > ASK_AGAIN_MS) {
        if (this.style === undefined) this.io.jump();
        else {
          this.stepAside(pos, target, SIDE_STEP_M, this.io.random() < 0.5 ? 90 : -90);
          this.askedAt = now;
          this.stopped = { until: now + SIDE_STEP_MS, counted: true };
          return this.status;
        }
      }
      this.ask(target, now);
    }
    return this.status;
  }

  /**
   * 2026-12-09 (part 2): the style's moves on the way: a stop to watch a real player's fight near it (at most once in 2
   * minutes, a step toward it), a short stop (1 in 2 a look round), a hop while it runs. Whether it stopped.
   */
  private styleStep(style: WalkStyle, pos: Vec3, target: Vec3, now: number): boolean {
    if (now - this.secAt >= 1000) {
      this.running = this.secPos !== undefined && groundDistance(pos, this.secPos) >= HOP_MOVED_M;
      this.secAt = now;
      this.secPos = pos;
    }
    if (style.watch !== undefined && now >= this.lookAt && now - this.watchedAt >= WATCH_EVERY_MS) {
      this.lookAt = now + WATCH_LOOK_MS;
      const fight = style.watch();
      if (fight !== undefined) {
        this.watchedAt = now;
        const d = groundDistance(pos, fight);
        if (d > 0) this.io.walkTo([pos[0] + ((fight[0] - pos[0]) / d) * WATCH_STEP_M, pos[1], pos[2] + ((fight[2] - pos[2]) / d) * WATCH_STEP_M]);
        else this.io.walkTo(pos);
        this.stopped = { until: now + between(this.io.random, style.watchSec[0] * 1000, style.watchSec[1] * 1000), counted: false };
        return true;
      }
    }
    if (now >= this.pauseAt) {
      const until = now + between(this.io.random, PAUSE_MS[0], PAUSE_MS[1]);
      if (this.io.random() < 0.5) {
        const deg = LOOK_DEG[0] + this.io.random() * (LOOK_DEG[1] - LOOK_DEG[0]);
        this.stepAside(pos, target, LOOK_STEP_M, this.io.random() < 0.5 ? deg : -deg);
      } else this.io.walkTo(pos);
      this.stopped = { until, counted: false };
      this.pauseAt = until + this.gap(style.pausesPerMin, PAUSE_GAP_MS);
      return true;
    }
    if (this.running && now >= this.hopAt) {
      this.io.jump();
      this.hopAt = now + this.gap(style.hopsPerMin, HOP_GAP_MS);
    }
    return false;
  }

  /** The time to the next of something that comes `perMin` times a minute (none: never), at least `least` (ms). */
  private gap(perMin: number, least: number): number {
    if (!(perMin > 0)) return Infinity;
    return Math.max(least, -Math.log(1 - this.io.random()) * (60_000 / perMin));
  }

  /** A step of `m` from where the bot stands, `deg` degrees off the way to `target`. */
  private stepAside(pos: Vec3, target: Vec3, m: number, deg: number): void {
    const way = Math.atan2(target[2] - pos[2], target[0] - pos[0]) + (deg * Math.PI) / 180;
    this.io.walkTo([pos[0] + Math.cos(way) * m, pos[1], pos[2] + Math.sin(way) * m]);
  }

  private next(): void {
    this.index++;
    this.asked = false;
    this.best = Infinity;
  }

  private ask(target: Vec3, now: number): void {
    const pos = this.io.position();
    this.io.walkTo(target);
    this.asked = true;
    this.askedAt = now;
    // a new leg: its distance as it starts is the mark progress is measured from
    if (this.best === Infinity) {
      this.best = pos === undefined ? Infinity : groundDistance(pos, target);
      this.progressAt = now;
      this.legPutBacks = this.io.putBacks();
      this.legFrom = pos;
    }
  }

  /** Back over the points already passed, the nearest first; nothing passed: failed now. */
  private turnBack(pos: Vec3, now: number): void {
    if (this.returning) {
      this.status = 'failed';
      return;
    }
    // where it stands, and whether the World kept putting it back (its move check refused the positions it claimed)
    const n = this.io.putBacks() - this.legPutBacks;
    const back = n === 0 ? 'the World never put it back' : n === 1 ? 'the World put it back once' : `the World put it back ${n} times`;
    const moved = this.legFrom === undefined ? 0 : groundDistance(pos, this.legFrom);
    this.io.log(`stuck at ${pos.map(Math.round).join(',')} on the way to ${this.points[this.index]!.map(Math.round).join(',')} (moved ${moved.toFixed(1)} m; ${this.io.moveInfo()}; ${back}): turning back`);
    this.returning = true;
    this.points = this.points.slice(0, this.index).reverse();
    this.index = 0;
    this.asked = false;
    this.best = Infinity;
    while (this.index < this.points.length && groundDistance(pos, this.points[this.index]!) <= ARRIVE_M) this.index++;
    if (this.index >= this.points.length) {
      this.status = 'failed';
      return;
    }
    this.ask(this.points[this.index]!, now);
  }
}

/** A town walk that gets stuck is tried from this many different starting places in all before it fails. */
const TOWN_WALK_STARTS = 8;

/**
 * A walk to one place in town, through the places on the way (`RoleIo.pathTo`): the route walker (asked again every
 * few seconds, stuck after 20 s), and `arrived` as soon as the bot is within reach of the place, even in the tick that
 * asked for the walk. A stuck walk starts again from the next nearest place (the nearest may be behind a fence from
 * where the bot stands), `failed` after the 8th, and then the bot is trapped (`RoleIo.trapped`, said once).
 */
export class TownWalk {
  private walker: RouteWalker;
  private starts = 1;
  private trappedSaid = false;

  constructor(private readonly target: Vec3, private readonly io: RoleIo, private readonly style?: WalkStyle) {
    this.walker = new RouteWalker(io.pathTo(target), io, style === undefined ? {} : { style });
  }

  tick(): WalkStatus {
    let status = this.walker.tick();
    if (status === 'failed' && this.starts < TOWN_WALK_STARTS) {
      this.walker = new RouteWalker(this.io.pathTo(this.target, this.starts++), this.io, this.style === undefined ? {} : { style: this.style });
      status = 'walking';
    }
    const pos = this.io.position();
    if (status === 'walking' && pos !== undefined && groundDistance(pos, this.target) <= ARRIVE_M) return 'arrived';
    if (status === 'failed' && !this.trappedSaid) {
      this.trappedSaid = true;
      this.io.trapped();
    }
    return status;
  }
}
