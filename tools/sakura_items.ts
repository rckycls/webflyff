// Custom (owner 2026-12-27): looks taken from a Sakura 2.0 client folder, ids 21200 on: 29 weapon and shield skins, 14
// fashion sets for men and women (a box each), 15 wing capes and 6 ground mounts. This is the list the items are made
// from: `tools/import_sakura.ts` copies their art into the client folder (it is third-party and not in git) and writes
// the list for the outer repo's tools/sakura_items_data.cjs, which makes the server's rows. The web client's item data is
// then made from those rows (`tools/sync_resource_gear_catalog.ts`); it only has code for how the wings sit
// (render/wingCapes.ts), the capes' cards (items/wingCards.ts) and the mounts (mount/creatureMounts.ts).
// 2026-12-28 (owner): five more fashion sets, ids 21410 on (`SETS_2`), with the Lucifer's Doombringer set's stats.
//
//   - a skin is a weapon fashion: a look over a held weapon or shield, no stats;
//   - a set part gives all stats +5 and speed +3%, as the jet black sets'; the Lucifer's Doombringer set's (SLAYER,
//     Sakura's Primordial Mana Infused Slayer) and `SETS_2` give twice that (owner 2026-12-27, 2026-12-28);
//   - a cape gives all stats +10 and speed +10%, as the first wing capes' (the two Lucifer's Doombringer Wings +15
//     and +15%, owner 2026-12-27), and takes wing cards; it is a
//     wing with motions of its own (`wing`) or a cloak part on the wearer's skeleton;
//   - a mount is the Grey Wolf Mount under another item, with a golden mount's speed.
//
// Sold and dropped nowhere: admins send them. The ids follow from the places in the lists:
// add new rows at the end of a list, never between.

/** The weapon a skin goes over (`dwReferTarget1`): its IK3, plus 1000 for two hands. */
const TYPES = {
  sword: 2, axe: 3, knuckle: 5, wand: 6, shield: 16, twoSword: 1002, twoAxe: 1003, stick: 1004, staff: 1007, yoyo: 1011,
  bow: 1012,
} as const;
export type SkinType = keyof typeof TYPES;
const OVER: Readonly<Record<SkinType, string>> = {
  sword: 'a one-handed sword', axe: 'a one-handed axe', knuckle: 'a knuckle', wand: 'a wand', shield: 'a shield',
  twoSword: 'a two-handed sword', twoAxe: 'a two-handed axe', stick: 'a stick', staff: 'a staff', yoyo: 'a yo-yo',
  bow: 'a bow',
};

export type Sex = 'M' | 'F';

export interface SakuraItem {
  item: number;
  /** Its name in the outer repo's `Resource/defineItem.h`. */
  define: string;
  /** The Sakura item it comes from (`Spec_Item.txt`), for its icon; null for a model no item of theirs has. */
  source: string | null;
  name: string;
  description: string;
  kind: 'skin' | 'part' | 'box' | 'cape' | 'mount';
  /** The model file without its folder and `.o3d`: `Item_*` held or on its own, `Part_*` worn (a cloak's men's part). */
  model: string | null;
  /** A cloak's part for women. */
  female?: string;
  /** Who may wear it; both without. */
  sex?: Sex;
  type?: SkinType;
  /** A set part's place: hat 26, suit 27, gloves 28, shoes 29 (`PARTS_HAT` on). */
  part?: number;
  /** A hat worn over the hair, which it does not hide. */
  overHair?: boolean;
  /** A set part with twice the other sets' stats: all stats +10, speed +6%. */
  twice?: boolean;
  /** A cape that is a wing with its own skeleton and motions. */
  wing?: boolean;
  /** A box's four (or three) items. */
  holds?: readonly number[];
}

/* ---- the skins ---- */

const vulcan = (code: string, source: string, name: string, type: SkinType): SkinRow =>
  [`VLC_${code}`, source, `Lucifer's Doombringer ${name}`, `Item_Wea${type === 'shield' ? code : code[0] + code.slice(1).toLowerCase()}VLC01`, type];
