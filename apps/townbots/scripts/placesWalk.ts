// The places check's walks (checkPlaces.ts), walked as a bot walks: the client's own world and rules (`WorldState`),
// the own mover, and a bot's walk to each point (`botWalkTo`: it slides along what it meets and walks on over a drop),
// a point reached within the bots' `ARRIVE_M`, and the next one walked from where the bot really got to. 2026-11-24
// night: the check before walked each leg alone, from its exact start, with the movers' collision rules, and passed
// 15 routes and 20 town links that the bots got stuck on.
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { ServerClock } from '@flyffweb/client/src/net/serverClock';
import type { GameData } from '@flyffweb/client/src/world/gameData';
import { OwnState } from '@flyffweb/client/src/world/OwnState';
import { OwnMover } from '@flyffweb/client/src/world/ownMover';
import type { OwnMoverSession } from '@flyffweb/client/src/world/ownMover';
import type { Ground } from '@flyffweb/client/src/world/sim/collision';
import { ObjSta } from '@flyffweb/client/src/world/sim/constants';
import { WorldState } from '@flyffweb/client/src/world/WorldState';
import { botWalkTo } from '../src/body';
import { inBox } from '../src/habits/areas';
import { ARRIVE_M } from '../src/roles/route';
import { groundDistance } from '../src/roles/types';
import type { Places } from '../src/settings';
import { isRevival, linkWays } from '../src/townGraph';
import { nearExit } from '../src/worlds';

/** No keys held: the bot's walk alone moves it. */
const STAND = { forward: 0, turn: 0, run: false };
const NO_SENDS: OwnMoverSession = { sendMoved: () => {}, sendBehavior: () => {}, sendDestPos: () => {}, sendCorr: () => {} };
const STEPS_PER_SECOND = 60;
/** A walk that gets no 0.3 m nearer its point for 4 s is stuck. */
const PROGRESS_M = 0.3;
const STUCK_STEPS = 4 * STEPS_PER_SECOND;
/** No point is walked to for longer than this (steps). */
const POINT_STEPS = 20_000;
/** A walk along a town link starts 1 m over its place and settles on what is under it (a bridge, a deck, the land). */
const SETTLE_HEIGHT_M = 1;
const SETTLE_STEPS = 30;

/** A point of a walk, with its name in the places file. */
export interface WalkPoint { name: string; pos: Vec3 }

/** One walk of the check: from `from` through `points` in turn; `settle`: set down 1 m over `from` and settled first. */
export interface PlannedWalk { what: string; from: Vec3; points: WalkPoint[]; settle: boolean }

/** Where a walk got stuck: the point it was walking to (its index in `points`), where it stood, and how far short. */
export interface Stuck { point: number; at: Vec3; short: number }

/** Walks a planned walk: undefined when it gets to its last point, else where it got stuck. */
export type Walker = (walk: PlannedWalk) => Stuck | undefined;

/**
 * A walker on `ground`, with a world of its own for each walk: the own character `added`, wearing `equipment`, set
 * down at the walk's start facing east, each point walked to as a bot walks (`botWalkTo`), the rules stepped with no
 * key held, 60 steps a second.
 */
export function walker(data: GameData, ground: Ground, added: AddedMover, equipment: number[]): Walker {
  return (walk) => {
    const { from } = walk;
    const start: AddedMover = {
      ...added, pos: walk.settle ? [from[0], from[1] + SETTLE_HEIGHT_M, from[2]] : [from[0], from[1], from[2]], angle: 90, state: ObjSta.STAND,
    };
    const time = { now: 1000 };
    const clock = new ServerClock(() => time.now);
    clock.start(1000, 1_000_000_000_000n);
    const world = new WorldState(data, clock, ground, new OwnState(data, start, equipment));
    world.apply(start.objectId, { type: 'addMover', mover: start }, true);
    const mover = new OwnMover(NO_SENDS, clock, { show: () => {} });
    const self = world.self();
    if (self === undefined) throw new Error('the world kept no own character');
    if (walk.settle) for (let i = 0; i < SETTLE_STEPS; i++) world.step();
    for (const [point, { pos: to }] of walk.points.entries()) {
      if (groundDistance(self.act.body.pos, to) <= ARRIVE_M) continue;
      botWalkTo(mover, self, to);
      let best = Infinity, still = 0;
      for (let step = 0; ; step++) {
        mover.control(self, STAND, null);
        world.step();
        mover.corrected(self);
        time.now += 1000 / STEPS_PER_SECOND;
        const at = self.act.body.pos, short = groundDistance(at, to);
        if (short <= ARRIVE_M) break;
        if (short < best - PROGRESS_M) {
          best = short;
          still = 0;
        } else if (++still > STUCK_STEPS || step > POINT_STEPS) {
          return { point, at: [at[0], at[1], at[2]], short };
        }
      }
    }
    return undefined;
  };
}

