// Custom (owner 2026-12-15): the Dodgers #17 Ohtani set, the V15 Baseball Set (M) and (F) redesigned in Dodger blue.
// The server's side is the outer repo's Resource: II_ARM_M_CHR_DODGERS01* and II_SYS_SYS_SCR_BX*DODGERS01, ids
// 20520-20529, in the originals' order (16656-16665). Sold nowhere: admins send them (apps/web SERVER_ONLY_ITEMS).
// The part models, textures and icons are not in git (`tools/dodgers_set/make.cjs` makes them into the client folder).
// Each item is the original's row with its own name, text and files, so it looks and wears as the original does.

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

const OFFSET = 20520 - 16656;

interface Piece {
  item: number;
  name: string;
  description: string;
}

const pieces = (first: number, g: 'M' | 'F', sex: string): Piece[] => [
  ...['Cap', 'Jersey', 'Gloves', 'Shoes'].map((label, i) => ({
    item: first + i,
    name: `Dodgers Ohtani ${label}(${g})`,
    description: `Dodger blue ${label.toLowerCase()} with number 17 for ${sex} characters`,
  })),
  { item: first + 4, name: `Dodgers Ohtani Set(${g})`, description: `Dodgers Ohtani #17 set for ${sex} characters` },
];

export const DODGERS_SET: readonly Piece[] = [...pieces(20520, 'M', 'male'), ...pieces(20525, 'F', 'female')];

/** `.../part_mclobaseball01cap.glb` to the new set's file; the male hands are bare skin and keep the original's. */
const modelPath = (path: string): string =>
  path.includes('mclobaseball01hand') ? path : path.replace('baseball01', 'dodgers017');

/** The catalog with the set, each piece added when the catalog lacks it and has the original. */
export function withDodgersSet(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, name, description } of DODGERS_SET) {
    const original = itemProps.get(item - OFFSET);
    if (original === undefined || itemProps.has(item)) continue;
    const { cost: _cost, ...row } = original;
    // a box keeps the shared scroll box icon
    const icon = row.icon?.replace('baseball01', 'dodgers017');
    itemProps.set(item, { ...row, id: item, name, description, ...(icon !== undefined ? { icon } : {}) });
  }
  return itemProps;
}

/** The worn part models with the set's. */
export function withDodgersSetParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item } of DODGERS_SET) {
    const original = items.get(item - OFFSET);
    if (original === undefined) continue;
    items.set(item, {
      ...original, id: item,
      male: original.male === null ? null : modelPath(original.male),
      female: original.female === null ? null : modelPath(original.female),
    } as WebItemModel);
  }
  return items;
}