const craft = (code: string, source: string | null, name: string, file: string, type: SkinType): SkinRow =>
  [`MC_${code}`, source, `Minecraft ${name}`, `Item_SelenAsMinecraft${file}`, type];
type SkinRow = readonly [string, string | null, string, string, SkinType];

const SKINS: readonly SkinRow[] = [
  vulcan('SWO', 'II_WEA_SWO_VULCANOWEAPON', 'Sword', 'sword'),
  vulcan('SWT', 'II_WEA_SWT_VULCANOWEAPON', 'Two-Handed Sword', 'twoSword'),
  vulcan('AXE', 'II_WEA_AXE_VULCANOWEAPON', 'Axe', 'axe'),
  vulcan('AXT', 'II_WEA_AXT_VULCANOWEAPON', 'Two-Handed Axe', 'twoAxe'),
  vulcan('KNU', 'II_WEA_KNU_VULCANOWEAPON', 'Knuckle', 'knuckle'),
  vulcan('CHE', 'II_WEA_CHE_VULCANOWEAPON', 'Stick', 'stick'),
  vulcan('WAN', 'II_WEA_WAN_VULCANOWEAPON', 'Wand', 'wand'),
  vulcan('STA', 'II_WEA_STA_VULCANOWEAPON', 'Staff', 'staff'),
  vulcan('BOW', 'II_WEA_BOW_VULCANOWEAPON', 'Bow', 'bow'),
  vulcan('YOY', 'II_WEA_YOY_VULCANOWEAPON', 'Yo-Yo', 'yoyo'),
  ['VLC_SHI', 'II_WEA_BOK_VULCANOWEAPON', "Lucifer's Doombringer Shield", 'Item_WeaShiVLC01', 'shield'],
  ['VLC_ZEM', 'II_WEA_BOK_VULCANOWEAPON1', "Lucifer's Doombringer Force Shield", 'Item_WeaZemVLC01', 'shield'],
  ['VLC_BOK', 'II_WEA_BOK_VULCANOWEAPON2', "Lucifer's Doombringer Book", 'Item_WeaBokVLC01', 'shield'],
  ['VLC_PLUSH', 'II_WEA_BOK_VULCANOWEAPON3', "Lucifer's Doombringer Plushie", 'Item_WeaBokVLC01EX', 'shield'],
  ['VLC_RAREBOK', 'II_WEA_BOK_VULCANOWEAPON4', "Lucifer's Doombringer Rare Book", 'Item_WeaBokVLC01OP', 'shield'],
  ['PIZZA', 'II_ARM_SHI_PIZZA', 'Pizza Shield', 'Item_PizzaShield', 'shield'],
  ['CAPTAIN', 'II_WEA_SHI_CAPTAIN_AMERICA', 'Captain America Shield', 'Item_ArmShiCaptainAmerica', 'shield'],
  ['XMASWOOD', 'II_WEA_SWO_WOODEN_CHIRSTMAS', 'Christmas Rapid Star Wooden Sword', 'Item_WeaSwoChristWooden', 'sword'],
  craft('SWO', 'II_WEA_SWO_MINECRAFT', 'Sword', 'Sword', 'sword'),
  craft('SWT', 'II_WEA_SWD_MINECRAFT', 'Two-Handed Sword', '2hSword', 'twoSword'),
  craft('AXE', 'II_WEA_AXE_MINECRAFT', 'Axe', 'Axe', 'axe'),
  craft('AXT', 'II_WEA_AXT_MINECRAFT', 'Two-Handed Axe', '2hAxe', 'twoAxe'),
  craft('KNU', 'II_WEA_KNU_MINECRAFT', 'Knuckle', 'Knuckle', 'knuckle'),
  craft('CHE', 'II_WEA_CHE_MINECRAFT', 'Stick', 'Stick', 'stick'),
  craft('WAN', 'II_WEA_WAN_MINECRAFT', 'Wand', 'Wand', 'wand'),
  craft('STA', 'II_WEA_STA_MINECRAFT', 'Staff', 'Staff', 'staff'),
  craft('BOW', 'II_WEA_BOW_MINECRAFT', 'Bow', 'Bow', 'bow'),
  craft('YOY', 'II_WEA_YOY_MINECRAFT', 'Yo-Yo', 'YoYos', 'yoyo'),
  craft('SHI', null, 'Shield', 'Shield', 'shield'), // their folder has the model and its icon, but no item
];

