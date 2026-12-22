// custom (owner 2026-12-22): the five S weapon cards, one grade above A (outer repo Resource items 20261-20265, their
// stats in propItemEtc.inc). The converter builds its catalog from the client's packs, which never had them, so the game
// data adds them: each a copy of its A card with its own name, text and icon. Change both repos together.
// Bozman's Craft Card makes them from A cards (craftCardRules.ts); they drop nowhere.

import type { WebItemProp } from '@flyffweb/formats';
import type { ItemEtc } from './itemTooltip';

export interface SCard {
  readonly id: number;
  /** The A card it copies. */
  readonly from: number;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  /** Its `Piercing` lines (attack speed: 20 = 1%). */
  readonly params: ReadonlyArray<{ dst: number; adj: number }>;
}

const STR = 1, DEX = 2, INT = 3, STA = 4, CRIT_CHANCE = 9, SPEED = 11, ATTACK_SPEED = 24, CAST_SPEED = 75, CRIT_DAMAGE = 77;

const card = (id: number, from: number, word: string, says: string, ...params: Array<[number, number]>): SCard => ({
  id,
  from,
  name: `${word} Card (S)`,
  description: `${says} when placed in a weapon.`,
  icon: `ui/ownitem/scard_${word.toLowerCase()}.png`,
  params: params.map(([dst, adj]) => ({ dst, adj })),
});

export const S_CARDS: readonly SCard[] = [
  card(20261, 26597, 'Fire', 'STR +21, critical damage +6%', [STR, 21], [CRIT_DAMAGE, 6]),
  card(20262, 26601, 'Water', 'INT +21, casting speed +6%', [INT, 21], [CAST_SPEED, 6]),
  card(20263, 26605, 'Wind', 'Speed +21, attack speed +6%', [SPEED, 21], [ATTACK_SPEED, 120]),
  card(20264, 26609, 'Electric', 'DEX +21, critical chance +6%', [DEX, 21], [CRIT_CHANCE, 6]),
  card(20265, 26613, 'Land', 'STA +21', [STA, 21]),
];

/** The catalog with the S cards, each added when its A card is there and the catalog lacks it. */
export function withSCards(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const c of S_CARDS) {
    const a = props.get(c.from);
    if (a !== undefined && !props.has(c.id)) {
      props.set(c.id, { ...a, id: c.id, name: c.name, description: c.description, icon: c.icon });
    }
  }
  return props;
}

/** The tooltip's socket card stats with the S cards'. */
export function withSCardStats(etc: ItemEtc): ItemEtc {
  const piercing = new Map(etc.piercing);
  for (const c of S_CARDS) piercing.set(c.id, c.params.map((p) => ({ ...p })));
  return { ...etc, piercing };
}
