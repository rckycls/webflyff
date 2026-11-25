// Getting into another world on foot, from where the bot is in world 1 (a region with `entry`): a walk along the entry
// points, then the Forsaken Tower's floor teleport (the server only checks that the bot is within 32 m of the tower's
// NPC and holds the fee), or, for a mine, nothing at all: the last point stands inside the walk-in trigger, and the
// World moves the bot. The walk starts (and starts again) at its point nearest the bot: the town Blinkwing a hunter
// takes home lands it on the walk's first point, a revival puts it on a later one (2026-11-25, final review).
import { RouteWalker } from './route';
import { groundDistance } from './types';
import type { RoleIo } from './types';
import type { Region } from '../settings';

/** The fee of floors 1 to 5 (penya). */
export const TOWER_FEES: readonly number[] = [10_000, 30_000, 50_000, 70_000, 100_000];
/** With too little penya the bot asks again this long after (ms). */
const RETRY_MS = 10 * 60_000;
/** Teleport sent (or the trigger reached) and the bot still here after this long: the walk starts again (ms). */
const STILL_HERE_MS = 30_000;
/** Tries in a row that did not get the bot in (a walk stuck, a teleport or trigger that did not move it)... */
const FAILS_BEFORE_WAIT = 3;
/** ...and then it waits this long before it tries again (ms). */
const FAILED_WAIT_MS = 10 * 60_000;

export type EntryStatus = 'walking' | 'sent' | 'waiting';

export class EntryWalk {
  /** The walk from the point nearest the bot; made when a try begins. */
  private walker: RouteWalker | undefined;
  private sentAt: number | null = null;
  private retryAt = 0;
  private poorSaid = false;
  private fails = 0;
  private failSaid = false;

  constructor(
    private readonly entry: NonNullable<Region['entry']>,
    private readonly io: RoleIo,
    private readonly session: { sendHeavenTowerTeleport(floor: number): void },
    private readonly penya: () => number,
  ) {}

  step(): EntryStatus {
    const now = this.io.now();
    if (this.sentAt !== null) {
      if (now - this.sentAt < STILL_HERE_MS) return 'sent';
      this.sentAt = null;
      this.failed(now);
    }
    if (now < this.retryAt) return 'waiting';
    this.walker ??= this.fromNearest();
    const status = this.walker.tick();
    if (status === 'failed') {
      this.failed(now);
      return now < this.retryAt ? 'waiting' : 'walking';
    }
    if (status === 'walking') return 'walking';
    const floor = this.entry.towerFloor;
    if (floor === undefined) {
      this.sentAt = now;
      return 'sent';
    }
    const fee = TOWER_FEES[floor - 1]!;
    if (this.penya() < fee) {
      if (!this.poorSaid) {
        this.poorSaid = true;
        this.io.log(`the tower's floor ${floor} costs ${fee} penya and it holds ${this.penya()}: it waits and asks again in 10 minutes`);
      }
      this.retryAt = now + RETRY_MS;
      return 'waiting';
    }
    this.session.sendHeavenTowerTeleport(floor);
    this.sentAt = now;
    return 'sent';
  }

  /** The entry walk from its point nearest where the bot stands (the first when it is nowhere yet). */
  private fromNearest(): RouteWalker {
    const walk = this.entry.walk, pos = this.io.position();
    let from = 0;
    if (pos !== undefined) {
      for (let i = 1; i < walk.length; i++) if (groundDistance(pos, walk[i]!) < groundDistance(pos, walk[from]!)) from = i;
    }
    return new RouteWalker(walk.slice(from), this.io);
  }

  /**
   * A try that did not get the bot in: the next starts afresh from the point nearest it; after 3 in a row it waits 10
   * minutes (said once), which also keeps it from sending teleports over and over.
   */
  private failed(now: number): void {
    this.walker = undefined;
    if (++this.fails < FAILS_BEFORE_WAIT) return;
    this.fails = 0;
    this.retryAt = now + FAILED_WAIT_MS;
    if (this.failSaid) return;
    this.failSaid = true;
    const pos = this.io.position();
    const at = pos === undefined ? '' : ` (at ${Math.round(pos[0])},${Math.round(pos[2])})`;
    this.io.log(`${FAILS_BEFORE_WAIT} tries in a row did not get it into its world${at}: from now on it waits 10 minutes after every ${FAILS_BEFORE_WAIT} that fail`);
  }
}