/* ---- the fashion sets ---- */

const PLACES = [['HAT', 'Cap', 26], ['SUIT', 'Upper', 27], ['GLOVES', 'Hand', 28], ['SHOES', 'Foot', 29]] as const;
type PartNames = readonly [string | null, string, string, string | null];
const PLAIN: PartNames = ['Hat', 'Suit', 'Gloves', 'Shoes'];
interface SetRow {
  code: string;
  /** The box's name for a man and a woman, without the ` (M)`. */
  set: readonly [string, string];
  /** `%` is the set's name. A null part is one the set does not have. */
  names: PartNames;
  /** The part models' stem. */
  stem: readonly [string, string];
  /** The Sakura items, in the order of `PLACES`. */
  source: readonly [PartNames, PartNames];
  overHair?: boolean;
  twice?: boolean;
}

const sources = (man: string, woman: string, hat: string | null, suit: string, gloves: string, shoes: string | null): SetRow['source'] => {
  const of = (stem: string): PartNames => [hat && stem + hat, stem + suit, stem + gloves, shoes && stem + shoes];
  return [of(man), of(woman)];
};
const both = (name: string): readonly [string, string] => [name, name];

const SETS: readonly SetRow[] = [
  { code: 'SLAYER', set: both("Lucifer's Doombringer"), names: ['Helmet', 'Armor', 'Gauntlets', 'Boots'],
    stem: ['mClorarewarrior_', 'fCloRareAssassin_'], twice: true,
    source: sources('II_ARM_M_STORMB_', 'II_ARM_F_STORMB_', 'HELMET_SET_FC', 'SUIT_SET_FC', 'GAUNTLET_SET_FC', 'BOOTS_SET_FC') },
  { code: 'DEMON', set: ['Demon', 'Enchantress'], names: PLAIN, stem: ['mCloDevil01', 'fCloDevil01'],
    source: sources('II_ARM_M_CHR_DEVIL01', 'II_ARM_F_CHR_DEVIL01', 'HAT', 'SUIT', 'GLOVES', 'SHOES') },
  { code: 'BUSHIDO', set: ['Bushido Yukata', 'Bijin Yukata'], names: ['Hair', 'Suit', 'Gloves', 'Shoes'],
    stem: ['mCloYukata06', 'fCloYukata06'],
    source: sources('II_ARM_M_CHR_YUKATA06', 'II_ARM_F_CHR_YUKATA06', 'CAP', 'SUIT', 'GLOVES', 'SHOES') },
  { code: 'SETSUN', set: both('Setting Sun'), names: ['Helmet of the %', 'Suit of the %', 'Gauntlets of the %', 'Boots of the %'],
    stem: ['mDevilsSet01', 'fDevilsSet01'], overHair: true,
    source: sources('II_ARM_M_DV_M', 'II_ARM_M_DV_F', 'HELMET', 'SUIT', 'GAUNTLET', 'BOOTS') },
  { code: 'RISESUN', set: both('Rising Sun'), names: ['Helmet of the %', 'Suit of the %', 'Gauntlets of the %', 'Boots of the %'],
    stem: ['mAngelSet01', 'fAngelSet01'], overHair: true,
    source: sources('II_ARM_M_AG_M', 'II_ARM_M_AG_F', 'HELMET', 'SUIT', 'GAUNTLET', 'BOOTS') },
  { code: 'GHOUL', set: both('Ghastly Ghoul'), names: PLAIN, stem: ['MZombie', 'fZombie'],
    source: sources('II_ARM_M_CLO_ZOMBIE', 'II_ARM_F_CLO_ZOMBIE', 'HAT', 'SUIT', 'GLOVES', 'SHOES') },
  { code: 'RECON', set: both('Reconnaissance'), names: PLAIN, stem: ['mMilitaryset01', 'fMilitaryset01'],
    source: sources('II_ARM_M_MILITARYM', 'II_ARM_F_MILITARYF', 'HELMET', 'SUIT', 'GAUNTLET', 'BOOTS') },
  { code: 'ROADHOG', set: both('Road Hog'), names: ['Hat', 'Suit', 'Gloves', 'Boots'], stem: ['mMotorbikeset01', 'fMotorbikeset01'],
    source: sources('II_ARM_M_MOTERBIKEM', 'II_ARM_F_MOTERBIKEF', 'HELMET', 'SUIT', 'GAUNTLET', 'BOOTS') },
  { code: 'CASANOVA', set: ['Casanova', 'Heartbreaker'], names: PLAIN, stem: ['mSweelook01_', 'fSweelook01_'],
    source: sources('II_ARM_M_SWEETLOOK', 'II_ARM_F_SWEETLOOK', 'HAT', 'CLOTH', 'GLOVE', 'SHOES') },
  { code: 'SAMBA', set: both('Samba'), names: PLAIN, stem: ['mCouplesamba01_', 'fCouplesamba01_'],
    source: sources('II_ARM_M_COUPLESAMBAM', 'II_ARM_F_COUPLESAMBAF', 'HELMET', 'SUIT', 'GAUNTLET', 'BOOTS') },
  { code: 'COLOSSEUM', set: both("Colosseum Champion's"), names: PLAIN, stem: ['mColosseumset01', 'fColosseumset01'], overHair: true,
    source: sources('II_ARM_M_CHR_COLOSSEUM', 'II_ARM_F_CHR_COLOSSEUM', 'HAT', 'SUIT', 'GLOVES', 'SHOES') },
  { code: 'MIZU', set: both('Mizu Yukata 2011'), names: ['Hat', 'Suit', 'Gloves', null], stem: ['mApinkYukata_', 'fApinkYukata_'],
    source: [['II_ARM_M_MPINKYDKATAHAT', 'II_ARM_M_MPINKYDKATACLOTH', 'II_ARM_M_MPINKYDKATAGLOVE', null],
      ['II_ARM_F_PINKYDKATAHAT', 'II_ARM_F_FPINKYDKATACLOTH', 'II_ARM_F_FPINKYDKATAGLOVE', null]] },
  { code: 'SHINIGAMI', set: both('Shinigami'), names: ['Horns', 'Suit', 'Gloves', 'Shoes'],
    stem: ['mDemonKorDresSet_', 'fDemonKorDresSet_'],
    source: sources('II_ARM_M_MDEMONKORDRES_', 'II_ARM_F_FDEMONKORDRES_', 'HAT', 'UPPER', 'HAND', 'FOOT') },
  { code: 'AIBATT', set: both('Garb of the Aibatt'), names: [null, 'Garb of the Aibatt', 'Gloves of the Aibatt', 'Boots of the Aibatt'],
    stem: ['mRusCost01_', 'fRusCost01_'],
    source: sources('II_ARM_M_RUSCOST01_', 'II_ARM_F_RUSCOST01_', null, 'CLOTH', 'GLOVE', 'SHOES') },
];

