// 2026-12-09 (bot service part 2): the area a point is in, for the habit book (one bot per habit in an area players see
// at once). A town's parts are named in its places file (`Places.areas`, boxes); a field is a spot's circle; anywhere
// else is a 64 m cell of the world. The world is part of the name, so two worlds' areas never meet.
import type { Vec3 } from '@flyffweb/protocol';
import type { Places, Region } from '../settings';

/** The side of the cells outside the named areas and fields (m). */
export const CELL_M = 64;

type Box = NonNullable<Places['areas']>[number];

/** Whether world x/z is in the box (its edges included). */
export function inBox(box: Box, x: number, z: number): boolean {
  return x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
}

/** `w<world>:<area>` in a named box (the first that holds it), else `w<world>:field:<spot>`, else `w<world>:cell:<x>,<z>`. */
export function areaOf(region: Pick<Region, 'world' | 'places'>, pos: Vec3): string {
  const [x, , z] = pos;
  const w = `w${region.world}`;
  const box = region.places.areas?.find((a) => inBox(a, x, z));
  if (box !== undefined) return `${w}:${box.name}`;
  const spot = region.places.spots.find((s) => Math.hypot(x - s.center[0], z - s.center[2]) <= s.radius);
  if (spot !== undefined) return `${w}:field:${spot.id}`;
  return `${w}:cell:${Math.floor(x / CELL_M)},${Math.floor(z / CELL_M)}`;
}
