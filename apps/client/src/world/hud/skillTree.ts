// 2026-12-07 (owner: "make skill window Tab ... Make use of the space and center the skills. Make the arrows for both
// mobile and desktop for each skill tree place exactly where they need to be"): the skill window's trees laid out by code,
// one rule on a PC and a phone.
//
//   grid     `GetSkillPoint`'s places (skillPlaces.ts) read as columns and rows: a column per x, a row per 26 px of y
//            (V15's row), in halves (the skills V15 puts between two rows, Power Swing, Merkaba, Meteo Shower...)
//   spacing  the columns `minStep` to `maxStep` apart (as much as the room allows), the rows `rowStep`
//   arrows   from each skill to the skills of the same tree that need it (`reqSkills`, dwReSkill1-2): straight down or up
//            within a column; across columns out of the skill's side, along a lane in the gap before the other skill and
//            into its side. Skills that need the same skill share a lane (a bracket), as do skills that one skill needs;
//            lanes are added where sharing would join arrows of other skills, and a skill whose lane would cross the
//            others' (the Elementor's Earthquake to Avalanche) is reached round the far side of its column, as V15's
//            Back_Ele.tga draws it.

import { skillPlaceOf } from './skillPlaces';
import type { SkillPlace } from './skillPlaces';

/** The sizes of a tree: its icons, the least and most room from a column to the next, and from a row to the next. */
export interface TreeMetrics {
  icon: number;
  minStep: number;
  maxStep: number;
  rowStep: number;
}

/** The PC's: V15's 27 px icons, columns 48 to 56 px apart (V15's 50), rows 38 (V15's 26 left no room for an arrow). */
export const PC_TREE: TreeMetrics = { icon: 27, minStep: 48, maxStep: 56, rowStep: 38 };
/** The phone's: 40 px icons for a finger. */
export const PHONE_TREE: TreeMetrics = { icon: 40, minStep: 70, maxStep: 84, rowStep: 54 };

/** A skill's column and row in its tree (rows in halves). */
export interface Cell {
  col: number;
  row: number;
}

/** An arrow from the skill `from` to the skill `to` that needs it: its points, the last one its tip. */
export interface TreeLink {
  from: number;
  to: number;
  points: ReadonlyArray<readonly [number, number]>;
}

/** A tree laid out: its size, each skill's top left, its arrows (all in the tree's own pixels) and its column step. */
export interface TreeLayout {
  width: number;
  height: number;
  step: number;
  places: ReadonlyMap<number, { left: number; top: number }>;
  links: readonly TreeLink[];
}

/** V15's row: `GetSkillPoint`'s rows are 26 px apart. */
const V15_ROW = 26;
/** Places this close across are one column. */
const SAME_COLUMN = 10;
/** The room between an arrow and an icon it passes, and the 2 px an arrow stops short of the icons it joins. */
const CLEAR = 2;
/** The arrows' width at a 40 px icon (`LINK.rimWidth` of skillWindow.ts), scaled with the icon. */
const RIM = 5;

/** The cells of the skills `ids` that have a place (`placeOf`): their columns and rows, counted from the tree's top left. */
export function cellsOf(ids: readonly number[], placeOf: (id: number) => SkillPlace | undefined = skillPlaceOf): Map<number, Cell> {
  const placed = ids.flatMap((id) => {
    const place = placeOf(id);
    return place === undefined ? [] : [[id, place] as const];
  });
  if (placed.length === 0) return new Map();
  const starts: number[] = [];
  for (const x of [...new Set(placed.map(([, place]) => place.x))].sort((a, b) => a - b)) {
    if (starts.length === 0 || x - starts[starts.length - 1]! > SAME_COLUMN) starts.push(x);
  }
  const y0 = Math.min(...placed.map(([, place]) => place.y));
  return new Map(placed.map(([id, place]) => [id, {
    col: starts.filter((start) => start <= place.x).length - 1,
    row: Math.round(((place.y - y0) * 2) / V15_ROW) / 2,
  }]));
}

