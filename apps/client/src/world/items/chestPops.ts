// custom (owner 2026-12-16): the burst of items out of an opened iced chest. Purely visual: the World drops the contents as
// ground items 1.5 to 3.5 m from the chest, in front of or beside it, at their final spot on the ground; the client draws
// each of them leaving the chest's mouth on a small arc, one after the other, with a spin and a little bounce at the landing.
// The items' real positions, ids and pick-up rules are not touched (items/groundItems.ts and items/nearbyItems.ts read the
// packet's own position); only where GroundModels draws an item for its first moments changes.
//
// This file is the pure part: which items belong to which chest, when each one is let go, and where it is in the air. The
// clock is seconds, whatever the caller counts (the rules steps over 60). Positions are D3D's (x, y up, z).

import type { Vec3 } from '@flyffweb/protocol';

export const POP = {
  /** An item first drawn this near an opened chest, level with it (m, across and up), came out of it. */
  radius: 5,
  height: 3,
  /** Seconds before the chest's open message an item may be first seen and still be its (the packets of one frame), and after it. */
  before: 0.6,
  after: 4,
  /** The seconds between two launches from one chest: 80 to 120 ms, by the item. */
  gapMin: 0.08,
  gapSpan: 0.04,
  /** No launch later than this after the open: a chest with many items does not keep the last one waiting. */
  maxWait: 2.5,
  /** The flight's seconds for an item 1.5 m away and for one 3.5 m or more away. */
  flightNear: 0.5,
  flightFar: 0.8,
  near: 1.5,
  far: 3.5,
  /** The hop after landing: its seconds and its height (m). */
  hopSeconds: 0.18,
  hopHeight: 0.12,
  /** How many turns it spins in the air (0 at the landing). */
  spinTurns: 1.5,
  /** The chest's mouth, in chest sizes up from its foot (the light inside, furniture/icedChest.ts). */
  mouth: 0.62,
} as const;

/** An opened chest. */
export interface PopChest {
  id: number;
  /** Its foot (D3D). */
  pos: Vec3;
  /** Its size: the mouth is `POP.mouth` of it up. */
  scale: number;
  openedAt: number;
  /** When the next item of it may be let go. */
  nextLaunch: number;
}

/** One item on its way. */
export interface Pop {
  itemId: number;
  /** The mouth the item leaves (D3D) and the spot it lands on, horizontally; its height comes with the call. */
  from: Vec3;
  to: Vec3;
  launchAt: number;
  seconds: number;
  /** +1 or -1: which way it spins. */
  turn: 1 | -1;
  /** The landing was told to the caller. */
  landed: boolean;
}

/** What the caller draws: where, how turned and whether it shows yet. */
export interface PopState {
  /** False while it waits in the chest. */
  visible: boolean;
  /** D3D, over the landing height the caller gave. */
  pos: Vec3;
  /** Extra turn about the vertical (radians), 0 once it landed. */
  spin: number;
  /** True once, on the first call that finds it landed: the place for a sparkle. */
  landed: boolean;
}

/** The ids' own jitter, 0 to 1, the same for an id every time. */
const jitter = (id: number): number => (Math.imul(id | 0, 2654435761) >>> 0) / 4294967296;

/** The seconds between this item's launch and the next: 80 to 120 ms. */
export const staggerOf = (itemId: number): number => POP.gapMin + POP.gapSpan * jitter(itemId);

/** The flight's seconds for a landing `distance` metres from the chest: 0.5 s at 1.5 m or less, 0.8 s at 3.5 m or more. */
export function flightSeconds(distance: number): number {
  const share = Math.min(1, Math.max(0, (distance - POP.near) / (POP.far - POP.near)));
  return POP.flightNear + (POP.flightFar - POP.flightNear) * share;
}

/** How high over the straight line the arc goes at its top (m), more for a longer throw. */
export const hump = (distance: number): number => 0.9 + 0.15 * Math.min(distance, POP.far);

/**
 * The height of an item `t` (0 to 1) into its flight: the line from the mouth to the landing and an arc over it, which is
 * 0 at both ends. Past 1 the hop: up and down once over `POP.hopSeconds`, taken as `after` seconds since the landing.
 */
export function popHeight(t: number, fromY: number, toY: number, distance: number, after = 0): number {
  if (t >= 1) return toY + (after < POP.hopSeconds ? POP.hopHeight * Math.sin(Math.PI * Math.max(0, after) / POP.hopSeconds) : 0);
  const u = Math.max(0, t);
  return fromY + (toY - fromY) * u + 4 * hump(distance) * u * (1 - u);
}

/** The spin left at `t`: all of it at the start, none at the landing (it slows as it comes down). */
export const spinLeft = (t: number, turn: 1 | -1): number => (t >= 1 ? 0 : turn * POP.spinTurns * Math.PI * 2 * (1 - Math.max(0, t)) ** 2);