/**
 * The walks of every route, for each of its fields (or the route alone, when no field is on it): out from the lodestar
 * along the route to the field's centre, and home from there along the route backwards.
 */
export function routeWalks(places: Pick<Places, 'lodestar' | 'routes' | 'spots'>): PlannedWalk[] {
  return Object.entries(places.routes).flatMap(([name, route]) => wayWalks(`routes.${name}`, route, name, places));
}

/**
 * 2026-12-09 (bot service part 2): the walks of every route variant (`routeVariants`), as `routeWalks` walks a route:
 * out from the lodestar along it to each of its route's fields, and home from there along it backwards.
 */
export function variantWalks(places: Pick<Places, 'lodestar' | 'routes' | 'routeVariants' | 'spots'>): PlannedWalk[] {
  return Object.entries(places.routeVariants ?? {}).flatMap(([name, variants]) => variants.flatMap((variant, v) => wayWalks(`routeVariants.${name}[${v}]`, variant, name, places)));
}

/** The walks out and home of the way `label` (the route `route` or a variant of it). */
function wayWalks(label: string, way: readonly Vec3[], route: string, places: Pick<Places, 'lodestar' | 'spots'>): PlannedWalk[] {
  const walks: PlannedWalk[] = [];
  const points = way.map((pos, i): WalkPoint => ({ name: `${label}[${i}]`, pos }));
  const fields = places.spots.filter((spot) => spot.route === route).map((spot): WalkPoint => ({ name: `spot ${spot.id}`, pos: spot.center }));
  for (const field of fields.length > 0 ? fields : [undefined]) {
    const to = field === undefined ? '' : ` (${field.name})`;
    walks.push({ what: `${label} out${to}`, from: places.lodestar, points: field === undefined ? points : [...points, field], settle: false });
    walks.push({ what: `${label} home${to}`, from: (field ?? points[points.length - 1]!).pos, points: [...points].reverse(), settle: false });
  }
  return walks;
}

/** A variant's inner points move this far to a side (m); a leg longer than `VARIANT_LONG_M` gets a point mid-way this far aside (m). */
const VARIANT_MOVE_M: [number, number] = [2, 5];
const VARIANT_MID_M: [number, number] = [2, 4];
const VARIANT_LONG_M = 25;
/** Places tried for each point before it stays where it is. */
const VARIANT_TRIES = 3;

/**
 * 2026-12-09 (part 2): a variant of a route, for `checkPlaces --variants`: its ends where they are, each inner point
 * 2-5 m to a side (across the way there), and on each leg over 25 m a point mid-way 2-4 m aside. A moved place is put
 * on the ground by `place` (undefined: none there) and kept only when `clear` says a bot walks both ways between it
 * and the point before it and the route's next point; after 3 places that are not, the point stays where it is (task
 * 14: moving every point at once found no variant for most town routes, a wall somewhere on a long route). So every
 * leg of the variant is clear both ways as far as `clear` knows; the whole walk is checked after.
 */
export function routeVariantBy(route: readonly Vec3[], random: () => number, place: (p: Vec3) => Vec3 | undefined, clear: (from: Vec3, to: Vec3) => boolean): Vec3[] {
  const aside = (p: Vec3, from: Vec3, to: Vec3, [lo, hi]: [number, number]): Vec3 => {
    const across = Math.atan2(to[2] - from[2], to[0] - from[0]) + Math.PI / 2;
    const m = (random() < 0.5 ? -1 : 1) * (lo + random() * (hi - lo));
    return [p[0] + Math.cos(across) * m, p[1], p[2] + Math.sin(across) * m];
  };
  const both = (a: Vec3, b: Vec3): boolean => clear(a, b) && clear(b, a);
  /** The first of 3 places (`make`) on the ground with clear legs to `a` and `b`. */
  const tryPlaces = (make: () => Vec3, a: Vec3, b: Vec3): Vec3 | undefined => {
    for (let k = 0; k < VARIANT_TRIES; k++) {
      const p = place(make());
      if (p !== undefined && both(a, p) && both(p, b)) return p;
    }
    return undefined;
  };
  const first = route[0];
  if (first === undefined) return [];
  const out: Vec3[] = [[first[0], first[1], first[2]]];
  for (let i = 1; i < route.length; i++) {
    const p = route[i]!, last = out[out.length - 1]!, next = route[i + 1];
    const cur: Vec3 = (next === undefined ? undefined : tryPlaces(() => aside(p, route[i - 1]!, next, VARIANT_MOVE_M), last, next)) ?? [p[0], p[1], p[2]];
    if (Math.hypot(cur[0] - last[0], cur[2] - last[2]) > VARIANT_LONG_M) {
      const mid: Vec3 = [(last[0] + cur[0]) / 2, (last[1] + cur[1]) / 2, (last[2] + cur[2]) / 2];
      const m = tryPlaces(() => aside(mid, last, cur, VARIANT_MID_M), last, cur);
      if (m !== undefined) out.push(m);
    }
    out.push(cur);
  }
  return out;
}

