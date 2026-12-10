// Checks a places file against the converted map as the bots walk it: every point stands on the terrain, the places a
// bot holds stand 8 m apart, every route is walked whole (out from the lodestar along it to each of its fields' centres,
// and home from there along it backwards), every town link is walked each way a bot walks it (`linkWays`), and the
// town is one piece along the links. The walks are a bot's own (placesWalk.ts: the client's world and movement,
// `botWalkTo`, each point reached within the bots' 2 m and the next walked from where the bot got to), among the placed
// objects the program loads for the region (`objectCenters`). It prints each problem and "all clear" when there is
// none. With --write-links it first finds the town walks a bot gets along (each way it walks them) and writes them into
// the file as `townLinks`.
//   npx tsx apps/townbots/scripts/checkPlaces.ts <places.json> [assets dir] [world id] [--write-links] [--variants <n>]
// 2026-12-09 (part 2): with --variants <n> it first makes up to n variants of each route (`routeVariant`), each walked
// out and home before it is kept, and writes them into the file as `routeVariants`; the check walks every variant too.
// Also: no route point, spot centre or town point within 3 m of one of the place's `exits` boxes; with `areas` in
// the file every town point in one of them, and every NPC stop (`npcs`) on the ground (2026-12-09); and
//   npx tsx apps/townbots/scripts/checkPlaces.ts --entry <roster.json> <region> [assets dir]
// walks that region's `entry.walk` on world 1 from its first point (where the town Blinkwing lands a bot; the walk
// passes the revival point, and a bot starts it at its point nearest it) and prints the problems or "all clear".
import { readFileSync, writeFileSync } from 'node:fs';
import type { WorldManifest } from '@flyffweb/formats';
import type { Vec3 } from '@flyffweb/protocol';
import { DiskAssets, Terrain, placedObjectsAround } from '@flyffweb/client/src/headless/diskAssets';
import { loadGameData } from '@flyffweb/client/src/world/gameData';
import type { Ground } from '@flyffweb/client/src/world/sim/collision';
import { STARTER_EQUIPMENT, ownAdded } from '../../client/test/helpers/ownState';
import { parseSettings } from '../src/settings';
import { townNodes } from '../src/townGraph';
import { OBJECTS_RADIUS, objectCenters } from '../src/worlds';
import { areaProblems, cutOff, entryWalk, exitProblems, linkWalks, routeVariantBy, routeWalks, stuckLine, variantWalks, walker } from './placesWalk';
import type { PlannedWalk } from './placesWalk';

/** The walker: a level 60 character in a new character's clothes (the client tests' own); every player walks as fast. */
const WALKER_LEVEL = 60;

