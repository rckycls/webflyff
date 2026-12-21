// 2026-12-03 (owner: "Add more stats to show in H tab"): the Character window's combat rows (sim/combatStats.ts). The worn
// gear's parameters as RedoEquip gives them at the own ADD_OBJ (MoverEquip.cpp:1936-2079), and V15's formulas for the
// critical damage, casting speed, hit rate, evasion (GetParrying) and block (GetBlockFactor).
import { describe, expect, it } from 'vitest';
import type { WebItemProp, WebSetItem, WebUltimate } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { ItemEtc } from '../src/world/items/itemTooltip';
import { blockPercent, blockRolls, combatStats, wornGearParams } from '../src/world/sim/combatStats';
import type { GearData } from '../src/world/sim/combatStats';
import { Dst } from '../src/world/sim/params';
import { MERCENARY, VAGRANT, itemProp } from './helpers/ownState';

/** `PARTS_UPPER_BODY`, `PARTS_HAND`, `PARTS_FOOT`, `PARTS_CAP`, `PARTS_RWEAPON`, `PARTS_LWEAPON`, `PARTS_RING1`. */
const PARTS = { suit: 2, hand: 4, foot: 5, cap: 6, rweapon: 10, lweapon: 11, ring: 13 } as const;

const SUIT = itemProp({ id: 1001, kind2: 7, kind3: 18, part: PARTS.suit, destParams: [Dst.HP_MAX, -1, -1], adjParams: [40, -1, -1] });
const HAND = itemProp({ id: 1002, kind2: 8, kind3: 19, part: PARTS.hand });
const FOOT = itemProp({ id: 1003, kind2: 8, kind3: 20, part: PARTS.foot });
const CAP = itemProp({ id: 1004, kind2: 8, kind3: 21, part: PARTS.cap });
const RING = itemProp({ id: 1005, kind1: 4, kind2: 13, kind3: 30, part: PARTS.ring });
/** An Ultimate sword (`dwReferStat1` WEAPON_ULTIMATE), its jewels counted only in the right hand. */
const ULTIMATE = itemProp({ id: 1006, kind1: 1, kind2: 2, kind3: 2, part: PARTS.rweapon, referStat1: 2 });
const HUGE = itemProp({ id: 1007, kind2: 8, kind3: 19, part: PARTS.hand, destParams: [Dst.PARRY, -1, -1], adjParams: [250000, -1, -1] });
const CARD = 2001;
const SET: WebSetItem = {
  id: 1, name: 'Test Set',
  elems: [SUIT, HAND, FOOT, CAP].map((prop) => ({ itemId: prop.id, part: prop.part })),
  avail: [{ dst: Dst.CRITICAL_BONUS, adj: 10, count: 2 }, { dst: Dst.CRITICAL_BONUS, adj: 30, count: 4 }],
};
const ULTIMATE_TABLE: WebUltimate = {
  abilities: [{ dst: Dst.SPELL_RATE, jewels: [{ jewel: 2035, ability: 7, values: [5, 12, 20] }] }],
  levelGems: [], descriptions: {},
};
const ETC: ItemEtc = {
  setOf: new Map(SET.elems.map((elem) => [elem.itemId, SET])),
  piercing: new Map([[CARD, [{ dst: Dst.PARRY, adj: 3 }]]]),
  accessories: new Map([[RING.id, [[], [{ dst: Dst.SPELL_RATE, adj: 5 }], [{ dst: Dst.SPELL_RATE, adj: 8 }]]]]),
};
const DATA: GearData = {
  itemProps: new Map([SUIT, HAND, FOOT, CAP, RING, ULTIMATE, HUGE].map((prop) => [prop.id, prop])),
  itemEtc: ETC, ultimate: ULTIMATE_TABLE,
};

/** `m_iRandomOptItemId`'s options (randomoption.cpp): DST in bits 10-16 and the value in 0-8 of each 18-bit option. */
const awakening = (...options: Array<[number, number]>): bigint =>
  options.reduce((raw, [dst, adj], i) => raw | (BigInt((dst << 10) | adj) << BigInt(8 + 18 * i)), 0n);

let nextId = 1;
const item = (prop: WebItemProp, over: Partial<InventoryItem> = {}): InventoryItem => ({
  objectId: nextId++, itemId: prop.id, count: 1, ...over,
});
/** The worn array by part, as `RedoEquip` walks it. */
const wearing = (items: Partial<Record<number, InventoryItem>>): Array<InventoryItem | undefined> =>
  Array.from({ length: 31 }, (_, part) => items[part]);
