// custom (owner 2026-11-19): the Teleport window's places (hud/teleportPlaces.ts), the same list as the World's patch
// (outer repo, WORLDSERVER/TeleportWindow.h): the order is the packet's number. 2026-12-08 (owner, "Remove vip for
// teleporting. Make it 100k per teleport 80k for vip1 and 2 the. 50k for 3 and 4"): every place for everyone, the price by
// VIP level, and the line when the penya is short of it.

import { describe, expect, it } from 'vitest';
import { TELEPORT_PLACE_COUNT } from '@flyffweb/protocol';
import { TELEPORT_PLACES, placeMarker, teleportCost, teleportPriceText, teleportShortText } from '../src/world/hud/teleportPlaces';

const code = (letter: string): number => letter.charCodeAt(0);

describe('the Teleport window\'s places', () => {
  it('are V15\'s 14 teleporter points in the World\'s order, with no VIP mark', () => {
    expect(TELEPORT_PLACES.map((p) => [p.name, p.x, p.z])).toEqual([
      ['Flaris', 7161, 3264],
      ['Saint Morning', 8321, 3720],
      ['Darkon', 3896, 4378],
      ['Darkon 1', 5593, 3920],
      ['Darkon 3', 3221, 3416],
      ['Shaduwar', 5933, 5393],
      ['Garden of Rhisis', 9273, 3720],
      ['Mars Dungeon', 7593, 4246],
      ['Dekane Mine', 5076, 3958],
      ['Ivillis Temple', 8629, 2178],
      ['Dead Wilderness', 3846, 3264],
      ['Volcane', 3341, 1886],
      ['Aminus Dungeon', 6644, 6450],
      ['Aminus Dungeon (Hero)', 6781, 6062],
    ]);
    expect(TELEPORT_PLACES).toHaveLength(TELEPORT_PLACE_COUNT);
    for (const place of TELEPORT_PLACES) expect(Object.keys(place), place.name).not.toContain('vip');
  });

  it('cost 100,000 a teleport, 80,000 for VIP1-2 and 50,000 for VIP3-4 (a game master pays the full price)', () => {
    expect(['F', 'A', 'B', 'C', 'E'].map((letter) => teleportCost(code(letter)))).toEqual([100_000, 80_000, 80_000, 50_000, 50_000]);
    for (const letter of ['D', 'L', 'P', 'Z']) expect(teleportCost(code(letter)), letter).toBe(100_000);
    expect(teleportCost(0)).toBe(100_000);
  });

  // owner 2026-12-08, "Do not include the amounts or limits for other vips. Just specify the limit for the current status
  // of user"
  it('say only the player\'s own price (and VIP level) and penya when it is short', () => {
    expect(teleportShortText(code('F'), 12_345)).toBe('Not enough penya to teleport: it costs 100,000 and you have 12,345.');
    expect(teleportShortText(code('A'), 12_345)).toBe('Not enough penya to teleport: it costs 80,000 (VIP 1) and you have 12,345.');
    expect(teleportShortText(code('B'), 0)).toBe('Not enough penya to teleport: it costs 80,000 (VIP 2) and you have 0.');
    expect(teleportShortText(code('E'), 49_999)).toBe('Not enough penya to teleport: it costs 50,000 (VIP 4) and you have 49,999.');
    expect(teleportShortText(code('P'), 5)).toBe('Not enough penya to teleport: it costs 100,000 and you have 5.');
  });

  it('show only the player\'s own price under the list', () => {
    expect(['F', 'A', 'B', 'C', 'E', 'Z'].map((letter) => teleportPriceText(code(letter)))).toEqual([
      '100,000 Penya', '80,000 Penya (VIP 1)', '80,000 Penya (VIP 2)', '50,000 Penya (VIP 3)', '50,000 Penya (VIP 4)', '100,000 Penya',
    ]);
  });

  it('mark each landing point inside its region map, with a short line about the place', () => {
    for (const place of TELEPORT_PLACES) {
      const { left, top } = placeMarker(place);
      expect(left, place.name).toBeGreaterThan(0);
      expect(left, place.name).toBeLessThan(100);
      expect(top, place.name).toBeGreaterThan(0);
      expect(top, place.name).toBeLessThan(100);
      expect(place.map, place.name).toMatch(/^WORLD_\w+\.dds$/);
      expect(place.about.length, place.name).toBeGreaterThan(10);
      expect(place.about.length, place.name).toBeLessThan(120);
    }
    expect(TELEPORT_PLACES.map((p) => p.map)).toEqual([
      'WORLD_Flaris.dds', 'WORLD_Saint.dds', 'WORLD_Darkon12.dds', 'WORLD_Darkon12.dds', 'WORLD_Darkon3.dds',
      'WORLD_harmonin.dds', 'WORLD_Ricis.dds', 'WORLD_Flaris.dds', 'WORLD_Darkon12.dds', 'WORLD_Saint.dds',
      'WORLD_Darkon3.dds', 'WORLD_Darkon3.dds', 'WORLD_harmonin.dds', 'WORLD_harmonin.dds',
    ]);
  });
});
