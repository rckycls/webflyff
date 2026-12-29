// custom (owner 2026-11-26): wing cape cards, a feature of this server with no Neuz rule. The 11 CUSTOM wing capes
// (20250-20260, render/wingCapes.ts) take up to 4 card slots, opened at the Piercing NPC like a suit's (a Moonstone and
// 100,000 penya at the suit odds; a failed try never breaks the cape), and only the wing cards go in. A card adds 30
// to one stat while the cape is worn (first 5; the owner: "make it 30 per card"), and more wisps go round the wings with
// each card (render/wingGlow.ts), each kind in its own colour, mixed as the cards are (the owner: "combine the colors of
// wings if the cards are mixed"; before, all in the colour of the kind held most).
//
// Owner 2026-12-15: four more cards, +15% speed, attack, max HP and max MP, from Santa's Grand offers only. All four glow
// gold, a fifth kind.
//
// Owner 2026-12-22: six more golden ones from the World Boss (20320-20325): crit chance, crit damage, attack speed, DEF,
// casting speed and monster damage, each with its own percent.
//
// Owner 2026-12-29: four more golden ones for the job gear (21592-21595): two-hand, bow, yo-yo and magic damage, plain
// numbers, not percent.
//
// The server's side is the outer repo's Source/_Common/WingCapeCards.h (patch 2026-11-26-wing-cape-cards): the same ids,
// and the cards carried to other players in the cape's equip option, bits 8-15, as a mix code counted in the same
// order (`wingGlowFromOption`). The cards live only in the server's Resource (propItem.txt, propItemEtc.inc), so the game data
// adds them here when the converted catalogs lack them, as the Craft Stone (craftCardRules.ts): no convert is needed.

import { isCfCapeId } from './cfCapes';
import type { WebItemProp, WebPiercingAvail } from '@flyffweb/formats';
import type { ItemEtc } from './itemTooltip';

/** II_ARM_S_CLO_WING_FEATHER01 to II_ARM_S_CLO_WING_BUTTERFLY05 (Resource/defineItem.h). */
export const WING_CAPE_FIRST = 20250;
export const WING_CAPE_LAST = 20260;
/** custom (owner 2026-12-21): the 3 jet black wing capes (II_ARM_S_CLO_WING_FEATHERBK to _PROPHETBK, `jetBlackSets.ts`) take cards too. */
export const JET_BLACK_CAPE_FIRST = 20989;
export const JET_BLACK_CAPE_LAST = 20991;
/** custom (owner 2026-12-27): and the 15 capes from Sakura 2.0 (II_ARM_S_CLO_WING_SK_*, SAKURACAPE_FIRST to _LAST). */
export const SAKURA_CAPE_FIRST = 21380;
export const SAKURA_CAPE_LAST = 21394;
/** IK3_WINGCARD (Resource/defineItemkind.h): a card only a wing cape takes. */
export const IK3_WINGCARD = 149;
/** MAX_PIERCING_WINGCAPE (WingCapeCards.h). */
export const MAX_PIERCING_WING_CAPE = 4;
/** What one card adds to its stat (propItemEtc.inc): a stat card's points, and (2026-12-15) a golden one's percent. */
export const WING_CARD_BONUS = 30;
export const GOLDEN_CARD_BONUS = 15;

/** Whether `itemId` takes wing cards: one of the 11 wing capes, or (2026-12-14) of cFlyFF's capes (`cfCapes.ts`). */
export const isWingCapeId = (itemId: number): boolean => (itemId >= WING_CAPE_FIRST && itemId <= WING_CAPE_LAST)
  || (itemId >= JET_BLACK_CAPE_FIRST && itemId <= JET_BLACK_CAPE_LAST) || isCfCapeId(itemId)
  || (itemId >= SAKURA_CAPE_FIRST && itemId <= SAKURA_CAPE_LAST);

/** A card's glow kind: 1 STR, 2 DEX, 3 INT, 4 STA (the order of the card ids), 5 every golden one. */
export type WingCardKind = 1 | 2 | 3 | 4 | 5;

export interface WingCard {
  id: number;
  kind: WingCardKind;
  /** What it adds to, as its description says it. */
  stat: string;
  word: string;
  /**
   * DST_STR 1, DST_DEX 2, DST_INT 3, DST_STA 4; DST_SPEED 11, DST_HP_MAX_RATE 52, DST_MP_MAX_RATE 53, DST_ATKPOWER_RATE 66;
   * DST_CHR_CHANCECRITICAL 9, DST_ATTACKSPEED_RATE 51, DST_ADJDEF_RATE 72, DST_SPELL_RATE 75, DST_CRITICAL_BONUS 77,
   * DST_MONSTER_DMG 79; DST_YOY_DMG 5, DST_BOW_DMG 6, DST_ADDMAGIC 62, DST_TWOHANDMASTER_DMG 86.
   */
  dst: number;
  /** What it adds (propItemEtc.inc): points, or percent for the golden ones. */
  adj: number;
  /** A golden card that adds plain points, not percent (the job cards, 2026-12-29). */
  flat: boolean;
  /** The colour of this kind's wisps. */
  colour: number;
  /** Its icon: 2026-11-29 (owner, "change the icons for wing cards") FlyffWeb's own (OWN_ITEM_ICON); was an element card's. */
  icon: string;
}

