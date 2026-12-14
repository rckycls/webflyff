// The item tooltip, line by line as Neuz writes it (2026-11-05): `CWndMgr::MakeToolTipText`
// (Source/_Interface/WndManager.cpp:6550-6746) and its helpers. The reference is
// `docs/superpowers/specs/2026-11-05-item-tooltip-research.md`; the line numbers below are WndManager.cpp's unless a file
// is named.
//
// Every line but the first starts with "\n" in the C++; here `put` splits a text on "\n" the same way, so a helper that
// pushes "\n" and prints nothing leaves an empty line, as PutItemMinMax does for gear without min/max.
//
// 2026-11-09 (pets R2): the raised pet's lines (PutPetKind of a hatched one, PutPetInfo, PutPetFeedPocket but its time
// left, as PutKeepTime's), from the pet the item carries (pets M0) and pet.inc (C1).
//
// 2026-11-09 (pets B1): the vis lines: PutNeededVis for a vis, PutVisPetInfo for a buff pet item, and PutKeepTime's time
// left of a vis (the slot's end in the buff pet window, else the prop's minutes), from the vis the items carry (pets M0)
// and their end times (OwnState), with `time_null()` (`TooltipContext.now`).
//
// 2026-11-15 (docs/superpowers/specs/2026-11-15-item-tooltip-gaps-research.md): the cool-down (PutCoolTime), an item's
// own time left (PutKeepTime's second half, and the feed pocket's), the guild cloak's guild name, the couple ring's
// name, the tax ("Before tax price"), and the comparison tooltips' "[ Equipped ]" line and items (`comparisonItems`).
// Still not shown: the sealed character (PutSealChar), the GM disguise text's skill lines, and the player's own
// DST_ABILITY_MIN/MAX in min~max.
//
// 2026-11-10 (docs/superpowers/specs/2026-11-10-jewels-research.md §4): an Ultimate item's name makes room for its icon, and
// an Ultimate weapon ends with its set jewels' stats (PutAddedOpt), from data/ultimate.json; `ultimateSockets` gives the
// socket row `CToolTip::SetUltimateToolTip` draws.

import { priceText } from '../vendor/vendorRules';
import type { WebItemEtc, WebItemProp, WebMover, WebPets, WebPiercingAvail, WebSetItem, WebUltimate } from '@flyffweb/formats';
import type { InventoryItem, PetData } from '@flyffweb/protocol';
import { vipShopPrice } from '@flyffweb/protocol';
import type { Texts } from '../gameData';
import { formatDuration } from '../hud/duration';
import { formatText } from '../hud/format';
import { PetLevel } from '../pets/raisedPet';
import {
  availDestParam, availDestParam2, itemName, petExpPercent, petGradeTid, petLife, petMaxEnergy, petMaxExp, petStatText,
} from '../pets/petStatus';
import { NeedVis, isVisPet, satisfyNeedVis, visEndAt, visKeepTimeText, visTimeLeft } from '../pets/buffPet';
import type { VisPet } from '../pets/buffPet';
import { isUltimate, ultimateDestParams } from './ultimateRules';
import { taxApplies } from './tax';
import { vipPetFeedLine } from '../pets/vipPetFeed';
import type { TooltipTax } from './tax';

/** A piece of a line: its text, its colour (0xRRGGBB) and its style (`ESSTY_BOLD`, `ESSTY_STRIKETHROUGH`). */
export interface TooltipRun {
  text: string;
  color: number;
  bold?: true;
  strike?: true;
}

export type TooltipLine = TooltipRun[];

/**
 * The window that asks (the C++ `flag`): the inventory (`APP_INVENTORY`), the NPC shop (`APP_SHOP_`), or another (0);
 * 2026-11-17 (view-equip-options) View Equipment (`APP_QUERYEQUIP`), whose `viewer` and `worn` are the player shown.
 */
export type TooltipFlag = 'inventory' | 'shop' | 'other' | 'vendor' | 'queryEquip';

/** The player the "can you use it" colours are judged for (`pMover`, :6563-6569). */
export interface TooltipViewer {
  sex: number;
  job: number;
  level: number;
}

export interface TooltipContext {
  flag: TooltipFlag;
  viewer: TooltipViewer | null;
  /** The item the viewer wears on part `part` (`PARTS_*`), for the set lines and the set +N bonus. */
  worn?: (part: number) => InventoryItem | undefined;
  /** The item is worn (`m_Inventory.IsEquip`): with the inventory flag, its set +N bonus shows (PutEnchantOpt). */
  isWorn?: boolean;
  /** With the inventory flag: an NPC shop is open, so the selling price shows (PutItemGold). */
  shopOpen?: boolean;
  /**
   * 2026-11-15: with the shop flag, the NPC sells for Red Chips (`m_nVenderType == 1`): the price is `GetChipCost()` with
   * " Red Chip" after it (PutItemGold, WndManager.cpp:5691-5692, :5724-5728).
   */
  chipVendor?: boolean;
  /** 2026-11-10: with the vendor flag (`APP_VENDOR`), the personal shop's unit price (`m_nCost`, WndManager.cpp:5809-5822). */
  vendorCost?: number;
  /** 2026-12-14 (vendor-currency): what it is in, 1 Perin, 2 Red Chips; else penya. */
  vendorCurrency?: number;
  /** custom (owner 2026-12-01, Shop Buyback): a sale's buy-back price, for the whole stack (the shop's Buyback tab). */
  buybackPrice?: number;
  /** 2026-11-09 (pets R2): the own player has the buff (`HasBuff( type, id )`), for PutPetFeedPocket. */
  hasBuff?: (buffType: number, id: number) => boolean;
  /** 2026-11-09 (pets R2): how many of the item the bag holds (`GetItemNumForClient`, MoverParam.cpp:3631-3646). */
  countOf?: (itemId: number) => number;
  /** 2026-11-09 (pets B1): `time_null()`, whole seconds, which the vis times are counted against; 0 unless given. */
  now?: number;
  /** 2026-11-09 (pets B1): the item's vis and their end times (a buff pet item's `CPiercing`); its piercing list alone else. */
  visPet?: VisPet;
  /** 2026-11-09 (pets B1): the own buff pet out (`GetVisPetItem`), for PutNeededVis; none says every need is missing. */
  activeVisPet?: VisPet;
  /**
   * 2026-11-09 (pets B1): the item's `m_dwKeepTime` as an end in `time_null()` seconds: the vis of a buff pet window's slot
   * (`CWndBuffPetStatus::OnMouseWndSurface`, WndPetSys.cpp:2833-2835). 2026-11-15: a bag item's own end (`OwnState`);
   * without it an item with a time of its own counts from `now` the seconds it had left when it came.
   */
  keepEnd?: number;
  /** 2026-11-15: the ms the item's cool-down group still waits (`PutCoolTime`); 0 or none when it does not. */
  cooldownLeft?: number;
  /** 2026-11-15: a guild's name (`g_GuildMng.GetGuild( id )->m_szGuild`), undefined for one not known. */
  guildName?: (guildId: number) => string | undefined;
  /** 2026-11-15: a player's name (`CPlayerDataCenter::GetPlayerString`), undefined or '' while not known. */
  playerName?: (playerId: number) => string | undefined;
  /** 2026-11-15: the tax where the own player stands (`CTax`), null or none off every continent. */
  tax?: TooltipTax | null;
  /** 2026-11-19 (VIP perks): the own player's VIP level (0-4), for an NPC shop's VIP price (`vipShopPrice`). */
  vipLevel?: number;
  /** 2026-11-15: a comparison tooltip's (`PutToolTipParts` with a sub flag): it starts with "[ Equipped ]". */
  equipped?: boolean;
  /**
   * custom (owner 2026-12-02, the Item Directory: "set options ... like (1/4) set option 2/4"): a set piece lists every set
   * effect with the pieces it needs, "Set Effect (2/4): ...", in the set effect colour once the pieces worn reach it and grey
   * before, in place of V15's sum of the effects reached. Off everywhere else.
   */
  setTiers?: boolean;
}

/** The sets, socket cards and accessories (`data/itemEtc.json`), as the tooltip looks them up. */
export interface ItemEtc {
  /** The set an item is a piece of (`CSetItemFinder::GetSetItemByItemId`: the first set that names it). */
  setOf: ReadonlyMap<number, WebSetItem>;
  /** What a socket card gives (`CPiercingAvail::GetPiercingAvail`). */
  piercing: ReadonlyMap<number, WebPiercingAvail['params']>;
  /** An accessory's stats by refine level (`CAccessoryProperty::GetDst`). */
  accessories: ReadonlyMap<number, ReadonlyArray<ReadonlyArray<{ dst: number; adj: number }>>>;
}

