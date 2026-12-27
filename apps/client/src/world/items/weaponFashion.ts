// Weapon fashion slots (custom, owner 2026-12-16): an item worn over a held weapon or shield, which gives it its look and
// its glow while the hand holds the fashion's weapon type. The World decides what may be worn and takes off what no longer
// fits (Source/_Common/WeaponFashionRules.h); a fashion left on by a full bag is not drawn.

import type { WebItemProp } from '@flyffweb/formats';
import type { Glow, WeaponOption } from '../render/weaponGlow';
import { glowOf } from '../render/weaponGlow';
import type { ElementLook } from '../render/elementGlowRules';
import { elementLook } from '../render/elementGlowRules';

/** The body places: `PARTS_HAND2` over the right hand's weapon, `PARTS_FOOT2` over the left one or the shield. */
export const FASHION_MAIN = 17;
export const FASHION_OFF = 18;
/** `IK3_WEAPON_SKIN` and `IK3_SHIELD` (`Resource/defineItemkind.h`). */
export const IK3_WEAPON_SKIN = 150;
const IK3_SHIELD = 16;
/** `HD_TWO`. */
const HD_TWO = 2;

/**
 * The black weapon skins (custom, owner 2026-12-18): Black Axe 20765 and the nine of its set, 20766 to 20774, give off
 * thin dark smoke strands while shown (render/weaponSmoke.ts).
 */
export function isSmokeSkin(itemId: number | null | undefined): boolean {
  return itemId != null && itemId >= 20765 && itemId <= 20774;
}

export function isWeaponFashion(prop: Pick<WebItemProp, 'kind3'> | undefined): boolean {
  return prop?.kind3 === IK3_WEAPON_SKIN;
}

/** A weapon's type as a fashion names it (`dwReferTarget1`): its IK3, plus 1000 for two hands; a shield is its IK3. */
export function weaponType(prop: Pick<WebItemProp, 'kind3' | 'handed'>): number {
  return prop.kind3 + (prop.handed === HD_TWO && prop.kind3 !== IK3_SHIELD ? 1000 : 0);
}

/** The fashion drawn over `real`: `fashion` when it is of its type, undefined for none. */
export function shownFashion(real: WebItemProp | undefined, fashion: WebItemProp | undefined): WebItemProp | undefined {
  return real !== undefined && isWeaponFashion(fashion) && fashion!.referTarget1 === weaponType(real) ? fashion : undefined;
}

/**
 * A fashion's fixed glow as `glowOf` takes it. `dwReferTarget2` is the upgrade (0 to 99), plus 100 for each element
 * number, 1000 for each element level and 100000 for the Ultimate style; none (`=`, -1) or 0 is no glow.
 */
export function fashionGlow(fashion: Pick<WebItemProp, 'referTarget2'>): { option: WeaponOption; referStat1: number } {
  const code = Math.max(0, fashion.referTarget2 ?? 0);
  return {
    option: { upgrade: code % 100, element: Math.floor(code / 100) % 10, elementLevel: Math.floor(code / 1000) % 100 },
    referStat1: code >= 100000 ? 2 : 0, // WEAPON_ULTIMATE
  };
}

/** The item worn in a fashion's place; none when it is expired (`CItemElem::expired`, flag bit 1), as `heldBy` draws it. */
export function fashionIn(worn: { itemId: number; flag?: number } | undefined, props: ReadonlyMap<number, WebItemProp>): WebItemProp | undefined {
  return worn === undefined || ((worn.flag ?? 0) & 0x01) !== 0 ? undefined : props.get(worn.itemId);
}

/**
 * custom (owner 2026-12-26: "the glow effects transfer to the weapon skin"): what a weapon glows by with the fashion
 * `shown` over it. Until then the glow was the fashion's fixed one and nothing else. Now the weapon's own goes over to
 * the fashion, and the fashion's fixed glow never makes it less:
 * - the element and its level are the weapon's; the fashion's fixed ones only for a weapon with no element;
 * - the upgrade is the higher of the two;
 * - the Ultimate style is on when the weapon is an Ultimate one or the fashion has it.
 */
function glowUnder(real: WebItemProp, option: WeaponOption, shown: WebItemProp): { prop: Pick<WebItemProp, 'referStat1'>; option: WeaponOption } {
  const fixed = fashionGlow(shown);
  const own = option.element >= 1 && option.element <= 5 && option.elementLevel >= 1;
  return {
    prop: { referStat1: fixed.referStat1 === 2 ? 2 : real.referStat1 },
    option: {
      upgrade: Math.max(option.upgrade, fixed.option.upgrade),
      element: own ? option.element : fixed.option.element,
      elementLevel: own ? option.elementLevel : fixed.option.elementLevel,
    },
  };
}

/** The glow of the weapon in a hand: its own, which a fashion shown over it takes over (`glowUnder`). */
export function handGlow(real: WebItemProp | undefined, option: WeaponOption, fashion: WebItemProp | undefined): Glow | null {
  if (real === undefined) return null;
  const shown = shownFashion(real, fashion);
  if (shown === undefined) return glowOf(real, option);
  const under = glowUnder(real, option, shown);
  return glowOf(under.prop, under.option);
}

/**
 * custom (owner 2026-12-26, element glow revamp): the element look of the weapon in a hand, by the rule of `handGlow`: its
 * own, which a fashion shown over it takes over (`glowUnder`). A hand with a look shows it in place of its `handGlow`.
 */
export function handElementLook(real: WebItemProp | undefined, option: WeaponOption, fashion: WebItemProp | undefined): ElementLook | null {
  if (real === undefined) return null;
  const shown = shownFashion(real, fashion);
  if (shown === undefined) return elementLook(real, option);
  const under = glowUnder(real, option, shown);
  return elementLook(under.prop, under.option);
}

/** The boxes of both equipment windows: in the lower corners of the character's picture, the only free room there. */
export const FASHION_BOXES = [
  { part: FASHION_MAIN, x: 52, y: 178, size: 28, name: 'Weapon Fashion (main)' },
  { part: FASHION_OFF, x: 148, y: 178, size: 28, name: 'Weapon Fashion (off)' },
] as const;
