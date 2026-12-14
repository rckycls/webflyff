// Custom (owner 2026-12-15): four soccer sets, the V15 White Soccer Set (M) and (F) redesigned as Barcelona RONALDO 7,
// Argentina MESSI 10, Inter Miami MESSI 10 and Real Madrid RONALDO 7 (with Fly Emirates). The server's side is the outer repo's Resource: II_ARM_*_CHR_BARCA01*/MESSI01*/MIAMI01*/MADRID01* and
// their boxes, ids 20530-20553, each six in the originals' order (16229-16234). Sold nowhere: admins send them.
// The part models, textures and icons are not in git (`tools/soccer_sets/make.cjs` makes them into the client folder).
// Each item is the original's row with its own name, text and files.

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

const ORIGINAL_FIRST = 16229;

export interface SoccerPiece {
  item: number;
  original: number;
  name: string;
  description: string;
  /** What replaces `soccer02` in the original's file names. */
  tag: string;
}

const set = (first: number, title: string, tag: string): SoccerPiece[] =>
  ([['M', 'male'], ['F', 'female']] as const).flatMap(([g, sex], half) =>
    ['Uniform', 'Shoes', 'Set'].map((label, i) => ({
      item: first + half * 3 + i,
      original: ORIGINAL_FIRST + half * 3 + i,
      name: `${title} ${label}(${g})`,
      description: `${title} ${label === 'Set' ? 'soccer set' : label.toLowerCase()} for ${sex} characters`,
      tag,
    })));

export const SOCCER_SETS: readonly SoccerPiece[] = [
  ...set(20530, 'Barcelona Ronaldo', 'barca007'),
  ...set(20536, 'Argentina Messi', 'messi010'),
  ...set(20542, 'Inter Miami Messi', 'miami010'),
  ...set(20548, 'Madrid Ronaldo', 'madrid07'),
];

const renamed = (path: string, tag: string): string => path.replace('soccer02', tag);

/** The catalog with the sets, each piece added when the catalog lacks it and has the original. */
export function withSoccerSets(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, original, name, description, tag } of SOCCER_SETS) {
    const from = itemProps.get(original);
    if (from === undefined || itemProps.has(item)) continue;
    const { cost: _cost, ...row } = from;
    const icon = row.icon && renamed(row.icon, tag);
    itemProps.set(item, { ...row, id: item, name, description, ...(icon ? { icon } : {}) });
  }
  return itemProps;
}

/** The worn part models with the sets'. */
export function withSoccerSetParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item, original, tag } of SOCCER_SETS) {
    const from = items.get(original);
    if (from === undefined) continue;
    items.set(item, {
      ...from, id: item,
      male: from.male === null ? null : renamed(from.male, tag),
      female: from.female === null ? null : renamed(from.female, tag),
    } as WebItemModel);
  }
  return items;
}
