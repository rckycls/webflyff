// 2026-12-03 (owner: "Add more stats to show in H tab"): the Character window's combat rows, the V15 way. The owner chose
// critical chance and damage, attack and casting speed, hit rate, evasion, and block (melee and ranged); the critical
// chance and the attack speed were already on the page (`criticalShown`, `attackSpeed`, or the server's numbers). The
// others read `m_adjParamAry`, which this file fills as Neuz does for the own character:
//
//   CMover::RedoEquip               _Common/MoverEquip.cpp:1936-2079  at the own ADD_OBJ, from the worn items, nothing sent:
//                                                                     each part's SetDestParamEquip( prop, elem, TRUE )
//                                                                     (__BLADELWEAPON0608 is off, so the left hand's too),
//                                                                     the right hand's set jewels (SetDestParamUltimate),
//                                                                     then the set +N (GetSetItem, SetSetItemAvail) and the
//                                                                     sets' effects (SetDestParamSetItem( NULL ))
//   CMover::SetDestParamEquip       MoverEquip.cpp:2137-2210          none for an expired item; the prop's three params, an
//                                                                     accessory's of its refine, the cards (DestParamPiercing
//                                                                     Avail) and the awakening (SetDestParamRandomOpt)
//   CMover::SetGearParam            _Common/MoverParam.cpp:2213-2233   each one kept to +-100000 (HighRateProfile::Gear)
//   CMover::GetSetItem( NULL )      _Common/Mover.cpp:8816-8852        the lowest refine of suit, hands, feet and cap, all
//                                                                     worn and not expired, else 0
//   CMover::SetSetItemAvail         Mover.cpp:8908-8934                its Setitem row (Resource/ExpTable.inc:818-831)
//   CMover::SetDestParamSetItem     Mover.cpp:9104-9148                each set's rows its worn pieces reach (GetItemAvail)
//   CItemElem::IsPierceAble         _Common/Item.cpp:705-764           the suit (4 cards), shield and weapons (10), and the
//                                                                     custom wing capes (4)
//
// After that the server tells the own client every change (SETDESTPARAM and RESETDESTPARAM: a worn item put on or taken
// off in the game, a buff), which OwnState adds to what is worked out here (`combatParam`). The formulas:
//
//   critical damage   MoverAttack.cpp:1356-1383   x 1.1~1.4 (x 1.2~2.0 on a lower monster), times 1 + DST_CRITICAL_BONUS
//                                                 / 100, at least 0.1 (__JEFF_11): shown as the bonus, at least -90%
//   casting speed     MoverAttack.cpp:192-210     GetCastingTime: the time less DST_SPELL_RATE %, at least 0; the cast's
//                                                 animation 1 + DST_SPELL_RATE / 100, 0.1 to 2.0: shown as the rate
//   hit rate          MoverParam.cpp:501-504,     GetAdjHitRate = GetParam( DST_ADJ_HITRATE, m_nAdjHitRate ), added to the
//                     MoverAttack.cpp:242-282     hit chance, which stops at 96%: "%d%%" as V15's _KWCSC_UPDATE character
//                                                 detail prints it (_Interface/WndField.cpp:4826-4832)
//   evasion           MoverParam.cpp:507-513      GetParrying: (int)( GetDex() * 0.5f + GetParam( DST_PARRY, 0 ) )
//   block             MoverAttack.cpp:732-762     GetBlockFactor: one roll of 80; 0-5 no block, 75-79 a tenth of the hit,
//                                                 a full block when nBR > the roll
//
// What the client cannot know: the block depends on the attacker (its level and DEX), so it is worked out for one of the
// own level and DEX; the hit chance depends on the target's parry and level, so the hit rate is the bonus V15 adds to it.
// `m_nAdjHitRate` and `m_nAdjParry` start at 0 for a player. An item's equip script (RunItemScript, World only) is not
// known to the client; the original random options (low 8 bits of `m_dwRandomOptItemId`) have no table in this data.

import type { JobProp, WebItemProp, WebSetItem, WebUltimate } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import { Dst, setDestParam } from './params';
import { SET_ENCHANT, awakeningParams } from '../items/itemTooltip';
import type { ItemEtc } from '../items/itemTooltip';
import { isUltimate, ultimateDestParams } from '../items/ultimateRules';
import { isExArmor } from '../items/exArmorRules'; // custom (owner 2026-12-20): Extreme Armor
import { MAX_PIERCING_WING_CAPE, isWingCapeId } from '../items/wingCards';

const f32 = Math.fround;

