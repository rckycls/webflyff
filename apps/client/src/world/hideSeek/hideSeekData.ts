// custom (owner 2026-12-07): Hide and Seek's NPC, Openg (outer repo docs/superpowers/specs/2026-12-07-hide-and-seek-design.md).
// Twice a day the World spawns him at a spot only it knows; the web client knows him by his character key alone. He lives
// only in the server's Resource (character.inc MaFl_Openg), so the game data adds him here when the converted data lacks
// him, as the vote scrolls (items/voteScrolls.ts): no convert is needed.
//
// He has no menu of his own (menus []): the web client adds "Found You!" (hud/moverMenu.ts MMI.HIDE_SEEK_FOUND), keeps him
// off the Navigator, and shows his name only to a player within OPENG_TAG_RANGE metres (render/nameTags.ts `selfRange`).

import type { WebNpc } from '@flyffweb/formats';

/** His key as the game data's NPC map holds it (lower case: `GameData.npcs`). */
export const OPENG_KEY = 'mafl_openg';

/** Whether a character key is Openg's, in any case (the World sends `MaFl_Openg`). */
export function isOpengKey(key: string | undefined): boolean {
  return key !== undefined && key.toLowerCase() === OPENG_KEY;
}

/** Openg, as character.inc and character.txt.txt have him (IDS_CHARACTER_INC_000872 "Openg"). */
export const OPENG_NPC: WebNpc = { key: 'MaFl_Openg', name: 'Openg', menus: [] };

/** The NPC map with Openg, added when the converted data lacks him. */
export function withHideSeekNpc(npcs: Map<string, WebNpc>): Map<string, WebNpc> {
  if (!npcs.has(OPENG_KEY)) npcs.set(OPENG_KEY, OPENG_NPC);
  return npcs;
}

/** How near the own player must be for Openg's name to show, in metres. */
export const OPENG_TAG_RANGE = 10;

/** Whether Openg's name shows at this squared distance (m²) from the own player. */
export function opengTagShown(distSq: number): boolean {
  return distSq <= OPENG_TAG_RANGE * OPENG_TAG_RANGE;
}