/** The four set pieces at their refines. */
const fourPieces = (suit: number, hand: number, foot: number, cap: number, over: Partial<Record<number, InventoryItem>> = {}) =>
  wearing({
    [PARTS.suit]: item(SUIT, { abilityOption: suit }), [PARTS.hand]: item(HAND, { abilityOption: hand }),
    [PARTS.foot]: item(FOOT, { abilityOption: foot }), [PARTS.cap]: item(CAP, { abilityOption: cap }), ...over,
  });

describe('wornGearParams: RedoEquip\'s parameters of the worn items', () => {
  it('the set +N is the lowest refine of suit, hands, feet and cap (GetSetItem); its Setitem row gives hit, block, HP, magic and stats', () => {
    // +10 (Resource/ExpTable.inc:831): 225 75 100 50 15
    const ten = wornGearParams(fourPieces(10, 10, 10, 10), DATA);
    expect([Dst.ADJ_HITRATE, Dst.BLOCK_MELEE, Dst.BLOCK_RANGE, Dst.HP_MAX_RATE, 62].map((dst) => ten.get(dst)))
      .toEqual([225, 75, 75, 100, 50]);
    expect([Dst.STR, Dst.STA, Dst.DEX, Dst.INT].map((dst) => ten.get(dst))).toEqual([15, 15, 15, 15]);
    // the lowest piece decides: +3 (25 15 0 15 0)
    const three = wornGearParams(fourPieces(10, 3, 7, 10), DATA);
    expect([Dst.ADJ_HITRATE, Dst.BLOCK_MELEE, Dst.HP_MAX_RATE, 62, Dst.STR].map((dst) => three.get(dst)))
      .toEqual([25, 15, undefined, 15, undefined]);
    // +1 and +2 rows are empty
    expect(wornGearParams(fourPieces(2, 2, 2, 2), DATA).get(Dst.ADJ_HITRATE)).toBeUndefined();
  });

  it('no set +N with a piece missing or expired; the expired piece gives nothing of its own either', () => {
    const noCap = fourPieces(10, 10, 10, 10, { [PARTS.cap]: undefined });
    expect(wornGearParams(noCap, DATA).get(Dst.ADJ_HITRATE)).toBeUndefined();
    const expiredSuit = fourPieces(10, 10, 10, 10, { [PARTS.suit]: item(SUIT, { abilityOption: 10, flag: 1 }) });
    const params = wornGearParams(expiredSuit, DATA);
    expect([params.get(Dst.ADJ_HITRATE), params.get(Dst.HP_MAX)]).toEqual([undefined, undefined]);
    // the other three pieces of the set still count: 3 reach the 2-piece row only
    expect(params.get(Dst.CRITICAL_BONUS)).toBe(10);
  });

  it('a set gives each row its worn pieces reach (GetItemAvail): 2 pieces 10, 4 pieces 10 + 30; the prop\'s own params count', () => {
    expect(wornGearParams(wearing({ [PARTS.suit]: item(SUIT) }), DATA).get(Dst.CRITICAL_BONUS)).toBeUndefined();
    expect(wornGearParams(wearing({ [PARTS.suit]: item(SUIT), [PARTS.hand]: item(HAND) }), DATA).get(Dst.CRITICAL_BONUS)).toBe(10);
    const all = wornGearParams(fourPieces(0, 0, 0, 0), DATA);
    expect([all.get(Dst.CRITICAL_BONUS), all.get(Dst.HP_MAX)]).toEqual([40, 40]);
  });

  it('the awakening counts unless the safe flag is set; the suit\'s cards count up to 4 (IsPierceAble), the gauntlet\'s never', () => {
    const awake = awakening([Dst.ADJ_HITRATE, 9], [Dst.PARRY, 12]);
    const suit = (over: Partial<InventoryItem>) => wornGearParams(wearing({ [PARTS.suit]: item(SUIT, over) }), DATA);
    expect([suit({ randomOption: awake }).get(Dst.ADJ_HITRATE), suit({ randomOption: awake }).get(Dst.PARRY)]).toEqual([9, 12]);
    expect(suit({ randomOption: awake | (1n << 61n) }).get(Dst.ADJ_HITRATE)).toBeUndefined();
    expect(suit({ piercing: [CARD, CARD, CARD, CARD] }).get(Dst.PARRY)).toBe(12);
    expect(suit({ piercing: [CARD, CARD, CARD, CARD, CARD] }).get(Dst.PARRY)).toBeUndefined();
    expect(wornGearParams(wearing({ [PARTS.hand]: item(HAND, { piercing: [CARD] }) }), DATA).get(Dst.PARRY)).toBeUndefined();
  });

  it('an accessory gives its refine\'s row; an Ultimate weapon\'s jewels count in the right hand only', () => {
    expect(wornGearParams(wearing({ [PARTS.ring]: item(RING, { abilityOption: 2 }) }), DATA).get(Dst.SPELL_RATE)).toBe(8);
    const sword = { ultimate: [7, 7, 0, 0, 0] };
    expect(wornGearParams(wearing({ [PARTS.rweapon]: item(ULTIMATE, sword) }), DATA).get(Dst.SPELL_RATE)).toBe(12);
    expect(wornGearParams(wearing({ [PARTS.lweapon]: item(ULTIMATE, sword) }), DATA).get(Dst.SPELL_RATE)).toBeUndefined();
  });

  it('custom (owner 2026-12-20): an Extreme armor\'s jewel counts where it is worn', () => {
    expect(wornGearParams(wearing({ [PARTS.hand]: item(HAND, { ultimate: [7] }) }), DATA).get(Dst.SPELL_RATE)).toBe(5);
    expect(wornGearParams(wearing({ [PARTS.hand]: item(HAND, { ultimate: [0] }) }), DATA).get(Dst.SPELL_RATE)).toBeUndefined();
  });

  it('each source is kept to +-100000 (HighRateProfile::Gear)', () => {
    expect(wornGearParams(wearing({ [PARTS.hand]: item(HUGE) }), DATA).get(Dst.PARRY)).toBe(100000);
  });
});

