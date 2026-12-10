// custom (owner 2026-12-11): common drops on the ground. The owner: "can we make the non rare items like smaller or less
// important on ground? Like fade them or make them smaller to save graphics and data", and chose:
// - smaller and greyer, with no sparkle (a grey tint costs the GPU nothing, where see-through would cost more);
// - drawn, and their model loaded, only near the own character;
// - white weapons drop as the plain suit box, as white armour already does, so no weapon model is fetched for them.
//
// "Common" is the World's 8 s ground-time rule (the outer repo's `_Common/GroundTime.h`, `IsCommonGroundDrop`, the same day):
// the Pet Filter's three food boxes, quest items that are not event items, plain weapons, plain armour and shields. The World
// applies it to a monster's drop only; the client cannot tell who dropped an item, so it goes by the kind alone. Keep the
// two rules the same.
import { petFilterBox } from './petFilter';
import type { PetFilterItem } from './petFilter';

/** Resource/defineItemkind.h */
const IK3_EVENTMAIN = 42;

/** How far from the camera a rare drop is drawn (V15's 40 m). */
export const DROP_RANGE = 40;

export const COMMON_DROP = {
  /** Its size, of a rare drop's (a phone halves both). */
  scale: 0.6,
  /** How much of its colour turns grey (0 none, 1 all), and how bright it stays. */
  grey: 0.5,
  light: 0.8,
  /** Drawn, and its model loaded, only this near the own character (a rare drop: `DROP_RANGE` from the camera). */
  range: 20,
  /** A plain weapon's ground model: the generic suit box white armour drops as. */
  weaponModel: 'models/item_genmatsuitbox.glb',
} as const;

/** Whether the item is one of the common kinds (`IsCommonGroundDrop`). Penya and an item the data does not know are not. */
export function isCommonDrop(item: PetFilterItem | undefined): boolean {
  if (item === undefined) return false;
  switch (petFilterBox(item)) {
    case 'hpFood': case 'mpFood': case 'fpFood':
    case 'weaponNormal': case 'armourNormal': case 'shield':
      return true;
    case 'quest':
      return item.kind3 !== IK3_EVENTMAIN;
    default:
      return false;
  }
}

/** Whether the item is a plain weapon, which drops as `COMMON_DROP.weaponModel`. */
export const isPlainWeapon = (item: PetFilterItem | undefined): boolean =>
  item !== undefined && petFilterBox(item) === 'weaponNormal';

/** The GLSL that turns a fragment's colour part grey and darker (before `#include <opaque_fragment>`). */
export const COMMON_DROP_GLSL =
  `outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.299, 0.587, 0.114))), ${COMMON_DROP.grey.toFixed(2)})` +
  ` * ${COMMON_DROP.light.toFixed(2)};\n`;
