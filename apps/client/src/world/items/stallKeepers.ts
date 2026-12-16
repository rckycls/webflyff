// custom (owner 2026-12-16, vendor-stall): the stall keeper items (the outer repo's Resource: II_SYS_SYS_STALL_* 20790 to
// 20792, texts IDS_PROPITEM_TXT_013750-013755, tools/vendor-stall). One in the bag adds its look to "Set up stall"; it is
// not used up and trades. They live only in the server's Resource, so the game data adds them here when the converted
// catalog lacks them: no convert is needed. Their pictures are ones the game already has.

import type { WebItemProp } from '@flyffweb/formats';

const keeper = (id: number, monster: string, icon: string): WebItemProp => ({
  id,
  name: `Stall Keeper: ${monster}`,
  description: `Keep it in your bag and pick the ${monster} as your stall keeper when you set up a stall. It is not used up.`,
  cost: 1,
  packMax: 1,
  kind1: 3,
  kind2: 17,
  kind3: 102,
  handed: -1,
  part: -1,
  abilityMin: -1,
  abilityMax: -1,
  weaponType: -1,
  attackSpeed: -1,
  attackRange: -1,
  destParams: [-1, -1, -1],
  adjParams: [-1, -1, -1],
  sfxHit: -1,
  sfxMissile: -1,
  linkKindBullet: -1,
  model: null,
  dropModel: 'models/item_genmatsuitbox.glb',
  icon: `ui/item/${icon}.png`,
  itemLevel: 1,
});

const PROPS: readonly WebItemProp[] = [
  keeper(20790, 'Mushpang', 'itm_gengemforfor'),
  keeper(20791, 'Aibatt', 'itm_petaibatt1'),
  keeper(20792, 'Pukepuke', 'itm_gengemchupim'),
];

export const STALL_KEEPERS: readonly number[] = PROPS.map((prop) => prop.id);

/** The catalog with the three keepers, each added when the converted catalog lacks it. */
export function withStallKeepers(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  return props;
}