/** `data/itemEtc.json` as lookups: an item's set is the first set that names it (`CSetItemFinder::AddSetItem`'s insert). */
export function itemEtcOf(web: WebItemEtc): ItemEtc {
  const setOf = new Map<number, WebSetItem>();
  for (const set of web.sets) for (const elem of set.elems) if (!setOf.has(elem.itemId)) setOf.set(elem.itemId, set);
  return {
    setOf,
    piercing: new Map(web.piercing.map((card) => [card.itemId, card.params])),
    accessories: new Map((web.accessories ?? []).map((accessory) => [accessory.itemId, accessory.levels])),
  };
}

export interface TooltipData {
  texts: Texts;
  itemProps: ReadonlyMap<number, WebItemProp>;
  itemEtc?: ItemEtc;
  /** 2026-11-09 (pets R2): the movers' names (a pet's "Cage" name) and the raised pets' table (its stat and energy). */
  movers?: ReadonlyMap<number, Pick<WebMover, 'name'>>;
  pets?: WebPets;
  /** 2026-11-10: the set jewels' stats (`data/ultimate.json`); none without the catalog. */
  ultimate?: WebUltimate;
}

// ---- colours (dwItemColor[FIRST_TC], :533-595) ---------------------------------------------------------------------

const NAME0 = 0x2e70a9;
const NAME1 = 0x005d00;
const NAME3 = 0x7f00ff;
const GENERAL = 0x000000;
const PIERCING = 0xb200ff;
const TIME = 0x00c800;
const NOT_USE = 0xff4200;
const AWAKENING = 0x0000ff;
const BLESSING = 0x0000ff;
const RED = 0xff0000;
const SET_ITEM0 = 0xb2b2b2;
const SET_ITEM1 = 0x0000cc;
const SET_EFFECT = 0xff9d00;
/** 2026-11-09 (pets R2): dwResistSM and dwResistSM1 (:558-559), PutPetInfo's grade and bonus lines. */
const RESIST_SM = 0x009e00;
const RESIST_SM1 = 0xff0000;
/** 2026-11-10: dwAddedOpt7 (:581), PutAddedOpt's lines (`__EXT_PIERCING`, :5276-5277). */
const ADDED_OPT = 0xff0000;
/** PutAddedOpt's DSTs, `nAddedOptDST` (:5205-5213): HP, ATK, DEF, steal HP, PvP damage, STR, STA, DEX, INT; the 4th and 5th in %. */
const ADDED_OPT_DSTS: readonly number[] = [35, 83, 26, 81, 80, 1, 4, 2, 3];
const ADDED_OPT_RATES: ReadonlySet<number> = new Set([81, 80]);
/** The spaces before an Ultimate item's name, room for Icon_Ultimate.dds (PutItemName, :4597-4600). */
const ULTIMATE_NAME_ROOM = '             ';
/** dwEffective0..3: the min~max numbers by the refine multiplier (:5047-5056). */
const EFFECTIVE = [0x000000, 0x00ff00, 0xff0000, 0x808080] as const;

// ---- the DST names (g_DstString, :4338-4451, without __NEWWPN1024) and IsDst_Rate (:4453-4518) --------------------

/** [dst, TID, rate]: generated from the C++ tables; a DST listed twice keeps its first entry, as FindDstString does. */
const DST_TABLE: ReadonlyArray<readonly [number, string, boolean]> = [
  [1, 'TID_TOOLTIP_STR', false], [2, 'TID_TOOLTIP_DEX', false], [3, 'TID_TOOLTIP_INT', false], [4, 'TID_TOOLTIP_STA', false],
  [11, 'TID_TOOLTIP_SPEED', true], [12, 'TID_TOOLTIP_ABILITYMIN', false], [13, 'TID_TOOLTIP_ABILITYMAX', false],
  [24, 'TID_TOOLTIP_ATKSPEED', true], [26, 'TID_TOOLTIP_DEFENCE', false], [27, 'TID_TOOLTIP_DEFMAGIC', false],
  [28, 'TID_TOOLTIP_DEFELECTRICITY', false], [10002, 'TID_TOOLTIP_DEFALLELEMETAL', false], [30, 'TID_TOOLTIP_DEFFIFE', false],
  [31, 'TID_TOOLTIP_DEFWIND', false], [32, 'TID_TOOLTIP_DEFWATER', false], [33, 'TID_TOOLTIP_DEFEARTH', false],
  [35, 'TID_TOOLTIP_MAXHP', false], [36, 'TID_TOOLTIP_MAXMP', false], [37, 'TID_TOOLTIP_MAXFP', false],
  [38, 'TID_TOOLTIP_HP', false], [39, 'TID_TOOLTIP_MP', false], [40, 'TID_TOOLTIP_FP', false],
  [41, 'TID_TOOLTIP_HPRECOVERY', false], [42, 'TID_TOOLTIP_MPRECOVERY', false], [43, 'TID_TOOLTIP_FPRECOVERY', false],
  [10007, 'TID_TOOLTIP_HPRECOVERYRATE', true], [10008, 'TID_TOOLTIP_MPRECOVERYRATE', true],
  [10009, 'TID_TOOLTIP_FPRECOVERYRATE', true], [10012, 'TID_TOOLTIP_ALL_RECOVERY', false],
  [10013, 'TID_TOOLTIP_ALL_RECOVERY_RATE', true], [44, 'TID_TOOLTIP_KILL_HP', false], [45, 'TID_TOOLTIP_KILL_MP', false],
  [46, 'TID_TOOLTIP_KILL_FP', false], [10014, 'TID_TOOLTIP_KILL_ALL', false], [10015, 'TID_TOOLTIP_KILL_HP_RATE', true],
  [10016, 'TID_TOOLTIP_KILL_MP_RATE', true], [10017, 'TID_TOOLTIP_KILL_FP_RATE', true],
  [10018, 'TID_TOOLTIP_KILL_ALL_RATE', true], [10019, 'TID_TOOLTIP_ALL_DEC_RATE', true], [47, 'TID_TOOLTIP_HITRATE', true],
  [63, 'TID_TOOLTIP_CHRDMG', false], [64, 'TID_TOOLTIP_CHRSTATE', false], [65, 'TID_TOOLTIP_PARRY', false],
  [66, 'TID_TOOLTIP_ATKPOWER', true], [68, 'TID_TOOLTIP_JUMPING', false], [14, 'TID_GAME_TOOLTIP_BLOCK', true],
  [8, 'TID_GAME_TOOLTIP_BLOCKRANGE', true], [10003, 'TID_GAME_TOOLTIPALLSTAT', false],
  [52, 'TID_TOOLTIP_DST_HP_MAX_RATE', true], [62, 'TID_GAME_TOOLTIPCONDITIONRATE', false],
  [72, 'TID_TOOLTIP_DST_ADJDEF_RATE', true], [53, 'TID_TOOLTIP_DST_MP_MAX_RATE', true], [54, 'TID_TOOLTIP_DST_FP_RATE', true],
  [9, 'TID_TOOLTIP_DST_CRITICAL_RATE', true], [55, 'TID_TOOLTIP_DST_CHR_WEAEATKCHANGE', false],
  [15, 'TID_TOOLTIP_DST_MASTRY_EARTH', true], [17, 'TID_TOOLTIP_DST_MASTRY_FIRE', true],
  [18, 'TID_TOOLTIP_DST_MASTRY_WATER', true], [19, 'TID_TOOLTIP_DST_MASTRY_ELECTRICITY', true],
  [20, 'TID_TOOLTIP_DST_MASTRY_WIND', true], [29, 'TID_TOOLTIP_DST_REFLECT_DAMAGE', true],
  [73, 'TID_TOOLTIP_DST_MP_DEC_RATE', true], [74, 'TID_TOOLTIP_DST_FP_DEC_RATE', true],
  [75, 'TID_TOOLTIP_DST_SPELL_RATE', true], [76, 'TID_TOOLTIP_DST_CAST_CRITICAL_RATE', true],
  [77, 'TID_TOOLTIP_DST_CRITICAL_BONUS', true], [5, 'TID_TOOLTIP_DST_YOY_DMG', false], [6, 'TID_TOOLTIP_DST_BOW_DMG', false],
  [21, 'TID_TOOLTIP_DST_KNUCKLE_DMG', false], [25, 'TID_TOOLTIP_DST_SWD_DMG', false], [34, 'TID_TOOLTIP_DST_AXE_DMG', false],
  [51, 'TID_TOOLTIP_ATTACKSPEED_RATE', true], [56, 'TID_TOOLTIP_DST_DMG_GET', true], [22, 'TID_TOOLTIP_DST_DMG_GET', false],
  [67, 'TID_TOOLTIP_DST_EXPERIENCE', true], [81, 'TID_TOOLTIP_DST_MELEE_STEALHP', false],
  [79, 'TID_TOOLTIP_DST_MONSTER_DMG', true], [80, 'TID_TOOLTIP_DST_PVP_DMG', true], [82, 'TID_TOOLTIP_DST_HEAL', false],
  [83, 'TID_TOOLTIP_ATKPOWER_VALUE', false], [85, 'TID_TOOLTIP_DST_ONEHANDMASTER_DMG', false],
  [86, 'TID_TOOLTIP_DST_TWOHANDMASTER_DMG', false], [87, 'TID_TOOLTIP_DST_YOYOMASTER_DMG', false],
  [88, 'TID_TOOLTIP_DST_BOWMASTER_DMG', false], [89, 'TID_TOOLTIP_DST_KNUCKLEMASTER_DMG', false],
  [90, 'TID_TOOLTIP_DST_HAWKEYE', true], [91, 'TID_TOOLTIP_DEFMAGIC_RATE', true], [92, 'TID_TOOLTIP_DST_GIFTBOX', false],
  [10004, 'TID_TOOLTIP_DST_HPDMG_UP', false], [10005, 'TID_TOOLTIP_DST_DEFHITRATE_DOWN', true],
  [93, 'TID_TOOLTIP_RESTPOINT_RATE', true], [7, 'TID_GAME_TOOLTIP_ATTACKRANGE4', false],
  [16, 'TID_GAME_TOOLTIP_MOVEMENT1', false], [61, 'TID_GAME_TOOLTIP_IMMUNITY1', false],
];
const DST_NAMES = new Map<number, string>();
for (const [dst, tid] of DST_TABLE) if (!DST_NAMES.has(dst)) DST_NAMES.set(dst, tid);
const DST_RATES: ReadonlySet<number> = new Set(DST_TABLE.filter(([, , rate]) => rate).map(([dst]) => dst));

