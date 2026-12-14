// Custom (owner 2026-12-14): cFlyFF's cape pieces as capes of this server, ids 20400 on (outer repo Resource/defineItem.h
// II_ARM_S_CLO_CFCAPE*, `patches/2026-12-14-cflyff-capes.patch`). Unlike the 11 flying wing capes (render/wingCapes.ts)
// they are ordinary cloaks: a body part per sex (`part_cf_m_*`, `part_cf_f_*`) skinned to the wearer's skeleton. Looks
// and stats only; the stats and the wing cards are the wing capes'. The model and icon files are cFlyFF's and not in git
// (`tools/import_capes.ts`).

import type { WebItemModel, WebItemProp } from '@flyffweb/formats';

export interface CfCape {
  item: number;
  name: string;
  /** The part model's name for a male and a female wearer, without `part_` and `.o3d`. */
  male: string;
  female: string;
  /** cFlyFF's icon, `Client/Item/<icon>.dds`. */
  icon: string;
}

/** `[name, male, female, icon]`; a part name is the text after `cf_m_` or `cf_f_`. */
type Row = readonly [string, string, string, string];

const same = (name: string, part: string, icon: string): Row => [name, `cf_m_${part}`, `cf_f_${part}`, icon];
const arena = (n: number, name: string, female = `femalecloakarena0${n}`): Row =>
  [name, `cf_m_malecloakarena0${n}`, `cf_f_${female}`, `cf_itm_cloakarena0${n}`];
const bear = (n: number, name: string, icon: string): Row => same(`Bear Doll (${name})`, `beardolls00${n}`, icon);
const butterfly = (n: number, name: string, icon: string): Row =>
  same(name, `ornaments${String(n).padStart(3, '0')}`, icon);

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
  bear(1, 'Mage', 'cf_itm_clothbear08_32'),
  bear(2, 'Lady', 'cf_item_benben_bear_32'),
  bear(3, 'Gentleman', 'cf_itm_clothbear01_32'),
  bear(4, 'Office', 'cf_itm_clothbear07_32'),
  bear(5, 'Rogue', 'cf_itm_clothbear06_32'),
  bear(6, 'Ronin', 'cf_itm_clothbear05_32'),
  bear(7, 'Swimmer', 'cf_itm_clothbear04_32'),
  bear(8, 'Scholar', 'cf_itm_clothbear03_32'),
  bear(9, 'Jazz', 'cf_itm_clothbear02_32'),
  same('Cool Guitar', 'beishijita', 'cf_itm_mcloguitar'),
  same('Rose Wings', 'fmmeiguichibang', 'cf_itm_mcloangelwing'),
  same('Popcorn Bucket', 'fmmihuatong', 'cf_itm_fmmihuatong'),
  same('Heart Bear Backpack', 'fmxiaoxiongbeishi', 'cf_itm_fmxiaoxiongbeishi'),
  same('Blood Bat Wings', 'kuloubeishi', 'cf_itm_mclobatwing'),
  same('Melody Guitar', 'nvshijita', 'cf_itm_fnvshijita'),
  butterfly(1, 'Golden Butterfly Wings', 'cf_itm_wing08_32'),
  butterfly(2, 'Pink Plume Wings', 'cf_itm_mclobatwing'),
  butterfly(3, 'Jade Night Butterfly Wings', 'cf_itm_wing07_32'),
  butterfly(4, 'Azure Butterfly Wings', 'cf_itm_wing06_32'),
  butterfly(5, 'Amber Butterfly Wings', 'cf_itm_wing05_32'),
  butterfly(6, 'Sweet Dream Butterfly Wings', 'cf_itm_wing04_32'),
  butterfly(7, 'Ink Butterfly Wings', 'cf_itm_wing03_32'),
  butterfly(8, 'Ember Butterfly Wings', 'cf_itm_wing02_32'),
  butterfly(9, 'Clear Sky Butterfly Wings', 'cf_itm_wing01_32'),
  butterfly(10, 'White Butterfly Wings', 'cf_itm_wing09_32'),
  // cFlyFF has a female model only: both bodies wear it (plan 2026-12-13)
  ['Valentine Wings', 'cf_f_shanmaoqingrenjie', 'cf_f_shanmaoqingrenjie', 'cf_itm_mclobatwing'],
  same('Fashion Wings', 'wing_05', 'cf_itm_241224_m05_wings_32'),
];

export const CF_CAPE_FIRST = 20400;

export const CF_CAPES: readonly CfCape[] = ROWS.map(([name, male, female, icon], i) => ({
  item: CF_CAPE_FIRST + i, name, male, female, icon,
}));

export const isCfCapeId = (item: number): boolean => item >= CF_CAPE_FIRST && item < CF_CAPE_FIRST + CF_CAPES.length;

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
  destParams: [10003, -1, -1],
  adjParams: [10, -1, -1],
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

/** The catalog's items with the capes, which the client packs never had; a row already there (the gear sync's) stays. */
export function withCfCapes(itemProps: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const cape of CF_CAPES) if (!itemProps.has(cape.item)) itemProps.set(cape.item, propOf(cape));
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
