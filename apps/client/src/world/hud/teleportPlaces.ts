// custom (owner 2026-11-19): the Teleport window's places (docs/superpowers/specs/2026-11-19-teleport-window-design.md).
//
// The same list, in the same order, as the World's patch (outer repo, WORLDSERVER/TeleportWindow.h,
// patches/2026-11-19-teleport-window.patch): the index is the number the window sends (TELEPORT_WINDOW 0x8fff0120), and
// the World holds the real points and the price. Keep both the same.
//
//   the points     V15's own teleporter points (Resource/character.inc, MaFl_TELEPORTER_3VETERAN's AddTeleport x, z) on
//                  Madrigal; "Darkon" is the city (the teleporter's Darkon 2 point, where V15's Darkon Blinkwing lands)
//   who            everyone, to every place (owner 2026-12-08, "Remove vip for teleporting"; since 2026-11-19 only Flaris,
//                  Saint Morning and Darkon had been open to regular players, the rest to VIP1-VIP4 and the GMs)
//   the price      by VIP level (owner 2026-12-08, "Make it 100k per teleport 80k for vip1 and 2 the. 50k for 3 and 4"):
//                  @flyffweb/protocol's `vipTeleportCost`, the same table as the World's _Common/VipPerks.h
//   the pictures   V15's region maps (`WORLD_*.dds`, already converted), the bounds `CWorldMap::WorldPosToMapPos` gives
//                  each (WorldMap.cpp:1394-1461; tools/convert/src/data/worldMapCatalog.ts)
//   the lines      the monsters' levels near the point (WdMadrigal.rgn) or inside the dungeon (its own .rgn)

import { vipLevelOf, vipTeleportCost } from '@flyffweb/protocol';
import { mapPoint } from '../worldMapRules';

export interface TeleportPlace {
  name: string;
  /** The landing point on Madrigal (the World finds the ground height). */
  x: number;
  z: number;
  /** The region map shown (a theme file). */
  map: string;
  /** The line under the picture. */
  about: string;
}

/** The price of one teleport for a player of this authorization letter (ADD_OBJ's char code), by its VIP level. */
export function teleportCost(authorization: number): number {
  return vipTeleportCost(vipLevelOf(authorization));
}

const penya = (amount: number): string => amount.toLocaleString('en-US');

/** " (VIP n)" for VIP levels 1-4, nothing for a regular player. */
const vipTag = (level: number): string => (level > 0 ? ` (VIP ${level})` : '');

/** The price under the list: the player's own and their VIP level, e.g. "80,000 Penya (VIP 1)" (no other level's). */
export function teleportPriceText(authorization: number): string {
  const level = vipLevelOf(authorization);
  return `${penya(vipTeleportCost(level))} Penya${vipTag(level)}`;
}

/**
 * custom (owner 2026-12-08, "Add the designated error messages when using this on their limits"): the line for penya short
 * of the player's own price, worded as the World's box (TEXT_DIAG) words it: the price for the player's VIP level and the
 * penya they have. Only the player's own price (owner 2026-12-08, "Do not include the amounts or limits for other vips. Just
 * specify the limit for the current status of user"): no other level's price.
 */
export function teleportShortText(authorization: number, gold: number): string {
  const level = vipLevelOf(authorization), cost = penya(vipTeleportCost(level)), have = penya(gold);
  return `Not enough penya to teleport: it costs ${cost}${vipTag(level)} and you have ${have}.`;
}

/** The maps' world rectangles (x1, z1 bottom, x2, z2 top), as `WorldPosToMapPos`. */
const MAP_BOUNDS: Readonly<Record<string, { x1: number; z1: number; x2: number; z2: number }>> = {
  'WORLD_Flaris.dds': { x1: 5500, z1: 2540, x2: 9200, z2: 5130 },
  'WORLD_Saint.dds': { x1: 6854, z1: 1580, x2: 10600, z2: 4430 },
  'WORLD_Darkon12.dds': { x1: 2355, z1: 2019, x2: 7187, z2: 5814 },
  'WORLD_Darkon3.dds': { x1: 985, z1: 1621, x2: 5754, z2: 5149 },
  'WORLD_Ricis.dds': { x1: 8080, z1: 3200, x2: 10280, z2: 5000 },
  'WORLD_harmonin.dds': { x1: 4795, z1: 4587, x2: 8391, z2: 7236 },
};

const place = (name: string, x: number, z: number, map: string, about: string): TeleportPlace => ({ name, x, z, map, about });

export const TELEPORT_PLACES: readonly TeleportPlace[] = Object.freeze([
  place('Flaris', 7161, 3264, 'WORLD_Flaris.dds', 'Madrigal\'s first town: shops, the bank and quests. Monsters nearby: Lv 1-22.'),
  place('Saint Morning', 8321, 3720, 'WORLD_Saint.dds', 'The town of Saint Morning: shops, the bank and quests. Monsters nearby: Lv 15-30.'),
  place('Darkon', 3896, 4378, 'WORLD_Darkon12.dds', 'The city of Darkon: shops, the bank and quests. Monsters nearby: Lv 55-73.'),
  place('Darkon 1', 5593, 3920, 'WORLD_Darkon12.dds', 'The fields of Darkon 1. Monsters nearby: Lv 51-67.'),
  place('Darkon 3', 3221, 3416, 'WORLD_Darkon3.dds', 'The heart of Darkon 3. Monsters nearby: Lv 72-91.'),
  place('Shaduwar', 5933, 5393, 'WORLD_harmonin.dds', 'Shaduwar, the far land past Darkon. Monsters nearby: Lv 105 and up.'),
  place('Garden of Rhisis', 9273, 3720, 'WORLD_Ricis.dds', 'The Garden of Rhisis, east of Saint Morning. Monsters nearby: Lv 42-49.'),
  place('Mars Dungeon', 7593, 4246, 'WORLD_Flaris.dds', 'The way into the Mars Dungeon. Monsters inside: Lv 21-25.'),
  place('Dekane Mine', 5076, 3958, 'WORLD_Darkon12.dds', 'The way into the Dekane Mine. Monsters inside: Lv 85-91.'),
  place('Ivillis Temple', 8629, 2178, 'WORLD_Saint.dds', 'The way into Ivillis Temple. Monsters inside: Lv 45-70.'),
  place('Dead Wilderness', 3846, 3264, 'WORLD_Darkon3.dds', 'The Dead Wilderness, Darkon\'s desert. Monsters nearby: Lv 68-91.'),
  place('Volcane', 3341, 1886, 'WORLD_Darkon3.dds', 'The way to Volcanic Island, home of Meteonyker (Lv 118).'),
  place('Aminus Dungeon', 6644, 6450, 'WORLD_harmonin.dds', 'The Aminus lands. Monsters nearby: Lv 108-109.'),
  place('Aminus Dungeon (Hero)', 6781, 6062, 'WORLD_harmonin.dds', 'The Aminus lands, the heroes\' side. Monsters nearby: Lv 108-118.'),
]);

/** Where the landing point falls on the place's map, in percent of the picture (left, top). */
export function placeMarker(target: TeleportPlace): { left: number; top: number } {
  const bounds = MAP_BOUNDS[target.map];
  if (bounds === undefined) return { left: 50, top: 50 };
  const point = mapPoint(bounds, target, { left: 0, top: 0, width: 10_000, height: 10_000 });
  return { left: point.x / 100, top: point.y / 100 };
}