const DST_STR = 1;
const DST_DEX = 2;
const DST_INT = 3;
const DST_STA = 4;
const DST_ATTACKSPEED = 24;
const DST_STAT_ALLUP = 10003;

/** `IsDst_Rate`: the DST's value is a percentage. */
export const isDstRate = (dst: number): boolean => DST_RATES.has(dst);
/** 2026-11-11: the TID of a DST's name (`GetDSTStringId`), for the item NPC windows. */
export const dstTid = (dst: number): string | undefined => DST_NAMES.get(dst);

// ---- item kinds and the rest of the constants -------------------------------------------------------------------------

const IK1_WEAPON = 1;
const IK1_ARMOR = 2;
const IK2_WEAPON_DIRECT = 2;
const IK2_WEAPON_MAGIC = 3;
const IK2_JEWELRY = 13;
const IK2_SYSTEM = 19;
const IK3_SHIELD = 16;
const IK3_ELECARD = 37;
const IK3_PET = 100;
const IK3_EGG = 120;
const IK3_VIS = 138;
/** `NULL_ID`: a `dwReferTarget` or `dwDestParam` of none. */
const NULL_ID = 0xffffffff;
const GEAR_KINDS: ReadonlySet<number> = new Set([2, 3, 7, 8, 9, 10, 22]); // WEAPON_*, ARMOR, ARMORETC, CLOTH, CLOTHETC, BLINKWING
const MEDICINE_KINDS: ReadonlySet<number> = new Set([11, 12, 14]); // REFRESHER, POTION, FOOD
/** `ExpUpItem`'s column (Project.cpp:5163-5201): the weapons, then helmet, suit, gauntlet, boots, shield. */
const EXP_UP_COLUMN = new Map<number, number>([
  [2, 0], [4, 0], [6, 0], [3, 0], [5, 0], [7, 0], [11, 0], [12, 0], [36, 0], // SWD CHEERSTICK WAND AXE KNUCKLE STAFF YOYO BOW COLLECTER
  [17, 1], [18, 2], [19, 3], [20, 4], [16, 5], // HELMET SUIT GAUNTLET BOOTS SHIELD
]);
/** `expUpitem` of expTable.inc (lines 557-571): the percent a refine of +0 to +10 adds to min~max, by column. */
const EXP_UP_ITEM: ReadonlyArray<ReadonlyArray<number>> = [
  [0, 2, 4, 6, 8, 10, 13, 16, 19, 21, 24],
  [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20],
];
/** `Setitem` of expTable.inc (lines 818-831): the set +N bonus, hit %, block %, max HP %, add magic, all stats. */
// 2026-12-03: also the Character window's combat rows (sim/combatStats.ts `wornGearParams`)
export const SET_ENCHANT: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [25, 15, 0, 15, 0], [50, 15, 0, 20, 0], [50, 15, 25, 25, 5],
  [100, 30, 25, 30, 5], [100, 30, 25, 35, 5], [150, 50, 50, 40, 10], [150, 50, 50, 45, 10], [225, 75, 100, 50, 15],
];
/** The four parts whose lowest refine is the set +N (`GetSetItemClient`, Mover.cpp:8732-8748): suit, hands, feet, cap. */
const SET_ENCHANT_PARTS = [2, 4, 5, 6] as const;
/** `GetRandomOptionKind` (randomoption.cpp:112-149): the parts awakened, and the fashion parts blessed. */
const AWAKENING_PARTS: ReadonlySet<number> = new Set([2, 10, 11, 4, 5, 6]);
const BLESSING_PARTS: ReadonlySet<number> = new Set([27, 8, 26, 28, 29]);
/** `m_byFlag`: `expired` 0x01, `binds` 0x02. */
const FLAG_EXPIRED = 0x01;
const FLAG_BINDS = 0x02;
/** `IP_FLAG_EQUIP_BIND` (prop.dwFlag): soul-linked once worn. */
const IP_FLAG_EQUIP_BIND = 0x04;
/** The two materials the "binds" prefix skips (II_GEN_MAT_ORICHALCUM01_1, II_GEN_MAT_MOONSTONE_1). */
const BIND_PREFIX_SKIPPED: ReadonlySet<number> = new Set([2082, 2083]);
/** 2026-11-09 (pets R2): II_SYS_SYS_SCR_PET_FEED_POCKET and II_SYS_SYS_FEED_01 (defineItem.h:3939, :3941), BUFF_ITEM. */
const PET_FEED_POCKET = 21035;
const PET_FEED = 21037;
const BUFF_ITEM = 0;
/** II_SYS_SYS_SCR_SEALCHARACTER: no socket count on its name line. */
const SEAL_CHARACTER = 26476;
/** 2026-11-15: IK3_CLOAK, and the guild war's dragon cloaks (II_ARM_S_CLO_CLO_DRAGON1-4), which keep their own name. */
const IK3_CLOAK = 24;
const DRAGON_CLOAKS: ReadonlySet<number> = new Set([4703, 4704, 4705, 4706]);
/** 2026-11-15: II_GEN_WARP_COUPLERING, II_GEN_WARP_COUPLERING01, II_GEN_WARP_WEDDING_BAND (PutCommand, :6168-6169). */
const COUPLE_RINGS: ReadonlySet<number> = new Set([3600, 3601, 18186]);
/** 2026-11-15: II_SYS_SYS_SCR_PERIN costs PERIN_VALUE (Resource/define.h:264) in a shop (PutItemGold, :5707-5708). */
const PERIN = 26456;
const PERIN_VALUE = 100000000;
/** 2026-11-15: TID_GAME_TAX_RATE's colour (`prj.GetTextColor`, textClient.inc 0xff808080), the "Before tax price" line. */
const TAX_LINE = 0x808080;
/** 2026-11-15: the feed pocket's time while it is on (`D3DCOLOR_XRGB( 255, 20, 20 )`, :5479). */
const POCKET_TIME_ON = 0xff1414;
/** custom (owner 2026-12-08): the pet feed's VIP line. */
const VIP_LINE = 0xc88200;
/** `m_bItemResist` (SAI79): the element names. */
const ELEMENTS = new Map<number, string>([
  [1, 'TID_UPGRADE_FIRE'], [2, 'TID_UPGRADE_WATER'], [3, 'TID_UPGRADE_ELECTRICITY'], [4, 'TID_UPGRADE_WIND'], [5, 'TID_UPGRADE_EARTH'],
]);
/** PutBaseResist's lines, in its order (electricity, fire, water, wind, earth), as `resists` holds them. */
const RESIST_TEXTS = [
  'TID_GAME_TOOLTIP_ELEC_RES', 'TID_GAME_TOOLTIP_FIRE_RES', 'TID_GAME_TOOLTIP_WATER_RES', 'TID_GAME_TOOLTIP_WIND_RES',
  'TID_GAME_TOOLTIP_EARTH_RES',
] as const;
/** PutJob's texts: jobs 0-15, then the masters 16-23 and the heroes 24-31. */
const JOB_TEXTS = [
  'TID_GAME_TOOLTIP_REGVANG', 'TID_GAME_TOOLTIP_REGMERSER', 'TID_GAME_TOOLTIP_ACRO', 'TID_GAME_TOOLTIP_ASSIST',
  'TID_GAME_TOOLTIP_MAG', 'TID_GAME_TOOLTIP_PUPPET', 'TID_GAME_TOOLTIP_KNIGHT', 'TID_GAME_TOOLTIP_BLADE',
  'TID_GAME_TOOLTIP_JASTER', 'TID_GAME_TOOLTIP_RANGER', 'TID_GAME_TOOLTIP_RINGMAS', 'TID_GAME_TOOLTIP_BILLPOS',
  'TID_GAME_TOOLTIP_PSYCHIKEEPER', 'TID_GAME_TOOLTIP_ELEMENTOR', 'TID_GAME_TOOLTIP_GATE', 'TID_GAME_TOOLTIP_DOPPLER',
  ...['KNIGHT', 'BLADE', 'JESTER', 'RANGER', 'RINGMASTER', 'BILLPOSTER', 'PSYCHIKEEPER', 'ELEMENTOR'].map((job) => `TID_GAME_TOOLTIP_${job}_MASTER`),
  ...['KNIGHT', 'BLADE', 'JESTER', 'RANGER', 'RINGMASTER', 'BILLPOSTER', 'PSYCHIKEEPER', 'ELEMENTOR'].map((job) => `TID_GAME_TOOLTIP_${job}_HERO`),
];

