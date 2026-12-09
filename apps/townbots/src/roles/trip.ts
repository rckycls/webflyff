// 2026-12-09 (bot service part 2): a hunter's town trip between hunts, as players make them: a word with an NPC, the
// buff NPC, a look along the shops, an upgrade. Each stop is asked of the habit book first (one bot per habit in an
// area): refused, it is skipped.
import type { Vec3 } from '@flyffweb/protocol';
import { HabitAsk } from '../habits/ask';
import type { Behaviour, Places, Range } from '../settings';
import { TownWalk } from './route';
import { between } from './types';
import type { RoleIo, RoleRunner, RoleStatus } from './types';

/** A stop of a town trip: an NPC (the buff NPC too), shop spots in a row to look at, or the upgrade NPC. */
export type TripStop = { kind: 'npc' | 'browse' | 'upgrade'; at: Vec3[] };

const MIN = 60_000;
/** It stands this far from a stop's point (m), on a side of its own. */
const NEAR_M: Range = [2, 3.5];
/** An upgrade stop's hold: the longest the upgrade role runs (ms). */
const UPGRADE_HOLD_MS = 3 * MIN;
/** The walking time a stop's hold allows for each of its points (ms). */
const WALK_HOLD_MS = 30_000;
/** Shop spots in a row on a browse, when not given. */
const BROWSE_SHOPS: Range = [2, 4];

/** A stop under way: how long it stands at each point, the point it is at, its walk, until when it stands, its upgrade. */
type Visit = { stands: number[]; j: number; walk: TownWalk | null; until: number; upgrade?: RoleRunner };

function pick<T>(list: readonly T[], random: () => number): number {
  return Math.min(list.length - 1, Math.floor(random() * list.length));
}

/** A whole number in `range`, both ends in. */
function wholeIn(range: Range, random: () => number): number {
  return Math.min(range[1], range[0] + Math.floor(random() * (range[1] - range[0] + 1)));
}

/**
 * `count` stops of what the region has, each at most once: an NPC (`shop` or `other`), the buff NPC (`buff`, an NPC
 * stop), a browse (`shops` shop spots in a row of the list) and an upgrade (with an upgrade NPC); a kind first, then one
 * of its kind. Fewer when the region has fewer.
 */
export function planTrip(places: Places, count: number, random: () => number, shops: Range = BROWSE_SHOPS): TripStop[] {
  const npcs = (places.npcs ?? []).filter((n) => n.kind !== 'buff').map((n) => n.pos);
  const buffs = (places.npcs ?? []).filter((n) => n.kind === 'buff').map((n) => n.pos);
  let browse = places.shopSpots.length > 0;
  let upgrade = places.upgradeNpc !== undefined;
  const stops: TripStop[] = [];
  for (let i = 0; i < count; i++) {
    const kinds: Array<'npc' | 'buff' | 'browse' | 'upgrade'> = [];
    if (npcs.length > 0) kinds.push('npc');
    if (buffs.length > 0) kinds.push('buff');
    if (browse) kinds.push('browse');
    if (upgrade) kinds.push('upgrade');
    if (kinds.length === 0) break;
    const kind = kinds[pick(kinds, random)]!;
    if (kind === 'npc' || kind === 'buff') {
      const list = kind === 'npc' ? npcs : buffs;
      stops.push({ kind: 'npc', at: list.splice(pick(list, random), 1) });
    } else if (kind === 'browse') {
      browse = false;
      const spots = places.shopSpots, n = Math.min(spots.length, Math.max(1, wholeIn(shops, random)));
      const start = Math.min(spots.length - n, Math.floor(random() * (spots.length - n + 1)));
      stops.push({ kind: 'browse', at: spots.slice(start, start + n) });
    } else {
      upgrade = false;
      stops.push({ kind: 'upgrade', at: [places.upgradeNpc!.pos] });
    }
  }
  return stops;
}

/**
 * The trip: its stops one after another. A stop asks the book for its kind in the area of its first point; on yes the
 * bot walks to 2-3.5 m from each point (a side of its own) and stands there `npcSec` (a browse: `browseSec` at each
 * shop), or runs the upgrade role (`upgrade`: 1-3 minutes); a walk that fails ends the stop. The hold is let go at the
 * end of each stop, and when the role is stopped.
 */
export class TownTripRole implements RoleRunner {
  readonly role = 'wandering' as const;
  private readonly hold: HabitAsk;
  private i = 0;
  private cur: Visit | null = null;

  constructor(
    private readonly stops: TripStop[],
    private readonly io: RoleIo,
    private readonly b: Behaviour['habits'],
    private readonly upgrade?: () => RoleRunner,
  ) {
    this.hold = new HabitAsk(io);
  }

  tick(): RoleStatus {
    if (this.hold.waiting) return 'running';
    const stop = this.stops[this.i];
    if (stop === undefined) return 'done';
    const cur = this.cur;
    if (cur === null) {
      if (stop.at.length === 0) this.i++;
      else this.begin(stop);
      return 'running';
    }
    if (cur.upgrade !== undefined) {
      if (cur.upgrade.tick() === 'done') this.next();
    } else if (cur.walk !== null) {
      const status = cur.walk.tick();
      if (status === 'failed') this.next();
      else if (status === 'arrived') {
        cur.walk = null;
        cur.until = this.io.now() + cur.stands[cur.j]!;
      }
    } else if (this.io.now() >= cur.until) {
      cur.j++;
      if (cur.j >= stop.at.length) this.next();
      else cur.walk = new TownWalk(this.near(stop.at[cur.j]!), this.io);
    }
    return 'running';
  }

  busy(): boolean {
    return this.cur?.upgrade?.busy() ?? false;
  }

  stop(): void {
    this.cur?.upgrade?.stop();
    this.cur = null;
    this.hold.end();
  }

  private begin(stop: TripStop): void {
    const sec = stop.kind === 'browse' ? this.b.browseSec : this.b.npcSec;
    const stands = stop.at.map(() => between(this.io.random, sec[0] * 1000, sec[1] * 1000));
    const holdMs = stop.kind === 'upgrade' ? UPGRADE_HOLD_MS + WALK_HOLD_MS : stands.reduce((sum, ms) => sum + ms + WALK_HOLD_MS, 0);
    const cur: Visit = { stands, j: 0, walk: null, until: 0 };
    this.cur = cur;
    this.hold.ask(stop.kind, stop.at[0]!, holdMs, (ok) => {
      if (!ok) this.next();
      else if (stop.kind !== 'upgrade') cur.walk = new TownWalk(this.near(stop.at[0]!), this.io);
      else if (this.upgrade === undefined) this.next();
      else cur.upgrade = this.upgrade();
    });
  }

  /** The stop is over (done, refused or stuck): its hold goes, the next stop. */
  private next(): void {
    this.hold.end();
    this.cur = null;
    this.i++;
  }

  /** 2-3.5 m from `p`, on a side of its own. */
  private near(p: Vec3): Vec3 {
    const angle = this.io.random() * 2 * Math.PI;
    const off = NEAR_M[0] + this.io.random() * (NEAR_M[1] - NEAR_M[0]);
    return [p[0] + Math.cos(angle) * off, p[1], p[2] + Math.sin(angle) * off];
  }
}