/**
 * The tree of the skills `ids` (those `placeOf` places), each joined to the skills it `needs` that are in it: the columns as
 * far apart as `room` (the width the tree may fill) allows between `metrics.minStep` and `maxStep`.
 */
export function layoutTree(
  ids: readonly number[], needs: (id: number) => readonly number[], metrics: TreeMetrics, room = 0,
  placeOf: (id: number) => SkillPlace | undefined = skillPlaceOf,
): TreeLayout {
  const cells = cellsOf(ids, placeOf);
  if (cells.size === 0) return { width: 0, height: 0, step: metrics.minStep, places: new Map(), links: [] };
  const cols = Math.max(...[...cells.values()].map((cell) => cell.col)) + 1;
  const rows = Math.max(...[...cells.values()].map((cell) => cell.row));
  const step = cols > 1
    ? Math.min(metrics.maxStep, Math.max(metrics.minStep, Math.floor((room - metrics.icon) / (cols - 1))))
    : metrics.minStep;
  const places = new Map([...cells].map(([id, cell]) => [id, { left: cell.col * step, top: cell.row * metrics.rowStep }]));
  const pairs: Array<{ from: number; to: number }> = [];
  for (const id of cells.keys()) {
    for (const need of new Set(needs(id))) if (need !== id && cells.has(need)) pairs.push({ from: need, to: id });
  }
  return {
    width: (cols - 1) * step + metrics.icon,
    height: rows * metrics.rowStep + metrics.icon,
    step,
    places,
    links: new Router(cells, step, metrics).route(pairs),
  };
}

/** An arrow being routed: its two skills and their cells. */
interface Pair {
  from: number;
  to: number;
  s: Cell;
  t: Cell;
}

/** The arrows into one skill through one gap: their rows, from the highest to the lowest. */
interface Group {
  target: number;
  pairs: Pair[];
  a: number;
  b: number;
}

/** Groups sharing one lane and joined into one line, its rows from `a` to `b`. */
interface Run {
  pairs: Pair[];
  a: number;
  b: number;
}

/** The arrows of one tree routed: `route`. */
class Router {
  private readonly icon: number;
  private readonly rowStep: number;
  private readonly clear: number;

  constructor(private readonly cells: ReadonlyMap<number, Cell>, private readonly step: number, metrics: TreeMetrics) {
    this.icon = metrics.icon;
    this.rowStep = metrics.rowStep;
    this.clear = (RIM * metrics.icon) / 40 / 2 + CLEAR;
  }

  route(list: ReadonlyArray<{ from: number; to: number }>): TreeLink[] {
    const pairs = list.map((pair): Pair => ({ ...pair, s: this.cells.get(pair.from)!, t: this.cells.get(pair.to)! }));
    const links = new Map<Pair, TreeLink>();
    // the gaps: the one before the other skill's column, rightwards (1) or leftwards (-1)
    const gaps = new Map<string, Pair[]>();
    for (const pair of pairs) {
      if (pair.s.col === pair.t.col) {
        links.set(pair, this.vertical(pair));
        continue;
      }
      const dir = pair.t.col > pair.s.col ? 1 : -1;
      const key = `${pair.t.col - (dir > 0 ? 1 : 0)}:${dir}`;
      gaps.set(key, [...gaps.get(key) ?? [], pair]);
    }
    const used = new Set(gaps.keys());
    for (const [key, inGap] of gaps) {
      const [gap, dir] = key.split(':').map(Number) as [number, 1 | -1];
      for (const [pair, link] of this.routeGap(gap, dir, inGap, used)) links.set(pair, link);
    }
    return pairs.map((pair) => links.get(pair)!);
  }

  private left(col: number): number {
    return col * this.step;
  }

  private mid(row: number): number {
    return row * this.rowStep + this.icon / 2;
  }

  /** Straight down or up a column. */
  private vertical({ from, to, s, t }: Pair): TreeLink {
    const x = this.left(s.col) + this.icon / 2;
    const top = (row: number) => row * this.rowStep;
    const points: Array<[number, number]> = t.row > s.row
      ? [[x, top(s.row) + this.icon + CLEAR], [x, top(t.row) - CLEAR]]
      : [[x, top(s.row) - CLEAR], [x, top(t.row) + this.icon + CLEAR]];
    return { from, to, points };
  }