// ---- the awakening (m_iRandomOptItemId, randomoption.cpp) -------------------------------------------------------------

const AWAKE_SAFE_FLAG = 1n << 61n;
const LEVEL_DOWN_5 = 1n << 62n;
const LEVEL_DOWN_10 = 1n << 63n;
const MAX_RANDOM_OPTION = 3;

const unsigned = (raw: bigint): bigint => BigInt.asUintN(64, raw);

/** The options counted from the first, up to the first empty one; the safe flag is not cleared (GetViewRandomOptionSize). */
function viewOptionCount(raw: bigint): number {
  const bits = unsigned(raw);
  let n = 0;
  while (n < MAX_RANDOM_OPTION && ((bits >> BigInt(8 + 18 * n)) & 0x3ffffn) !== 0n) n++;
  return n;
}

/** `GetRandomOptionSize` (:171-197): 0 when the safe flag is set. */
export function optionCount(raw: bigint): number {
  return (unsigned(raw) & AWAKE_SAFE_FLAG) !== 0n ? 0 : viewOptionCount(raw);
}

/**
 * 2026-12-03: what `SetDestParamRandomOptExtension` (Mover.cpp:9211-9222) adds of an item's awakening: the options
 * `GetRandomOptionSize` counts (none with the safe flag), each `GetParam`'s DST and value.
 */
export function awakeningParams(raw: bigint | undefined): Array<{ dst: number; adj: number }> {
  const params: Array<{ dst: number; adj: number }> = [];
  if (raw === undefined) return params;
  for (let i = 0; i < optionCount(raw); i++) {
    const option = awakeningOption(raw, i);
    if (option !== null) params.push(option);
  }
  return params;
}

/** `GetParam` (:151-169): option `i`'s DST (7 bits) and value, or null when its DST is 0. */
export function awakeningOption(raw: bigint, i: number): { dst: number; adj: number } | null {
  const n = Number(BigInt.asIntN(32, BigInt.asIntN(64, raw) >> BigInt(8 + 18 * i)));
  let adj = n & 0x1ff;
  if ((n & 0x200) !== 0) adj = -adj;
  const dst = (n >> 10) & 0x7f;
  return dst > 0 ? { dst, adj } : null;
}

/** `CItemElem::GetLevelDown` (Item.cpp:645-663): -10, -5 or 0, from bits 63 and 62 (63 first). */
export function levelDown(raw: bigint | undefined): number {
  if (raw === undefined) return 0;
  const bits = unsigned(raw);
  if ((bits & LEVEL_DOWN_10) !== 0n) return -10;
  if ((bits & LEVEL_DOWN_5) !== 0n) return -5;
  return 0;
}

/** One option as `PutAwakeningBlessing` words it (:4719-4830); Attack Speed's ends in a space, as Neuz's. */
function awakeningLine(opt: { dst: number; adj: number }, dstName: (dst: number) => string): string {
  const sign = opt.adj > 0 ? '+' : '-';
  return isDstRate(opt.dst)
    ? `${dstName(opt.dst)} ${sign}${Math.abs(rateValue(opt.dst, opt.adj))}%${opt.dst === DST_ATTACKSPEED ? ' ' : ''}`
    : `${dstName(opt.dst)} ${sign}${Math.abs(opt.adj)}`;
}

/**
 * custom (owner 2026-11-19, the Awaken window): the item's awakening options, a trimmed line each, worded as the tooltip's
 * (the options under the Awakening Protection flag included, as the tooltip shows them struck through).
 */
export function awakeningLines(raw: bigint | undefined, texts: TooltipData['texts']): string[] {
  if (raw === undefined) return [];
  const dstName = (dst: number): string => texts.get(DST_NAMES.get(dst) ?? '')?.text ?? '';
  const lines: string[] = [];
  for (let i = 0; i < viewOptionCount(raw); i++) {
    const opt = awakeningOption(raw, i);
    if (opt !== null) lines.push(awakeningLine(opt, dstName).trim());
  }
  return lines;
}

/** custom (owner 2026-11-19): `GetRandomOptionKind( item ) == eAwakening`: a suit, weapon, shield, gloves, boots or helmet. */
export const isAwakenable = (prop: Pick<WebItemProp, 'part'>): boolean => AWAKENING_PARTS.has(prop.part);

/** custom (owner 2026-11-19): the item has awakening options, or the Awakening Protection flag (the server counts both). */
export const isAwakened = (raw: bigint | undefined): boolean =>
  raw !== undefined && (viewOptionCount(raw) > 0 || (unsigned(raw) & AWAKE_SAFE_FLAG) !== 0n);

// ---- jobs (CMover::IsInteriorityJob, MoverParam.cpp:409-458; JTYPE_*) --------------------------------------------------

const MAX_EXPERT = 6;
const MAX_PROFESSIONAL = 16;
const MAX_MASTER = 24;
/** `GetJobType`: JTYPE_BASE 0, EXPERT 1, PRO 2, MASTER 5, HERO 6. */
function jobType(job: number): number {
  if (job <= 0) return 0;
  if (job < MAX_EXPERT) return 1;
  if (job < MAX_PROFESSIONAL) return 2;
  if (job < MAX_MASTER) return 5;
  return 6;
}

/** The viewer can wear an item for `job`. */
function isInteriorityJob(viewerJob: number, job: number): boolean {
  if (job === 0 || job === viewerJob) return true;
  const type = jobType(viewerJob);
  if (type === 2 && job > 0 && job < MAX_EXPERT && (job * 2 + 4 === viewerJob || job * 2 + 5 === viewerJob)) return true;
  if (type === 5) {
    if (job < MAX_EXPERT) return job * 2 + 14 === viewerJob || job * 2 + 15 === viewerJob;
    if (job < MAX_PROFESSIONAL) return job + 10 === viewerJob;
  }
  if (type === 6) {
    if (job < MAX_EXPERT) return job * 2 + 22 === viewerJob || job * 2 + 23 === viewerJob;
    if (job < MAX_PROFESSIONAL) return job + 18 === viewerJob;
    if (job < MAX_MASTER) return job + 8 === viewerJob;
  }
  return false;
}

// ---- formatting --------------------------------------------------------------------------------------------------------

/** C's `%+d`. */
const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

/** `GetNumberFormatEx` (xUtil.cpp:396-410): a comma every three digits. */
const withCommas = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** A value as the rate formats print it: ATTACKSPEED's is `adj / 2 / 10` (C integer division). */
export const rateValue = (dst: number, adj: number): number => (dst === DST_ATTACKSPEED ? Math.trunc(Math.trunc(adj / 2) / 10) : adj);

/** `CItemBase::GetCost` (Item.cpp:123-145): -1 without a cost; a refined item's goes up, in float32. */
function itemCost(prop: WebItemProp, option: number): number {
  if (prop.cost === undefined) return -1;
  if (option <= 0) return prop.cost;
  // (int)( dwCost + dwCost * ( 0.1f + opt * opt / 18.0f ) ), each step a float
  const cost = Math.fround(prop.cost);
  const rise = Math.fround(Math.fround(0.1) + Math.fround((option * option) / 18));
  return Math.trunc(Math.fround(cost + Math.fround(cost * rise)));
}

/** A bag item's sale price at an NPC shop, before and after the sales tax: a quarter (DWORD), less the tax; below 1 is 1. */
function saleOf(cost: number, taxed: TooltipTax | null): { sell: number; before: number } {
  let sell = Math.trunc((cost >>> 0) / 4);
  let before = sell;
  if (taxed !== null) sell -= Math.trunc(Math.fround(Math.fround(sell) * taxed.sales));
  if (sell < 1) sell = before = 1;
  return { sell, before };
}

