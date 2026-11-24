// custom (owner 2026-11-24): the `directory` stage's catalog from a small Resource folder written here (the rows are the
// shipped files' own, as gameDataStage.test.ts uses them): drops with the Maxitem cap and the live rate, a world-wide drop's
// reach, a DropKind, the spawns and their region, a shop with its NPC's place, a gift box; and what is missing.

import { describe, expect, it } from 'vitest';
import { belowChance } from '@flyffweb/formats';
import { buildItemDirectory, kindArrays, kindRange, pointInPoly, readItemRate } from '../src/directory/directoryStage';
import type { ResourceReader } from '../src/directory/directoryStage';

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const tabs = (columns: string): string => columns.split(' ').join('\t');

const DEFINES = [
  'MI_AIBATT1 20', 'MI_GIANT 23', 'AII_MOVER 1', 'AII_MONSTER 2', 'BELLI_PEACEFUL 1', 'II_WEA_HAN_HAND 11', 'VT_ITEM 1',
  'SND_ITEM_ANIMAL 32', 'SND_PC_DMGWANB 124', 'II_TWINKLE 2950', 'II_SUIT 502', 'II_SUIT2 503', 'II_BOX 26000',
  'IK1_ARMOR 2', 'IK2_ARMOR 7', 'IK3_SUIT 18', 'JOB_VAGRANT 0', 'TRUE 1', 'SEX_MALE 0', 'PARTS_UPPER_BODY 2',
  'PARTS_LOWER_BODY 3', '_NONE 0', 'WI_WORLD_MADRIGAL 1', 'LANG_ENG 1', 'MMI_TRADE 3',
].map((line) => `#define ${line}`).join('\n');

/** A shipped propMover.txt row; id, name, AI, level, class, flying, correction value and killable change. */
const MOVER_CELLS = tabs(
  'MI_MALE IDS_PROPMOVER_TXT_000002 AII_MOVER 10 10 10 10 10 10 = BELLI_PEACEFUL = = 65 = = 1 = = = = = = = = = = = = = = = = = = = = 0 130 0 = 0 0 = 0.1 = 0 = = = 0 0 0 0 0 0 = = = = = = 0 0 = = 0 II_WEA_HAN_HAND VT_ITEM = = = = = = = = SND_ITEM_ANIMAL SND_PC_DMGWANB = = = IDS_PROPMOVER_TXT_000003',
).split('\t');
const moverRow = (id: string, name: string, level: number, rank: number, correction = 100): string => {
  const cells = [...MOVER_CELLS];
  cells[0] = id; cells[1] = name; cells[2] = 'AII_MONSTER'; cells[12] = String(level); cells[15] = String(rank);
  cells[61] = String(correction); cells[66] = '1';
  return cells.join('\t');
};
/** A shipped propItem.txt row; id, name, kind 3, item level, rare and shop flag change. */
const ITEM_CELLS = tabs(
  '6 II_ARM_M_VAG_SUIT01 IDS_PROPITEM_TXT_000790 1 1 IK1_ARMOR IK2_ARMOR IK3_SUIT JOB_VAGRANT TRUE = SEX_MALE 12 9000000 100 180 = = PARTS_UPPER_BODY = 1 PARTS_LOWER_BODY = 1 2 1 1 = = = 8 10 _NONE 0 0 0 = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = 0 0 0 0 0 0 = = = = = = = = = = = = 1 = = = """itm_mVag01Upper.dds""" 0 """""" IDS_PROPITEM_TXT_000791',
).split('\t');
const itemRow = (id: string, name: string, itemLevel: number, rare: number, kind3 = 'IK3_SUIT'): string => {
  const cells = [...ITEM_CELLS];
  cells[1] = id; cells[2] = name; cells[7] = kind3; cells[23] = String(itemLevel); cells[24] = String(rare);
  return cells.join('\t');
};

const LUCK = Array.from({ length: 122 * 11 }, () => '30000000').join(' ');

/** A Resource folder in memory; `drop` leaves files out. */
function resource(files: Record<string, string>, world: Record<string, string | Uint8Array> = {}, extra: Partial<ResourceReader> = {}): ResourceReader {
  return {
    file: (name) => {
      const key = Object.keys(files).find((k) => k.toLowerCase() === name.toLowerCase());
      return key === undefined ? null : enc(files[key]!);
    },
    names: () => Object.keys(files),
    worldFile: (folder, name) => {
      const value = world[`${folder}/${name}`.toLowerCase()];
      return value === undefined ? null : typeof value === 'string' ? enc(value) : value;
    },
    highRate: () => 'namespace HighRateProfile { const float DropRate = 10.0f; const float MonsterItem = DropRate; }',
    worldIni: () => 'LANG\t1\n',
    ...extra,
  };
}