  /**
   * The arrows through one gap: in lanes (`lanes`), or, when they cross there, the fewest crossings with one target's
   * arrows sent round its column (`around`).
   */
  private routeGap(gap: number, dir: 1 | -1, pairs: Pair[], used: ReadonlySet<string>): Map<Pair, TreeLink> {
    const byTarget = new Map<number, Pair[]>();
    for (const pair of pairs) byTarget.set(pair.to, [...byTarget.get(pair.to) ?? [], pair]);
    const groups = [...byTarget].map(([target, list]): Group => {
      const rows = [...list.map((pair) => pair.s.row), list[0]!.t.row];
      return { target, pairs: list, a: Math.min(...rows), b: Math.max(...rows) };
    });
    let best = { crossings: Infinity, routes: new Map<Pair, TreeLink>() };
    for (const detour of [null, ...groups]) {
      if (detour !== null && !this.canGoAround(detour, dir, used)) continue;
      const kept = groups.filter((group) => group !== detour);
      const lanes = this.lanes(kept);
      let crossings = this.crossings(lanes, kept);
      const routes = new Map<Pair, TreeLink>();
      lanes.forEach((runs, i) => {
        for (const run of runs) for (const pair of run.pairs) routes.set(pair, this.inLane(pair, gap, dir, i, lanes.length));
      });
      for (const pair of detour?.pairs ?? []) {
        if (pair.s.row === pair.t.row) {
          routes.set(pair, this.inLane(pair, gap, dir, 0, 1));
          crossings += this.stubCrossings(lanes, pair, pair.s.row, lanes.length, true);
        } else {
          routes.set(pair, this.around(pair, dir));
          crossings += this.stubCrossings(lanes, pair, pair.s.row, lanes.length, false);
        }
      }
      if (crossings < best.crossings) best = { crossings, routes };
      if (crossings === 0) break;
    }
    return best.routes;
  }

  /**
   * The groups put in lanes, the first lane nearest the skills the arrows leave: a group joins a lane's line it meets when
   * every skill on the joined line needs every skill that leaves into it (a bracket or a fork, nothing that reads wrong),
   * else it goes in a lane where it meets none.
   */
  private lanes(groups: readonly Group[]): Run[][] {
    const lanes: Run[][] = [];
    const sorted = [...groups].sort((x, y) => x.a - y.a || x.b - y.b);
    for (const group of sorted) {
      let placed = false;
      for (const runs of lanes) {
        const met = runs.filter((run) => run.a <= group.b && group.a <= run.b);
        const joined = [...met.flatMap((run) => run.pairs), ...group.pairs];
        if (met.length > 0 && !complete(joined)) continue;
        for (const run of met) runs.splice(runs.indexOf(run), 1);
        runs.push({
          pairs: joined, a: Math.min(group.a, ...met.map((run) => run.a)), b: Math.max(group.b, ...met.map((run) => run.b)),
        });
        placed = true;
        break;
      }
      if (!placed) lanes.push([{ pairs: group.pairs, a: group.a, b: group.b }]);
    }
    return lanes;
  }

  /** How often the arrows of `groups` in `lanes` cross another lane's line, or run along another skill's arrow. */
  private crossings(lanes: readonly Run[][], groups: readonly Group[]): number {
    let count = 0;
    for (const group of groups) {
      const lane = lanes.findIndex((runs) => runs.some((run) => run.pairs.includes(group.pairs[0]!)));
      for (const pair of group.pairs) count += this.stubCrossings(lanes, pair, pair.s.row, lane, false);
      // the tip's stretch, from the lane to the skill, passes the lanes after it
      for (let i = lane + 1; i < lanes.length; i++) {
        for (const run of lanes[i]!) if (run.a <= group.pairs[0]!.t.row && group.pairs[0]!.t.row <= run.b) count++;
      }
    }
    return count;
  }

