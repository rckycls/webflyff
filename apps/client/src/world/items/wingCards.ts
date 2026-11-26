// custom (owner 2026-11-26): wing cape cards, a feature of this server with no Neuz rule. The 11 CUSTOM wing capes
// (20250-20260, render/wingCapes.ts) take up to 4 card slots, opened at the Piercing NPC like a suit's (a Moonstone and
// 100,000 penya at the suit odds; a failed try never breaks the cape), and only the 4 wing cards go in. A card adds 5 to
// one stat while the cape is worn, and the wings glow more with each card (render/wingGlow.ts), in the colour of the
// card kind the cape holds most of.
//
// The server's side is the outer repo's Source/_Common/WingCapeCards.h (patch 2026-11-26-wing-cape-cards): the same ids,
// the same glow rule (`wingGlowOf`), and the glow carried to other players in the cape's equip option, bits 8-15
// (`wingGlowFromOption`). The cards live only in the server's Resource (propItem.txt, propItemEtc.inc), so the game data
// adds them here when the converted catalogs lack them, as the Craft Stone (craftCardRules.ts): no convert is needed.

import type { WebItemProp, WebPiercingAvail } from '@flyffweb/formats';
import type { ItemEtc } from './itemTooltip';

/** II_ARM_S_CLO_WING_FEATHER01 to II_ARM_S_CLO_WING_BUTTERFLY05 (Resource/defineItem.h). */
export const WING_CAPE_FIRST = 20250;
export const WING_CAPE_LAST = 20260;
/** IK3_WINGCARD (Resource/defineItemkind.h): a card only a wing cape takes. */
export const IK3_WINGCARD = 149;
/** MAX_PIERCING_WINGCAPE (WingCapeCards.h). */
export const MAX_PIERCING_WING_CAPE = 4;
/** What one card adds to its stat (propItemEtc.inc). */
export const WING_CARD_BONUS = 5;

/** Whether `itemId` is one of the 11 wing capes. */
export const isWingCapeId = (itemId: number): boolean => itemId >= WING_CAPE_FIRST && itemId <= WING_CAPE_LAST;

/** A card's glow kind: 1 STR, 2 DEX, 3 INT, 4 STA (the order of the card ids). */
export type WingCardKind = 1 | 2 | 3 | 4;

export interface WingCard {
  id: number;
  kind: WingCardKind;
  stat: 'STR' | 'DEX' | 'INT' | 'STA';
  word: string;
  /** DST_STR 1, DST_DEX 2, DST_INT 3, DST_STA 4 (Resource/defineAttribute.h). */
  dst: number;
  /** The wings' glow in this kind's colour. */
  colour: number;
  /** An element card's picture of the same colour (the cards have no art of their own). */
  icon: string;
}

/** II_GEN_MAT_WINGCARD_STR, _DEX, _INT, _STA (Resource/defineItem.h 20290-20293). */
export const WING_CARDS: readonly WingCard[] = [
  { id: 20290, kind: 1, stat: 'STR', word: 'Strength', dst: 1, colour: 0xff5a3c, icon: 'ui/item/itm_genmatelefire.png' },
  { id: 20291, kind: 2, stat: 'DEX', word: 'Dexterity', dst: 2, colour: 0x6dff9a, icon: 'ui/item/itm_genmatelewind.png' },
  { id: 20292, kind: 3, stat: 'INT', word: 'Intelligence', dst: 3, colour: 0xb98bff, icon: 'ui/item/itm_genmatelewater.png' },
  { id: 20293, kind: 4, stat: 'STA', word: 'Stamina', dst: 4, colour: 0x4fb6ff, icon: 'ui/item/itm_genmateleriver.png' },
];

const BY_ID: ReadonlyMap<number, WingCard> = new Map(WING_CARDS.map((card) => [card.id, card]));

/** The wing card of `itemId`, or undefined. */
export const wingCardOf = (itemId: number): WingCard | undefined => BY_ID.get(itemId);