const OF_THE: PartNames = ['Crown of the %', 'Suit of the %', 'Gloves of the %', 'Boots of the %'];
/** The owner's second list (2026-12-28). Sakura's Almighty, Fierce and Wise Dragon King are one look. */
const SETS_2: readonly SetRow[] = [
  { code: 'VAMP2015', set: both('Vampire 2015'), names: PLAIN, stem: ['mCloVamzF01', 'fCloVamzF01'], twice: true,
    source: sources('II_ARM_M_CHR_VAMPIRE01', 'II_ARM_F_CHR_VAMPIRE01', 'HAT_2015', 'SUIT_2015', 'GLOVES_2015', 'SHOES_2015') },
  { code: 'DRAGONKING', set: both('Dragon King'), names: OF_THE, stem: ['mSeakinglook_', 'fSeakinglook_'], twice: true,
    source: sources('II_ARM_M_MSEAKINGLOOK', 'II_ARM_F_FSEAKINGLOOK', 'CAP', 'UPPER', 'HAND', 'FOOT') },
  { code: 'ALMMETEO', set: both('Almighty Meteonyker'), names: OF_THE, stem: ['mCloMeteonyker_', 'fCloMeteonyker_'], twice: true,
    source: sources('II_ARM_M_METEONIKER_', 'II_ARM_F_METEONIKER_', 'CAP_01', 'UPPER_01', 'HAND_01', 'FOOT_01') },
  { code: 'ALTVEGA', set: ['Altair', 'Vega'], names: ['Hat', 'Suit', 'Pants', 'Shoes'], stem: ['mCloTaiwan_', 'fCloTaiwan_'], overHair: true, twice: true,
    source: sources('II_ARM_M_ALTAIR_', 'II_ARM_F_VEGA_', 'HAT', 'SUIT', 'GLOVE', 'SHOES') },
  { code: 'SHINOBI', set: both('Shadow Shinobi'), names: ['Head', 'Suit', 'Gloves', 'Shoes'], stem: ['mCloShinobi_', 'fCloShinobi_'], twice: true,
    source: sources('II_ARM_M_CHR_SHINOBI_', 'II_ARM_F_CHR_SHINOBI_', 'HAT', 'SUIT', 'GLOVES', 'SHOES') },
];