/**
 * The walks of the town link between the places `a` and `b` (of `nodes`): each way a bot walks it (`linkWays`), from
 * the place itself. A bot stops anywhere within 2 m of a place, and a link walk can pass from the place and stick from
 * a metre off it, or the other way round (2026-11-24: in the two biggest towns one link walk in ten to one in six sticks
 * from some start a metre off its place, and one or two from most): one start per way is what the check walks.
 */
export function linkWalks(nodes: ReadonlyMap<string, Vec3>, a: string, b: string): PlannedWalk[] {
  const at = (name: string): Vec3 => {
    const pos = nodes.get(name);
    if (pos === undefined) throw new Error(`${name} is not a town place`);
    return pos;
  };
  return linkWays(a, b).map(([from, to]) => ({ what: `townLinks ${from} to ${to}`, from: at(from), points: [{ name: to, pos: at(to) }], settle: true }));
}

/**
 * A region's walk into its world on foot (`Region.entry`), in world 1: from its first point (by data convention the
 * revival point the bot wakes at; 2026-11-25: where the town Blinkwing lands it, the walk passing the revival point), set
 * down and settled, through the rest, each point reached within 2 m.
 */
export function entryWalk(region: string, walk: readonly Vec3[]): PlannedWalk {
  return { what: `entry ${region}`, from: walk[0]!, points: walk.slice(1).map((pos, i): WalkPoint => ({ name: `entry.walk[${i + 1}]`, pos })), settle: true };
}

/** Every town point, route point and spot centre within 3 m of one of the place's exits (`nearExit`), as problem lines. */
export function exitProblems(places: Pick<Places, 'town' | 'routes' | 'spots' | 'exits'>): string[] {
  const out: string[] = [];
  const check = (what: string, p: Vec3): void => {
    if (nearExit(p, places.exits)) out.push(`${what} ${p.map(Math.round).join(',')} is within 3 m of an exit`);
  };
  places.town.forEach((p, i) => check(`town[${i}]`, p));
  for (const [name, points] of Object.entries(places.routes)) points.forEach((p, i) => check(`routes.${name}[${i}]`, p));
  for (const spot of places.spots) check(`spot ${spot.id}`, spot.center);
  return out;
}

/** 2026-12-09 (part 2): with areas in the file, each town point in one of them (`town point <i> at <x,z> is in no area`). */
export function areaProblems(places: Pick<Places, 'town' | 'areas'>): string[] {
  const areas = places.areas ?? [];
  if (areas.length === 0) return [];
  return places.town.flatMap((p, i) => (areas.some((a) => inBox(a, p[0], p[2])) ? [] : [`town point ${i} at ${Math.round(p[0])},${Math.round(p[2])} is in no area`]));
}

const rounded = (p: Vec3): string => p.map(Math.round).join(',');

/** A stuck walk, as the check prints it. */
export function stuckLine(walk: PlannedWalk, stuck: Stuck): string {
  const to = walk.points[stuck.point]!;
  const way = walk.points.length > 1 ? ` on the way to ${to.name} ${rounded(to.pos)}` : '';
  return `${walk.what}: stuck at ${rounded(stuck.at)}${way} (${Math.round(stuck.short)} m short)`;
}

/**
 * The town is one piece: every place of `names` gets to the lodestar along the links (`noWayHome` lists those that do
 * not), and the lodestar to every place a bot walks to (`noWayThere`; never to a revival point), each link walked only
 * the ways a bot walks it (`linkWays`).
 */
export function cutOff(names: readonly string[], links: ReadonlyArray<readonly [string, string]>): { noWayHome: string[]; noWayThere: string[] } {
  const ways = links.flatMap(([a, b]) => linkWays(a, b));
  const reached = (along: Array<[string, string]>): Set<string> => {
    const got = new Set(['lodestar']);
    for (let grew = true; grew;) {
      grew = false;
      for (const [from, to] of along) {
        if (got.has(from) && !got.has(to)) {
          got.add(to);
          grew = true;
        }
      }
    }
    return got;
  };
  const there = reached(ways), home = reached(ways.map(([from, to]): [string, string] => [to, from]));
  return {
    noWayHome: names.filter((name) => !home.has(name)),
    noWayThere: names.filter((name) => !isRevival(name) && !there.has(name)),
  };
}