  /**
   * How many lines of the lanes before `lane` the stretch out of `pair`'s skill at `row` crosses (all of them when
   * `straight` or when `lane` is past the last): a line it only meets at its own end, from the same skill, is no crossing.
   */
  private stubCrossings(lanes: readonly Run[][], pair: Pair, row: number, lane: number, straight: boolean): number {
    let count = 0;
    lanes.forEach((runs, i) => {
      if (!straight && i >= lane) return;
      for (const run of runs) {
        if (run.pairs.includes(pair) || run.a > row || row > run.b) continue;
        const own = (row === run.a || row === run.b) && run.pairs.some((other) => other.from === pair.from && other.s.row === row);
        if (!own) count++;
      }
    });
    return count;
  }

  /** The arrow along lane `lane` of `lanes`: out of the skill's side, along the lane, into the other skill's side. */
  private inLane({ from, to, s, t }: Pair, gap: number, dir: 1 | -1, lane: number, lanes: number): TreeLink {
    const start = dir > 0 ? this.left(gap) + this.icon + CLEAR : this.left(gap + 1) - CLEAR;
    const end = dir > 0 ? this.left(gap + 1) - CLEAR : this.left(gap) + this.icon + CLEAR;
    const x = start + ((end - start) * 0.8 * (lane + 1)) / (lanes + 1);
    const out = dir > 0 ? this.left(s.col) + this.icon + CLEAR : this.left(s.col) - CLEAR;
    const ms = this.mid(s.row), mt = this.mid(t.row);
    const points: Array<[number, number]> = ms === mt ? [[out, ms], [end, mt]] : [[out, ms], [x, ms], [x, mt], [end, mt]];
    return { from, to, points };
  }

  /** Round the far side of the other skill's column: along the skill's row through it, down the next gap, back into it. */
  private around({ from, to, s, t }: Pair, dir: 1 | -1): TreeLink {
    const far = dir > 0 ? this.left(t.col) + this.icon + (this.step - this.icon) / 2 : this.left(t.col) - (this.step - this.icon) / 2;
    const out = dir > 0 ? this.left(s.col) + this.icon + CLEAR : this.left(s.col) - CLEAR;
    const into = dir > 0 ? this.left(t.col) + this.icon + CLEAR : this.left(t.col) - CLEAR;
    return { from, to, points: [[out, this.mid(s.row)], [far, this.mid(s.row)], [far, this.mid(t.row)], [into, this.mid(t.row)]] };
  }

  /**
   * Whether `group`'s arrows can go round: the gap past the other skill's column has no arrows of its own, and the rows the
   * arrows leave at pass between the icons of every column on the way.
   */
  private canGoAround(group: Group, dir: 1 | -1, used: ReadonlySet<string>): boolean {
    const t = group.pairs[0]!.t;
    const farGap = dir > 0 ? t.col : t.col - 1;
    if (used.has(`${farGap}:1`) || used.has(`${farGap}:-1`)) return false;
    if (dir < 0 && t.col === 0) return false;
    return group.pairs.every((pair) => {
      if (pair.s.row === pair.t.row) return true;
      const y = this.mid(pair.s.row);
      const [lo, hi] = dir > 0 ? [pair.s.col + 1, t.col] : [t.col, pair.s.col - 1];
      return [...this.cells.values()].every((cell) => cell.col < lo || cell.col > hi
        || y + this.clear <= cell.row * this.rowStep || y - this.clear >= cell.row * this.rowStep + this.icon);
    });
  }
}

/** Whether every skill the arrows `pairs` leave is needed by every skill they reach (one line can join them all). */
function complete(pairs: readonly Pair[]): boolean {
  const sources = new Set(pairs.map((pair) => pair.from));
  const targets = new Set(pairs.map((pair) => pair.to));
  const has = new Set(pairs.map((pair) => `${pair.from}>${pair.to}`));
  return [...sources].every((s) => [...targets].every((t) => has.has(`${s}>${t}`)));
}
