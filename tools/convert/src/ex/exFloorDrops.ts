// custom (owner 2026-12-12): Forsaken Tower EX Floor 1 (and, 2026-12-21, EX Floor 2): its monsters drop valuables only, so the World leaves some of the
// world-wide drops out for them (`ExFloorDropRemoved`, Source/WORLDSERVER/ExFloor.h). The same list for the Item Directory.

/** Foods, refreshers, potions, quest items and (owner 2026-12-15) accessories, by `dwItemKind2`. */
const REMOVED_KINDS = ['IK2_FOOD', 'IK2_REFRESHER', 'IK2_POTION', 'IK2_GEM', 'IK2_JEWELRY'];

/** The 4%, the 6%, the D and the C cards; and (owner 2026-12-15) the pet egg. */
const REMOVED_ITEMS = ['II_PET_EGG', ...[
  'CANDLE', 'RAIN', 'SPARK', 'SAND', 'BREEZE',
  'VOLCANO3', 'OCEAN3', 'LIGHTING3', 'EARTHQUAKE3', 'VACCUM3',
  'CANDLED', 'RAINATKD', 'BREEZEATKD', 'SPARKATKD', 'SANDATKD',
  'CANDLEC', 'RAINATKC', 'BREEZEATKC', 'SPARKATKC', 'SANDATKC',
].map((name) => `II_GEN_MAT_ELE_${name}`)];

export interface ExFloorDrops {
  /** Whether `mover` is one of the floor's monsters. */
  isMonster(mover: number): boolean;
  /** Whether the floor's monsters never drop this item of the world-wide list. */
  removed(item: number, kind2: number | undefined): boolean;
}

/** The rule with the ids of `defines`; a Resource without the floor has no such monsters. */
export function exFloorDrops(defines: ReadonlyMap<string, number>): ExFloorDrops {
  const ids = (names: readonly string[]): ReadonlySet<number> => new Set(names.flatMap((name) => defines.get(name) ?? []));
  const monsters = ids([...defines.keys()].filter((name) => name.startsWith('MI_EX1_') || name.startsWith('MI_EX2_')));
  const kinds = ids(REMOVED_KINDS), items = ids(REMOVED_ITEMS);
  return {
    isMonster: (mover) => monsters.has(mover),
    removed: (item, kind2) => items.has(item) || (kind2 !== undefined && kinds.has(kind2)),
  };
}
