// custom (owner 2026-12-02, the daily dungeon's goals, walls and timer; docs/2026-12-02-dungeon-goals.md): the rules of the
// DUNGEON_GOAL snapshot (0x9A0B), without the page:
//
//   the timer   "Elapsed time HH:MM:SS", as V15 writes the Secret Room's time (CWndWorld::OnDraw, WndWorld.cpp: "%s
//               %.2d:%.2d:%.2d"), from the World's seconds plus the time since the snapshot came while the run goes on;
//               frozen after the clear
//   the goals   the header (the dungeon's name and "Goal n of m"), the goal's title, one line per monster kind of the stage
//               ("Kill Crasher 2/4", done when all are dead), and after the clear the frozen time
//   the walls   a line on the floor (server x/z) the own player cannot walk through: the land within 1.5 of it is NOMOVE
//               for a mover coming from outside that band, and a move over the line is always refused (a mover already in
//               the band, which the walls reached after it got there, can still walk out)
//
// Shown and blocking only in the run's world while inside (`activeGoal`).

import type { DungeonGoal, DungeonMessage, DungeonWall, Vec3 } from '@flyffweb/protocol';
import type { Ground } from '@flyffweb/scene';
import { HAttr } from '../sim/collision';

/** The goal as the world screen keeps it: the snapshot, and the clock (ms) at which it came. */
export type DungeonGoalState = { inside: false } | ({ inside: true; receivedAt: number } & DungeonGoal);

export const NO_GOAL: DungeonGoalState = { inside: false };

/** No wall. */
export const NO_WALLS: readonly DungeonWall[] = Object.freeze([]);

/** The state a DUNGEON_GOAL snapshot leaves, come at `now` (ms). */
export function goalStateOf(message: Extract<DungeonMessage, { type: 'dungeonGoal' }>, now: number): DungeonGoalState {
  if (!message.inside) return NO_GOAL;
  const { worldId, elapsed, running, goal, goals, title, lines, walls, dungeon, difficultyName } = message;
  return { inside: true, worldId, elapsed, running, goal, goals, title, lines, walls, dungeon, difficultyName, receivedAt: now };
}

/** The goal when it applies to the world `worldId`: inside, and the run's world; null otherwise. */
export function activeGoal(state: DungeonGoalState, worldId: number | undefined): Extract<DungeonGoalState, { inside: true }> | null {
  return state.inside && state.worldId === worldId ? state : null;
}

/** The seconds elapsed at `now` (the clock of `receivedAt`): the World's, ticking on while the run goes on. */
export function elapsedSeconds(goal: Extract<DungeonGoalState, { inside: true }>, now: number): number {
  if (!goal.running) return goal.elapsed;
  return goal.elapsed + Math.max(0, Math.floor((now - goal.receivedAt) / 1000));
}

const two = (n: number): string => String(n).padStart(2, '0');

/** `HH:MM:SS`; the hours go on past 24 (a run is not that long), at most 99. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${two(Math.min(99, Math.floor(s / 3600)))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** The top-centre line: "Elapsed time 00:03:25". */
export function timerText(seconds: number): string {
  return `Elapsed time ${clockText(seconds)}`;
}

/**
 * The goal list's first line: "Dark Ivillis · Hard · Goal 1 of 3" (owner 2026-12-06: the World's dungeon and difficulty
 * names; the list's name when the World's is empty; no difficulty part without its name; no goal part with no goal
 * covering the stage).
 */
export function goalHeader(
  goal: Pick<DungeonGoal, 'goal' | 'goals'> & Partial<Pick<DungeonGoal, 'dungeon' | 'difficultyName'>>, dungeonName: string | undefined,
): string {
  const own = goal.dungeon ?? '';
  const name = own !== '' ? own : dungeonName !== undefined && dungeonName !== '' ? dungeonName : 'Dungeon';
  const parts = [name];
  if ((goal.difficultyName ?? '') !== '') parts.push(goal.difficultyName!);
  if (goal.goal > 0 && goal.goals > 0) parts.push(`Goal ${goal.goal} of ${goal.goals}`);
  return parts.join(' · ');
}

export interface GoalRow {
  /** "Kill Crasher" */
  text: string;
  /** "2/4" */
  count: string;
  done: boolean;
  monster: number;
}

