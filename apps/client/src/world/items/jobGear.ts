// custom (owner 2026-12-29): the job gear variations (outer repo Resource items 21500-21619): hunting versions of the
// Ancient and Iced Vampire weapons, of five jobs' Aurora sets, four Aurora accessory sets, eight cards and four wing cards.
// Their rows come with the game data (tools/sync_resource_gear_catalog.ts reads the server's Resource); two things do not:
// the worn models of the 40 set parts, which are those of the Aurora set each is made from (`auroraSets.ts`), and the
// eight cards' own icons. The accessories are in `craftAccessoryRules.ts`, the wing cards in `wingCards.ts`.
// The four weapon cards also have a B and an A grade (items 21620-21627, later on 2026-12-29): the B cards drop as the other B
// weapon cards do, and Bozman's Craft Card makes the A cards from them and the S cards from those (`craftCardRules.ts`).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

/** II_ARM_M_KIN_HELMET_AUR02 (Resource/defineItem.h): ten ids a job, a man's four parts, a free id, then a woman's. */
const FIRST = 21520;
/** Each job's Aurora set, by its first item (`auroraSets.ts`): Knight, Ranger, Jester, Psykeeper, Elementor. */
const ORIGINAL_FIRST: readonly number[] = [20650, 20680, 20670, 20710, 20720];
const PARTS = 4;

/** Each new set part and the Aurora part it is made from: 40. */
export const JOB_GEAR_SET_PARTS: ReadonlyMap<number, number> = new Map(ORIGINAL_FIRST.flatMap((original, job) =>
  [0, 1].flatMap((half) => Array.from({ length: PARTS }, (_, part): [number, number] =>
    [FIRST + job * 10 + half * 5 + part, original + half * 5 + part]))));

/** The worn part models with the job sets': each its original's, after `withAuroraSetParts` has made those. */
export function withJobGearSetParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const [item, original] of JOB_GEAR_SET_PARTS) {
    const from = items.get(original);
    if (from !== undefined) items.set(item, { ...from, id: item });
  }
  return items;
}

export interface JobCard {
  readonly id: number;
  readonly icon: string;
}

/**
 * II_GEN_MAT_CARD_JUGGERNAUT, _FALCON, _VIPER, _GLYPH (weapon cards, S) and _VANGUARD, _HUNTSMAN, _HARLEQUIN, _ARCHMAGE
 * (suit cards), 21570-21577, then the weapon cards' B grade (21620-21623) and A grade (21624-21627), with FlyffWeb's own
 * icons (src/icons/items/, drawn by scripts/drawWindowIcons.ts from the original cards' pictures). A B and an A card share one
 * picture, as the original B and A weapon cards do; the S card's has the small gold S of the S weapon cards.
 */
const WEAPON_WORDS = ['juggernaut', 'falcon', 'viper', 'glyph'] as const;
/** II_GEN_MAT_CARD_JUGGERNAUTB ..., _JUGGERNAUTA ..., _JUGGERNAUT ...: the four job weapon cards of each grade, in one order. */
export const JOB_WEAPON_CARDS_B: readonly number[] = WEAPON_WORDS.map((_, i) => 21620 + i);
export const JOB_WEAPON_CARDS_A: readonly number[] = WEAPON_WORDS.map((_, i) => 21624 + i);
export const JOB_WEAPON_CARDS_S: readonly number[] = WEAPON_WORDS.map((_, i) => 21570 + i);
export const JOB_CARDS: readonly JobCard[] = [
  ...[...WEAPON_WORDS, 'vanguard', 'huntsman', 'harlequin', 'archmage'].map((word, i) => ({ id: 21570 + i, icon: `ui/ownitem/jobcard_${word}.png` })),
  ...WEAPON_WORDS.map((word, i) => ({ id: JOB_WEAPON_CARDS_B[i]!, icon: `ui/ownitem/jobcard_${word}_plain.png` })),
  ...WEAPON_WORDS.map((word, i) => ({ id: JOB_WEAPON_CARDS_A[i]!, icon: `ui/ownitem/jobcard_${word}_plain.png` })),
];

/** The catalog with the job cards' own icons, in place of the element cards' that Resource/propItem.txt names (one it lacks is not added). */
export function withJobCardIcons(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { id, icon } of JOB_CARDS) {
    const card = props.get(id);
    if (card !== undefined) props.set(id, { ...card, icon });
  }
  return props;
}