/** --entry: the region's walk into its world, walked on world 1 as a bot walks. */
async function entryCheck(rosterPath: string, name: string, assetsDir: string | undefined): Promise<void> {
  const roster = JSON.parse(readFileSync(rosterPath, 'utf8')) as { regions?: Record<string, { entry?: { walk?: Vec3[] } }> };
  const walkPoints = roster.regions?.[name]?.entry?.walk;
  if (walkPoints === undefined || walkPoints.length === 0) throw new Error(`region "${name}" has no entry.walk in ${rosterPath}`);
  const assets = assetsDir === undefined ? DiskAssets.open() : DiskAssets.open(assetsDir);
  const data = await loadGameData(assets);
  const manifest = assets.readJson<WorldManifest>(`worlds/${data.worlds.get(1)}/manifest.json`);
  const terrain = new Terrain(assets, manifest);
  const objects = await placedObjectsAround(assets, manifest, walkPoints.map((p): [number, number] => [p[0], p[2]]), OBJECTS_RADIUS);
  const ground: Ground = { ...terrain.ground, objectsNear: (x, z, range) => objects.objectsNear(x, z, range) };
  const problems: string[] = [];
  walkPoints.forEach((p, i) => {
    if (terrain.heightAt(p[0], p[2]) === null) problems.push(`entry.walk[${i}] ${p.map(Math.round).join(',')} has no ground`);
  });
  const planned = entryWalk(name, walkPoints);
  const stuck = walker(data, ground, ownAdded(WALKER_LEVEL), STARTER_EQUIPMENT)(planned);
  if (stuck !== undefined) problems.push(stuckLine(planned, stuck));
  for (const line of problems) console.log(line);
  console.log(problems.length === 0 ? 'all clear' : `${problems.length} problems`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === '--entry') {
    const [, rosterPath, region, assets] = args;
    if (rosterPath === undefined || region === undefined) throw new Error('usage: checkPlaces.ts --entry <roster.json> <region> [assets dir]');
    return entryCheck(rosterPath, region, assets);
  }
  const writeLinks = args.includes('--write-links');
  const variantsAt = args.indexOf('--variants');
  const variantCount = variantsAt < 0 ? 0 : Number(args[variantsAt + 1]);
  if (variantsAt >= 0 && !(Number.isInteger(variantCount) && variantCount > 0)) throw new Error('--variants needs a count: --variants <n>');
  const [placesPath, assetsDir, worldArg] = args.filter((a, i) => a !== '--write-links' && (variantsAt < 0 || (i !== variantsAt && i !== variantsAt + 1)));
  if (placesPath === undefined) throw new Error('usage: checkPlaces.ts <places.json> [assets dir] [world id] [--write-links] [--variants <n>]');
  /** Writes `json` back to the places file, with the file's own line ends (2026-12-09: CRLF files stay CRLF). */
  const writePlaces = (json: Record<string, unknown>): void => {
    const eol = readFileSync(placesPath, 'utf8').includes('\r\n') ? '\r\n' : '\n';
    writeFileSync(placesPath, `${JSON.stringify(json, null, 1).replace(/\n/g, eol)}${eol}`);
  };
  const worldId = Number(worldArg ?? 1);
  // the places file alone, checked as the settings check a region's (a minimal settings object around it)
  const settings = parseSettings({
    gatewayConfig: '-', assetsDir: '-', logFile: '-',
    regions: { check: { world: worldId, roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0 }, places: JSON.parse(readFileSync(placesPath, 'utf8')) as unknown } },
    bots: [{ account: 'check', password: 'check', bankPin: '0000', name: 'Check', home: 'check', group: 'rookie', level: 1, job: 0, look: { sex: 0, hair: 0, face: 0 } }],
    replies: ['-'], items: { potions: [], upgrade: { materials: [], spares: [] }, shop: [], shopTitles: [] },
  });
  const places = settings.regions.check!.places;
  const assets = assetsDir === undefined ? DiskAssets.open() : DiskAssets.open(assetsDir);
  const data = await loadGameData(assets);
  const folder = data.worlds.get(worldId);
  const manifest = assets.readJson<WorldManifest>(`worlds/${folder}/manifest.json`);
  const terrain = new Terrain(assets, manifest);
  // the placed objects the program loads round the region's places (main.ts)
  const objects = await placedObjectsAround(assets, manifest, objectCenters(settings.regions, worldId), OBJECTS_RADIUS);
  const ground: Ground = { ...terrain.ground, objectsNear: (x, z, range) => objects.objectsNear(x, z, range) };
  const walk = walker(data, ground, ownAdded(WALKER_LEVEL), STARTER_EQUIPMENT);
  const problems: string[] = [];
  /** Walks `walks` in turn, each stuck one a problem (`report`), or up to the first stuck one: whether all got there. */
  const clear = (walks: PlannedWalk[], report: boolean): boolean => {
    let all = true;
    for (const planned of walks) {
      const stuck = walk(planned);
      if (stuck === undefined) continue;
      all = false;
      if (!report) return false;
      problems.push(stuckLine(planned, stuck));
    }
    return all;
  };

  // 2026-12-09 (part 2): --variants: up to n variants of each route, each walked out and home before it is kept; a
  // variant's points are put on the ground (to 0.1 m) and each moved one kept only where its legs walk both ways
  if (variantCount > 0) {
    const found: Record<string, Vec3[][]> = {};
    const tenth = (v: number): number => Math.round(v * 10) / 10;
    const onGround = (p: Vec3): Vec3 | undefined => {
      const y = terrain.heightAt(p[0], p[2]);
      return y === null ? undefined : [tenth(p[0]), tenth(y), tenth(p[2])];
    };
    const legClear = (from: Vec3, to: Vec3): boolean => walk({ what: 'leg', from, points: [{ name: 'leg', pos: to }], settle: false }) === undefined;
    for (const [name, route] of Object.entries(places.routes)) {
      const kept: Vec3[][] = [];
      const same = (a: readonly Vec3[]): (b: readonly Vec3[]) => boolean => (b) => JSON.stringify(a) === JSON.stringify(b);
      for (let tries = 0; tries < variantCount * 4 && kept.length < variantCount; tries++) {
        const variant = routeVariantBy(route, Math.random, onGround, legClear);
        if (same(variant)(route) || kept.some(same(variant))) continue;
        if (clear(variantWalks({ ...places, routeVariants: { [name]: [variant] } }), false)) kept.push(variant);
      }
      if (kept.length > 0) found[name] = kept;
      console.log(`routes.${name}: ${kept.length} variants kept`);
    }
    const json = JSON.parse(readFileSync(placesPath, 'utf8')) as Record<string, unknown>;
    json.routeVariants = found;
    writePlaces(json);
    places.routeVariants = found;
    console.log(`routeVariants written to ${placesPath}`);
  }

  const point = (what: string, p: Vec3): void => {
    if (terrain.heightAt(p[0], p[2]) === null) problems.push(`${what} ${p.map(Math.round).join(',')} has no ground`);
  };
  places.town.forEach((p, i) => point(`town[${i}]`, p));
  point('lodestar', places.lodestar);
  if (places.upgradeNpc !== undefined) point('upgradeNpc.pos', places.upgradeNpc.pos);
  places.shopSpots.forEach((p, i) => point(`shopSpots[${i}]`, p));
  (places.revival ?? []).forEach((p, i) => point(`revival[${i}]`, p));
  // the places a bot holds stand 8 m apart (`PlaceBook`): two closer than that are never held at once
  const held: Array<[string, Vec3]> = [...places.town.map((p, i): [string, Vec3] => [`town[${i}]`, p]), ...places.shopSpots.map((p, i): [string, Vec3] => [`shopSpots[${i}]`, p])];
  held.forEach(([a, p], i) => held.slice(i + 1).forEach(([b, q]) => {
    if (Math.hypot(p[0] - q[0], p[2] - q[2]) < 8) problems.push(`${a} and ${b} are under 8 m apart: never held at once`);
  }));
  for (const [name, points] of Object.entries(places.routes)) points.forEach((p, i) => point(`routes.${name}[${i}]`, p));
  for (const spot of places.spots) point(`spot ${spot.id}`, spot.center);

  problems.push(...exitProblems(places));
  // 2026-12-09 (part 2): the habit book's areas hold every town point; the NPC stops stand on the ground
  problems.push(...areaProblems(places));
  (places.npcs ?? []).forEach((n, i) => {
    if (terrain.heightAt(n.pos[0], n.pos[2]) === null) problems.push(`npc ${i} at ${Math.round(n.pos[0])},${Math.round(n.pos[2])} has no ground`);
  });

  // every route walked whole, out and home; 2026-12-09: every route variant too
  const routes = [...routeWalks(places), ...variantWalks(places)];
  const routesBefore = problems.length;
  clear(routes, true);
  console.log(`${routes.length} route walks, ${problems.length - routesBefore} stuck`);

  // in town a bot crosses from place to place along the links, each a straight walk
  const nodes = townNodes(places);
  const names = [...nodes.keys()];
  let links = places.townLinks ?? [];
  if (writeLinks) {
    links = [];
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        if (clear(linkWalks(nodes, names[i]!, names[j]!), false)) links.push([names[i]!, names[j]!]);
      }
    }
    const json = JSON.parse(readFileSync(placesPath, 'utf8')) as Record<string, unknown>;
    json.townLinks = links;
    writePlaces(json);
    console.log(`${links.length} town links written to ${placesPath}`);
  } else {
    const linksBefore = problems.length;
    for (const [a, b] of links) clear(linkWalks(nodes, a, b), true);
    console.log(`${links.length} town links, ${problems.length - linksBefore} stuck`);
  }
  // one piece: every place gets to the lodestar along the links, and the lodestar to every place a bot walks to
  const { noWayHome, noWayThere } = cutOff(names, links);
  if (noWayHome.length > 0) problems.push(`no way along the town links to the lodestar from: ${noWayHome.join(', ')}`);
  if (noWayThere.length > 0) problems.push(`no way along the town links from the lodestar to: ${noWayThere.join(', ')}`);
  for (const line of problems) console.log(line);
  console.log(problems.length === 0 ? 'all clear' : `${problems.length} problems`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}

main().catch((error: Error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
