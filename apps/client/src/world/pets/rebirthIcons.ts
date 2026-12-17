// custom (owner 2026-12-17, "create new icons for these items"): the three Pet Rebirth scrolls' own bag icons, in the place
// of the Egg Hatcher's and the normal Pet Tamer scrolls', which Resource/propItem.txt names for them. The pictures are drawn
// by scripts/drawRebirthIcons.ts (src/icons/items/, found by hud/ownIcons.ts): no convert is needed.

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_SCR_PET_REBIRTH, _PET_TAMER_MISTAKE_R, _PET_TAMER_MIRACLE_R (Resource/defineItem.h), and their icons. */
const REBIRTH_ICONS: ReadonlyArray<readonly [id: number, icon: string]> = [
  [20780, 'ui/ownitem/rebirth_scroll.png'],
  [20781, 'ui/ownitem/rebirth_blessing.png'],
  [20782, 'ui/ownitem/rebirth_chance.png'],
];

/** The catalog with the scrolls' own icons; a scroll it lacks is not added. */
export function withRebirthIcons(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const [id, icon] of REBIRTH_ICONS) {
    const scroll = props.get(id);
    if (scroll !== undefined) props.set(id, { ...scroll, icon });
  }
  return props;
}
