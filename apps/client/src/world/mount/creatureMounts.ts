// Custom (owner 2026-12-27): six more ground mounts, animals with motions of their own (tools/sakura_items.ts brings their
// files; they are not in git). To the server each is the Grey Wolf Mount under another item id (outer repo
// patches/2026-12-27-sakura-items.patch), with a golden mount's speed (+107). Drawn as the wolf is (MoverViews `drawMount`): the rider sits astride the
// animal's moving back. Their skeletons have other bone names, so each says which bones its back is made of, and they have
// a run of their own, which the wolf (a faster walk that rocks) has not.

import type { MountFit } from './groundMount';

export interface CreatureMount {
  /** `II_SYS_SYS_SCR_SKMOUNT01` to `06` (outer repo `Resource/defineItem.h`). */
  item: number;
  name: string;
  /** `models/<model>.glb`, `skeletons/<model>.glb` and `motions/<model>/<model>_stand.glb`, `_idle1`, `_walk`, `_run`. */
  model: string;
  fit: MountFit;
}

/**
 * The rider in the dip of the animal's back or its saddle, `dip` from the model's middle along its length and `top` high
 * (both measured on the standing model), over the mover's own place. `back` is where the back bone stands (z and y), which
 * the seat moves with. The rider's seat is 0.5 above its root in the ride pose. `splay` is wider for a broader animal.
 */
function fit(bones: MountFit['bones'], back: readonly [number, number], dip: number, top: number, splay: number, runSpeed: number): MountFit {
  return {
    bones, runSpeed, wolfScale: 1, wolfBack: dip, along: 0, seat: top - 0.5 - back[1], forward: dip - back[0], hip: 0.45,
    legs: { drop: 45, spread: 10, splay, knee: 50 },
  };
}
const bones = (stem: string, hips: number, back: number, shoulders: number): MountFit['bones'] =>
  ({ hips: `${stem}_bone_${hips}`, back: `${stem}_bone_${back}`, shoulders: `${stem}_bone_${shoulders}` });

export const CREATURE_MOUNTS: readonly CreatureMount[] = [
  { item: 21400, name: 'Ghost Tiger', model: 'item_mount034',
    fit: fit(bones('monk_xuen_low', 5, 2, 8), [-0.25, 0.84], -0.35, 1.16, 45, 0.22) },
  { item: 21401, name: 'Ice Wolf', model: 'item_mount033',
    fit: fit(bones('wolfdraenormountarmored', 13, 2, 4), [-0.01, 1.19], -0.2, 1.31, 50, 0.22) },
  { item: 21402, name: 'Ghost Lava Horse', model: 'item_mount037',
    fit: fit(bones('lavahorse', 4, 1, 7), [0.09, 1.33], -0.55, 1.57, 45, 0.24) },
  { item: 21403, name: 'Vicious Velociraptor', model: 'item_mount036',
    fit: fit(bones('viciouswarraptor', 3, 2, 4), [-0.1, 1.11], -0.15, 1.26, 50, 0.19) },
  { item: 21404, name: 'Mountain Elephant', model: 'item_mount035',
    fit: fit(bones('ironhordeelekk', 3, 1, 6), [-0.05, 1.05], -0.2, 1.37, 60, 0.19) },
  { item: 21405, name: 'Ice Cerberus', model: 'item_justmount006',
    fit: fit({ hips: 'bone05', back: 'bone06', shoulders: 'bone07' }, [-0.25, 1.23], -0.55, 1.8, 65, 0.24) },
];

export const creatureMountOf = (item: number): CreatureMount | undefined => CREATURE_MOUNTS.find((m) => m.item === item);
