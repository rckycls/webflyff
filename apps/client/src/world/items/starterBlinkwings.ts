// custom (owner 2026-12-14): a new character starts with 5 Blinkwings of each Teleport window place (the outer repo's
// BB_StarterBlinkwings.sql). Some places had no Blinkwing of the game's own, one that lands elsewhere (Volcane's goes
// into the dungeon) or one a shop pays 25,000 for (Shaduwar's), so the server's Resource has seven more
// (II_SYS_BLI_BLI_BB_*, 20510-20516: free copies of Darkon 3's row
// with their own points). The client packs lack them, so the game data adds them here (as quizGacha.ts does).

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_BLI_BLI_DARKON3, the row the seven copy. */
const DARKON3 = 4808;

/** id, name and text, as the server's propItem.txt.txt has them. */
export const STARTER_BLINKWINGS: ReadonlyArray<readonly [number, string, string]> = [
  [20510, 'Blinkwing of Rhisis Garden', 'Teleport to the Garden of Rhisis'],
  [20511, 'Blinkwing of Ivillis', 'Teleport to Ivillis Temple'],
  [20512, 'Blinkwing of Dead Wilderness', 'Teleport to the Dead Wilderness'],
  [20513, 'Blinkwing of Volcane Entrance', 'Teleport to the entrance of Volcane'],
  [20514, 'Blinkwing of Aminus', 'Teleport to Aminus Dungeon'],
  [20515, 'Blinkwing of Aminus Hero', 'Teleport to Aminus Dungeon (Hero)'],
  [20516, 'Blinkwing of Shaduwar', 'Teleport to Shaduwar'],
];

/** The catalog with the seven, each added when the converted catalog lacks it. */
export function withStarterBlinkwings(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  const base = props.get(DARKON3);
  if (base === undefined) return props;
  for (const [id, name, description] of STARTER_BLINKWINGS) {
    if (!props.has(id)) props.set(id, { ...base, id, name, description });
  }
  return props;
}
