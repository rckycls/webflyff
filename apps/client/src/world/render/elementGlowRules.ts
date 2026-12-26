// custom (owner 2026-12-26, "element glow revamp", option B + A of docs/element-glow-2026-12-26): a held weapon with an
// element shows a sheen in the element's colour and the element's own effects (render/elementGlow.ts), in place of V15's
// element sprites (render/weaponGlow.ts, which keeps the glow of a weapon with no element). No Neuz rule; the rules:
//
//   who     every held weapon with an element (1 fire, 2 water, 3 electricity, 4 wind, 5 earth) of level 1 and up
//   effects the element level: 1-3 few, 4-6 some, 7-9 many, 10 and up the most, and the sheen pulses
//   sheen   the upgrade: faint up to +5, brighter each level from +6 to +10 (past +10 as +10); an Ultimate always brightest
//
// Design: docs/superpowers/specs/2026-12-26-element-glow-revamp-design.md

import type { WebItemProp } from '@flyffweb/formats';
import type { WeaponOption } from './weaponGlow';

/** How a weapon's element shows. */
export interface ElementLook {
  /** `SAI79::ePropType`: 1 fire, 2 water, 3 electricity, 4 wind, 5 earth. */
  element: number;
  /** How much effect, by the element level: 1-3, 4-6, 7-9, 10 and up. */
  step: 1 | 2 | 3 | 4;
  /** How bright the sheen is, 0.3 to 1, by the upgrade. */
  sheen: number;
  /** The top step's sheen pulses slowly. */
  pulse: boolean;
}

/** The elements' colours (red, green, blue, 0 to 1) by element number; 0 (none) is unused. */
export const ELEMENT_COLOURS: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [255 / 255, 120 / 255, 40 / 255],
  [70 / 255, 160 / 255, 255 / 255],
  [255 / 255, 230 / 255, 90 / 255],
  [120 / 255, 235 / 255, 150 / 255],
  [210 / 255, 160 / 255, 90 / 255],
];

/** `WEAPON_ULTIMATE` (`dwReferStat1`). */
const WEAPON_ULTIMATE = 2;
/** The sheen up to +5, and what each level from +6 adds, to 1 at +10. */
const SHEEN_FAINT = 0.3, SHEEN_A_LEVEL = 0.14;

/** A held weapon's element look; null with no element (level 0, or no element number 1 to 5). */
export function elementLook(prop: Pick<WebItemProp, 'referStat1'>, option: WeaponOption): ElementLook | null {
  const { element, elementLevel, upgrade } = option;
  if (!(element >= 1 && element <= 5) || !(elementLevel >= 1)) return null;
  const step = elementLevel >= 10 ? 4 : elementLevel >= 7 ? 3 : elementLevel >= 4 ? 2 : 1;
  const sheen = prop.referStat1 === WEAPON_ULTIMATE ? 1 : Math.min(1, SHEEN_FAINT + Math.max(0, upgrade - 5) * SHEEN_A_LEVEL);
  return { element, step, sheen, pulse: step === 4 };
}