/* ---- the capes and the mounts ---- */

/** Code, source, name, model; `[men's, women's]` parts for a cloak, null where that body has none (the other may not wear it). */
type CapeRow = readonly [string, string, string, string | readonly [string | null, string | null]];
const CAPES: readonly CapeRow[] = [
  ['BLUEDRAGON', 'II_ARM_WIN_DRAGONBLUE', 'Blue Dragon Wings', 'Item_RidRidBlueDragon'],
  ['BLACKDRAGON', 'II_ARM_WIN_DRAGONBLACK', 'Black Dragon Wings', 'Item_RidRidBlackDragon'],
  ['REDMETEO', 'II_ARM_WIN_METEONIKERRED', "Lucifer's Doombringer Wings", 'Item_RidRidMetonykerRed'],
  ['BLACKMETEO', 'II_ARM_WIN_METEONIKERBLACK', "Lucifer's Doombringer Wings (Black)", 'Item_RidRidMetonykerBlack'],
  ['BLACKSKEL', 'II_ARM_S_CLO_CLO_SKELDEVIL_BLACK', "Black Skeleton Devil's Cloak", ['mBlackDevil', 'fBlackDevil']],
  ['ANNIV2', 'II_RID_RID_STI_WINGPRODEVIL_CLOAK', '2nd Anniversary Wings', 'Item_RidRidWinProdevil01'],
  ['VICTORY', 'II_RID_RID_VICTORYWING_BLACK_CLOAK', 'Black Victory Wings', 'Item_VictoryBlackWing'],
  ['GUARDIAN', 'II_RID_RID_FWCVICTORYWING_CLOAK', 'Golden Guardian Wings', 'Item_FWCVictoryGolWing'],
  ['ELFKING', 'II_ARM_S_CLO_ELVEN_M_ENH', 'Enchanted Elf King Cloak', ['mCloakElfKing', null]],
  ['ICEQUEEN', 'II_ARM_S_CLO_ICEQUEEN_F', 'Majestic Ice Queen Cloak (F)', [null, 'femaleCloakMajesticIceQueen']],
  ['ICEKING', 'II_ARM_S_CLO_ICEKING_M', 'Majestic Ice King Cloak (M)', ['maleMajesticIceKingCloak', null]],
  ['KANKARU', 'II_CHR_S_CLO_LUCIOUSCLOAK', "Kankaru's Cloak", ['mCloakTSM903', 'fCloakTSM903']],
  ['LIGHTSWORM', 'II_ARM_CLO_LUCIOUSWINGS29', 'Lightsworm Wings', 'Item_LightswornWings'],
  ['SINBAD', 'II_ARM_CLO_LUCIOUSWINGS34', 'Sinbad Wings', 'Item_SindbadWings'],
  ['LOTR', 'II_CLO_WNG_JUNE9', 'Blade Wings', 'Item_RidRidCashDarkWings'],
];