const BASE_FILES: Record<string, string> = {
  'define.h': DEFINES,
  'propMover.txt': [moverRow('MI_AIBATT1', 'Aibatt', 1, 1), moverRow('MI_GIANT', 'Giant', 9, 4, 500)].join('\n'),
  'propItem.txt': [itemRow('II_TWINKLE', 'Twinkle', 1, 1, '='), itemRow('II_SUIT', 'Suit', 5, 5), itemRow('II_SUIT2', 'Suit2', 6, 6),
    itemRow('II_BOX', 'Box', 1, 1, '=')].join('\n'),
  'propMoverEx.inc': `MI_AIBATT1 { Maxitem = 1; DropGold(1, 2); DropItem(II_TWINKLE, 300000000, 0, 1); DropItem(II_SUIT, 3000000000, 0, 1); }
    MI_GIANT { Maxitem = 3; DropKind(IK3_SUIT, 1, 1); }`,
  'propDropEvent.inc': 'DropItem(II_BOX, 61600, 0, -1, 1, 150);',
  'World.inc': 'WI_WORLD_MADRIGAL "WdMadrigal"\nWI_WORLD_MADRIGAL SetTitle ( IDS_WORLD_INC_000001 );',
  'world.txt.txt': 'IDS_WORLD_INC_000001\tMadrigal',
  'expTable.inc': `expDropLuck { ${LUCK} }`,
  'character.inc': 'MaFl_Shop { setting { AddVendorSlot( 0, "Armor" ); AddVendorItem( 0, IK3_SUIT, -1, 5, 6, 30 ); } SetName( "Shopper" ); }',
  'propGiftbox.inc': 'GiftBox II_BOX { II_TWINKLE 5000 1 II_SUIT 5000 2 }',
};
const RGN = `respawn7 5 20 100 0 100 7 60 1 90 90 110 110 1 30 1 24 1 1 2 0.0 -1 0 0
region3 6 10 0 0 0 0x0 0 0 "" "" 0 0.0 0.0 0.0 0 0 200 200 "" 0 -1 -1 -1 -1 -1 -1 -1 -1 0 0 0
title 1
{
IDS_FIELD
}
desc 0`;

/** One OT_MOVER record of a .dyo (CObj::Read's 60 bytes, the mover's 136) and the end of the list. */
function dyo(key: string, x: number, z: number): Uint8Array {
  const bytes = new Uint8Array(4 + 60 + 136 + 4);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 5, true);
  view.setFloat32(4 + 16, x / 4, true); // m_vPos.x, times OLD_MPU when read
  view.setFloat32(4 + 24, z / 4, true);
  view.setFloat32(4 + 28, 1, true); view.setFloat32(4 + 32, 1, true); view.setFloat32(4 + 36, 1, true);
  bytes.set(enc(key), 160);
  view.setUint32(4 + 60 + 136, 0xffffffff, true);
  return bytes;
}