/** Whether an item first seen at `pos` at `seenAt` belongs to `chest`: near it, level with it and just after (or at) its opening. */
export function belongsTo(pos: Vec3, seenAt: number, chest: Pick<PopChest, 'pos' | 'openedAt'>): boolean {
  if (seenAt < chest.openedAt - POP.before || seenAt > chest.openedAt + POP.after) return false;
  return Math.hypot(pos[0] - chest.pos[0], pos[2] - chest.pos[2]) <= POP.radius && Math.abs(pos[1] - chest.pos[1]) <= POP.height;
}

/** The nearest of the chests an item belongs to, or null. */
export function chestOf(pos: Vec3, seenAt: number, chests: Iterable<PopChest>): PopChest | null {
  let best: PopChest | null = null, nearest = Infinity;
  for (const chest of chests) {
    if (!belongsTo(pos, seenAt, chest)) continue;
    const distance = Math.hypot(pos[0] - chest.pos[0], pos[2] - chest.pos[2]);
    if (distance < nearest) { nearest = distance; best = chest; }
  }
  return best;
}

/** The items just seen, for a chest whose open message comes a moment after them. */
interface Seen { itemId: number; pos: Vec3; at: number }

/** The opened chests and the items on their way out of them. */
export class ChestPops {
  private readonly chests = new Map<number, PopChest>();
  private readonly pops = new Map<number, Pop>();
  private seen: Seen[] = [];

  /** A chest was told to open at `now`, its foot at `pos`; the items seen in the moment before it are its too. */
  open(id: number, pos: Vec3, scale: number, now: number): void {
    const chest: PopChest = { id, pos, scale, openedAt: now, nextLaunch: now };
    this.chests.set(id, chest);
    for (const item of this.seen) if (!this.pops.has(item.itemId) && belongsTo(item.pos, item.at, chest)) this.take(chest, item);
  }

  /** An item was first seen at `pos` at `now`: it flies if it came out of an opened chest. */
  see(itemId: number, pos: Vec3, now: number): void {
    this.forget(now);
    const item: Seen = { itemId, pos, at: now };
    this.seen.push(item);
    const chest = chestOf(pos, now, this.chests.values());
    if (chest !== null) this.take(chest, item);
  }

  /**
   * Where the item `itemId` is at `now` if it is on its way, with `landY` the height it comes to rest at; null when it is not
   * one of a chest's (or has landed and its hop is over).
   */
  state(itemId: number, now: number, landY: number): PopState | null {
    const pop = this.pops.get(itemId);
    if (pop === undefined) return null;
    const flying = now - pop.launchAt;
    const distance = Math.hypot(pop.to[0] - pop.from[0], pop.to[2] - pop.from[2]);
    if (flying < 0) return { visible: false, pos: pop.from, spin: 0, landed: false };
    const t = flying / pop.seconds, after = flying - pop.seconds;
    if (t >= 1 && after >= POP.hopSeconds) {
      this.pops.delete(itemId);
      return pop.landed ? null : { visible: true, pos: [pop.to[0], landY, pop.to[2]], spin: 0, landed: true };
    }
    const landed = t >= 1 && !pop.landed;
    if (landed) pop.landed = true;
    const k = Math.min(1, t);
    return {
      visible: true,
      pos: [pop.from[0] + (pop.to[0] - pop.from[0]) * k, popHeight(t, pop.from[1], landY, distance, after), pop.from[2] + (pop.to[2] - pop.from[2]) * k],
      spin: spinLeft(t, pop.turn),
      landed,
    };
  }

  /** An item that is gone from the world stops flying. */
  drop(itemId: number): void {
    this.pops.delete(itemId);
  }

  /** The chests and pops there are now, for the tests. */
  get counts(): { chests: number; pops: number } {
    return { chests: this.chests.size, pops: this.pops.size };
  }

  private take(chest: PopChest, item: Seen): void {
    const launchAt = Math.min(Math.max(item.at, chest.nextLaunch), chest.openedAt + POP.maxWait);
    chest.nextLaunch = launchAt + staggerOf(item.itemId);
    const from: Vec3 = [chest.pos[0], chest.pos[1] + POP.mouth * chest.scale, chest.pos[2]];
    const distance = Math.hypot(item.pos[0] - chest.pos[0], item.pos[2] - chest.pos[2]);
    this.pops.set(item.itemId, {
      itemId: item.itemId, from, to: item.pos, launchAt, seconds: flightSeconds(distance), turn: item.itemId % 2 === 0 ? 1 : -1, landed: false,
    });
  }

  /** The chests whose time for items is over, and the items seen too long ago, are forgotten. */
  private forget(now: number): void {
    for (const [id, chest] of this.chests) if (now > chest.openedAt + POP.after + POP.maxWait + 2) this.chests.delete(id);
    if (this.seen.length > 0 && this.seen[0]!.at < now - POP.before) this.seen = this.seen.filter((item) => item.at >= now - POP.before);
  }
}
