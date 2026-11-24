// Getting into another world on foot, from where the bot is in world 1 (a region with `entry`): a walk along the entry
// points, then the Forsaken Tower's floor teleport (the server only checks that the bot is within 32 m of the tower's
// NPC and holds the fee), or, for a mine, nothing at all: the last point stands inside the walk-in trigger, and the
// World moves the bot.
import { RouteWalker } from './route';
import type { RoleIo } from './types';
import type { Region } from '../settings';

/** The fee of floors 1 to 5 (penya). */
export const TOWER_FEES: readonly number[] = [10_000, 30_000, 50_000, 70_000, 100_000];
/** With too little penya the bot asks again this long after (ms). */
const RETRY_MS = 10 * 60_000;
/** Teleport sent (or the trigger reached) and the bot still here after this long: the walk starts again (ms). */
const STILL_HERE_MS = 30_000;

export type EntryStatus = 'walking' | 'sent' | 'waiting';

export class EntryWalk {
  private walker: RouteWalker;
  private sentAt: number | null = null;
  private retryAt = 0;
  private poorSaid = false;

  constructor(
    private readonly entry: NonNullable<Region['entry']>,
    private readonly io: RoleIo,
    private readonly session: { sendHeavenTowerTeleport(floor: number): void },
    private readonly penya: () => number,
  ) {
    this.walker = new RouteWalker(entry.walk, io);
  }

  step(): EntryStatus {
    const now = this.io.now();
    if (this.sentAt !== null) {
      if (now - this.sentAt < STILL_HERE_MS) return 'sent';
      this.sentAt = null;
      this.walker = new RouteWalker(this.entry.walk, this.io);
    }
    if (now < this.retryAt) return 'waiting';
    const status = this.walker.tick();
    if (status === 'failed') {
      this.walker = new RouteWalker(this.entry.walk, this.io);
      return 'walking';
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
}