describe('the directory stage', () => {
  const world = {
    'wdmadrigal/wdmadrigal.rgn': RGN, 'wdmadrigal/wdmadrigal.txt.txt': 'IDS_FIELD\tFlarine\\nField',
    'wdmadrigal/wdmadrigal.dyo': dyo('MaFl_Shop', 50, 60),
  };

  it('own drops: the Maxitem cap, x1 and the live x10', () => {
    const dir = buildItemDirectory(resource(BASE_FILES, world), () => {});
    expect(dir.itemRate).toEqual({ value: 10, source: 'Source/_Common/HighRateProfile.h (HighRateProfile::MonsterItem)' });
    const twinkle = dir.items['2950']!.find((s) => s.t === 'drop')!;
    expect(twinkle).toMatchObject({ t: 'drop', m: 20, raw: 300000000, count: 1 });
    // x1: 2 * 3e8 / 2^32; x10: sure
    expect(twinkle.t === 'drop' && twinkle.p).toEqual([0.139698, 1]);
    // the suit comes after it: with Maxitem 1 it rolls only when the stone did not drop
    const suit = dir.items['502']!.find((s) => s.t === 'drop')!;
    const atX1 = (1 - belowChance(3e9, 3e8)) * belowChance(3e9, 2147483647);
    expect(suit.t === 'drop' && suit.p[0]).toBeCloseTo(atX1, 5);
    expect(suit.t === 'drop' && suit.p[1]).toBe(0);
  });

  it('a world-wide drop: the reach rule for each monster, the spawns, their region and the world\'s name', () => {
    const dir = buildItemDirectory(resource(BASE_FILES, world), () => {});
    expect(dir.events).toEqual([{ item: 26000, raw: 61600, minLevel: 1, maxLevel: 150 }]);
    const aibatt = dir.monsters['20']!;
    // the world-wide drop is reached only when neither counted drop met the cap of 1: never at x10
    const none = (1 - belowChance(3e9, 3e8)) * (1 - belowChance(3e9, 2147483647));
    expect(aibatt.reach).toEqual({ a: [0, 0], b: [expect.closeTo(none, 5), 0] });
    expect(aibatt.spawns).toEqual([{ w: 1, x: 100, z: 100, n: 7, a: 0 }]);
    expect(dir.areas).toEqual(['Flarine - Field']);
    expect(dir.worlds).toEqual({ '1': 'Madrigal' });
    // the giant: no own item list, so the world-wide drop is reached for sure
    expect(dir.monsters['23']!.reach).toEqual({ a: [0, 0], b: [1, 1] });
  });

  it('a giant (RANK_BOSS) has no level-gap cut, as the World since 2026-11-24; a common monster keeps it', () => {
    const dir = buildItemDirectory(resource(BASE_FILES, world), () => {});
    expect(dir.monsters['23']!.noLevelCut).toBe(true);
    expect(dir.monsters['20']!.noLevelCut).toBeUndefined();
  });

  it('a DropKind: the kind\'s items of the level range (level - 5 to - 2) share the roll', () => {
    const dir = buildItemDirectory(resource(BASE_FILES, world), () => {});
    const rows = ['502', '503'].map((id) => dir.items[id]!.find((s) => s.t === 'kind'));
    expect(rows.map((r) => r?.t === 'kind' && r.pick)).toEqual([2, 2]);
    expect(rows.every((r) => r?.t === 'kind' && r.p[1]! > r.p[0]!)).toBe(true);
  });

  it('a shop with its NPC\'s place, and a gift box\'s shares', () => {
    const dir = buildItemDirectory(resource(BASE_FILES, world), () => {});
    expect(dir.items['502']!.find((s) => s.t === 'shop')).toEqual({
      t: 'shop', npc: 'Shopper', tab: 'Armor', at: [{ w: 1, x: 50, z: 60, n: 1, a: 0 }],
    });
    const box = dir.items['2950']!.find((s) => s.t === 'box');
    expect(box).toMatchObject({ t: 'box', box: 26000, count: 1 });
    expect(box?.t === 'box' && box.p).toBeCloseTo(0.5, 4);
  });

  it('missing files: the optional ones leave their sources out; no rate fails; a .rgn that cannot be read is a warning', () => {
    const { 'propDropEvent.inc': _e, 'propGiftbox.inc': _g, 'character.inc': _c, 'expTable.inc': _x, ...rest } = BASE_FILES;
    const warnings: string[] = [];
    const dir = buildItemDirectory(resource(rest, { 'wdmadrigal/wdmadrigal.rgn': 'respawn7 5' }), (source, message) => warnings.push(`${source}: ${message}`));
    expect(dir.events).toEqual([]);
    expect(Object.values(dir.items).flat().some((s) => s.t === 'shop' || s.t === 'box')).toBe(false);
    // without the luck table a DropKind's chance is unknown, never guessed
    expect(dir.items['502']!.find((s) => s.t === 'kind')).toMatchObject({ p: [null, null] });
    expect(warnings.some((w) => w.startsWith('expTable.inc'))).toBe(true);
    expect(warnings.some((w) => w.startsWith('World/WdMadrigal/WdMadrigal.rgn'))).toBe(true);
    const noRate = { ...BASE_FILES };
    expect(() => buildItemDirectory(resource(noRate, world, { highRate: () => null }), () => {})).toThrow(/no live item rate/);
    const { 'propMoverEx.inc': _m, ...noDrops } = BASE_FILES;
    expect(() => buildItemDirectory(resource(noDrops, world), () => {})).toThrow(/propMoverEx\.inc not found/);
  });
});

describe('the stage\'s pieces', () => {
  it('the live rate: HighRateProfile\'s MonsterItem through its names, else Constant.inc', () => {
    expect(readItemRate('const float DropRate = 10.0f; // drops\nconst float MonsterItem = DropRate;', null)?.value).toBe(10);
    expect(readItemRate('const float MonsterItem = 3.5f;', null)?.value).toBe(3.5);
    expect(readItemRate(null, '// itemDropRate = 1.0\n  itemDropRate = 7.0 \n')).toEqual({ value: 7, source: 'Resource/Constant.inc (itemDropRate)' });
    expect(readItemRate(null, null)).toBeNull();
  });

  it('Point_In_Poly as the C++ counts its crossings', () => {
    const square: Array<[number, number]> = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
    expect(pointInPoly(square, 5, 5)).toBe(true);
    expect(pointInPoly(square, 15, 5)).toBe(false);
  });

  it('the kind arrays: id order, then dwItemRare (unsigned); a range\'s first and last rare that exist', () => {
    const prop = (id: number, rare: number) => ({ id, kind3: 18, itemRare: rare }) as never;
    const arrays = kindArrays([prop(3, 5), prop(1, 7), prop(2, 5), prop(4, -1), prop(5, 6)]);
    // the exchange sort of OnAfterLoadPropItem (not a stable one), -1 last as an unsigned
    expect(arrays.get(18)!.items.map((p: { id: number }) => p.id)).toEqual([2, 3, 5, 1, 4]);
    expect(kindRange(arrays.get(18), 4, 6)!.map((p: { id: number }) => p.id)).toEqual([2, 3, 5]);
    expect(kindRange(arrays.get(18), 8, 9)).toBeNull();
    expect(kindRange(undefined, 1, 2)).toBeNull();
  });
});
