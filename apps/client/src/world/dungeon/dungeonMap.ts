// custom (owner 2026-12-02, "show the navigation inside dungeon" and "design a better minimap ... for it"): the Navigator's
// map inside a daily dungeon run, in place of the landscape pictures. Neuz draws an indoor world's pictures (Ivillis's
// are faint brown with dark outlines) and no dots at all in an instance dungeon (CWndNavigator::OnEraseBkgnd,
// WndField.cpp: `m_bIsIndoor == FALSE && !IsWorldInstanceDungeon()`); the web client drew neither.
//
// The map is the run's own route, found once at the arrival: a flood fill on a 2 m grid from where the player stands,
// over land a walker can stand on (not NOWALK, NOMOVE or DIE: the HGT_* flags, as the movers' step reads them) and never
// over a wall (`wallBlocks`, the walk's own rule), so the paths shut off by the walls are left out. It is drawn once on a
// canvas, 1 px a metre: a soft violet glow, a bright violet rim and the dark stone floor inside it, and the walls as
// glowing pink lines (the 3D barriers' colours). The Navigator places the canvas as it places a landscape picture and
// draws its dots over it (hud/minimap.ts, `setDungeonMap`; their dungeon look in style.css).

import type { DungeonWall } from '@flyffweb/protocol';
import type { WorldManifest } from '@flyffweb/formats';
import { tileLand } from '@flyffweb/scene';
import type { TileHeights } from '@flyffweb/scene';
import { HAttr } from '../sim/collision';
import { wallBlocks } from './dungeonGoal';

/** The grid's step (metres). */
export const FLOOR_CELL = 2;
/** More floor than this (cells) is no dungeon route: no map (an open world, or a fill that got out). */
const MAX_CELLS = 250_000;
/** The canvas's pixels a metre. */
const SCALE = 1;
/** Room around the floor for the rim and the glow (metres). */
const PAD = 12;

/** The route's floor: `cols` x `rows` cells of `cell` m from (x0, z0); 1 where the route is. */
export interface RouteFloor {
  x0: number;
  z0: number;
  cell: number;
  cols: number;
  rows: number;
  cells: Uint8Array;
  /** How many cells are floor. */
  count: number;
}

/** A dungeon map for the Navigator: the picture and the world square it covers (x/z, metres). */
export interface DungeonMapPicture {
  element: HTMLCanvasElement;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const blockedLand = (attr: number): boolean => attr === HAttr.NOWALK || attr === HAttr.NOMOVE || attr === HAttr.DIE;

/**
 * The floor reachable on foot from `start` (x/z) in a world `width` x `depth` metres: `landAttr` the land's HATTR_*,
 * `walls` the run's walls. Null when `start` stands on no floor within 8 m, or the fill passes `MAX_CELLS`.
 */
export function routeFloor(
  landAttr: (x: number, z: number) => number, walls: readonly DungeonWall[], start: readonly [number, number],
  width: number, depth: number, cell = FLOOR_CELL,
): RouteFloor | null {
  const cols = Math.ceil(width / cell), rows = Math.ceil(depth / cell);
  const centre = (i: number): number => (i + 0.5) * cell;
  const stands = (i: number, j: number): boolean =>
    i >= 0 && j >= 0 && i < cols && j < rows && !blockedLand(landAttr(centre(i), centre(j)))
    && !wallBlocks(walls, null, centre(i), centre(j));
  // the seed: the start's cell, or the nearest floor cell within 8 m (a player at a rock's edge)
  const si = Math.floor(start[0] / cell), sj = Math.floor(start[1] / cell);
  let seed = -1;
  for (let ring = 0; ring <= Math.ceil(8 / cell) && seed < 0; ring++) {
    for (let dj = -ring; dj <= ring && seed < 0; dj++) for (let di = -ring; di <= ring; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== ring || !stands(si + di, sj + dj)) continue;
      seed = (sj + dj) * cols + si + di;
      break;
    }
  }
  if (seed < 0) return null;
  const seen = new Uint8Array(cols * rows);
  const queue: number[] = [seed];
  seen[seed] = 1;
  let count = 0, minI = cols, minJ = rows, maxI = -1, maxJ = -1;
  while (queue.length > 0) {
    const k = queue.pop()!;
    const i = k % cols, j = (k - i) / cols;
    if (++count > MAX_CELLS) return null;
    if (i < minI) minI = i;
    if (i > maxI) maxI = i;
    if (j < minJ) minJ = j;
    if (j > maxJ) maxJ = j;
    const from: [number, number] = [centre(i), centre(j)];
    for (let n = 0; n < 4; n++) {
      const ni = i + (n === 0 ? 1 : n === 1 ? -1 : 0), nj = j + (n === 2 ? 1 : n === 3 ? -1 : 0);
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const nk = nj * cols + ni;
      if (seen[nk] !== 0) continue;
      if (!stands(ni, nj) || wallBlocks(walls, from, centre(ni), centre(nj))) continue;
      seen[nk] = 1;
      queue.push(nk);
    }
  }
  // cut to the floor's box
  const boxCols = maxI - minI + 1, boxRows = maxJ - minJ + 1;
  const cells = new Uint8Array(boxCols * boxRows);
  for (let j = 0; j < boxRows; j++) cells.set(seen.subarray((minJ + j) * cols + minI, (minJ + j) * cols + minI + boxCols), j * boxCols);
  return { x0: minI * cell, z0: minJ * cell, cell, cols: boxCols, rows: boxRows, cells, count };
}

