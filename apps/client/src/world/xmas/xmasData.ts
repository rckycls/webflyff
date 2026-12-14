// custom (owner 2026-12-12/13): the Christmas exchange's game data: Santa next to the tree in Flaris (character.inc
// MaFl_XmasSanta), the three things monsters drop (defineItem.h 20316-20318) and his two daily quests (definequest.h 5112,
// 5113). They live only in the server's Resource, so the game data adds them here when the converted data lacks them, as Hide
// and Seek's (hideSeek/hideSeekData.ts): no convert is needed. The icons are drawn by tools/make_xmas_icons.ts.

import { QUEST_KIND } from '@flyffweb/formats';
import type { WebItemProp, WebNpc, WebQuest } from '@flyffweb/formats';
import { CRAFT_STONE_PROP } from '../items/craftCardRules';

/** Santa's key as the game data's NPC map holds it (lower case). The old MaFl_Santa of V15 is another NPC. */
export const XMAS_SANTA_KEY = 'mafl_xmassanta';
export const XMAS_SANTA_NPC: WebNpc = { key: 'MaFl_XmasSanta', name: 'Santa', menus: [] };

export function isXmasSantaKey(key: string | undefined): boolean {
  return key !== undefined && key.toLowerCase() === XMAS_SANTA_KEY;
}

/** The NPC map with Santa, added when the converted data lacks him. */
export function withXmasSanta(npcs: Map<string, WebNpc>): Map<string, WebNpc> {
  if (!npcs.has(XMAS_SANTA_KEY)) npcs.set(XMAS_SANTA_KEY, XMAS_SANTA_NPC);
  return npcs;
}

/** A copy of the Craft Stone's row, as the server's are: a material, 9999 to a stack, tradeable. */
const piece = (id: number, name: string, description: string, icon: string): WebItemProp =>
  ({ ...CRAFT_STONE_PROP, id, name, description, icon: `ui/ownitem/${icon}.png` });

const TRADE = 'until December 27. Santa in Flaris trades';

export const XMAS_ITEM_PROPS: readonly WebItemProp[] = [
  piece(20316, 'Ornaments', `Red baubles from the Christmas trees. Monsters drop them ${TRADE} them for gifts until December 31.`,
    'itm_xmasornament'),
  piece(20317, 'Holly', `Green leaves with red berries. Monsters drop them ${TRADE} them for gifts until December 31.`, 'itm_xmasholly'),
  piece(20318, 'Mistletoe', `A green sprig with a red bow. Monsters drop it ${TRADE} it for gifts until December 31.`,
    'itm_xmasmistletoe'),
];

/** The catalog with the three kinds, each added when the converted catalog lacks it. */
export function withXmasItems(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of XMAS_ITEM_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}

export const QUEST_XMAS_MOCO = 5112;
export const QUEST_XMAS_GIANT = 5113;
/** MI_MOCOMOCHI1 (Resource/defineObj.h). */
const MOCOMOCHI = 1100;
/** Where Santa stands (Resource/XmasEvent.txt). */
const SANTA_PLACE = { x: 6971.5, z: 3318.5, text: 0 };

/**
 * The two daily quests. The World counts the kills itself (they are the account's) and writes the count in the quest log's
 * first slot, so the log, the quest helper and the messages show it as any kill quest's; no NPC dialogue gives them.
 */
export const XMAS_QUESTS: readonly WebQuest[] = [
  {
    id: QUEST_XMAS_MOCO, title: 'Christmas: The Mocomochi Hunt', head: QUEST_KIND.EVENT, repeat: true, endNpc: 'MaFl_XmasSanta',
    endGoal: SANTA_PLACE, kills: [{ slot: 0, mover: MOCOMOCHI, count: 30 }],
    states: { 0: 'Hunt 30 Mocomochi. They are all over Madrigal until December 27. Then go back to Santa in Flaris for 1 re-roll '
      + 'of his offers. Once a day for each account.' },
  },
  {
    id: QUEST_XMAS_GIANT, title: 'Christmas: Giant Trouble', head: QUEST_KIND.EVENT, repeat: true, endNpc: 'MaFl_XmasSanta',
    endGoal: SANTA_PLACE, kills: [{ slot: 0, mover: -1, name: 'Giants', count: 20 }],
    states: { 0: 'Kill 20 giants, alone or with your party. Giants in dungeons count too, bosses do not. Then go back to Santa in '
      + 'Flaris for 1 re-roll of his offers. Once a day for each account.' },
  },
];

/** The quest catalog with the two (a converted row lacks the kills, which only the World's event file names). */
export function withXmasQuests(quests: Map<number, WebQuest>): Map<number, WebQuest> {
  for (const quest of XMAS_QUESTS) quests.set(quest.id, quest);
  return quests;
}
