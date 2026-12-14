// custom (owner 2026-11-24): the `directory` stage's catalog from a small Resource folder written here (the rows are the
// shipped files' own, as gameDataStage.test.ts uses them): drops with the Maxitem cap and the live rate, a world-wide drop's
// reach, a DropKind, the spawns and their region, a shop with its NPC's place, a gift box; and what is missing.

import { describe, expect, it } from 'vitest';
import { belowChance } from '@flyffweb/formats';
import type { WebDirSource } from '@flyffweb/formats';
import { buildItemDirectory, kindArrays, kindRange, pointInPoly, readItemRate, shopSoldIds } from '../src/directory/directoryStage';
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
respawn7 5 23 50 0 50 1 60 1 40 40 60 60 1 30 1 24 1 1 2 0.0 -1 0 0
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

  it('2026-12-09: a boss (RANK_SUPER) and a mid-boss (RANK_MIDBOSS) have no level-gap cut either; an item drops once a kill', () => {
    const files: Record<string, string> = {
      ...BASE_FILES,
      'define.h': `${DEFINES}\n#define MI_SUPER 30\n#define MI_MID 31`,
      'propMover.txt': [moverRow('MI_AIBATT1', 'Aibatt', 1, 1), moverRow('MI_GIANT', 'Giant', 9, 4, 500),
        moverRow('MI_SUPER', 'Super', 9, 7), moverRow('MI_MID', 'Mid', 9, 5)].join('\n'),
      'propMoverEx.inc': `MI_AIBATT1 { Maxitem = 2; DropItem(II_TWINKLE, 300000000, 0, 1); DropItem(II_TWINKLE, 300000000, 0, 1); DropItem(II_SUIT, 3000000000, 0, 1); }
    MI_GIANT { Maxitem = 3; DropKind(IK3_SUIT, 1, 1); }
    MI_SUPER { Maxitem = 1; DropItem(II_SUIT2, 300000000, 0, 1); }
    MI_MID { Maxitem = 1; DropItem(II_SUIT2, 300000000, 0, 1); }`,
    };
    const rgn = RGN.replace('region3', `respawn7 5 30 50 0 50 1 60 1 40 40 60 60 1 30 1 24 1 1 2 0.0 -1 0 0
respawn7 5 31 50 0 50 1 60 1 40 40 60 60 1 30 1 24 1 1 2 0.0 -1 0 0
region3`);
    const dir = buildItemDirectory(resource(files, { ...world, 'wdmadrigal/wdmadrigal.rgn': rgn }), () => {});
    expect(dir.monsters['30']!.noLevelCut).toBe(true);
    expect(dir.monsters['31']!.noLevelCut).toBe(true);
    expect(dir.monsters['20']!.noLevelCut).toBeUndefined();
    // the stone written twice is one row: x1 one of two tries, x10 sure from the first line
    const twinkles = dir.items['2950']!.filter((s) => s.t === 'drop' && s.m === 20);
    expect(twinkles).toHaveLength(1);
    const p = 2 * 3e8 / 2 ** 32;
    expect(twinkles[0]!.t === 'drop' && twinkles[0]!.p[0]).toBeCloseTo(1 - (1 - p) ** 2, 5);
    expect(twinkles[0]!.t === 'drop' && twinkles[0]!.p[1]).toBe(1);
    // at x10 the second stone line is skipped, so it does not fill the cap of 2: the suit still drops
    const suit = dir.items['502']!.find((s) => s.t === 'drop' && s.m === 20)!;
    expect(suit.t === 'drop' && suit.p[0]).toBeCloseTo(belowChance(3e9, 2147483647), 5);
    expect(suit.t === 'drop' && suit.p[1]).toBe(1);
  });

  it('custom 2026-12-14: a monster of Azria has no level-gap cut and drops no lower cards, potions or food', () => {
    const snack = itemRow('II_SNACK', 'Snack', 1, 1).split('\t');
    snack[6] = 'IK2_FOOD';
    const files: Record<string, string> = {
      ...BASE_FILES,
      'define.h': `${DEFINES}\n#define MI_YETI 40\n#define WI_WORLD_KEBARAS 2\n#define IK2_FOOD 14\n#define II_SNACK 2800\n#define II_GEN_MAT_ELE_CANDLE 3204`,
      'propMover.txt': [BASE_FILES['propMover.txt']!, moverRow('MI_YETI', 'Yeti', 73, 1)].join('\n'),
      'propItem.txt': [BASE_FILES['propItem.txt']!, snack.join('\t'), itemRow('II_GEN_MAT_ELE_CANDLE', 'Card', 1, 1)].join('\n'),
      'propMoverEx.inc': `${BASE_FILES['propMoverEx.inc']!}\n    MI_YETI { Maxitem = 5; DropGold(1, 2); DropItem(II_TWINKLE, 300000000, 0, 1); }`,
      'propDropEvent.inc': ['II_BOX', 'II_SNACK', 'II_GEN_MAT_ELE_CANDLE'].map((id) => `DropItem(${id}, 61600, 0, -1, 1, 150);`).join('\n'),
      'World.inc': `${BASE_FILES['World.inc']!}\nWI_WORLD_KEBARAS "WdKebaras"`,
    };
    const rgn = 'respawn7 5 40 100 0 100 7 60 1 90 90 110 110 1 30 1 24 1 1 2 0.0 -1 0 0';
    const dir = buildItemDirectory(resource(files, { ...world, 'wdkebaras/wdkebaras.rgn': rgn }), () => {});
    const from = (item: string): number[] => (dir.items[item] ?? []).flatMap((s) => (s.t === 'drop' ? [s.m] : [])).sort();
    expect(dir.monsters['40']!.noLevelCut).toBe(true);
    expect(dir.monsters['20']!.noLevelCut).toBeUndefined();
    expect(from('2950')).toContain(40);
    expect(from('26000')).toContain(40); // the box still drops there, written out: the rule would give the food too
    expect(dir.monsters['40']!.reach).toBeUndefined();
    expect(from('2800')).not.toContain(40);
    expect(from('3204')).not.toContain(40);
    expect(dir.monsters['20']!.reach).toBeDefined(); // Madrigal's monsters drop as before
  });

  it('2026-12-09: a world-wide line of an item the own list has is written out; the rule stays for the others', () => {
    const files: Record<string, string> = {
      ...BASE_FILES,
      'propDropEvent.inc': 'DropItem(II_TWINKLE, 61600, 0, -1, 1, 150);\nDropItem(II_BOX, 61600, 0, -1, 1, 150);',
      // a cap of 3: the Twinkle Stone can have dropped while the loop goes on
      'propMoverEx.inc': BASE_FILES['propMoverEx.inc']!.replace('Maxitem = 1;', 'Maxitem = 3;'),
    };
    const dir = buildItemDirectory(resource(files, world), () => {});
    const aibatt = dir.monsters['20']!;
    expect(aibatt.reach).toBeDefined();
    // the Twinkle Stone: its own row and its world-wide row, which rolls only when the own line did not drop it
    const twinkles = dir.items['2950']!.filter((s) => s.t === 'drop' && s.m === 20);
    expect(twinkles.map((s) => s.t === 'drop' && s.event === true)).toEqual([false, true]);
    const own = twinkles[0]!.t === 'drop' ? twinkles[0]!.p : [0, 0];
    const event = twinkles[1]!.t === 'drop' ? twinkles[1]!.p : [0, 0];
    expect(event[1]).toBe(0); // x10: the own line always drops it
    expect(event[0]).toBeGreaterThan(0);
    expect(event[0]).toBeLessThan(own[0]!);
    // the box has no own line: no written row, the rule gives it
    expect((dir.items['26000'] ?? []).filter((s) => s.t === 'drop' && s.m === 20)).toEqual([]);
  });

  it('custom (owner 2026-12-12): an EX Floor 1 monster has no world-wide food, potion, quest item or low card; the others keep them', () => {
    const files: Record<string, string> = {
      ...BASE_FILES,
      'define.h': `${DEFINES}\n#define MI_EX1_HARPY01 1184\n#define II_GEN_MAT_ELE_CANDLE 2700\n#define IK2_FOOD 13\n#define II_FOOD 2801`,
      'propMover.txt': `${BASE_FILES['propMover.txt']}\n${moverRow('MI_EX1_HARPY01', 'Ember', 9, 1)}`,
      'propItem.txt': [BASE_FILES['propItem.txt']!, itemRow('II_GEN_MAT_ELE_CANDLE', 'Card', 1, 1, '='),
        itemRow('II_FOOD', 'Food', 1, 1, '=').replace('IK2_ARMOR', 'IK2_FOOD')].join('\n'),
      'propDropEvent.inc': ['II_GEN_MAT_ELE_CANDLE', 'II_FOOD', 'II_BOX'].map((item) => `DropItem(${item}, 61600, 0, -1, 1, 150);`).join('\n'),
    };
    const rgn = RGN.replace('region3', 'respawn7 5 1184 50 0 50 3 60 1 40 40 60 60 1 30 1 24 1 1 2 0.0 -1 0 0\nregion3');
    const dir = buildItemDirectory(resource(files, { ...world, 'wdmadrigal/wdmadrigal.rgn': rgn }), () => {});
    const of = (item: number) => (dir.items[String(item)] ?? []).filter((s) => s.t === 'drop' && s.m === 1184);
    expect(of(2700)).toEqual([]);
    expect(of(2801)).toEqual([]);
    // what is left is written out: the window's rule gives a monster with `reach` every line of its level
    expect(of(26000)).toHaveLength(1);
    expect(dir.monsters['1184']!.reach).toBeUndefined();
    expect(dir.monsters['20']!.reach).toBeDefined();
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

describe('2026-12-02: the monsters only a GM brings, and the items only they give', () => {
  const world = {
    'wdmadrigal/wdmadrigal.rgn': RGN, 'wdmadrigal/wdmadrigal.txt.txt': 'IDS_FIELD\tFlarine\\nField',
  };
  const files: Record<string, string> = {
    ...BASE_FILES,
    'define.h': `${DEFINES}\n${['MI_GM 24', 'MI_MINION 25', 'MI_QBOSS 26', 'II_GMONLY 2951', 'II_GMBOX 26002'].map((l) => `#define ${l}`).join('\n')}`,
    'propMover.txt': `${BASE_FILES['propMover.txt']}\n${[moverRow('MI_GM', 'Gm', 10, 1), moverRow('MI_MINION', 'Minion', 5, 1), moverRow('MI_QBOSS', 'Qboss', 20, 4)].join('\n')}`,
    'propItem.txt': `${BASE_FILES['propItem.txt']}\n${itemRow('II_GMONLY', 'GmOnly', 1, 1, '=')}\n${itemRow('II_GMBOX', 'GmBox', 1, 1, '=')}`,
    'propMoverEx.inc': `${BASE_FILES['propMoverEx.inc']}
      MI_GM { Maxitem = 3; DropItem(II_GMONLY, 300000000, 0, 1); DropItem(II_TWINKLE, 300000000, 0, 1); DropItem(II_GMBOX, 300000000, 0, 1); }
      MI_GIANT { AI { #battle { Attack summon 10 1 MI_MINION } } }`,
    'propGiftbox.inc': `${BASE_FILES['propGiftbox.inc']}\nGiftBox II_GMBOX { II_GMONLY 5000 1 II_SUIT2 5000 1 }`,
    'propPartyQuest.inc': `QUEST_IBLBOSS
{
  World = WI_WORLD_MADRIGAL
  Wormon
  {
    MI_QBOSS, 10, 0, 20
  }
}
QUEST_BOSS_LV1
{
  World = WI_WORLD_MADRIGAL
  Wormon
  {
    MI_GM, 1, 0, 2
  }
}`,
  };

  it('a monster with no spawn is left out with its drops; what only it gives is hidden, and so is a box only it drops', () => {
    const dir = buildItemDirectory(resource(files, world), () => {});
    expect(dir.monsters['24']).toBeUndefined();
    expect(dir.hidden).toEqual([2951, 26002]);
    expect(dir.items['2951']).toBeUndefined();
    expect(dir.items['2950']!.some((s) => 'm' in s && s.m === 24)).toBe(false);
    // Suit2 keeps its other sources; the hidden box is not one of them any more
    expect(dir.items['503']!.some((s) => s.t === 'box')).toBe(false);
    expect(dir.items['503']!.length).toBeGreaterThan(0);
  });

  it('a monster a met one summons is kept, with who summons it; a party quest\'s boss is placed (QUEST_BOSS_LV1-3 need WORMON)', () => {
    const dir = buildItemDirectory(resource(files, world), () => {});
    expect(dir.monsters['25']).toMatchObject({ spawns: [], summonedBy: [23] });
    expect(dir.monsters['26']!.spawns).toEqual([{ w: 1, x: 10, z: 20, n: 1, a: 0 }]);
    const wormon = buildItemDirectory(resource(files, world, { worldIni: () => 'LANG\t1\r\nWORMON\r\n' }), () => {});
    expect(wormon.monsters['24']!.spawns).toEqual([{ w: 1, x: 1, z: 2, n: 1, a: 0 }]);
    expect(wormon.hidden).toEqual([]);
    expect(wormon.items['2951']!.length).toBeGreaterThan(0);
  });

  it('a .rgn that cannot be read leaves no monster out', () => {
    const warnings: string[] = [];
    const dir = buildItemDirectory(resource(files, { 'wdmadrigal/wdmadrigal.rgn': 'respawn7 5' }), (source, message) => warnings.push(`${source}: ${message}`));
    expect(dir.monsters['24']).toBeDefined();
    expect(dir.hidden).toEqual([]);
    expect(warnings.some((w) => w.startsWith('World: a .rgn was not read'))).toBe(true);
  });
});

describe('custom items the directory never shows', () => {
  it('hides the Mini Mocomochi', () => {
    const files = {
      ...BASE_FILES,
      'define.h': `${DEFINES}\n#define II_PET_MOCOMOCHI 20319`,
      'propItem.txt': `${BASE_FILES['propItem.txt']}\n${itemRow('II_PET_MOCOMOCHI', 'MiniMoco', 1, 1, '=')}`,
    };
    expect(buildItemDirectory(resource(files), () => {}).hidden).toContain(20319);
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

// custom (owner 2026-12-10): the inventory's rarity light reads `data/shopSold.json`, the items an NPC shop sells
describe('shopSoldIds', () => {
  it('lists every item a shop sells (a chip shop too), ascending, and nothing else', () => {
    const drop: WebDirSource = { t: 'drop', m: 1, raw: 1, p: [0.1, 0.1], count: 1 };
    const at = [{ w: 1, x: 6968, z: 3328, n: 1 }];
    const items: Record<string, WebDirSource[]> = {
      '61': [{ t: 'shop', npc: 'A', tab: 'Weapon', at }],
      '136': [drop],
      '7': [drop, { t: 'shop', npc: 'B', tab: 'Armor', chip: true, at }],
      '9': [],
      '500': [{ t: 'box', box: 26000, p: 0.5, count: 1 }, { t: 'reward', quest: 3, count: 1 }],
    };
    expect(shopSoldIds(items)).toEqual([7, 61]);
  });

  // review 2026-12-10: KePe_Rocbin and KePe_Ciel are in character.inc but in no .dyo, so no player reaches them; their
  // 64 level-60 helmets and suits are sold nowhere else and must not count as sold
  it('leaves out a vendor no world places, unless a placed vendor sells the item too', () => {
    const at = [{ w: 1, x: 6968, z: 3328, n: 1 }];
    const items: Record<string, WebDirSource[]> = {
      '5400': [{ t: 'shop', npc: 'Rocbin', tab: 'Helmet' }],
      '5401': [{ t: 'shop', npc: 'Ciel', tab: 'Suit', at: [] }],
      '502': [{ t: 'shop', npc: 'Rocbin', tab: 'Suit' }, { t: 'shop', npc: 'Boboku', tab: 'Armor', at }],
    };
    expect(shopSoldIds(items)).toEqual([502]);
  });
});
