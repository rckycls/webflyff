// The parts of the bots' program every thread uses (2026-12-09: out of main.ts as they were, for the bot service's
// workers): the bots' own gateway's config, and what the bots of one program share (assets, data, worlds, links).
import { readFileSync } from 'node:fs';
import type { WorldManifest } from '@flyffweb/formats';
import type { CollisionShapes } from '@flyffweb/scene';
import { parseConfig } from '@flyffweb/gateway/src/config';
import type { GatewayConfig } from '@flyffweb/gateway/src/config';
import { Terrain, placedObjectsAround } from '@flyffweb/client/src/headless/diskAssets';
import type { DiskAssets } from '@flyffweb/client/src/headless/diskAssets';
import { Link } from '@flyffweb/client/src/headless/link';
import type { Shared } from '../body';
import type { Log } from '../log';
import type { TownBotsSettings } from '../settings';
import { OBJECTS_RADIUS, objectCenters } from '../worlds';

/** The bots' gateway takes only this origin, and listens on 127.0.0.1 alone. */
export const ORIGIN = 'http://townbots.localhost';

/** The bots' own gateway: the public one's routes, on loopback only, for one origin, with room for every bot. */
export function botGatewayConfig(settings: TownBotsSettings): { config: GatewayConfig; certifierAddress: string } {
  const pub = parseConfig(JSON.parse(readFileSync(settings.gatewayConfig, 'utf8')) as unknown);
  const certifierAddress = Object.entries(pub.routes).find(([, route]) => route.role === 'certifier')?.[0];
  if (certifierAddress === undefined) throw new Error(`${settings.gatewayConfig} has no certifier route`);
  return {
    certifierAddress,
    config: {
      ...pub,
      listen: { host: '127.0.0.1', port: settings.listenPort },
      allowedOrigins: [ORIGIN],
      trustedProxies: [],
      limits: { ...pub.limits, maxConnectionsPerAddress: 4 * settings.bots.length + 8, maxNewConnectionsPerAddressPerMinute: 200 },
    },
  };
}

export function makeShared(settings: TownBotsSettings, assets: DiskAssets, data: Shared['data'], port: number, certifierAddress: string, log: Log): Shared {
  const worlds = new Map<number, { manifest: WorldManifest; terrain: Terrain }>();
  const objects = new Map<number, CollisionShapes | 'loading' | 'failed'>();
  const world = (worldId: number): { manifest: WorldManifest; terrain: Terrain } => {
    let w = worlds.get(worldId);
    if (w === undefined) {
      const folder = data.worlds.get(worldId);
      const key = `worlds/${folder}/manifest.json`;
      if (folder === undefined || !assets.has(key)) throw new Error(`world ${worldId} is not in ${settings.assetsDir}`);
      const manifest = assets.readJson<WorldManifest>(key);
      w = { manifest, terrain: new Terrain(assets, manifest) };
      worlds.set(worldId, w);
    }
    return w;
  };
  return {
    assets, data, certifierAddress, world,
    objects: (worldId) => {
      const got = objects.get(worldId);
      if (got !== undefined) return got === 'loading' || got === 'failed' ? undefined : got;
      objects.set(worldId, 'loading');
      // every place the bots of this world go: towns, routes, fields (objectCenters)
      const centers = objectCenters(settings.regions, worldId);
      // how long it took (2026-11-24): the tiles are read in one go, and the bots stand still meanwhile
      const from = Date.now();
      placedObjectsAround(assets, world(worldId).manifest, centers, OBJECTS_RADIUS).then(
        (shapes) => { objects.set(worldId, shapes); log(`placed objects of world ${worldId} loaded (${centers.length} places, ${((Date.now() - from) / 1000).toFixed(1)} s)`); },
        (error: Error) => { objects.set(worldId, 'failed'); log(`placed objects of world ${worldId}: ${error.message}`); },
      );
      return undefined;
    },
    link: () => new Link(port, ORIGIN),
  };
}

/** What each bot holds of these is written for a refill: its potions, upgrade materials and spares, shop and vendor stock, Rename scroll, Full Shout and Blinkwings. */
export function supplyIds(settings: TownBotsSettings): number[] {
  const items = settings.items;
  return [...new Set([...items.potions, ...items.mpPotions, ...items.fpPotions, ...items.upgrade.materials, ...items.upgrade.spares, ...items.shop.map((s) => s.itemId),
    ...(items.renameScroll === undefined ? [] : [items.renameScroll]),
    // 2026-11-24: the shouters' Full Shout, and the vendors' own stock lists
    ...(settings.talk?.fullShout === undefined ? [] : [settings.talk.fullShout]),
    ...Object.values(items.vendorStock).flatMap((list) => list.map((s) => s.itemId)),
    // 2026-11-24: the regions' Blinkwings (arrival and home), so a refill tops them up rather than sending them again
    ...Object.values(settings.regions).flatMap((r) => [r.arriveItem, r.homeItem].filter((id): id is number => id !== undefined))])];
}
