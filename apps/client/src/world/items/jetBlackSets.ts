// Custom (owner 2026-12-19): matte jet black copies of 18 V15 fashion sets (a box each) and of the Elegant White,
// Angelic and Divine Prophet wing capes. The server's side is the outer repo's Resource (tools/jet_black_sets_data.cjs),
// ids 20899-20991: for each set M then F, hat, suit, gloves, shoes and box; then the capes. Every set part gives all
// stats +5 and speed +3%; a cape keeps its original's stats. Sold nowhere: admins send them (apps/web
// SERVER_ONLY_ITEMS). This file gives each its name, icon, stats and worn model while the catalog lacks them. The
// models, textures, icons and wing motions are not in git (`tools/jet_black_sets/make.cjs` makes them). The capes take
// wing cards (2026-12-21: `wingCards.ts`; the server's WingCapeCards.h).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

export interface JetBlackPiece {
  item: number;
  /** The V15 item this one is made from (its row, its model). */
  original: number;
  name: string;
  kind: 'part' | 'box' | 'cape';
  /** Gloves that are only the hands keep the original's model and icon. */
  bare?: boolean;
}

/** The set's name, the first id (its hat) of the man's original and of the woman's, and whether its gloves are bare. */
const SETS: readonly (readonly [string, number, number, boolean])[] = [
  ['Kai', 17045, 17050, false], ['Snowboarder', 16309, 16314, false], ['Traditional German', 16676, 16681, true],
  ['Cowboy', 16686, 16691, true], ['Traditional Thailand', 16696, 16701, true], ['Traditional Philippines', 16706, 16711, true],
  ['Traditional Chile', 16728, 16733, true], ['Traditional Native American', 16945, 16950, false], ['Warlord', 16985, 16990, false],
];
const PARTS = ['Hat', 'Suit', 'Gloves', 'Shoes'] as const;
const CAPES: readonly (readonly [string, number])[] = [['Elegant Wings Cape', 20250], ['Angelic Wings Cape', 20252],
  ['Divine Prophet Wings Cape', 20253]];
const FIRST = 20899;

export const JET_BLACK: readonly JetBlackPiece[] = [
  ...SETS.flatMap(([set, man, woman, bare]) => [['M', man] as const, ['F', woman] as const].flatMap(([g, from]) => [
    ...PARTS.map((part, i): Omit<JetBlackPiece, 'item'> => ({ original: from + i, name: `Jet Black ${set} ${part} (${g})`,
      kind: 'part', ...(bare && part === 'Gloves' ? { bare: true } : {}) })),
    { original: from + PARTS.length, name: `Jet Black ${set} Set (${g})`, kind: 'box' as const },
  ])),
  ...CAPES.map(([name, original]) => ({ original, name: `Jet Black ${name}`, kind: 'cape' as const })),
].map((piece, i) => ({ item: FIRST + i, ...piece }));

/** DST_STAT_ALLUP +5 and DST_SPEED +3: every jet black part's bonus. */
export const JET_BLACK_BONUS = { destParams: [10003, 11, -1], adjParams: [5, 3, -1] } as const;

/** The original's file names to the jet black ones (models, icons). */
const RENAME: readonly (readonly [string, string])[] = [['martialart01', 'martialartbk'], ['chinese01', 'chinesebk'],
  ['snowboarder01', 'snowboarderbk'], ['german01', 'germanbk'], ['cowboy01', 'cowboybk'], ['thailand01', 'thailandbk'],
  ['philippines01', 'philippinesbk'], ['chile01', 'chilebk'], ['indian01', 'indianbk'], ['warlord', 'warlblk'],
  ['angel01', 'angelbk'], ['feather01', 'featherbk'], ['prophet01', 'prophetbk']];
const renamed = (path: string): string => RENAME.reduce((p, [from, to]) => p.replace(from, to), path);

/** The catalog with the pieces, each added when the catalog lacks it and has the original. */
export function withJetBlackSets(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, original, name, kind, bare } of JET_BLACK) {
    const from = itemProps.get(original);
    if (from === undefined || itemProps.has(item)) continue;
    const { cost: _cost, ...row } = from;
    const own = kind !== 'box' && !bare;
    itemProps.set(item, {
      ...row, id: item, name,
      description: `${name.replace(/ \([MF]\)$/, '')}, ${kind === 'box' ? 'the whole set in one box' : 'in matte jet black'}.`,
      ...(own && row.icon ? { icon: renamed(row.icon) } : {}),
      ...(own && row.model ? { model: renamed(row.model) } : {}),
      ...(kind === 'part' ? { destParams: [...JET_BLACK_BONUS.destParams], adjParams: [...JET_BLACK_BONUS.adjParams] } : {}),
    });
  }
  return itemProps;
}

/** The worn models with the jet black ones (a cape is a wing model of its own, on its catalog row). */
export function withJetBlackParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item, original, kind, bare } of JET_BLACK) {
    const from = items.get(original);
    if (from === undefined || kind !== 'part') continue;
    const worn = (path: string | null): string | null => (path === null || bare ? path : renamed(path));
    items.set(item, { ...from, id: item, male: worn(from.male as string | null), female: worn(from.female as string | null) } as WebItemModel);
  }
  return items;
}
