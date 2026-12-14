// Custom (owner 2026-12-13): extra ground mounts drawn with cFlyFF's board models (`tools/import_mounts.ts` brings their
// files into the client folder; they are not in git). To the server each is the Grey Wolf Mount under another item id
// (outer repo patches/2026-12-14-cflyff-mounts.patch). Drawn (MoverViews `seatBoard`): the model was made round V15's
// sitting ride pose, so the rider sits at its origin with no bones turned; only the model's own spinning parts move, and
// the pair hovers with a slow bob. Owner 2026-12-14: each also has a golden copy, gold textures and faster (30%, then 15%: owner
// 2026-12-15).

export interface BoardMount {
  /** `II_SYS_SYS_SCR_CFMOUNT01` to `28` (outer repo `Resource/defineItem.h`). */
  item: number;
  name: string;
  /** `models/item_cf_<model>.glb`, the icon `ui/item/cf_item_<model>.png`. */
  model: string;
  /** cFlyFF's own `mdlDyna` scale. */
  scale: number;
  /** How high the model's origin, and the rider on it, are above the ground, so that its lowest part clears it. */
  lift: number;
  /** `DST_SPEED`, when not the Grey Wolf Mount's (the golden ones). */
  speed?: number;
}

/**
 * A golden mount's `DST_SPEED`: 15% faster than the others, which run 1.8 times the run on foot (+80), so 2.07 times.
 * The server reads its own row (`Resource/propItem.txt`); this must match it.
 */
export const GOLDEN_MOUNT_SPEED = 107;

/** cFlyFF's models 3074 to 3087, in order: name, scale, lift. */
const MODELS: ReadonlyArray<readonly [string, number, number]> = [
  ['Pumpkin Bike', 1, 0.26],
  ['Flower Fish Bike', 1, 0.45],
  ['Jet Bike', 1, 0.25],
  ['Fierce Tiger Bike', 1, 0.46],
  ['Little Zombie Bike', 1, 0.43],
  ['One-eyed Bat Bike', 1, 0.53],
  ['Panda Bike', 1, 0.67],
  ['Night Ice-Flame Tiger', 0.9, 0.6],
  ['Purple Demon Pumpkin', 1, 0.27],
  ['Scary Zombie', 1, 0.49],
  ['One-eyed Bat Swarm', 1, 0.96],
  ['Pink Ribbon', 1, 0.73],
  ['Turbo Jet Bike', 1, 0.42],
  ["Saint Maiden's Guard", 1, 0.69],
];

/** Ids 20330 to 20343 the fourteen, 20344 to 20357 their golden copies in the same order. */
export const BOARD_MOUNTS: readonly BoardMount[] = [
  ...MODELS.map(([name, scale, lift], i) => ({ item: 20330 + i, name, model: `${3074 + i}`, scale, lift })),
  ...MODELS.map(([name, scale, lift], i) => ({
    item: 20344 + i, name: `Golden ${name}`, model: `${3074 + i}_gold`, scale, lift, speed: GOLDEN_MOUNT_SPEED,
  })),
];

export const boardMountOf = (item: number): BoardMount | undefined => BOARD_MOUNTS.find((m) => m.item === item);

/** The bob: how far up and down, and how many seconds one rise and fall takes. */
export const HOVER = { height: 0.04, seconds: 2.4 } as const;