/** `PARTS_UPPER_BODY`, `PARTS_HAND`, `PARTS_FOOT`, `PARTS_CAP`, `PARTS_RWEAPON` (defineNeuz.h). */
const PARTS_UPPER_BODY = 2;
const PARTS_HAND = 4;
const PARTS_FOOT = 5;
const PARTS_CAP = 6;
const PARTS_RWEAPON = 10;
/** `GetSetItem`'s other three parts (`adwParts`, Mover.cpp:8818). */
const SET_ENCHANT_OTHERS = [PARTS_HAND, PARTS_FOOT, PARTS_CAP] as const;
/** `m_byFlag`'s `expired` (`CItemElem::expired`). */
const FLAG_EXPIRED = 0x01;
/** `IK2_WEAPON_DIRECT`, `IK2_WEAPON_MAGIC`, `IK3_SHIELD`, `IK3_SUIT` (Resource/defineItemkind.h). */
const IK2_WEAPON_DIRECT = 2;
const IK2_WEAPON_MAGIC = 3;
const IK3_SHIELD = 16;
const IK3_SUIT = 18;
/** `MAX_PIERCING_SUIT` and `MAX_PIERCING_WEAPON` (_Common/Piercing.h). */
const MAX_PIERCING_SUIT = 4;
const MAX_PIERCING_WEAPON = 10;
/** `HighRateProfile::MaxGearContribution` (_Common/HighRateProfile.h); `GearStats` is 1. */
const MAX_GEAR = 100000;

/** What the gear's parameters are looked up in: the item catalog, and the sets, cards, accessories and jewels. */
export interface GearData {
  itemProps: ReadonlyMap<number, WebItemProp>;
  itemEtc?: ItemEtc;
  ultimate?: WebUltimate;
}

/** `HighRateProfile::Gear`: one source's value kept to +-100000 (the state bits it leaves alone are not read here). */
const gear = (value: number): number => Math.max(-MAX_GEAR, Math.min(MAX_GEAR, value));

const live = (item: InventoryItem | undefined): item is InventoryItem => item !== undefined && ((item.flag ?? 0) & FLAG_EXPIRED) === 0;

/** `CItemElem::IsPierceAble( NULL_ID )`: whether the cards in it count (Item.cpp:705-764; a buff pet is never worn). */
function pierceable(prop: WebItemProp, size: number): boolean {
  if (prop.kind3 === IK3_SUIT) return size <= MAX_PIERCING_SUIT;
  if (prop.kind3 === IK3_SHIELD || prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC) return size <= MAX_PIERCING_WEAPON;
  if (isWingCapeId(prop.id)) return size <= MAX_PIERCING_WING_CAPE;
  return false;
}

/**
 * `RedoEquip( FALSE )`'s parameters (see the head of the file): `worn[part]` is the item worn on that part (undefined for
 * none). The result is what each `DST_*` gets from the gear, the composite ones split, as `m_adjParamAry` holds it.
 */
