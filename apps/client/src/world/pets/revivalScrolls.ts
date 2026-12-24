// custom (owner 2026-12-25, "Make level D and C pet revival because a rebirthed pet in D died in the game"): the Scrolls of
// Pet Revival for D and C Class pets, next to V15's own for B, A and S (26524, 26523, 26522). Used the same way: the scroll,
// then the dead pet in the bag (exeTarget 21, DO_USE_ITEM_TARGET); the World revives a pet of the scroll's own class
// (Source/_Common/PetRevivalRules.h, CDPSrvr::OnDoUseItemTarget). Dior sells them at her Premiums tab.
//
// The server's side is the outer repo's Resource: II_SYS_SYS_QUE_PETRESURRECTION02_D 20783 and _C 20784, copies of the B
// scroll's row. They live only in the server's Resource, so the game data adds them here when the converted catalog lacks
// them, as the Scroll of Unlink: no convert is needed. Their icons are the B scroll's recoloured, with their own letter
// (scripts/drawRevivalIcons.ts, src/icons/items/).

import type { WebItemProp } from '@flyffweb/formats';

/** II_SYS_SYS_QUE_PETRESURRECTION02_D and _C (Resource/defineItem.h). */
export const REVIVAL_D = 20783;
export const REVIVAL_C = 20784;
/** II_SYS_SYS_QUE_PETRESURRECTION02_B: the row the two are copies of. */
const REVIVAL_B = 26524;
/** What Dior asks for one (propItem.txt dwCost). */
export const REVIVAL_DC_COST = 100000000;

/** The B scroll's catalog row, for a catalog that lacks it. */
const REVIVAL_B_PROP: WebItemProp = {
  id: REVIVAL_B,
  name: 'Scroll of Pet Revival (B Class)',
  description: 'Revives a dead B Class Pet.',
  cost: 20000000,
  packMax: 9999,
  kind1: 5,
  kind2: 19,
  kind3: 50,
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
  model: 'models/item_syssysquepublics.glb',
  dropModel: 'models/item_syssysquepublics.glb',
  icon: 'ui/item/item_syssysquepetresurrection02_b.png',
  itemLevel: 1,
  exeTarget: 21,
  permanence: 1,
};

const SCROLLS: ReadonlyArray<readonly [id: number, letter: string, icon: string]> = [
  [REVIVAL_D, 'D', 'ui/ownitem/revival_d.png'],
  [REVIVAL_C, 'C', 'ui/ownitem/revival_c.png'],
];

/** The catalog with the two scrolls: each is the B scroll's row with its own id, name, text, price and icon. A scroll the
 * catalog already holds (the data sync adds them from Resource) keeps its row and takes only its own icon. */
export function withRevivalScrolls(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  const parent = props.get(REVIVAL_B) ?? REVIVAL_B_PROP;
  for (const [id, letter, icon] of SCROLLS) {
    const held = props.get(id);
    props.set(id, held !== undefined ? { ...held, icon } : {
      ...parent,
      id,
      name: `Scroll of Pet Revival (${letter} Class)`,
      description: `Revives a dead ${letter} Class pet.`,
      cost: REVIVAL_DC_COST,
      icon,
    });
  }
  return props;
}