describe('combatStats: V15\'s formulas', () => {
  it('block: the rolls of 80 from 6 under nBR (GetBlockFactor), against an attacker of the own level and DEX', () => {
    // a Vagrant (fBlocking 0.2) of DEX 15: nBR (int)(15 / 8 * 0.2 + 1/30) = 0
    expect(blockRolls(VAGRANT, 1, 15, 0)).toBe(0);
    // a Mercenary (0.8) of DEX 100 at 60: nBR 10, the rolls 6-9
    expect(blockRolls(MERCENARY, 60, 100, 0)).toBe(4);
    expect(blockPercent(4)).toBe('5%');
    // fBlocking 1.5 (a Blade's) at DEX 100: nBR 18, 12 rolls
    expect(blockRolls({ ...VAGRANT, blocking: 1.5 }, 60, 100, 0)).toBe(12);
    expect(blockPercent(12)).toBe('15%');
    // the set +10's block 75: every roll of 6 to 74
    expect(blockRolls(VAGRANT, 15, 15, 75)).toBe(69);
    expect(blockPercent(69)).toBe('86.25%');
    expect(blockRolls(VAGRANT, 15, 15, -50)).toBe(0);
  });

  it('critical damage at least -90, casting and hit rate as the params, evasion (int)(DEX * 0.5 + parry)', () => {
    const params = new Map<number, number>([[Dst.CRITICAL_BONUS, -150], [Dst.SPELL_RATE, 15], [Dst.ADJ_HITRATE, 234], [Dst.PARRY, 12]]);
    const stats = combatStats(VAGRANT, 15, 15, (dst) => params.get(dst) ?? 0);
    expect(stats).toEqual({ criticalDamage: -90, castingSpeed: 15, hitRate: 234, evasion: 19, blockMelee: 0, blockRange: 0 });
    expect(combatStats(VAGRANT, 15, 16, (dst) => params.get(dst) ?? 0).evasion).toBe(20);
  });
});

describe('custom (owner 2026-12-21): the set bonus stops at +10 for an Extreme armor of +11 to +15', () => {
  it('a set of +15 gives the +10 row, and the lowest piece still decides', () => {
    const ten = wornGearParams(fourPieces(10, 10, 10, 10), DATA);
    const fifteen = wornGearParams(fourPieces(15, 15, 15, 15), DATA);
    expect([Dst.ADJ_HITRATE, Dst.BLOCK_MELEE, Dst.HP_MAX_RATE, Dst.STR].map((dst) => fifteen.get(dst)))
      .toEqual([Dst.ADJ_HITRATE, Dst.BLOCK_MELEE, Dst.HP_MAX_RATE, Dst.STR].map((dst) => ten.get(dst)));
    expect(fifteen.get(Dst.ADJ_HITRATE)).toBe(225);
    const mixed = wornGearParams(fourPieces(15, 12, 14, 11), DATA);
    expect(mixed.get(Dst.ADJ_HITRATE)).toBe(225);
  });
});
