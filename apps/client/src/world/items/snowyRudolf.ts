// Custom (owner 2026-12-16): the White Christmas Rudolf set, the V15 Rudolf set (M, F) in white with hints of green, red and
// yellow, for 14 days. The server's side is the outer repo's Resource: II_ARM_{M,F}_CHR_WRUDOLF01{HAT,SUIT,GLOVES,SHOES}
// (20730-20733 a man's, 20735-20738 a woman's) and the boxes II_SYS_SYS_SCR_BX{M,F}WRUDOLF01 (20734, 20739), cloned from the
// Rudolf rows. Worn together they give +10% move speed, +10 to all stats and +10% item drop (SetItem 216/217). Sold nowhere:
// admins send them (apps/web SERVER_ONLY_ITEMS). This file gives the item its name, icon and worn model while the catalog lacks them.
// The part models, textures and icons are not in git (`tools/xmas_rudolf/make.cjs` makes them into the client folder).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

export interface SnowyRudolfPiece {
  item: number;
  /** The V15 Rudolf piece this one is made from (its row, its model). */
  original: number;
  name: string;
  description: string;
}

const PARTS = ['Hat', 'Suit', 'Gloves', 'Shoes'] as const;
/** The Rudolf set's items (man's four, woman's four) and its 7-day boxes. */
const ORIGINAL = { M: 15066, F: 15070 } as const;
const BOX_ORIGINAL = { M: 30306, F: 30307 } as const;
const EFFECT = '+10% move speed, +10 to all stats and +10% item drop';

export const SNOWY_RUDOLF: readonly SnowyRudolfPiece[] = (['M', 'F'] as const).flatMap((g, half) => {
  const sex = g === 'M' ? 'male' : 'female';
  return [
    ...PARTS.map((label, i) => ({
      item: 20730 + half * 5 + i,
      original: ORIGINAL[g] + i,
      name: `Snowy Rudolf ${label} (${g})`,
      description: `White Christmas Rudolf ${label.toLowerCase()} for ${sex} characters. Worn with the whole set: ${EFFECT}. Lasts 14 days.`,
    })),
    {
      item: 20734 + half * 5,
      original: BOX_ORIGINAL[g],
      name: `Snowy Rudolf Set (${g}) - 14 days`,
      description: `The White Christmas Rudolf set for ${sex} characters: hat, suit, gloves and shoes. Lasts 14 days from opening; worn together they give ${EFFECT}.`,
    },
  ];
});

const BOXES: ReadonlySet<number> = new Set([20734, 20739]);
const renamed = (path: string): string => path.replace('rudolf01', 'rudolf02');

/** The catalog with the set, each piece added when the catalog lacks it and has the original. */
export function withSnowyRudolf(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, original, name, description } of SNOWY_RUDOLF) {
    const from = itemProps.get(original);
    if (from === undefined || itemProps.has(item)) continue;
    const { cost: _cost, ...row } = from;
    const icon = !BOXES.has(item) && row.icon ? renamed(row.icon) : row.icon;
    itemProps.set(item, { ...row, id: item, name, description, ...(icon ? { icon } : {}) });
  }
  return itemProps;
}

/** The worn part models with the set's. */
export function withSnowyRudolfParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item, original } of SNOWY_RUDOLF) {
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
