// custom (owner 2026-12-08): the small green chat line for what each member of a clear got from a chest (DUNGEON_LOOT):
// "You got a Fire Ring +7 from a Bronze Chest", "Friend got 5 Vital Drink 100 from a Gold Chest". The own line waits for the
// chest window's reveal (dungeonHud.ts), so the 2 s shake still keeps the surprise.

import type { ChestKind } from '@flyffweb/protocol';

/** The chat's green: the colour of the World's own game lines (serverText). */
export const LOOT_COLOR = 0xff00ff00;

const KIND_NAME: Readonly<Record<ChestKind, string>> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' };

/** "Fire Ring +7", as the vendor windows write an upgraded item; the bare name with no upgrade. */
export function upgradedName(name: string, upgrade: number): string {
  return upgrade > 0 ? `${name} +${upgrade}` : name;
}

export interface LootLineInput {
  /** The own player's chest ("You got ..."). */
  own: boolean;
  /** The member's name (another member's line). */
  name: string;
  kind: ChestKind;
  itemName: string;
  count: number;
  upgrade: number;
}

/** "You got a Fire Ring +7 from a Bronze Chest"; a count above 1: "Friend got 5 Vital Drink 100 from a Gold Chest". */
export function lootLine(loot: LootLineInput): string {
  const who = loot.own ? 'You' : loot.name !== '' ? loot.name : 'A party member';
  const item = upgradedName(loot.itemName, loot.upgrade);
  const thing = loot.count > 1 ? `${loot.count} ${item}` : `${/^[aeiou]/i.test(item) ? 'an' : 'a'} ${item}`;
  return `${who} got ${thing} from a ${KIND_NAME[loot.kind]} Chest`;
}