/**
 * 2026-11-29: the key prefix of FlyffWeb's own item icons (src/icons/items/, drawn by scripts/drawWindowIcons.ts, found by
 * hud/ownIcons.ts). Only the key is named here: this module also runs in Node (the e2e tests), which loads no pictures.
 */
const OWN_ITEM_ICON = 'ui/ownitem/';

/** The golden cards' wisps, and a cape's with no cards. */
const GOLD = 0xffd36b;

const stat = (id: number, kind: WingCardKind, name: string, word: string, colour: number): WingCard =>
  ({ id, kind, stat: name, word, dst: kind, adj: WING_CARD_BONUS, flat: true, colour, icon: `${OWN_ITEM_ICON}wingcard_${name.toLowerCase()}.png` });
const golden = (id: number, name: string, word: string, dst: number, icon: string, adj = GOLDEN_CARD_BONUS, flat = false): WingCard =>
  ({ id, kind: 5, stat: name, word, dst, adj, flat, colour: GOLD, icon: `${OWN_ITEM_ICON}wingcard_${icon}.png` });

/**
 * II_GEN_MAT_WINGCARD_STR, _DEX, _INT, _STA, _SPEED, _ATTACK, _HP, _MP (Resource/defineItem.h 20290-20297), and
 * _CRIT, _CRITDMG, _ASPD, _DEF, _CAST, _PVE (20320-20325), and _WARBRINGER, _SHARPSHOOTER, _TRICKSTER, _SORCERER (21592-21595).
 */
export const WING_CARDS: readonly WingCard[] = [
  stat(20290, 1, 'STR', 'Strength', 0xff5a3c),
  stat(20291, 2, 'DEX', 'Dexterity', 0x6dff9a),
  stat(20292, 3, 'INT', 'Intelligence', 0xb98bff),
  stat(20293, 4, 'STA', 'Stamina', 0x4fb6ff),
  // custom (owner 2026-12-15): the golden ones
  golden(20294, 'speed', 'Speed', 11, 'speed'),
  golden(20295, 'attack', 'Attack', 66, 'attack'),
  golden(20296, 'max HP', 'Vitality', 52, 'hp'),
  golden(20297, 'max MP', 'Spirit', 53, 'mp'),
  // custom (owner 2026-12-22): the World Boss ones
  golden(20320, 'critical chance', 'Fortune', 9, 'critrate', 10),
  golden(20321, 'critical damage', 'Ruin', 77, 'critdmg', 15),
  golden(20322, 'attack speed', 'Haste', 51, 'aspd', 5),
  golden(20323, 'DEF', 'Guarding', 72, 'def', 15),
  golden(20324, 'casting speed', 'Focus', 75, 'cast', 10),
  golden(20325, 'damage to monsters', 'the Hunter', 79, 'pve', 10),
  // custom (owner 2026-12-29): the job ones, from the World Boss too: plain damage
  golden(21592, 'two-hand damage', 'the Warbringer', 86, 'twohand', 2400, true),
  golden(21593, 'bow damage', 'the Sharpshooter', 6, 'bow', 1750, true),
  golden(21594, 'yo-yo damage', 'the Trickster', 5, 'yoyo', 2300, true),
  golden(21595, 'magic damage', 'the Sorcerer', 62, 'magic', 16000, true),
];

const BY_ID: ReadonlyMap<number, WingCard> = new Map(WING_CARDS.map((card) => [card.id, card]));

/** The wing card of `itemId`, or undefined. */
export const wingCardOf = (itemId: number): WingCard | undefined => BY_ID.get(itemId);

/** The glow kinds, 1 to this. */
export const WING_GLOW_KINDS = 5;

/** The colour of a glow kind (1-5); gold for none. */
export function wingGlowColour(kind: number): number {
  return WING_CARDS.find((card) => card.kind === kind)?.colour ?? GOLD;
}

/** How a wing cape's wisps go: the cards in it (0-4), and how many of each kind (STR, DEX, INT, STA, golden). */
export interface WingGlowLevel {
  count: number;
  mix: readonly number[];
}

export const NO_WING_GLOW: WingGlowLevel = { count: 0, mix: [0, 0, 0, 0, 0] };

/** A cape's wisps from its slots: the wing cards in them, by kind (at most 4). */
export function wingGlowOf(slots: readonly number[]): WingGlowLevel {
  const mix = [0, 0, 0, 0, 0];
  let count = 0;
  for (const id of slots) {
    const card = BY_ID.get(id);
    if (card === undefined || count >= MAX_PIERCING_WING_CAPE) continue;
    mix[card.kind - 1]!++;
    count++;
  }
  return count === 0 ? NO_WING_GLOW : { count, mix };
}

