// Custom (owner 2026-12-15): the Aurora sets, the old level 107 job sets (Gricky, Labon, ...) redone as level 129 sets with
// their own names (Knight: Valkaris for men, Valkenya for women; all eight jobs). The server's side is the outer repo's Resource:
// II_ARM_{M,F}_<JOB>_{HELMET,SUIT,GAUNTLET,BOOTS}_AUR01 and II_SYS_SYS_SCR_BX{M,F}<JOB>AUR01, ten ids a job from 20650
// (a man's four parts and his box, then a woman's), with the level 120 set's rows as their originals. Sold nowhere:
// admins send them (apps/web SERVER_ONLY_ITEMS). The level, defense and set bonuses are Resource's (the gear sync);
// this file gives the item its name, icon and worn model while the catalog lacks them.
// The part models, textures and icons are not in git (`tools/aurora_sets/make.cjs` makes them into the client folder).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

export interface AuroraPiece {
  item: number;
  /** The level 120 set's piece this one is made from (its row, its model). */
  original: number;
  name: string;
  description: string;
  /** What replaces `kinset05` in the original's file names. */
  art: { from: string; to: string };
}

interface Job {
  job: string;
  first: number;
  /** The level 120 set's first item (a man's helmet): suit, gauntlet, boots follow, then a woman's four. */
  original: number;
  names: { M: string; F: string };
  art: { from: string; to: string };
}

const JOBS: readonly Job[] = [
  { job: 'Knight', first: 20650, original: 22418, names: { M: 'Valkaris', F: 'Valkenya' }, art: { from: 'kinset05', to: 'kinar' } },
  { job: 'Blade', first: 20660, original: 22426, names: { M: 'Sylvexa', F: 'Sylvaron' }, art: { from: 'blaset05', to: 'blaar' } },
  { job: 'Jester', first: 20670, original: 22434, names: { M: 'Quilvane', F: 'Quilvira' }, art: { from: 'jstset05', to: 'jstar' } },
  { job: 'Ranger', first: 20680, original: 22442, names: { M: 'Thalorn', F: 'Thalessa' }, art: { from: 'ragset05', to: 'ragar' } },
  { job: 'Ringmaster', first: 20690, original: 22450, names: { M: 'Zephyros', F: 'Zephyrine' }, art: { from: 'rinset05', to: 'rinar' } },
  { job: 'Billposter', first: 20700, original: 22458, names: { M: 'Lumivar', F: 'Lumirael' }, art: { from: 'bilset05', to: 'bilar' } },
  { job: 'Psykeeper', first: 20710, original: 22466, names: { M: 'Noctavia', F: 'Noctivar' }, art: { from: 'psyset05', to: 'psyar' } },
  { job: 'Elementor', first: 20720, original: 22474, names: { M: 'Cyrelune', F: 'Cyrelith' }, art: { from: 'eleset05', to: 'elear' } },
];

const PARTS = ['Helmet', 'Suit', 'Gauntlet', 'Boots'] as const;
const BOX_ORIGINAL = { M: 20550, F: 20553 } as const;

export const AURORA_SETS: readonly AuroraPiece[] = JOBS.flatMap(({ job, first, original, names, art }) =>
  (['M', 'F'] as const).flatMap((g, half) => {
    const sex = g === 'M' ? 'male' : 'female';
    return [
      ...PARTS.map((label, i) => ({
        item: first + half * 5 + i,
        original: original + half * 4 + i,
        name: `${names[g]} ${label}`,
        description: `Level 129 aurora ${label.toLowerCase()} for ${job}s (${sex}). Worn with the rest of the set it gives set bonuses at 2, 3 and 4 pieces.`,
        art,
      })),
      {
        item: first + half * 5 + 4,
        original: BOX_ORIGINAL[g],
        name: `${names[g]} Set`,
        description: `The ${names[g]} set for ${sex} ${job}s: helmet, suit, gauntlet and boots, level 129.`,
        art: { from: '\0', to: '\0' },
      },
    ];
  }));

const renamed = (path: string, { from, to }: { from: string; to: string }): string => path.replace(from, to);

/** The catalog with the sets, each piece added when the catalog lacks it and has the original. */
export function withAuroraSets(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const { item, original, name, description, art } of AURORA_SETS) {
    const from = itemProps.get(original);
    if (from === undefined || itemProps.has(item)) continue;
    const { cost: _cost, ...row } = from;
    const icon = row.icon && renamed(row.icon, art);
    itemProps.set(item, { ...row, id: item, name, description, ...(icon ? { icon } : {}) });
  }
  return itemProps;
}

/** The worn part models with the sets'. */
export function withAuroraSetParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item, original, art } of AURORA_SETS) {
    const from = items.get(original);
    if (from === undefined) continue;
    items.set(item, {
      ...from, id: item,
      male: from.male === null ? null : renamed(from.male, art),
      female: from.female === null ? null : renamed(from.female, art),
    } as WebItemModel);
  }
  return items;
}