/**
 * custom (owner 2026-11-29, bulk sell): one piece's sale price at an NPC shop, as the tooltip shows it (`PutItemGold`'s
 * TID_GAME_TOOLTIP_SHELLCOST2): `GetCost()` with the upgrade, a quarter, less the tax where the player stands. 0 without a
 * cost. OnSellItem (DPSrvr.cpp:13446) pays the same, times an event's shop factor (1 unless Event.lua says).
 */
export function shopSellPrice(prop: WebItemProp, abilityOption: number, tax: TooltipTax | null): number {
  const cost = itemCost(prop, abilityOption);
  if (cost === -1) return 0;
  return saleOf(cost, tax !== null && taxApplies(prop.id) ? tax : null).sell;
}

// ---- the builder --------------------------------------------------------------------------------------------------------

/** The lines of `item`'s tooltip (`MakeToolTipText`). `prop` is its row of propItem.txt. */
export function itemTooltip(item: InventoryItem, prop: WebItemProp, data: TooltipData, ctx: TooltipContext): TooltipLine[] {
  const lines: TooltipLine[] = [[]];
  const text = (tid: string): string => data.texts.get(tid)?.text ?? '';
  /** `CEditString::AddString`: a "\n" starts a new line. */
  const put = (value: string, color: number, style: { bold?: boolean; strike?: boolean } = {}): void => {
    value.split('\n').forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part !== '') lines.at(-1)!.push({ text: part, color, ...(style.bold ? { bold: true } : {}), ...(style.strike ? { strike: true } : {}) });
    });
  };
  const format = (tid: string, ...values: Array<string | number>): string => {
    let at = 0;
    return text(tid).replace(/%(?:\.\d+)?[ds]/g, () => String(values[at++] ?? ''));
  };
  const dstName = (dst: number): string => text(DST_NAMES.get(dst) ?? '');
  const option = item.abilityOption ?? 0;
  const flag = item.flag ?? 0;
  const viewer = ctx.viewer;
  const now = ctx.now ?? 0;
  /** 2026-11-15: `m_dwKeepTime` as an end: the one given, else `now + t` of the seconds it came with; 0 for none. */
  const keepEnd = ctx.keepEnd ?? (item.keepTime !== undefined ? now + item.keepTime : 0);

  // 2026-11-15: a comparison tooltip's first line (PutEquipItemText, :7709-7714): "[ %s ]\n", bold, black
  if (ctx.equipped === true) put(`[ ${text('TID_GAME_EQUIPED_ITEM')} ]\n`, GENERAL, { bold: true });

  // 1-2. PutItemName and PutItemAbilityPiercing (:4538-4640)
  const nameColor = prop.referStat1 === 2 ? NAME3 : prop.referStat1 === 1 || prop.referStat1 === 3 ? NAME1 : NAME0;
  let name = prop.name;
  // 2026-11-15: a cloak of a guild the guild list knows, not a dragon cloak: "<guild> Guild Cloak" (:4575-4588)
  const guild = prop.kind3 === IK3_CLOAK && (item.guildId ?? 0) !== 0 ? ctx.guildName?.(item.guildId!) : undefined;
  if (guild !== undefined && !DRAGON_CLOAKS.has(prop.id)) name = format('TID_GUILD_CLOAK', guild);
  if ((flag & FLAG_BINDS) !== 0 && !BIND_PREFIX_SKIPPED.has(prop.id) && prop.flag !== IP_FLAG_EQUIP_BIND) {
    name = `${text('TID_GAME_TOOLTIP_ITEM_BINDS')} ${name}`;
  }
  put(isUltimate(prop) ? `${ULTIMATE_NAME_ROOM}${name}` : name, nameColor, { bold: true });
  if (option !== 0) put(` ${signed(option)}`, nameColor, { bold: true });
  const sockets = item.piercing ?? [];
  if (sockets.length > 0 && prop.id !== SEAL_CHARACTER) {
    put(`    (${sockets.filter((card) => card !== 0).length}/${sockets.length})`, PIERCING);
  }

  // 3. PutPetKind (:7611-7638)
  putPetKind();

  // 4. the equip-bind line (:6586-6595), in the TID's colour
  if (((prop.flag ?? 0) & IP_FLAG_EQUIP_BIND) !== 0) {
    put(`\n${text((flag & FLAG_BINDS) !== 0 ? 'TID_TOOLTIP_EQUIPBIND_AFTER' : 'TID_TOOLTIP_EQUIPBIND_BEFORE')}`, RED);
  }

  // 5. PutWeapon (:6151-6170)
  if (prop.kind3 !== IK3_SHIELD && prop.handed !== -1) {
    put(`\n${prop.handed === 1 ? text('TID_GAME_TOOLTIP_ONEHANDWEAPON') : prop.handed === 2 ? text('TID_GAME_TOOLTIP_TWOHANDWEAPON') : ''}`, GENERAL);
  }

  // 6. PutSex (:5984-5999)
  if (prop.sex !== undefined) {
    const color = viewer === null || viewer.sex === prop.sex ? GENERAL : NOT_USE;
    put(`\n${text(prop.sex === 0 ? 'TID_GAME_TOOLTIP_SEXMALE' : 'TID_GAME_TOOLTIP_SEXFEMALE')}`, color);
  }

  // 7. by dwItemKind2 (:6599-6693)
  const putDst = (dst: number, adj: number, color: number, literalPlus: boolean): void => {
    if (isDstRate(dst)) put(`\n${dstName(dst)}${signed(rateValue(dst, adj))}%`, color);
    else put(`\n${dstName(dst)}${literalPlus ? `+${adj}` : signed(adj)}`, color);
  };
  const baseItemOpt = (): void => {
    // PutBaseItemOpt (:5100-5179): the prop's three stats, then an accessory's of its refine
    const stats = prop.destParams.map((dst, i) => ({ dst, adj: prop.adjParams[i] ?? 0 }));
    const accessory = data.itemEtc?.accessories.get(prop.id)?.[option] ?? [];
    for (const { dst, adj } of [...stats, ...accessory]) {
      if (dst === -1) continue;
      if (dst === DST_STAT_ALLUP) {
        for (const each of [DST_STR, DST_DEX, DST_INT, DST_STA]) put(`\n${dstName(each)}${signed(adj)}`, GENERAL);
      } else {
        putDst(dst, adj, GENERAL, false);
      }
    }
  };
  if (GEAR_KINDS.has(prop.kind2)) {
    putMinMax();
    // PutItemSpeed (:4704-4716)
    if ((prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC) && prop.attackSpeed !== -1) {
      put('\n', GENERAL);
      put(format('TID_GAME_TOOLTIP_ATTACKSPEED', text(attackSpeedText(prop.attackSpeed))), GENERAL);
    }
    // PutItemResist (:4642-4702)
    if (prop.kind3 === IK3_ELECARD || ((item.resistOption ?? 0) !== 0 && (prop.kind1 === IK1_WEAPON || prop.kind1 === IK1_ARMOR))) {
      const element = text(ELEMENTS.get(item.resist ?? 0) ?? '');
      if (prop.kind1 === IK1_WEAPON || prop.kind1 === IK1_ARMOR) {
        if (element !== '') put(`\n${element}${signed(item.resistOption ?? 0)}`, GENERAL);
      } else {
        put(`\n${element} Lv${prop.itemLevel ?? -1}`, GENERAL);
      }
    }
    // PutBaseResist (:5641-5674)
    (prop.resists ?? []).forEach((value, i) => {
      if (value !== 0) put(`\n${format(RESIST_TEXTS[i]!, value)}`, GENERAL);
    });
    baseItemOpt();
    putEnchantOpt();
  } else if (MEDICINE_KINDS.has(prop.kind2)) {
    putMedicine(prop.destParams[0] ?? -1, prop.adjParams[0] ?? -1);
    putMedicine(prop.destParams[1] ?? -1, prop.adjParams[1] ?? -1);
  } else if (prop.kind2 === IK2_JEWELRY) {
    baseItemOpt();
  } else if (prop.kind2 === IK2_SYSTEM && prop.kind3 === IK3_VIS) {
    putNeededVis(); // 2026-11-09 (pets B1)
    baseItemOpt();
  }

  // 9. 2026-11-09 (pets B1): PutVisPetInfo (:6715-6718)
  if (isVisPet(item, prop)) {
    const pet = ctx.visPet ?? { piercing: item.piercing ?? [], ends: [] };
    for (const line of visPetInfo(pet, data, ctx.now ?? 0)) put(`\n${line.text}`, line.color);
  }

  // 10. 2026-11-15: PutCoolTime (:5814-5831): while the item's group waits, its minutes and seconds, `(end - now + 500)
  // / 1000` (`CTimeSpan::GetMinutes`, the minutes within the hour); a ticking clock, so mm:ss as V15 has it
  if ((ctx.cooldownLeft ?? 0) > 0) {
    const seconds = Math.trunc((ctx.cooldownLeft! + 500) / 1000);
    const two = (n: number): string => String(n).padStart(2, '0');
    put('\n', GENERAL);
    put(format('TID_TOOLTIP_COOLTIME', two(Math.trunc(seconds / 60) % 60), two(seconds % 60)), GENERAL);
  }

  // 12. PutKeepTime's duration (:5846-5869), then the item's own time left (2026-11-15; a vis's since 2026-11-09).
  // 2026-11-14 (the owner): the seconds as `formatDuration` ("1d1h"), not TID_TOOLTIP_DATE's "%d Day(s) %d Hr(s) ..."
  if (prop.circleTime !== undefined) {
    put('\n', TIME);
    if (prop.circleTime === 1) {
      put(text('TID_GAME_COND_USE'), TIME);
    } else {
      put(`${text('TID_TOOLTIP_ITEMTIME')} : `, TIME);
      put(formatDuration(prop.circleTime), TIME);
    }
  }
  putKeepTime();

  // 13. PutJob (:6001-6116)
  if (prop.job !== undefined) {
    const color = viewer === null || isInteriorityJob(viewer.job, prop.job) ? GENERAL : NOT_USE;
    put(`\n${prop.job >= 0 && prop.job < JOB_TEXTS.length ? text(JOB_TEXTS[prop.job]!) : ''}`, color);
  }

  // 14. PutLevel (:6118-6149), with the awakening's level-down
  if (prop.limitLevel !== undefined) {
    const down = levelDown(item.randomOption);
    let usable = true;
    if (viewer !== null) {
      const own = jobType(viewer.job);
      const above = own >= 5 && own > jobType(prop.job ?? viewer.job);
      usable = above || viewer.level >= Math.max(0, prop.limitLevel + down);
    }
    put(`\n${format('TID_GAME_TOOLTIP_REQLEVEL', prop.limitLevel)}`, usable ? GENERAL : NOT_USE);
    if (down !== 0) put(`(${down})`, NOT_USE);
  }

  // 15. PutCommand (:6160-6195): 2026-11-15, a carved couple ring names the partner its m_iRandomOptItemId holds
  if (prop.description) {
    const partner = COUPLE_RINGS.has(prop.id) && (item.randomOption ?? 0n) > 0n ? Number(BigInt.asUintN(32, item.randomOption!)) : 0;
    const description = partner !== 0 ? format('TID_ITEM_COUPLERING_DESC', ctx.playerName?.(partner) ?? '') : prop.description;
    put(`\n${format('TID_ITEM_INFO', description)}`, GENERAL);
  }

  // 16. PutItemGold (:5676-5824): m_fShopCost, m_fShopBuyRate and m_fShopSellRate are 1.0 until the server says.
  // 2026-11-15: the tax where the player stands (`CTax::IsApplyTaxRate`), and the "Before tax price" line after it
  const cost = itemCost(prop, option);
  const taxed = ctx.tax !== undefined && ctx.tax !== null && taxApplies(prop.id) ? ctx.tax : null;
  const beforeTax = (value: number): void => put(`\n${format('TID_GAME_TAX_RATE', withCommas(value))}`, TAX_LINE);
  if (ctx.buybackPrice !== undefined) {
    // custom (owner 2026-12-01): the Buyback tab's price, the World's (1.25x what the sale paid), V15's "Price : %s"
    put(`\n${format('TID_GAME_TOOLTIP_COST2', withCommas(ctx.buybackPrice))}`, GENERAL);
  } else if (ctx.flag === 'shop' && cost !== -1) {
    // 2026-11-15: a chip vendor's price, GetChipCost (dwReferValue1, -1 for none: then 1, as `nCost <= 0` gives)
    const chips = ctx.chipVendor === true;
    // 2026-11-19 (VIP perks): a VIP's penya price (OnBuyItem with patch 2026-11-19-vip-perks); the tax stays on the full one
    let price = chips ? (prop.referValue1 ?? -1) : vipShopPrice(cost, Math.max(1, Math.trunc((cost >>> 0) / 4)), prop.id, ctx.vipLevel ?? 0);
    let before = price;
    if (!chips && taxed !== null) price += Math.trunc(Math.fround(Math.fround(cost) * taxed.purchase));
    if (prop.id === PERIN) price = PERIN_VALUE;
    if (price <= 0) price = before = 1;
    const unit = chips ? ` ${text('TID_GAME_REDCHIP')}` : '';
    put(`\n${format('TID_GAME_TOOLTIP_COST2', withCommas(price))}${unit}`, GENERAL);
    if (!chips && taxed !== null) beforeTax(before);
  } else if (ctx.flag === 'inventory' && ctx.shopOpen === true && cost !== -1) {
    // a quarter (DWORD), less the sales tax (`(DWORD)( dwCostTem * rate )`); below 1 is 1, before tax too
    const { sell, before } = saleOf(cost, taxed);
    put(`\n${format('TID_GAME_TOOLTIP_SHELLCOST2', withCommas(sell))}`, GENERAL);
    if (taxed !== null) beforeTax(before);
  } else if (ctx.flag === 'vendor' && ctx.vendorCost !== undefined) {
    // 2026-11-10: a personal shop's slot (`flag == APP_VENDOR`, WndManager.cpp:5809-5822): its own price
    put(ctx.vendorCurrency ? `\nPrice: ${priceText(ctx.vendorCost, ctx.vendorCurrency)}`
      : `\n${format('TID_GAME_TOOLTIP_SHELLCOST2', withCommas(ctx.vendorCost >>> 0))}`, GENERAL);
  }

  // 17. PutSetItemOpt (:4941-4993)
  const set = data.itemEtc?.setOf.get(prop.id);
  if (set !== undefined) {
    const wornPiece = (elem: { itemId: number; part: number }): boolean => {
      const worn = ctx.worn?.(elem.part);
      return worn !== undefined && worn.itemId === elem.itemId && ((worn.flag ?? 0) & FLAG_EXPIRED) === 0;
    };
    const count = set.elems.filter(wornPiece).length;
    put(`\n\n${set.name} (${count}/${set.elems.length})`, GENERAL);
    for (const elem of set.elems) put(`\n   ${data.itemProps.get(elem.itemId)?.name ?? ''}`, wornPiece(elem) ? SET_ITEM1 : SET_ITEM0);
    const effect = (dst: number, adj: number, label: string): string => (isDstRate(dst) ? `${label}${signed(rateValue(dst, adj))}%` : `${label} +${adj}`);
    if (ctx.setTiers === true) {
      for (const row of set.avail) {
        put(effect(row.dst, row.adj, `\n${text('TID_TOOLTIP_SET')} (${row.count}/${set.elems.length}): ${dstName(row.dst)}`), row.count <= count ? SET_EFFECT : SET_ITEM0);
      }
    }
    // GetItemAvail( &a, nEquiped, TRUE ): every row the pieces worn reach, added up by DST in first-seen order
    const sums = new Map<number, number>();
    for (const row of ctx.setTiers === true ? [] : set.avail) {
      if (row.count > count) break;
      sums.set(row.dst, (sums.get(row.dst) ?? 0) + row.adj);
    }
    for (const [dst, adj] of sums) put(effect(dst, adj, `\n${text('TID_TOOLTIP_SET')}: ${dstName(dst)}`), SET_EFFECT);
  }

  // 18-19. 2026-11-09 (pets R2): PutPetInfo for a raised pet and PutPetFeedPocket for the feed pocket (:6730-6733) each
  // empty what came before (`pEdit->Empty()`); the steps after them add to theirs
  if (prop.kind3 === IK3_EGG && item.pet !== undefined) {
    lines.splice(0, lines.length, []);
    putPetInfo(item.pet);
  }
  if (prop.id === PET_FEED_POCKET) {
    lines.splice(0, lines.length, []);
    putPetFeedPocket();
  }

  // 20. PutPiercingOpt (:4862-4887): the cards' stats added up by DST, in first-seen order
  if (data.itemEtc !== undefined && sockets.length > 0) {
    const sums = new Map<number, number>();
    for (const card of sockets) {
      for (const { dst, adj } of data.itemEtc.piercing.get(card) ?? []) sums.set(dst, (sums.get(dst) ?? 0) + adj);
    }
    for (const [dst, adj] of sums) putDst(dst, adj, PIERCING, true);
  }

  // 21. PutAwakeningBlessing (:4719-4830)
  putAwakening();

  // 22. PutAddedOpt (:5182-5284, called at :6744 for an Ultimate weapon): the set jewels' stats
  if (isUltimate(prop)) {
    for (const [dst, value] of ultimateDestParams(item.ultimate ?? [], data.ultimate)) {
      if (!ADDED_OPT_DSTS.includes(dst) || dstName(dst) === '') continue;
      put(`
${dstName(dst)}+${value}${ADDED_OPT_RATES.has(dst) ? '%' : ''}`, ADDED_OPT);
    }
  }

  // custom (owner 2026-12-08, "Make stat pets feeding easier for VIPs"): the pet feed's VIP line, the player's own level only
  if (prop.id === PET_FEED) {
    const vipLine = vipPetFeedLine(ctx.vipLevel ?? 0);
    if (vipLine !== null) put(`\n${vipLine}`, VIP_LINE);
  }

  return lines;

  function putMinMax(): void {
    // PutItemMinMax (:4995-5062): GetItemMultiplier (MoverAttack.cpp:2069-2097) and pow( opt, 1.5 ), in float32
    put('\n', GENERAL);
    if (prop.abilityMin === -1 || prop.abilityMax === -1 || prop.endurance === undefined) return;
    const ultimate = prop.referStat1 === 2 && (prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC);
    const upOption = ultimate ? 10 : option;
    const column = EXP_UP_COLUMN.get(prop.kind3);
    const up = column === undefined || upOption <= 0 || upOption > 10 ? 0 : EXP_UP_ITEM[Math.min(column, 1)]![upOption]!;
    const f = (flag & FLAG_EXPIRED) !== 0 ? 0 : Math.fround(Math.fround(100 + up) / 100);
    const bonus = option > 0 ? Math.trunc(Math.pow(option, 1.5)) : 0;
    const min = Math.trunc(Math.fround(prop.abilityMin * f)) + bonus;
    const max = Math.trunc(Math.fround(prop.abilityMax * f)) + bonus;
    const weapon = prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC;
    put(text(weapon ? 'TID_GAME_TOOLTIP_ATTACKRANGE2' : 'TID_GAME_TOOLTIP_DEFENSE_B'), GENERAL);
    const color = f >= 1 ? EFFECTIVE[0] : f >= 0.8 ? EFFECTIVE[1] : f >= 0.6 ? EFFECTIVE[2] : EFFECTIVE[3];
    put(` ${min} ~ ${max}`, color);
  }

  function putEnchantOpt(): void {
    // PutEnchantOpt (:4889-4939): the lowest refine of the four worn parts, shown on a worn one of them; 2026-11-17: for
    // another player, with APP_QUERYEQUIP (:4903-4907)
    if ((ctx.flag !== 'inventory' && ctx.flag !== 'queryEquip') || ctx.isWorn !== true
      || !(SET_ENCHANT_PARTS as readonly number[]).includes(prop.part)) return;
    let n = Infinity;
    for (const part of SET_ENCHANT_PARTS) n = Math.min(n, ctx.worn?.(part)?.abilityOption ?? 0);
    if (!(n > 0 && n <= 10)) return;
    const [hit, block, hp, magic, stats] = SET_ENCHANT[n - 1]!;
    if (hit > 0) put(`\n${text('TID_TOOLTIP_HITRATE')}+${hit}%`, GENERAL);
    if (block > 0) put(`\n${text('TID_GAME_TOOLTIPBLOCKRATE')}+${block}%`, GENERAL);
    if (hp > 0) put(`\n${text('TID_TOOLTIP_DST_HP_MAX_RATE')}+${hp}%`, GENERAL);
    if (magic > 0) put(`\n${text('TID_GAME_TOOLTIPCONDITIONRATE')}+${magic}`, GENERAL);
    if (stats > 0) put(`\n${text('TID_GAME_TOOLTIPALLSTAT')}+${stats}`, GENERAL);
  }

  function putMedicine(dst: number, adj: number): void {
    // PutMedicine (:5064-5098)
    if (dst === -1) return;
    if (adj !== -1) {
      put('\n', GENERAL);
      if (dst === 39) put(format('TID_GAME_TOOLTIP_RECOVMP', adj), GENERAL);
      else if (dst === 38) put(format('TID_GAME_TOOLTIP_RECOVHP', adj), GENERAL);
      else if (dst === 40) put(format('TID_GAME_TOOLTIP_RECOVFP', adj), GENERAL);
    }
    if (prop.abilityMin !== -1) put(`\n${format('TID_GAME_TOOLTIP_MAXRECOVER', prop.abilityMin)}`, GENERAL);
  }

  function putNeededVis(): void {
    // PutNeededVis (:7429-7476): each needed vis (`dwReferTarget1/2`, neither 0 nor NULL_ID) "\nNeeded: <name>", in red when
    // the own buff pet lacks it (`IsSatisfyNeedVis`; with no buff pet out, both), else black
    const state = ctx.activeVisPet === undefined ? NeedVis.FAILED_BOTH
      : satisfyNeedVis(ctx.activeVisPet, prop, data.itemProps, ctx.now ?? 0);
    [prop.referTarget1, prop.referTarget2].forEach((need, i) => {
      if (need === undefined || need === 0 || need === NULL_ID) return;
      const failed = state === NeedVis.FAILED_BOTH || state === (i === 0 ? NeedVis.FAILED_1ST : NeedVis.FAILED_2ND);
      put(`\n${text('TID_GAME_BUFFPET_REQUIRE')}: ${data.itemProps.get(need)?.name ?? ''}`, failed ? RED : GENERAL);
    });
  }

  function putKeepTime(): void {
    // PutKeepTime's second half (:5859-5956): `t = m_dwKeepTime - time_null()`; a vis with none or one past takes the
    // prop's minutes (`dwAbilityMin`, a vis in the bag). With an end and not expired: the time when `t > 0`, then
    // TID_TOOLTIP_PERIOD. 2026-11-15: every item's, not a vis's alone; the ticket's TID_TOOLTIP_DATE, the vis's compound
    // words and the others' one unit ("4day") are all `formatDuration` now (the owner's short durations)
    let keep = keepEnd;
    let t = keep - now;
    if (t <= 0 && prop.kind3 === IK3_VIS) {
      keep = prop.abilityMin;
      t = Math.trunc(Math.fround(keep * 60));
    }
    if (keep === 0 || (flag & FLAG_EXPIRED) !== 0) return;
    // 2026-11-14: a space between the short time and the word ("59m Period"; Neuz's "59min0secPeriod" had none)
    const words = t > 0 ? `${visKeepTimeText(t)} ` : '';
    put('\n', GENERAL);
    put(words + text('TID_TOOLTIP_PERIOD'), TIME);
  }

  function putPetKind(): void {
    // IsVisPet (Item.h:273): a buff pet by its prop, or one the Pet Magic scroll made; IsEgg (Item.cpp:787-792): an egg
    // item with no pet, or a pet at the egg's level
    if (prop.kind3 === IK3_PET) {
      put(`\n${text(prop.referStat1 === 1 || item.transformVisPet === true ? 'TID_TOOLTIP_PET_BUFF' : 'TID_TOOLTIP_PET_PICKUP')}`, GENERAL);
    } else if (prop.kind3 === IK3_EGG && (item.pet === undefined || item.pet.level === PetLevel.EGG)) {
      put(`\n${text('TID_TOOLTIP_PET_REAR')}`, GENERAL);
    }
  }

  function putPetInfo(pet: PetData): void {
    // PutPetInfo (:5285-5446): the name (GetName, "<pet> Cage"), the kind, " (Death)" for a dead one, the grade, a
    // hatched pet's bonus and steps, its EXP, life and energy (an egg's EXP alone), and the prop's command as it is
    const names = {
      texts: data.texts, movers: data.movers ?? new Map<number, Pick<WebMover, 'name'>>(),
      ...(data.pets !== undefined ? { pets: data.pets } : {}),
    };
    put(itemName(item, prop, names), NAME0, { bold: true });
    putPetKind();
    if ((flag & FLAG_EXPIRED) !== 0) put(` ${text('TID_GAME_PETINFO_DEAD')}`, RESIST_SM1, { bold: true });
    put('\n', GENERAL);
    put(`${text('TID_GAME_CHARACTER_02')} : ${text(petGradeTid(pet.level))}`, RESIST_SM);
    if (pet.level !== PetLevel.EGG) {
      const { dst, param } = availDestParam(pet, data.pets);
      put('\n', GENERAL);
      put(`${text('TID_GAME_ABILITY')} : ${petStatText(data.texts, dst, param, 'step')}`, RESIST_SM1);
      // 2026-12-11 (owner, "add another bonus"): the second bonus under the first
      const second = availDestParam2(pet, data.pets);
      if (second.dst !== 0) {
        put('\n', GENERAL);
        put(`${text('TID_GAME_ABILITY')} : ${petStatText(data.texts, second.dst, second.param, 'step')}`, RESIST_SM1);
      }
    }
    const percent = petExpPercent(pet.exp, petMaxExp(pet.level));
    const exp = percent >= Math.fround(99.99) ? formatText(text('TID_GAME_PET_TOOLTIP_EXP_MAX'), [])
      : formatText(text('TID_GAME_PET_TOOLTIP_EXP'), [percent]);
    if (pet.level > PetLevel.EGG) {
      put('\n', GENERAL);
      put('(', 0x00c8ff);
      for (let level = PetLevel.D; level <= pet.level; level++) {
        put(formatText(text('TID_GAME_PET_TOOLTIP_LEVEL'), [pet.availLevels[level - 1] ?? 0]), 0x007fff);
        if (level !== pet.level) put('/', 0x00c8ff);
      }
      put(')', 0x00c8ff);
      put('\n', GENERAL);
      put(exp, 0x7878dc);
      put('\n', GENERAL);
      put(formatText(text('TID_GAME_PET_TOOLTIP_LIFE'), [petLife(pet)]), 0xff6464);
      put('\n', GENERAL);
      put(formatText(text('TID_GAME_PET_TOOLTIP_HP'), [pet.energy, petMaxEnergy(pet.level, data.pets)]), 0xff0a0a);
    } else {
      put('\n', GENERAL);
      put(exp, 0x7878dc);
    }
    put('\n', GENERAL);
    put(prop.description ?? '', PIERCING);
  }

  function putPetFeedPocket(): void {
    // PutPetFeedPocket (:5448-5590): a used pocket (m_dwKeepTime) says whether it is on (the pocket's item buff), its time
    // left (2026-11-15: red when on, green when off; `formatDuration`, not "%dday"), and when on the food in the bag
    // (II_SYS_SYS_FEED_01); one not used, how to use it
    const pocketTime = (color: number): void => {
      if (keepEnd === 0 || (flag & FLAG_EXPIRED) !== 0) return;
      const t = keepEnd - now;
      put('\n', GENERAL);
      put(`${t > 0 ? `${formatDuration(t)} ` : ''}${text('TID_TOOLTIP_PERIOD')}`, color);
    };
    put(prop.name, NAME0, { bold: true });
    if ((item.keepTime ?? 0) > 0) {
      if (ctx.hasBuff?.(BUFF_ITEM, PET_FEED_POCKET) === true) {
        put(` ${text('TID_GAME_POCKETUSING')}`, 0xff0000);
        pocketTime(POCKET_TIME_ON);
        put('\n', GENERAL);
        put(`${text('TID_GAME_PET_FEED_COUNT')} ${ctx.countOf?.(PET_FEED) ?? 0}`, 0x3232cd);
      } else {
        put(` ${text('TID_GAME_POCKET_NOTUSING')}`, 0xff0000);
        pocketTime(TIME);
      }
      put('\n', GENERAL);
      put(text('TID_GAME_PET_FEEDPOCKET'), PIERCING);
    } else {
      put('\n', GENERAL);
      put(text('TID_GAME_PET_FEEDPOCKET_USE'), PIERCING);
    }
  }

  function putAwakening(): void {
    // GetRandomOptionKind (randomoption.cpp:112-147): 2026-11-09 (pets R2), a raised pet from C up (eSystemPet 2) as a
    // pick-up pet (eEatPet 3)
    const systemPet = prop.kind3 === IK3_EGG && (item.pet?.level ?? PetLevel.EGG) >= PetLevel.C;
    const kind = AWAKENING_PARTS.has(prop.part) ? 0 : BLESSING_PARTS.has(prop.part) ? 1 : prop.kind3 === IK3_PET || systemPet ? 3 : -1;
    if (kind < 0) return;
    const raw = item.randomOption ?? 0n;
    const safe = (unsigned(raw) & AWAKE_SAFE_FLAG) !== 0n;
    const size = safe ? viewOptionCount(raw) : optionCount(raw);
    if (kind === 0 && size === 0) put(`\n"${text('TID_GAME_AWAKENING')}"`, AWAKENING);
    if (kind === 1 && size > 0) put(`\n${text('TID_GAME_BLESSING_CAPTION')}`, BLESSING);
    if (kind === 3 && size === 0) put(`\n"${text('TID_GAME_AWAKENNIG_PET_00')}"`, BLESSING);
    for (let i = 0; i < size; i++) {
      const opt = awakeningOption(raw, i);
      if (opt === null) continue;
      put(`\n${awakeningLine(opt, dstName)}`, kind === 0 ? AWAKENING : BLESSING, { strike: kind === 0 && safe });
    }
    if (kind === 1 && size > 0) put(`\n${text('TID_GAME_BLESSING_WARNING')}`, RED);
  }
}