/** The colours: the 3D barriers' violet and pink (dungeonBarriers.ts) on a dark stone floor. */
const GLOW = '#7c4dff';
const RIM = '#b49bff';
const FLOOR = '#2c2540';
const WALL_GLOW = '#ff5cf0';
const WALL = '#ffd2fb';

/** The floor and the walls drawn on a canvas (`doc`'s), 1 px a metre, north up; its world square. */
export function drawDungeonMap(floor: RouteFloor, walls: readonly DungeonWall[], doc: Document = document): DungeonMapPicture {
  const x0 = floor.x0 - PAD, z0 = floor.z0 - PAD;
  const x1 = floor.x0 + floor.cols * floor.cell + PAD, z1 = floor.z0 + floor.rows * floor.cell + PAD;
  const canvas = doc.createElement('canvas');
  canvas.width = Math.ceil((x1 - x0) * SCALE);
  canvas.height = Math.ceil((z1 - z0) * SCALE);
  const context = canvas.getContext('2d');
  if (context !== null) {
    // canvas y grows down, the map's north (z) up
    const px = (x: number): number => (x - x0) * SCALE, py = (z: number): number => (z1 - z) * SCALE;
    // the floor as one path of circles, one a cell: filled once, the union takes the colour (and the alpha) once
    const cellsPath = (radius: number): void => {
      context.beginPath();
      const r = radius * SCALE;
      for (let j = 0; j < floor.rows; j++) for (let i = 0; i < floor.cols; i++) {
        if (floor.cells[j * floor.cols + i] === 0) continue;
        const cx = px(floor.x0 + (i + 0.5) * floor.cell), cy = py(floor.z0 + (j + 0.5) * floor.cell);
        context.moveTo(cx + r, cy);
        context.arc(cx, cy, r, 0, Math.PI * 2);
      }
    };
    context.globalAlpha = 0.3;
    context.fillStyle = GLOW;
    cellsPath(floor.cell * 4.5);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = RIM;
    cellsPath(floor.cell * 2.3);
    context.fill();
    context.fillStyle = FLOOR;
    cellsPath(floor.cell * 0.85);
    context.fill();
    // the walls over it
    context.lineCap = 'round';
    for (const [width, colour, alpha] of [[6, WALL_GLOW, 0.35], [2.2, WALL, 1]] as const) {
      context.globalAlpha = alpha;
      context.strokeStyle = colour;
      context.lineWidth = width * SCALE;
      context.beginPath();
      for (const [wx1, wz1, wx2, wz2] of walls) {
        context.moveTo(px(wx1), py(wz1));
        context.lineTo(px(wx2), py(wz2));
      }
      context.stroke();
    }
    context.globalAlpha = 1;
  }
  return { element: canvas, x0, z0, x1, z1 };
}

/**
 * The run's map for the world of `manifest`: every tile (`tile(x, y)`, the asset store's: the stage keeps only those near
 * the player), the route from `start` (x/z) and the walls drawn. Null when there is no route (see `routeFloor`).
 */
export async function buildDungeonMap(
  manifest: Pick<WorldManifest, 'mpu' | 'size' | 'mapSize'>, tile: (x: number, y: number) => Promise<TileHeights | null>,
  walls: readonly DungeonWall[], start: readonly [number, number], doc: Document = document,
): Promise<DungeonMapPicture | null> {
  const [width, depth] = manifest.size;
  const loads: Promise<TileHeights | null>[] = [];
  for (let y = 0; y < depth; y++) for (let x = 0; x < width; x++) loads.push(tile(x, y));
  const tiles = await Promise.all(loads);
  const land = tileLand(manifest, (tx, tz) => (tx < 0 || tz < 0 || tx >= width || tz >= depth ? null : tiles[tz * width + tx] ?? null));
  const side = manifest.mapSize * manifest.mpu;
  const floor = routeFloor(land.landAttr, walls, start, width * side, depth * side);
  return floor === null ? null : drawDungeonMap(floor, walls, doc);
}
