// Custom (owner 2026-12-14): cFlyFF's cape pieces as capes of this server, ids 20400 on (outer repo Resource/defineItem.h
// II_ARM_S_CLO_CFCAPE*, `patches/2026-12-14-cflyff-capes.patch`). Unlike the 11 flying wing capes (render/wingCapes.ts)
// they are ordinary cloaks: a body part per sex (`part_cf_m_*`, `part_cf_f_*`) skinned to the wearer's skeleton. Looks
// and stats only; all stats +10 and the wing cards as the wing capes'. The model files are cFlyFF's and not in git; the icons
// are drawn from them (owner 2026-12-15: cFlyFF's own showed other items), by `tools/import_capes.ts`.
//
// Owner 2026-12-15: the arena cloaks and the bear dolls also run 10% faster, the six after them 15%.

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

export interface CfCape {
  item: number;
  name: string;
  /** The part model's name for a male and a female wearer, without `part_` and `.o3d`. */
  male: string;
  female: string;
  /** `Client/Item/<icon>.dds`. */
  icon: string;
  /** `DST_SPEED`, 0 for none. The server reads its own row (`Resource/propItem.txt`); this must match it. */
  speed: number;
}

/** `[name, male, female]`. */
type Row = readonly [string, string, string];

const same = (name: string, part: string): Row => [name, `cf_m_${part}`, `cf_f_${part}`];
const arena = (n: number, name: string, female = `femalecloakarena0${n}`): Row =>
  [name, `cf_m_malecloakarena0${n}`, `cf_f_${female}`];
const bear = (n: number, name: string): Row => same(`Bear Doll (${name})`, `beardolls00${n}`);
const butterfly = (n: number, name: string): Row => same(name, `ornaments${String(n).padStart(3, '0')}`);

const ROWS: readonly Row[] = [
  arena(1, 'Blessing of Rhisis'),
  arena(2, 'Violet Wing Cloak', 'fmcloakarena02'),
  arena(3, 'Starfall Cloak'),
  arena(4, 'Jade Dragon Cloak'),
  arena(5, 'Lava Fury Cloak'),
  arena(6, 'Frost Cloak'),
  arena(7, "Earth's Embrace Cloak"),
  arena(8, 'Soul Surge Cloak'),
  arena(9, 'Spring Echo Cloak'),
  bear(1, 'Mage'),
  bear(2, 'Lady'),
  bear(3, 'Gentleman'),
  bear(4, 'Office'),
  bear(5, 'Rogue'),
  bear(6, 'Ronin'),
  bear(7, 'Swimmer'),
  bear(8, 'Scholar'),
  bear(9, 'Jazz'),
  same('Cool Guitar', 'beishijita'),
  same('Rose Wings', 'fmmeiguichibang'),
  same('Popcorn Bucket', 'fmmihuatong'),
  same('Heart Bear Backpack', 'fmxiaoxiongbeishi'),
  same('Blood Bat Wings', 'kuloubeishi'),
  same('Melody Guitar', 'nvshijita'),
  butterfly(1, 'Golden Butterfly Wings'),
  butterfly(2, 'Pink Plume Wings'),
  butterfly(3, 'Jade Night Butterfly Wings'),
  butterfly(4, 'Azure Butterfly Wings'),
  butterfly(5, 'Amber Butterfly Wings'),
  butterfly(6, 'Sweet Dream Butterfly Wings'),
  butterfly(7, 'Ink Butterfly Wings'),
  butterfly(8, 'Ember Butterfly Wings'),
  butterfly(9, 'Clear Sky Butterfly Wings'),
  butterfly(10, 'White Butterfly Wings'),
  // cFlyFF has a female model only: both bodies wear it (plan 2026-12-13)
  ['Valentine Wings', 'cf_f_shanmaoqingrenjie', 'cf_f_shanmaoqingrenjie'],
  same('Fashion Wings', 'wing_05'),
];

export const CF_CAPE_FIRST = 20400;

export const CF_CAPES: readonly CfCape[] = ROWS.map(([name, male, female], i) => ({
  item: CF_CAPE_FIRST + i, name, male, female,
  icon: `itm_cfcape${String(i + 1).padStart(2, '0')}`,
  speed: i < 18 ? 10 : i < 24 ? 15 : 0,
}));

export const isCfCapeId = (item: number): boolean => item >= CF_CAPE_FIRST && item < CF_CAPE_FIRST + CF_CAPES.length;

/** Custom (owner 2026-12-21): the nine Bear Dolls (rows 10 to 18, 20409 to 20417), which show the cards in them as a charm (render/dollGlow.ts). */
export const BEAR_DOLL_FIRST = CF_CAPE_FIRST + 9;
export const BEAR_DOLL_LAST = CF_CAPE_FIRST + 17;
export const isBearDollId = (item: number): boolean => item >= BEAR_DOLL_FIRST && item <= BEAR_DOLL_LAST;

/** A wing cape's row (`II_ARM_S_CLO_WING_*`: a cloak of level 5, all stats +10) with no flying wings of its own. */
const propOf = (cape: CfCape): WebItemProp => ({
  id: cape.item,
  name: cape.name,
  description: 'Worn on the back as a cape, for looks and stats. It cannot fly.',
  cost: 2000,
  packMax: 1,
  kind1: 2,
  kind2: 9,
  kind3: 24,
  handed: -1,
  part: 8,
  abilityMin: 5,
  abilityMax: 5,
  weaponType: -1,
  attackSpeed: -1,
  attackRange: -1,
  destParams: [10003, cape.speed > 0 ? 11 : -1, -1], // DST_STAT_ALLUP, DST_SPEED
  adjParams: [10, cape.speed > 0 ? cape.speed : -1, -1],
  sfxHit: -1,
  sfxMissile: -1,
  linkKindBullet: -1,
  model: null,
  dropModel: 'models/item_genmatsuitbox.glb',
  icon: `ui/item/${cape.icon}.png`,
  endurance: 50000,
  itemLevel: 1,
  permanence: 1,
});

/**
 * The catalog's items with the capes, which the client packs never had; a row already there (the gear sync's) stays, with
 * the icon drawn from the model (owner 2026-12-15): the sync keeps a row's older icon.
 */
export function withCfCapes(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const cape of CF_CAPES) {
    const own = propOf(cape), there = itemProps.get(cape.item);
    itemProps.set(cape.item, there === undefined ? own : { ...there, icon: own.icon });
  }
  return itemProps;
}

/** The worn part models with the capes': `PARTS_CLOAK`, hiding nothing. */
export function withCfCapeParts(items: Map<number, WebItemModel>): Map<number, WebItemModel> {
  for (const { item, male, female } of CF_CAPES) {
    items.set(item, {
      id: item, part: 8, exclusive: -1, baseIgnore: -1, male: `models/part_${male}.glb`, female: `models/part_${female}.glb`,
    });
  }
  return items;
}
