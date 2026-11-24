// A walk along way points, each a straight walk (V15 has no path finding: the routes are drawn so that each leg is
// clear). A walk that makes no progress is asked again every few seconds; one stuck for 20 s turns back the way it came
// and then reports `failed`.
import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance } from './types';
import type { RoleIo } from './types';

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

  constructor(points: readonly Vec3[], private readonly io: RoleIo, opts: { reverse?: boolean } = {}) {
    this.points = opts.reverse === true ? [...points].reverse() : [...points];
    this.progressAt = io.now();
    this.askedAt = io.now();
    this.lastTickAt = io.now();
  }

  tick(): WalkStatus {
    if (this.status !== 'walking') return this.status;
    const at = this.io.now(), gap = at - this.lastTickAt;
    this.lastTickAt = at;
    if (gap > STOOD_STILL_MS) {
      this.progressAt += gap;
      this.askedAt += gap;
    }
    const pos = this.io.position();
    if (pos === undefined) return this.status;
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
    const distance = groundDistance(pos, target);
    if (distance < this.best - 1) {
      this.best = distance;
      this.progressAt = now;
    } else if (now - this.progressAt > STUCK_MS) {
      this.turnBack(pos, now);
    } else if (now - this.askedAt > ASK_AGAIN_MS) {
      // no progress for a while: a jump first (2026-11-24, owner: jump when stuck), then the walk asked again
      if (now - this.progressAt > ASK_AGAIN_MS) this.io.jump();
      this.ask(target, now);
    }
    return this.status;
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

  constructor(private readonly target: Vec3, private readonly io: RoleIo) {
    this.walker = new RouteWalker(io.pathTo(target), io);
  }

  tick(): WalkStatus {
    let status = this.walker.tick();
    if (status === 'failed' && this.starts < TOWN_WALK_STARTS) {
      this.walker = new RouteWalker(this.io.pathTo(this.target, this.starts++), this.io);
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
