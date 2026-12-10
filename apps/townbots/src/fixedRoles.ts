// A bot's own role for good (2026-11-24, 120 bots: so many of each in each place): which role runs it, how long one run
// lasts before the bot starts the same role again (a hunter walks home now and then, as a player does to restock), and
// what a bot does that is not in its region's world (a hunting ground can be a world of its own: a death there wakes
// the bot in a town of another world, and the region's Blinkwing brings it back).
import type { BotRole, Range, Region, Role } from './settings';
import type { RoleRunner, RoleStatus } from './roles/types';

const MIN = 60_000;

/** The role that does each fixed role's work. */
export const FIXED_ROLE: Readonly<Record<BotRole, Role>> = { idle: 'afk', patrol: 'wandering', hunter: 'farming', vendor: 'shop', giants: 'giants' };

/**
 * One run of each fixed role (ms): from the first to the second; a vendor closes for a short break after each run.
 * 2026-12-02 (owner: "make bots more active in hunting"): a hunter's run 90-240 minutes (was 60-180): fewer walks home.
 */
const DURATION: Readonly<Record<BotRole, readonly [number, number]>> = {
  idle: [10 * MIN, 25 * MIN], patrol: [20 * MIN, 60 * MIN], hunter: [90 * MIN, 240 * MIN], vendor: [20 * MIN, 40 * MIN], giants: [60 * MIN, 180 * MIN],
};

/** When its role cannot start (every spot taken, fighting off), the bot stands about this long and tries again (ms). */
export const FIXED_FALLBACK_MS = 5 * MIN;
/**
 * 2026-12-02 (owner: "make bots more active in hunting"): a hunter or giants bot tries again after 2 minutes, and rests
 * that long in town after two hunts that did not work out (was 5 minutes, as the others still do).
 */
export const HUNT_FALLBACK_MS = 2 * MIN;

/** How long a bot of `role` stands about before it tries its role again (ms). */
export function fallbackMs(role: BotRole): number {
  return role === 'hunter' || role === 'giants' ? HUNT_FALLBACK_MS : FIXED_FALLBACK_MS;
}

/** How long one run of `role` lasts (ms); 2026-12-09 (part 2): a hunter's `runMin` minutes with the behaviour settings. */
export function fixedDuration(role: BotRole, random: () => number, runMin?: Range): number {
  const [min, max] = role === 'hunter' && runMin !== undefined ? [runMin[0] * MIN, runMin[1] * MIN] : DURATION[role];
  return min === Infinity ? Infinity : min + random() * (max - min);
}

/** The world an `entry.walk` is in. */
export const ENTRY_WORLD = 1;

/**
 * Whether a bot in world `worldId` is where its region is (`here`), can go there with the region's Blinkwing it holds
 * (`use`), or cannot (`stuck`: it stands still). A region with an `entry` is reached on foot (`entry`: `EntryWalk`) from world 1, not with a Blinkwing.
 */
export function needsArrival(region: Pick<Region, 'world' | 'arriveItem' | 'entry'>, worldId: number, held: ReadonlySet<number>): 'here' | 'use' | 'stuck' | 'entry' {
  if (worldId === region.world) return 'here';
  // the entry walk's points are world 1's: a bot in another world (a tower floor, a town elsewhere) takes the old way
  if (region.entry !== undefined && worldId === ENTRY_WORLD) return 'entry';
  return region.arriveItem !== undefined && held.has(region.arriveItem) ? 'use' : 'stuck';
}

/**
 * The worlds a bot of `region` opens up to Auto Play (`AutoPlaySettings.openWorlds`): a region reached on foot (`entry`)
 * hunts in its own world, which Auto Play may block for players (the mine's); the others none (2026-11-25, final review).
 */
export function autoPlayWorlds(region: Pick<Region, 'world' | 'entry'>): number[] | undefined {
  return region.entry !== undefined ? [region.world] : undefined;
}

/** A hunt that farmed less than this (ms) did not work out: the walk out failed, or Auto Play stopped at once. */
const HUNT_WORKED_MS = MIN;
/** Hunts in a row that did not work out before the hunter goes home. */
const HUNT_FAILS_HOME = 2;

/**
 * A hunter's recovery (2026-11-24): after two hunts in a row that did not work out (stuck on the way, or Auto Play
 * would not run there), it goes back to town (its town's Blinkwing) and rests before hunting again; a hunt that worked,
 * or a death (it wakes in town anyway), starts the count again.
 */
export class HuntRecovery {
  private fails = 0;

  /** One hunt ended after `farmedMs` at the spot (`died`: it ended with a death): hunt `again`, or go `home` first. */
  ended(farmedMs: number, died: boolean): 'again' | 'home' {
    if (died || farmedMs >= HUNT_WORKED_MS) {
      this.fails = 0;
      return 'again';
    }
    this.fails++;
    if (this.fails < HUNT_FAILS_HOME) return 'again';
    this.fails = 0;
    return 'home';
  }
}

/** A trapped bot uses its town's Blinkwing at most this often (ms). */
const TRAP_ESCAPE_EVERY_MS = 10 * MIN;

/**
 * A bot no walk gets out from where it stands (2026-11-24, the first run of 120: bots left on fenced grass since round
 * 2; `RoleIo.trapped`): it uses its town's Blinkwing (`use`), at most every 10 minutes (`wait` in between); holding
 * none, `none` as often (the refill brings 3).
 */
export class TrapEscape {
  private last = -Infinity;

  ask(now: number, holdsWing: boolean): 'use' | 'wait' | 'none' {
    if (now - this.last < TRAP_ESCAPE_EVERY_MS) return 'wait';
    this.last = now;
    return holdsWing ? 'use' : 'none';
  }
}

/** The item that takes a bot of `region` to its town: the town's own Blinkwing, else the region's arrival one. */
export function homeItem(region: Pick<Region, 'homeItem' | 'arriveItem'>): number | undefined {
  return region.homeItem ?? region.arriveItem;
}

/** A vendor's break between two runs of its shop ("brb": it closes, stands, and opens again with what it holds) (ms). */
export function vendorBreakMs(random: () => number): number {
  return 30_000 + random() * 60_000;
}

/** A sold-out vendor relogs (its restock is an item send, handed over at a login) at most this often (ms). */
const RELOG_EVERY_MS = 30 * MIN;

/** A vendor that still sells relogs at a break this long after its last login (ms): its restock comes at a login. */
const RELOG_AT_BREAK_MS = 6 * 60 * MIN;

/**
 * When a vendor relogs for its restock (2026-11-24): sold out, at once unless it logged in within the last 30 minutes
 * (then it waits); still selling, at a break once 6 hours passed (the restock is written every 6 hours). `since`: its
 * login (the program's start).
 */
export class VendorRelog {
  private lastAt: number;

  constructor(since: number) {
    this.lastAt = since;
  }

  soldOut(now: number): 'relog' | 'wait' {
    if (now - this.lastAt < RELOG_EVERY_MS) return 'wait';
    this.lastAt = now;
    return 'relog';
  }

  atBreak(now: number): boolean {
    if (now - this.lastAt < RELOG_AT_BREAK_MS) return false;
    this.lastAt = now;
    return true;
  }
}

/** A bot standing where it is for a while (a vendor's break, a wait): nothing to do but wait. */
export class StandRole implements RoleRunner {
  readonly role = 'afk' as const;
  private readonly until: number;

  constructor(private readonly now: () => number, ms: number) {
    this.until = now() + ms;
  }

  tick(): RoleStatus { return this.now() >= this.until ? 'done' : 'running'; }
  busy(): boolean { return false; }
  stop(): void {}
}