/**
 * 2026-11-09 (pets B1): `PutVisPetInfo` (:7479-7609) of a buff pet's vis, a line each: the stats of every vis in time
 * (`time_null() < GetVisKeepTime`) whose needs are met (`IsSatisfyNeedVis`), added up by DST in ascending DST (a
 * `std::map`), in the piercing colour; then each vis's name and time left (`visTimeLeft`), green while it lasts, red past
 * it. Also the buff bar's tooltip of the buff pet (`BUFF_EQUIP`, `WndWorld.cpp:9392-9401`).
 */
export function visPetInfo(pet: VisPet, data: Pick<TooltipData, 'texts' | 'itemProps'>, now: number): Array<{ text: string; color: number }> {
  const sums = new Map<number, number>();
  pet.piercing.forEach((id, i) => {
    const vis = data.itemProps.get(id);
    if (vis === undefined || now >= visEndAt(pet, i)) return;
    if (satisfyNeedVis(pet, vis, data.itemProps, now) !== NeedVis.SUCCESS) return;
    vis.destParams.forEach((dst, k) => {
      if (dst === -1 || dst === NULL_ID) return;
      sums.set(dst, (sums.get(dst) ?? 0) + (vis.adjParams[k] ?? 0));
    });
  });
  const name = (dst: number): string => data.texts.get(DST_NAMES.get(dst) ?? '')?.text ?? '';
  const lines = [...sums].sort((a, b) => a[0] - b[0]).map(([dst, value]) => ({
    text: isDstRate(dst) ? `${name(dst)}${signed(rateValue(dst, value))}%` : `${name(dst)}${signed(value)}`, color: PIERCING,
  }));
  for (let i = 0; i < 9; i++) {
    const id = pet.piercing[i] ?? 0;
    const vis = id === 0 || id === NULL_ID ? undefined : data.itemProps.get(id);
    if (vis === undefined) continue;
    // `DWORD dwKeepTime`, then `time_t t = dwKeepTime - time_null()`
    const t = (visEndAt(pet, i) >>> 0) - now;
    lines.push({ text: `${vis.name} (${visTimeLeft(t, data.texts)})`, color: t > 0 ? TIME : RED });
  }
  return lines;
}