/**
 * Every mix of at most 4 cards, by its code (`WingCardMixCode`, WingCapeCards.h): counted STR, then DEX, INT and STA
 * rising, so code 0 is none; first the 70 with no golden card, then those with 1 to 4, 126 in all.
 */
const MIXES: ReadonlyArray<readonly number[]> = (() => {
  const all: number[][] = [];
  const most = MAX_PIERCING_WING_CAPE;
  for (let e = 0; e <= most; e++)
    for (let a = 0; e + a <= most; a++)
      for (let b = 0; e + a + b <= most; b++)
        for (let c = 0; e + a + b + c <= most; c++)
          for (let d = 0; e + a + b + c + d <= most; d++) all.push([a, b, c, d, e]);
  return all;
})();

/** The mix code of `mix` (how many STR, DEX, INT, STA, golden), as the server packs it; 0 for none or more than 4 cards. */
export function wingMixCode(mix: readonly number[]): number {
  const code = MIXES.findIndex((m) => m.every((n, k) => n === (mix[k] ?? 0)));
  return code < 0 ? 0 : code;
}

/** Another player's cape wisps, from the mix code the server packs into the cape's equip option, bits 8-15. */
export function wingGlowFromOption(option: number): WingGlowLevel {
  const mix = MIXES[(option >>> 8) & 0xff];
  if (mix === undefined) return NO_WING_GLOW;
  const count = mix.reduce((sum, n) => sum + n, 0);
  return count === 0 ? NO_WING_GLOW : { count, mix: [...mix] };
}

/**
 * The card as the catalog would have it: a copy of the element cards' row (IK1_GENERAL 3, IK2_MATERIAL 17), stacking to
 * 9999 (custom, owner 2026-12-02: cards stack 9999, as the server's rows; the bag stacks by this number, as the World does).
 */
function cardProp(card: WingCard): WebItemProp {
  return {
    id: card.id,
    name: `Wing Card of ${card.word}`,
    description: card.kind === 5
      ? `+${card.flat ? card.adj.toLocaleString('en-US') : `${card.adj}%`} ${card.stat} when placed in a wing cape. Each card adds golden wisps round the wings.`
      : `+${card.adj} ${card.stat} when placed in a wing cape. Each card adds glowing wisps in its colour round the wings.`,
    cost: 20000,
    packMax: 9999,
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

/**
 * The flying wings' icons the wing capes take (propItem.txt 20250-20260; Angel02 and Prophet02 share 01's), which have a
 * cape-marked copy among FlyffWeb's own item icons (scripts/drawWindowIcons.ts).
 */
export const WING_CAPE_ICONS: readonly string[] = [
  'itm_ridridwinfeather01', 'itm_ridridwinfeather02', 'itm_ridridwinangel01', 'itm_ridridwinprophet01',
  'itm_ridridbutterpeacock01', 'itm_ridridbutterbujun01', 'itm_ridridbuttermolpo01', 'itm_ridridbuttertrans01',
  'itm_ridriddragonfly01',
];

/**
 * 2026-11-29 (owner, "the wing capes add a distinction for inventory icons"): a wing cape's icon, its flying wing's with
 * a small crimson cape in the corner; any other icon as it is.
 */
export function wingCapeIcon(icon: string): string {
  const name = /^ui\/item\/(.+)\.png$/.exec(icon)?.[1];
  return name !== undefined && WING_CAPE_ICONS.includes(name) ? `${OWN_ITEM_ICON}cape_${name}.png` : icon;
}

/**
 * The catalog with the wing cards, each added when the converted catalog lacks it; 2026-11-29: and the wing capes with
 * their cape-marked icons (wingCapeIcon), so that a cape is told from the flying wing of the same picture.
 */
export function withWingCards(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of WING_CARD_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  for (let id = WING_CAPE_FIRST; id <= WING_CAPE_LAST; id++) {
    const cape = props.get(id);
    if (cape?.icon) props.set(id, { ...cape, icon: wingCapeIcon(cape.icon) });
  }
  return props;
}

/** What each card gives (propItemEtc.inc's `Piercing` blocks). */
export const WING_CARD_STATS: readonly WebPiercingAvail[] = WING_CARDS.map((card) => ({
  itemId: card.id, params: [{ dst: card.dst, adj: card.adj }],
}));

/** The tooltip's socket cards with the wing cards', each added when the converted table lacks it. */
export function withWingCardStats(etc: ItemEtc): ItemEtc {
  const piercing = new Map(etc.piercing);
  for (const { itemId, params } of WING_CARD_STATS) if (!piercing.has(itemId)) piercing.set(itemId, params);
  return { ...etc, piercing };
}