const MOUNTS: readonly (readonly [string, string, string])[] = [
  ['II_SYS_MOUNT_26', 'Ghost Tiger', 'Item_Mount034'],
  ['II_SYS_MOUNT_25', 'Ice Wolf', 'Item_Mount033'],
  ['II_SYS_MOUNT_29', "Lucifer's Horse", 'Item_Mount037'],
  ['II_SYS_MOUNT_28', "Lucifer's Pet", 'Item_Mount036'],
  ['II_SYS_MOUNT_27', 'Mountain Elephant', 'Item_Mount035'],
  ['II_SYS_MOUNT_52', 'Ice Cerberus', 'Item_JustMount006'],
];

export const SAKURA_SKIN_FIRST = 21200;
export const SAKURA_SET_FIRST = 21240;
export const SAKURA_CAPE_FIRST = 21380;
export const SAKURA_MOUNT_FIRST = 21400;
export const SAKURA_SET_2_FIRST = 21410;
/** `DST_SPEED` of a mount: a golden mount's (GOLDEN_MOUNT_SPEED; owner 2026-12-27). */
const MOUNT_SPEED = 107;

function setItems(rows: readonly SetRow[], first: number): SakuraItem[] {
  const out: SakuraItem[] = [];
  for (const row of rows) {
    for (const [at, sex] of (['M', 'F'] as const).entries()) {
      const set = row.set[at]!, people = sex === 'M' ? 'male' : 'female';
      const parts: SakuraItem[] = [];
      for (const [i, [key, file, part]] of PLACES.entries()) {
        const word = row.names[i];
        if (word == null) continue;
        const name = word.includes('of the') ? word.replace('%', set) : `${set} ${word}`;
        parts.push({ item: first + out.length + parts.length, define: `II_ARM_${sex}_SK_${row.code}_${key}`,
          source: row.source[at]![i]!, name: `${name} (${sex})`, description: `${name} for ${people} characters.`, kind: 'part',
          model: `Part_${row.stem[at]}${file}`, sex, part, ...(row.overHair && part === 26 ? { overHair: true } : {}),
          ...(row.twice ? { twice: true } : {}) });
      }
      out.push(...parts, { item: first + out.length + parts.length, define: `II_SYS_SYS_SCR_BX${sex}SK_${row.code}`,
        source: null, name: `${set} Set (${sex})`, description: `The ${set} costume for ${people} characters, the whole set in one box.`,
        kind: 'box', model: null, sex, holds: parts.map((p) => p.item) });
    }
  }
  return out;
}

export const SAKURA_ITEMS: readonly SakuraItem[] = [
  ...SKINS.map(([code, source, name, model, type], i): SakuraItem => ({
    item: SAKURA_SKIN_FIRST + i, define: `II_WEA_SKN_SK_${code}`, source, name, kind: 'skin', model, type,
    description: `Changes the look and glow of ${OVER[type]}. It has no stats. You can wear it only while you hold ${OVER[type]}.`,
  })),
  ...setItems(SETS, SAKURA_SET_FIRST),
  ...CAPES.map(([code, source, name, model], i): SakuraItem => {
    const own = { item: SAKURA_CAPE_FIRST + i, define: `II_ARM_S_CLO_WING_SK_${code}`, source, name, kind: 'cape' as const };
    if (typeof model === 'string') {
      return { ...own, model, wing: true, description: 'Wings worn on the back as a cape. They flap as you move, but they cannot fly.' };
    }
    const [male, female] = model;
    return { ...own, model: `Part_${male ?? female}`, ...(male && female ? { female: `Part_${female}` } : { sex: male ? 'M' as const : 'F' as const }),
      description: 'Worn on the back as a cape, for looks and stats. It cannot fly.' };
  }),
  ...MOUNTS.map(([source, name, model], i): SakuraItem => ({
    item: SAKURA_MOUNT_FIRST + i, define: `II_SYS_SYS_SCR_SKMOUNT0${i + 1}`, source, name, kind: 'mount', model,
    description: `Use it to ride the ${name} on the ground, ${MOUNT_SPEED}% faster than on foot. Use it again to get off. `
      + 'Attacking or using a skill throws you off. Only where flying is allowed.',
  })),
  ...setItems(SETS_2, SAKURA_SET_2_FIRST),
];