export function wornGearParams(worn: ReadonlyArray<InventoryItem | undefined>, data: GearData): Map<number, number> {
  const adj = new Map<number, number>();
  const put = (dst: number, value: number): void => setDestParam(adj, dst, gear(value));
  worn.forEach((item, part) => {
    if (item === undefined) return;
    const prop = data.itemProps.get(item.itemId);
    if (prop === undefined) return;
    if (live(item)) {
      // SetDestParamEquip: the prop's three, an accessory's of its refine, the cards added up by DST, the awakening
      prop.destParams.forEach((dst, i) => {
        if (i < 3 && dst !== -1) put(dst, prop.adjParams[i] ?? 0);
      });
      for (const { dst, adj: value } of data.itemEtc?.accessories.get(prop.id)?.[item.abilityOption ?? 0] ?? []) put(dst, value);
      const cards = item.piercing ?? [];
      if (data.itemEtc !== undefined && pierceable(prop, cards.length)) {
        const sums = new Map<number, number>();
        for (const card of cards) {
          for (const { dst, adj: value } of data.itemEtc.piercing.get(card) ?? []) sums.set(dst, (sums.get(dst) ?? 0) + value);
        }
        for (const [dst, value] of sums) put(dst, value);
      }
      for (const { dst, adj: value } of awakeningParams(item.randomOption)) put(dst, value);
    }
    // SetDestParamUltimate: the right hand's set jewels (GetDestParamUltimate asks only that it is an Ultimate weapon)
    // custom (owner 2026-12-20): and an Extreme armor's one jewel, wherever it is worn
    if ((part === PARTS_RWEAPON && isUltimate(prop)) || isExArmor(item, prop)) {
      for (const [dst, value] of ultimateDestParams(item.ultimate ?? [], data.ultimate)) put(dst, value);
    }
  });

  // GetSetItem( NULL ) and SetSetItemAvail: the set +N
  const suit = worn[PARTS_UPPER_BODY];
  if (live(suit)) {
    let n = suit.abilityOption ?? 0;
    for (const part of SET_ENCHANT_OTHERS) {
      const piece = worn[part];
      n = live(piece) ? Math.min(n, piece.abilityOption ?? 0) : 0;
      if (n === 0) break;
    }
    n = Math.min(n, SET_ENCHANT.length); // custom (owner 2026-12-21): the set bonus stops at +10 for an EX +11 to +15
    const row = n >= 1 ? SET_ENCHANT[n - 1] : undefined;
    if (row !== undefined) {
      const [hit, block, hpRate, magic, stats] = row;
      if (hit !== 0) put(Dst.ADJ_HITRATE, hit);
      if (block !== 0) {
        put(Dst.BLOCK_RANGE, block);
        put(Dst.BLOCK_MELEE, block);
      }
      if (hpRate !== 0) put(Dst.HP_MAX_RATE, hpRate);
      if (magic !== 0) put(DST_ADDMAGIC, magic);
      if (stats !== 0) for (const dst of [Dst.STR, Dst.DEX, Dst.INT, Dst.STA]) put(dst, stats);
    }
  }

  // SetDestParamSetItem( NULL ): the pieces of each set worn and not expired, every row they reach (GetItemAvail, bAll)
  const sets = data.itemEtc?.setOf;
  if (sets !== undefined) {
    const counts = new Map<WebSetItem, number>();
    for (const item of worn) {
      const set = live(item) ? sets.get(item.itemId) : undefined;
      if (set !== undefined) counts.set(set, (counts.get(set) ?? 0) + 1);
    }
    const sums = new Map<number, number>();
    for (const [set, count] of counts) {
      for (const row of set.avail) {
        if (row.count > count) break;
        sums.set(row.dst, (sums.get(row.dst) ?? 0) + row.adj);
      }
    }
    for (const [dst, value] of sums) put(dst, value);
  }
  return adj;
}

/** `DST_ADDMAGIC` (Resource/defineAttribute.h:311): the set +N's magic attack. */
const DST_ADDMAGIC = 62;

/** The combat rows' numbers. */
export interface CombatStats {
  /** DST_CRITICAL_BONUS as a critical hit uses it: the extra damage in %, at least -90 (`fCriticalBonus` >= 0.1). */
  criticalDamage: number;
  /** DST_SPELL_RATE: the casting time less this %. */
  castingSpeed: number;
  /** GetAdjHitRate: the % added to the hit chance. */
  hitRate: number;
  /** GetParrying. */
  evasion: number;
  /** The rolls of 80 that block a melee or a ranged hit whole (`blockRolls`). */
  blockMelee: number;
  blockRange: number;
}

/**
 * `GetBlockFactor` (MoverAttack.cpp:732-762) against an attacker of the own level and DEX: `fBlockA` is then
 * level / (level * 2 * 15), `fBlockB` 0; `nBR` = (int)( DEX / 8 * fBlocking + fAdd ) with the block parameter added. Of
 * the 80 rolls, those from 6 to 74 under `nBR` block the hit whole: at most 69. (The rolls 75 to 79, 5 of 80, always cut
 * it to a tenth.)
 */
export function blockRolls(job: JobProp, level: number, dex: number, bonus: number): number {
  const a = f32(level / f32((level + level) * 15));
  const b = Math.min(10, f32((dex + dex + 2) * f32((dex - dex) / 800)));
  const add = f32(Math.max(0, f32(a + b)) + bonus);
  const n = Math.max(0, Math.trunc(f32(f32(f32(dex / 8) * job.blocking) + add)));
  return Math.min(69, Math.max(0, n - 6));
}

/** The combat rows from the job, level and `GetDex()`, and `param` (`GetParam( dst, 0 )`, the gear and buffs in). */
export function combatStats(job: JobProp, level: number, dex: number, param: (dst: number) => number): CombatStats {
  return {
    criticalDamage: Math.max(-90, param(Dst.CRITICAL_BONUS)),
    castingSpeed: param(Dst.SPELL_RATE),
    hitRate: param(Dst.ADJ_HITRATE),
    evasion: Math.trunc(f32(f32(dex * 0.5) + param(Dst.PARRY))),
    blockMelee: blockRolls(job, level, dex, param(Dst.BLOCK_MELEE)),
    blockRange: blockRolls(job, level, dex, param(Dst.BLOCK_RANGE)),
  };
}

/** A block's rolls of 80 as the % it is: 1.25 % each, its 2 decimals at most kept ("86.25%", "7.5%", "0%"). */
export function blockPercent(rolls: number): string {
  return `${rolls * 1.25}%`;
}