/** 2026-11-15: the IK2 kinds that get comparison tooltips (`PutToolTipItemAndSubToolTip`, :6419-6428). */
const COMPARED_KINDS: ReadonlySet<number> = new Set([2, 3, 7, 8, 9, 10, 13, 20, 32]);
/** `PARTS_RWEAPON`/`LWEAPON`, `RING1`/`2`, `EARRING1`/`2`: the parts V15 compares as a pair. */
const PAIRED_PARTS = new Map<number, number>([[10, 9], [20, 21], [22, 23]]);

/**
 * 2026-11-15: the worn items a bag item's tooltip is compared with, sub 1 then sub 2 (`PutToolTipItemAndSubToolTip`,
 * WndManager.cpp:6413-6497): for weapons, armour, clothes, jewellery, rides and wigs, the item worn on its `dwParts`;
 * for the right-hand weapon, ring 1 and earring 1, both of the pair when both are worn, else the one worn.
 */
export function comparisonItems(prop: WebItemProp, worn: (part: number) => InventoryItem | undefined): InventoryItem[] {
  if (!COMPARED_KINDS.has(prop.kind2) || prop.part < 0) return [];
  const pair = PAIRED_PARTS.get(prop.part);
  const parts = pair === undefined ? [prop.part] : [prop.part, pair];
  return parts.map((part) => worn(part)).filter((each): each is InventoryItem => each !== undefined);
}

/** `GetATKSpeedString` (:107-121), the TID of the attack speed's word. */
function attackSpeedText(speed: number): string {
  if (speed < 0.035) return 'TID_GAME_VERYSLOW';
  if (speed < 0.05) return 'TID_GAME_SLOW';
  if (speed < 0.07) return 'TID_GAME_NORMALS';
  if (speed < 0.08) return 'TID_GAME_FAST';
  if (speed < 0.17) return 'TID_GAME_VERYFAST';
  return 'TID_GAME_FASTEST';
}

/**
 * 2026-11-10: the socket row under an Ultimate item's tooltip (`CToolTip::SetUltimateToolTip`, tooltip.cpp:887-901, drawn at
 * :757-780): one WndChgElemItem.bmp a socket open, each with its jewel's icon (0 for none); null for an item not Ultimate.
 */
export function ultimateSockets(item: InventoryItem, prop: WebItemProp): number[] | null {
  return isUltimate(prop) ? [...(item.ultimate ?? [])] : null;
}