/** One row per monster kind of the stage; `nameOf` gives a mover's name (the game data's), null when unknown. */
export function goalRows(goal: Pick<DungeonGoal, 'lines'>, nameOf: (monster: number) => string | null): GoalRow[] {
  return goal.lines.map(({ monster, killed, total }) => {
    const shown = Math.min(killed, total);
    return { text: `Kill ${nameOf(monster) ?? `Monster #${monster}`}`, count: `${shown}/${total}`, done: total > 0 && shown >= total, monster };
  });
}

/** After the clear, under the title: "Clear time 00:12:34". */
export function clearTimeText(seconds: number): string {
  return `Clear time ${clockText(seconds)}`;
}

/** How near a wall the land is NOMOVE (the spec's 1.5). */
export const WALL_REACH = 1.5;
/** A mover this near the line counts as on it (it can walk off it). */
const ON_LINE = 1e-3;

/** The distance in x/z from (x, z) to the wall's segment. */
export function wallDistance(x: number, z: number, wall: DungeonWall): number {
  const [x1, z1, x2, z2] = wall;
  const dx = x2 - x1, dz = z2 - z1;
  const length2 = dx * dx + dz * dz;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / length2));
  return Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz));
}

const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number =>
  (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
const within = (a: number, b: number, c: number): boolean => Math.min(a, b) <= c && c <= Math.max(a, b);

/**
 * Whether the segments a-b and c-d meet, touching included (the server's `RunSegmentsCross`, RunDungeonRules.h): the
 * proper crossing, or an end on the other segment.
 */
export function segmentsCross(
  ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number,
): boolean {
  const d1 = cross(cx, cz, dx, dz, ax, az), d2 = cross(cx, cz, dx, dz, bx, bz);
  const d3 = cross(ax, az, bx, bz, cx, cz), d4 = cross(ax, az, bx, bz, dx, dz);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  if (d1 === 0 && within(cx, dx, ax) && within(cz, dz, az)) return true;
  if (d2 === 0 && within(cx, dx, bx) && within(cz, dz, bz)) return true;
  if (d3 === 0 && within(ax, bx, cx) && within(az, bz, cz)) return true;
  if (d4 === 0 && within(ax, bx, dx) && within(az, bz, dz)) return true;
  return false;
}

/**
 * Whether a mover at `from` (x/z; null: unknown) may not stand at (x, z) for the walls: from outside a wall's band, the band
 * (1.5 around the line) and any move over the line; from inside it (the walls came after the mover got there), only a move
 * over the line, so that it can walk out.
 */
export function wallBlocks(walls: readonly DungeonWall[], from: readonly [number, number] | null, x: number, z: number): boolean {
  for (const wall of walls) {
    const near = wallDistance(x, z, wall) < WALL_REACH;
    if (from === null) {
      if (near) return true;
      continue;
    }
    const [fx, fz] = from;
    const fromDistance = wallDistance(fx, fz, wall);
    const over = segmentsCross(fx, fz, x, z, wall[0], wall[1], wall[2], wall[3]);
    if (fromDistance >= WALL_REACH) {
      if (near || over) return true;
    } else if (over && !(fromDistance < ON_LINE && wallDistance(x, z, wall) > fromDistance)) {
      return true;
    }
  }
  return false;
}

/**
 * The own player's ground with the walls in it: `base`'s, but its land is `HATTR_NOMOVE` where `wallBlocks` says so for a
 * move from the own player's position (`from`, D3D; the position the step starts at: the movers' step works on a copy).
 * The walls are read at each call (`walls`), none: the base ground. Everything else is `base`'s, read through (its
 * `extent` comes later).
 */
export function wallGround(base: Ground, walls: () => readonly DungeonWall[], from: () => Readonly<Vec3> | null): Ground {
  const ground = Object.create(base) as Ground;
  ground.landAttr = (x, z) => {
    const attr = base.landAttr(x, z);
    if (attr === HAttr.NOWALK || attr === HAttr.NOMOVE || attr === HAttr.DIE) return attr;
    const list = walls();
    if (list.length === 0) return attr;
    const at = from();
    return wallBlocks(list, at === null ? null : [at[0], at[2]], x, z) ? HAttr.NOMOVE : attr;
  };
  return ground;
}