/** The colour of a glow kind (1-4); gold for none. */
export function wingGlowColour(kind: number): number {
  return WING_CARDS[kind - 1]?.colour ?? 0xffd36b;
}

/** How a wing cape glows: the cards in it (0-4) and the glow's kind (0 none, else `WingCardKind`). */
export interface WingGlowLevel {
  count: number;
  kind: number;
}

export const NO_WING_GLOW: WingGlowLevel = { count: 0, kind: 0 };

/**
 * A cape's glow from its slots (`WingCapeGlowBits`, WingCapeCards.h): the cards in it, and the kind it holds most of;
 * between kinds held as often, the one put in last (cards fill the first empty slot, so the highest slot is the newest).
 */
export function wingGlowOf(slots: readonly number[]): WingGlowLevel {
  const counts = [0, 0, 0, 0, 0];
  let cards = 0;
  for (const id of slots) {
    const card = BY_ID.get(id);
    if (card === undefined) continue;
    counts[card.kind]!++;
    cards++;
  }
  if (cards === 0) return NO_WING_GLOW;
  const most = Math.max(...counts.slice(1));
  let kind = 0;
  for (let i = slots.length - 1; i >= 0 && kind === 0; i--) {
    const card = BY_ID.get(slots[i]!);
    if (card !== undefined && counts[card.kind] === most) kind = card.kind;
  }
  return { count: Math.min(cards, MAX_PIERCING_WING_CAPE), kind };
}

/** Another player's cape glow, as the server packs it into the cape's equip option: bits 8-11 the count, 12-15 the kind. */
export function wingGlowFromOption(option: number): WingGlowLevel {
  const count = Math.min((option >>> 8) & 0xf, MAX_PIERCING_WING_CAPE);
  const kind = (option >>> 12) & 0xf;
  return count === 0 ? NO_WING_GLOW : { count, kind: kind <= 4 ? kind : 0 };
}

/** The card as the catalog would have it: a copy of the element cards' row (IK1_GENERAL 3, IK2_MATERIAL 17), stacking to 99. */
function cardProp(card: WingCard): WebItemProp {
  return {
    id: card.id,
    name: `Wing Card of ${card.word}`,
    description: `+${WING_CARD_BONUS} ${card.stat} when placed in a wing cape. Each card adds glowing wisps round the wings.`,
    cost: 20000,
    packMax: 99,
    kind1: 3,
    kind2: 17,
    kind3: IK3_WINGCARD,
    handed: -1,
    part: -1,
    abilityMin: -1,
    abilityMax: -1,
    weaponType: -1,
    attackSpeed: -1,
    attackRange: -1,
    destParams: [-1, -1, -1],
    adjParams: [-1, -1, -1],
    sfxHit: -1,
    sfxMissile: -1,
    linkKindBullet: -1,
    model: 'models/item_genmateledeck.glb',
    dropModel: 'models/item_genmateledeck.glb',
    icon: card.icon,
    itemLevel: 1,
    limitLevel: 1,
    permanence: 1,
  };
}

export const WING_CARD_PROPS: readonly WebItemProp[] = WING_CARDS.map(cardProp);

/** The catalog with the wing cards, each added when the converted catalog lacks it. */
export function withWingCards(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of WING_CARD_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}

/** What each card gives (propItemEtc.inc's `Piercing` blocks). */
export const WING_CARD_STATS: readonly WebPiercingAvail[] = WING_CARDS.map((card) => ({
  itemId: card.id, params: [{ dst: card.dst, adj: WING_CARD_BONUS }],
}));

/** The tooltip's socket cards with the wing cards', each added when the converted table lacks it. */
export function withWingCardStats(etc: ItemEtc): ItemEtc {
  const piercing = new Map(etc.piercing);
  for (const { itemId, params } of WING_CARD_STATS) if (!piercing.has(itemId)) piercing.set(itemId, params);
  return { ...etc, piercing };
}
