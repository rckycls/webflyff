// Where the bots of a world go, for the placed objects (walls, fences, trees) loaded around them: every place of every
// region in that world, its fields and the routes out to them included (2026-11-24: hunting grounds far from any
// town, and a world of their own, need their own objects, not only the town's round its lodestar).
import type { Region } from './settings';

/**
 * The placed objects are loaded once per world, this many tiles around every place the bots go (`objectCenters`: towns,
 * routes, fields; the route points stand at most about 100 m apart, so one tile round each covers every walk, and far
 * fewer tiles load than two would round points kilometres apart). The places check loads the same.
 */
export const OBJECTS_RADIUS = 1;

/** The (x, z) of every place the regions in `worldId` use. */
export function objectCenters(regions: Readonly<Record<string, Region>>, worldId: number): Array<[number, number]> {
  const centers: Array<[number, number]> = [];
  for (const region of Object.values(regions)) {
    if (region.world !== worldId) continue;
    const p = region.places;
    const points = [p.lodestar, ...p.town, ...p.shopSpots, ...p.spots.map((s) => s.center), ...Object.values(p.routes).flat()];
    if (p.upgradeNpc !== undefined) points.push(p.upgradeNpc.pos);
    for (const point of points) centers.push([point[0], point[2]]);
  }
  return centers;
}
