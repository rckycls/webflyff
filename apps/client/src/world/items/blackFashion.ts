// Custom (owner 2026-12-19): jet black copies of the V15 Dark Vader set (M, F, its cloak and a box each), the Cactus Hair (M) /
// High-class Hair (F) and the Neko Soul Mask, in the black weapons' "3b" look. The server's side is the outer repo's Resource
// (tools/black_fashion_data.cjs): II_ARM_{M,F}_CHR_DARTHBLACK01{HAT,SUIT,GLOVES,SHOES}, II_SYS_SYS_SCR_BX{M,F}DARTHBLACK,
// II_ARM_S_CLO_CLO_DARTHBLACK, II_ARM_{M,F}_CLO_MAS_WIG05K and II_ARM_S_CLO_MAS_SOULBK, 20885-20898, each its original's row.
// Sold nowhere: admins send them (apps/web SERVER_ONLY_ITEMS). This file gives each its name, icon and worn model while the
// catalog lacks them. The models, textures and icons are not in git (`tools/black_fashion/make.cjs` makes them).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { JET_BLACK_BONUS } from './jetBlackSets';

export interface BlackFashionPiece {
  item: number;
  /** The V15 item this one is made from (its row, its model). */
  original: number;
  name: string;
  description: string;
}

const PARTS = ['Hat', 'Suit', 'Gloves', 'Shoes'] as const;
/** The Dark Vader parts (a man's four, a woman's four) and their boxes. */
const VADER = { M: 15206, F: 15210 } as const;
const VADER_BOX = { M: 16300, F: 16301 } as const;

export const BLACK_FASHION: readonly BlackFashionPiece[] = [
  ...(['M', 'F'] as const).flatMap((g, half) => {
    const sex = g === 'M' ? 'male' : 'female';
    return [
      ...PARTS.map((label, i) => ({
        item: 20885 + half * 5 + i,
        original: VADER[g] + i,
        name: `Jet Black Vader ${label} (${g})`,
        description: `Jet black Vader ${label.toLowerCase()} for ${sex} characters.`,
      })),
      {
        item: 20889 + half * 5,
        original: VADER_BOX[g],
        name: `Jet Black Vader Set (${g})`,
        description: `The jet black Vader costume for ${sex} characters: hat, suit, gloves, shoes and cloak.`,
      },
    ];
  }),
  { item: 20895, original: 4702, name: 'Jet Black Vader Cloak', description: 'A jet black Vader cloak.' },
  { item: 20896, original: 26354, name: 'Cactus Hair (M) Jet Black', description: 'Jet black cactus hair with silver tips, for male characters.' },
  { item: 20897, original: 26384, name: 'High-class Hair (F) Jet Black', description: 'Jet black high-class hair with silver tips, for female characters.' },
  { item: 20898, original: 20101, name: 'Jet Black Neko Soul Mask', description: 'The Neko Soul Mask in jet black with silver marks.' },
];

const BOXES: ReadonlySet<number> = new Set([20889, 20894]);
/** 2026-12-19 (owner): the two hairs and the mask give the jet black sets' bonus, all stats +5 and speed +3%. */
const BONUS: ReadonlySet<number> = new Set([20896, 20897, 20898]);
/** The original's file names to the jet black ones (models, icons). */
const RENAME: readonly (readonly [string, string])[] = [['darthvader', 'darthblack'], ['darkvader', 'darthblack'],
  ['wig05s', 'wig05k'], ['masksoul01', 'masksoulbk']];
const renamed = (path: string): string => RENAME.reduce((p, [from, to]) => p.replace(from, to), path);

/** The catalog with the pieces, each added when the catalog lacks it and has the original. */
export function withBlackFashion(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, original, name, description } of BLACK_FASHION) {
    const from = itemProps.get(original);
    if (from === undefined || itemProps.has(item)) continue;
    const { cost: _cost, ...row } = from;
    const icon = !BOXES.has(item) && row.icon ? renamed(row.icon) : row.icon;
    const bonus = BONUS.has(item) ? { destParams: [...JET_BLACK_BONUS.destParams], adjParams: [...JET_BLACK_BONUS.adjParams] } : {};
    itemProps.set(item, { ...row, id: item, name, description, ...(icon ? { icon } : {}), ...bonus });
  }
  return itemProps;
}

/** The worn models with the jet black ones. */
export function withBlackFashionParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item, original } of BLACK_FASHION) {
    const from = items.get(original);
    if (from === undefined || BOXES.has(item)) continue;
    items.set(item, {
      ...from, id: item,
      male: from.male === null ? null : renamed(from.male),
      female: from.female === null ? null : renamed(from.female),
    } as WebItemModel);
  }
  return items;
}
