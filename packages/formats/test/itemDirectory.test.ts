// custom (owner 2026-11-24): the Item Directory's readers (inc/dropScripts.ts, world/respawns.ts, the QuestItem callback of
// readPropQuest) and its drop maths (web/dropMath.ts), checked against numbers worked by hand from the World's C++
// (docs/2026-11-24-item-directory.md).

import { describe, expect, it } from 'vitest';
import {
  belowChance, chestChances, dropRoll, exchangePayChances, giftboxChance, kindItemChance, kindThreshold, listChances,
  luckRowOf, pickChance, questDropChance, readDropEvents, readDungeonScript, readExcept, readExchanges, readExpDropLuck,
  readGiftboxes, readGuildQuestSpawns, readMoverSummons, readPackItems, readPartyQuestSpawns, readPropMoverExDrops,
  readPropQuest, readRandomEventMonsters, readRespawns, readSecretRoomMonsters, TWO_32,
} from '../src/index';
import type { QuestDrop } from '../src/index';

const defines = new Map<string, number>([
  ['MI_AIBATT1', 20], ['MI_GIANT', 23], ['II_TWINKLE', 2950], ['II_POTION', 2544], ['II_SWORD', 22000], ['IK3_SWD', 2],
  ['II_BOX', 26000], ['II_PACK', 26001], ['LANG_KOR', 0], ['LANG_ENG', 1], ['MMI_EVENT', 70], ['TID_SET1', 9001],
  ['QUEST_ONE', 1500],
]);

describe('the World\'s scripts', () => {
  it('propMoverEx.inc: Maxitem, DropItem (a written 3000000000 is atoi\'s 2147483647), DropKind, DropGold; AI blocks passed', () => {
    const text = `
      // a comment
      MI_AIBATT1
      {
        Maxitem = 2;
        DropGold(6, 9);
        DropItem(II_TWINKLE, 300000000, 0, 1);
        m_nAttackFirstRange = 8;
        AI
        {
          #Scan { scan }
          #battle { Attack cunning low }
          #move { Loot d 5 }
        }
        DropKind(IK3_SWD, 3, 5);
      }
      MI_GIANT
      {
        DropItem(II_POTION, 3000000000, 2, -1);
        randomItem { 1 2 3 }
      }
      MI_AIBATT1
      {
        DropItem(II_SWORD, 100, 0, 1);
      }`;
    const drops = readPropMoverExDrops(text, defines);
    expect(drops.get(20)).toEqual({
      maxItems: 2,
      entries: [
        { kind: 'gold', min: 6, max: 9 },
        { kind: 'item', item: 2950, probability: 300000000, level: 0, number: 1 },
        { kind: 'item', item: 22000, probability: 100, level: 0, number: 1 },
      ],
      kinds: [2],
    });
    expect(drops.get(23)).toEqual({ maxItems: 0, entries: [{ kind: 'item', item: 2544, probability: 2147483647, level: 2, number: -1 }], kinds: [] });
  });

  it('propMoverEx.inc: an AI # section ends at its first }, as LoadPropMoverEx_AI reads it (2026-12-02, MI_GRRR4)', () => {
    // `#move { loot d 5 { } }`: the inner } ends #move, the next one AI, the next the mover; the next mover's drops are its own
    const text = 'MI_AIBATT1 { DropItem(II_TWINKLE, 5, 0, 1); AI { #battle { Attack } #move { loot d 5 { } } } MI_GIANT { DropItem(II_SWORD, 7, 0, 1); }';
    const drops = readPropMoverExDrops(text, defines);
    expect(drops.get(20)!.entries.map((e) => (e.kind === 'item' ? e.item : 0))).toEqual([2950]);
    expect(drops.get(23)!.entries.map((e) => (e.kind === 'item' ? e.item : 0))).toEqual([22000]);
  });

  it('propMoverEx.inc: a name no header defines reads 0 with a warning, and the rest is still read', () => {
    const warnings: string[] = [];
    const drops = readPropMoverExDrops('MI_AIBATT1 { DropItem(II_NOPE, 5, 0, 1); DropItem(II_SWORD, 7, 0, 1); }', defines, 'x', (m) => warnings.push(m));
    expect(drops.get(20)!.entries.map((e) => (e.kind === 'item' ? e.item : 0))).toEqual([0, 22000]);
    expect(warnings).toHaveLength(1);
  });

  it('propDropEvent.inc: the lines outside comments, in order', () => {
    const lines = readDropEvents('/* DropItem(II_SWORD, 1, 0, -1, 1, 2); */\nDropItem(II_SWORD, 100000, 0, -1, 10, 20);\n// DropItem(II_POTION, 1, 0, -1, 1, 1);\nDropItem(II_POTION, 61600, 0, -1, 1, 150);', defines);
    expect(lines).toEqual([
      { item: 22000, probability: 100000, level: 0, number: -1, minLevel: 10, maxLevel: 20 },
      { item: 2544, probability: 61600, level: 0, number: -1, minLevel: 1, maxLevel: 150 },
    ]);
  });

  it('expTable.inc: the expDropLuck block, 122 rows of 11, other blocks passed over', () => {
    const numbers = Array.from({ length: 13 }, (_, i) => String(i * 10)).join(' ');
    const luck = readExpDropLuck(`expCharacter { 1 2 3 }\nexpDropLuck\n{\n${numbers}\n}`);
    expect(luck).toHaveLength(122);
    expect(luck![0]).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(luck![1]).toEqual([110, 120, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(readExpDropLuck('expCharacter { 1 }')).toBeNull();
  });

  it('propGiftbox.inc: each statement\'s scale, the running totals, the last one made 1,000,000 (Verify)', () => {
    const boxes = readGiftboxes('GiftBox II_BOX\n{\n II_TWINKLE 1000 1\n II_POTION 2000 2\n}\nGiftBox6 II_BOX\n{\n II_SWORD 100 1 0 0 0\n}', defines);
    expect(boxes.get(26000)).toEqual([
      { item: 2950, count: 1, cumulative: 100000 },
      { item: 2544, count: 2, cumulative: 300000 },
      { item: 22000, count: 1, cumulative: 1000000 },
    ]);
  });

  it('propPackItem.inc: the package\'s items and counts', () => {
    expect(readPackItems('PackItem II_PACK 0\n{\n II_TWINKLE 0 3\n II_SWORD 0 1\n}', defines).get(26001))
      .toEqual([{ item: 2950, count: 3 }, { item: 22000, count: 1 }]);
  });

  it('except.txt: only the World\'s language block counts', () => {
    const rules = readExcept(`LANG_KOR 0 { ItemProp { II_SWORD { dwShopAble = -1; worldDrop = 0; } } }
      LANG_ENG 0 { ItemProp { II_TWINKLE { fFlightSpeed = 0.002; worldDrop = 0; } II_POTION { dwShopAble = -1; } } }`, defines, 1, 0);
    expect([...rules.noWorldDrop]).toEqual([2950]);
    expect([...rules.shopAble]).toEqual([[2544, -1]]);
  });

  it('Exchange_Script.txt: sets, needs, the pay list cut to 1,000,000 and topped up on the last entry, the optional flag', () => {
    const menus = readExchanges(`MMI_EVENT
      {
        DESCRIPTION { TID_SET1 }
        SET TID_SET1
        {
          RESULTMSG { TID_SET1 TID_SET1 }
          CONDITION { II_TWINKLE 30 PENYA 1000 }
          REMOVE { II_TWINKLE 30 }
          PAY 1 { II_SWORD 1 600000 1 II_POTION 2 300000 }
        }
        SET TID_SET1
        {
          PAY 1 { II_SWORD 1 900000 II_POTION 1 300000 II_TWINKLE 1 100 }
        }
      }`, defines);
    const sets = menus.get(70)!;
    expect(sets[0]).toEqual({
      titleId: 9001, needs: [{ item: 2950, count: 30 }, { item: -2, count: 1000 }], needsPoints: false, payNum: 1,
      pay: [{ item: 22000, count: 1, probability: 600000 }, { item: 2544, count: 2, probability: 400000 }],
    });
    expect(sets[1]!.pay).toEqual([{ item: 22000, count: 1, probability: 900000 }, { item: 2544, count: 1, probability: 100000 }]);
  });

  it('.rgn: respawn rows of each version, a chest\'s control block, and the titled regions', () => {
    const jobs32 = Array.from({ length: 32 }, () => '0').join(' ');
    const text = `respawn7 5 20 3016.8 71.0 2479.0 12 55 1 2964 2422 3045 2539 1 30 1 24 1 1 2 0.000000 -1 0 0
      respawn 4 2950 10 0 20 3 60 0 0 0 40 40
      respawn7 2 38 100 0 200 1 60 0 90 190 110 210 1 30 1 24 1 1 2 0.0 -1 0 1 0 0 0 0 0 0 ${jobs32} 0 1 3 2950 2544 0 0 1500000000 3000000000 0 0 20 0 0 2 0 0 0 0 0 0 0 0 0 0 0 0 0 0
      region3 6 10 3344.9 87.1 2454.3 0x10 11 1 "" "" 0 0.0 0.0 0.0 3247 2253 3449 2482 "" 0 -1 -1 -1 -1 -1 -1 -1 -1 0 0 0
      title 1
      {
      IDS_PLAIN
      }
      desc 0
      region3 6 10 0 0 0 0x0 0 0 "" "" 0 0.0 0.0 0.0 0 0 10 10 "" 0 -1 -1 -1 -1 -1 -1 -1 -1 0 0 0
      title 0
      desc 1
      {
      IDS_DESC
      }`;
    const { respawns, regions } = readRespawns(text, new Map([['IDS_PLAIN', 'Plain of Bubble'], ['IDS_DESC', 'x']]), 'test.rgn');
    expect(respawns.map((r) => [r.type, r.index, r.count, r.rect])).toEqual([
      [5, 20, 12, [2964, 2422, 3045, 2539]], [4, 2950, 3, [0, 0, 40, 40]], [2, 38, 1, [90, 190, 110, 210]],
    ]);
    expect(respawns[2]!.ctrl).toEqual({
      minItems: 1, maxItems: 3, items: [2950, 2544, 0, 0], chances: [1500000000, 2147483647, 0, 0], mobKinds: [20, 0, 0], mobCounts: [2, 0, 0],
    });
    expect(regions).toEqual([{ rect: [3247, 2253, 3449, 2482], title: 'Plain of Bubble' }]);
  });

  it('readPropQuest tells each QuestItem with its quest and state, and the catalog is unchanged', () => {
    const drops: QuestDrop[] = [];
    const text = `QUEST_ONE
      {
        SetTitle( "One" );
        QuestItem( MI_AIBATT1, II_TWINKLE, 3000000000, 2 );
        state 1
        {
          QuestItem( MI_GIANT, II_POTION, 1000, 1 );
        }
      }`;
    const quests = readPropQuest(text, defines, new Map(), 'q.inc', undefined, (d) => drops.push(d));
    expect(drops).toEqual([
      { quest: 1500, state: 0, mover: 20, item: 2950, probability: 2147483647, number: 2 },
      { quest: 1500, state: 1, mover: 23, item: 2544, probability: 1000, number: 1 },
    ]);
    expect(quests[0]).not.toHaveProperty('questDrops');
  });
});

describe('the drop maths', () => {
  it('xRandom( 3e9 ) is xRand() % 3e9 on 32 bits: a value under 2^32 - 3e9 comes twice', () => {
    // 300,000,000 out of 3,000,000,000 is 10% as written; the World gives 2 * 3e8 / 2^32
    expect(belowChance(3e9, 3e8)).toBeCloseTo(0.1396984, 7);
    expect(belowChance(3e9, 3e9)).toBe(1);
    expect(belowChance(3e9, 2e9)).toBeCloseTo((2e9 + 1294967296) / TWO_32, 12);
    expect(belowChance(1_000_000, 1_000_000)).toBe(1);
    expect(belowChance(3e9, 0)).toBe(0);
    expect(pickChance(11, 0) * 4 + pickChance(11, 10) * 7).toBeCloseTo(1, 12);
  });

  it('DropItem: x1 and x10, a written "100%" (atoi\'s 2147483647) is 80.15% at x1', () => {
    expect(dropRoll(300000000, 1)).toBeCloseTo(0.1396984, 7);
    expect(dropRoll(300000000, 10)).toBe(1);
    expect(dropRoll(2147483647, 1)).toBeCloseTo((2147483647 + 1294967296) / TWO_32, 12);
    // the Craft Stone's world drop: 61,600 a roll; 1 in 3,486 at x10 (not 1 in 4,870 as 61600 * 10 / 3e9 would say)
    expect(1 / dropRoll(61600, 10)).toBeCloseTo(3486.2, 1);
    expect(questDropChance(0)).toBeCloseTo(2 / TWO_32, 15);
  });

  it('the Maxitem cap: on the ground the loop stops when the counted drops reach it exactly', () => {
    const { chances, end } = listChances([
      { item: true, counted: true, p: 1 }, { item: true, counted: true, p: 1 }, { item: true, counted: true, p: 0.5 },
    ], 2, false);
    expect(chances).toEqual([1, 1, 0]);
    expect(end).toBe(0);
    // a -1 entry counts nothing, so it never fills the cap
    expect(listChances([{ item: true, counted: false, p: 1 }, { item: true, counted: true, p: 0.5 }], 1, false).chances).toEqual([1, 0.5]);
    // penya rolls nothing
    expect(listChances([{ item: false, counted: false, p: 1 }, { item: true, counted: true, p: 0.25 }], 1, false).chances).toEqual([0, 0.25]);
  });

  it('the Maxitem cap: no Maxitem (0) on the ground stops at a -1 drop while nothing counted; a flyer stops at its first', () => {
    const entries = [{ item: true, counted: false, p: 0.5 }, { item: true, counted: false, p: 0.5 }];
    expect(listChances(entries, 0, false).chances).toEqual([0.5, 0.25]);
    expect(listChances([{ item: true, counted: true, p: 1 }, ...entries], 0, false).chances).toEqual([1, 0.5, 0.5]);
    expect(listChances([{ item: true, counted: true, p: 0.5 }, { item: true, counted: true, p: 1 }], 0, true).chances).toEqual([0.5, 0.5]);
  });

  it('2026-12-09: an item drops once a kill (Mover.cpp setDroppedItems): a second line of it is skipped and fills no place', () => {
    const twice = listChances([
      { item: true, counted: true, p: 0.5, id: 1 }, { item: true, counted: true, p: 0.5, id: 1 }, { item: true, counted: true, p: 1, id: 2 },
    ], 2, false);
    // the second line rolls only when the first did not drop; the third still has a place either way
    expect(twice.chances).toEqual([0.5, 0.25, 1]);
    expect(twice.end).toBeCloseTo(0.25, 12);
    // Beast Overlord Khan at x100: 7 gems written 5 times each are 7 drops, so a cap of 30 leaves room for the jewelry
    const gems = Array.from({ length: 35 }, (_, k) => ({ item: true, counted: true, p: 1, id: 100 + (k % 7) }));
    const khan = listChances([...gems, { item: true, counted: true, p: 0.3, id: 1 }], 30, false);
    expect(khan.chances.slice(0, 7)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(khan.chances.slice(7, 35).every((c) => c === 0)).toBe(true);
    expect(khan.chances[35]).toBeCloseTo(0.3, 12);
    // zero: still going with nothing counted
    expect(listChances([{ item: true, counted: true, p: 0.5 }], 0, false).zero).toBe(0.5);
  });

  it('2026-12-09: past 6 repeated items open at once, the ones left out get their chances from a pass that follows them', () => {
    // 12 items on the own list come again at the end (as a boss's items in the world-wide lines): 12 long spans
    const own = Array.from({ length: 12 }, (_, k) => ({ item: true, counted: true, p: 0.5, id: k }));
    const again = Array.from({ length: 12 }, (_, k) => ({ item: true, counted: false, p: 0.5, id: k }));
    const open = listChances([...own, ...again], 99, false).chances;
    expect(open.slice(0, 12)).toEqual(Array(12).fill(0.5));
    // followed in the main pass or not, an item dropped on its first line never drops again: 0.5 * (1 - 0.5)
    expect(open.slice(12).every((c) => Math.abs(c - 0.25) < 1e-12)).toBe(true);
    // near the cap the again-line rolls only while the loop goes on: with a cap of 1 nothing that dropped is still going
    // (8 items: ids 6 and 7 are left out of the main pass)
    const capped = listChances([...own.slice(0, 8), ...again.slice(0, 8)], 1, false).chances;
    expect(capped[8]).toBeCloseTo(0.5 ** 9, 12);
    expect(capped[15]).toBeCloseTo(0.5 ** 9, 12);
  });

  it('DropKind: the luck row, the correction, the ability option tries from +a down to +0', () => {
    expect(luckRowOf(0)).toBeNull();
    expect(luckRowOf(1)).toBe(0);
    expect(luckRowOf(130)).toBe(119);
    expect(luckRowOf(-1)).toBe(119);
    expect(kindThreshold(1000, 150)).toBe(1500);
    // a row that always succeeds at +0 drops for sure; a row of zeros never
    expect(kindItemChance(Array(11).fill(2147483647), 300, 10)).toBe(1);
    expect(kindItemChance(Array(11).fill(0), 100, 10)).toBe(0);
    // only +0 can succeed: every a reaches k = 0, so the chance is that one roll
    const row = [30000000, ...Array(10).fill(0)];
    expect(kindItemChance(row, 100, 1)).toBeCloseTo(belowChance(3e9, 30000000), 12);
  });

  it('a chest: the count, then slot by slot while some is left', () => {
    // min 1, max 2: the count is xRandom( 1 ) + 1 + 1 = 2; two sure slots, a third gets nothing
    expect(chestChances({ minItems: 1, maxItems: 2, items: [1, 2, 3, 4], chances: [2147483647 * 2, 2147483647 * 2, 2147483647 * 2, 0] }, () => true))
      .toEqual([1, 1, 0, 0]);
    // no drop at all when max is not above min
    expect(chestChances({ minItems: 1, maxItems: 1, items: [1, 0, 0, 0], chances: [3e9, 0, 0, 0] }, () => true)).toBeNull();
    // a slot that is not an item ends the loop
    expect(chestChances({ minItems: 1, maxItems: 3, items: [1, 99, 2, 0], chances: [3e9, 3e9, 3e9, 0] }, (i) => i !== 99)).toEqual([1, 0, 0, 0]);
  });

  it('a gift box: each entry\'s share of xRandom( 1000000 ); a total past 1,000,000 starves the later entries', () => {
    expect(giftboxChance([100000, 300000, 1000000], 0)).toBeCloseTo(0.1, 4);
    expect(giftboxChance([100000, 300000, 1000000], 1)).toBeCloseTo(0.2, 4);
    expect(giftboxChance([100000, 300000, 1000000], 2)).toBeCloseTo(0.7, 4);
    expect(giftboxChance([800000, 1200000, 1000000], 1)).toBeCloseTo(0.2, 4);
    expect(giftboxChance([800000, 1200000, 1000000], 2)).toBe(0);
  });

  it('an exchange: one of the list by weight, or several drawn without putting back', () => {
    const one = exchangePayChances([600000, 400000], 1)!;
    expect(one[0]).toBeCloseTo(0.6, 5);
    expect(one[1]).toBeCloseTo(0.4, 5);
    expect(exchangePayChances([500000, 500000], 2)).toEqual([1, 1]);
    // two of three (0.5, 0.3, 0.2): P(A) = 0.5 + 0.3*0.5/0.7 + 0.2*0.5/0.8
    const two = exchangePayChances([500000, 300000, 200000], 2)!;
    // (the modulo bias of xRandom moves it in the fifth decimal)
    expect(two[0]).toBeCloseTo(0.5 + (0.3 * 0.5) / 0.7 + (0.2 * 0.5) / 0.8, 4);
    expect(two.reduce((a, b) => a + b, 0)).toBeCloseTo(2, 5);
    expect(exchangePayChances(Array(17).fill(58823), 2)).toBeNull();
  });
});
describe('the spawn scripts (2026-12-02: which monsters the World puts into the game by itself)', () => {
  const more = new Map([...defines, ['MI_NYX', 963], ['MI_SMALLNYX', 962], ['WI_WORLD_MADRIGAL', 1]]);

  it('propMoverEx.inc: the #battle Summon of each mover (the last wins); Summon outside #battle is not one', () => {
    const text = `MI_NYX { AI { #Scan { scan } #battle { Attack summon 10 1 MI_SMALLNYX recovery 10 30 100 m } #move { loot d 5 { } } }
      MI_GIANT { AI { #battle { summon 5 2 MI_AIBATT1 } } }
      MI_AIBATT1 { randomItem { 1 } AI { #move { summon } } DropItem(II_SWORD, 7, 0, 1); }`;
    expect([...readMoverSummons(text, more)]).toEqual([[963, 962], [23, 20]]);
  });

  it('randomeventmonster.inc: each monster\'s spots', () => {
    const text = 'MI_GIANT { nInterval 60 nReplace 30 bActiveAttack 1 vRangda { WI_WORLD_MADRIGAL 100 0 200 WI_WORLD_MADRIGAL 300.5 1 400 } }';
    expect([...readRandomEventMonsters(text, more)]).toEqual([[23, [{ world: 1, x: 100, z: 200 }, { world: 1, x: 300.5, z: 400 }]]]);
  });

  it('PartyDungeon.lua / RunDungeon.lua: each dungeon\'s SetMonster lines and SetAdminOnly; comments and templates left out', () => {
    const text = `--[[ AddDungeon( "WI_NOPE" ) ]]
      AddDungeon( "WI_ONE" )
      {
        SetMonster( MONSTER_NORMAL, "MI_AIBATT1", false, 10, 20, 30 )
        -- SetMonster( MONSTER_NORMAL, "MI_GIANT", true, 1, 2, 3 )
        SetMonster( MONSTER_BOSS, strMonsterId, true, 1, 2, 3 )
      }
      AddRunDungeon( "WI_TWO" )
        SetAdminOnly( true )
        SetMonster( MONSTER_BOSS, "MI_GIANT", true, -5.5, 0, 7 )`;
    expect(readDungeonScript(text)).toEqual([
      { world: 'WI_ONE', adminOnly: false, monsters: [{ mover: 'MI_AIBATT1', x: 10, z: 30, count: 1 }] },
      { world: 'WI_TWO', adminOnly: true, monsters: [{ mover: 'MI_GIANT', x: -5.5, z: 7, count: 1 }] },
    ]);
  });

  it('SecretRoom.lua: AddMonster at the middle of its box, with its count', () => {
    expect(readSecretRoomMonsters('AddMonster( SRCONT_EAST, "MI_GIANT", 3, false, 100, 200, 300, 400, 1 )'))
      .toEqual([{ mover: 'MI_GIANT', count: 3, x: 200, z: 300 }]);
  });

  it('propPartyQuest.inc: each quest\'s World and Wormon monsters; propGuildQuest.inc: Wormon at Position', () => {
    const party = `QUEST_BOSS_LV1
      {
        World = 210 // a note
        Wormon
        {
          // ID, Pos
          MI_GIANT, 267.8, 100, 338, // here
          MI_AIBATT1, 256, 100, 216
        }
        State 0 { desc = "x" }
      }`;
    expect(readPartyQuestSpawns(party)).toEqual([{
      quest: 'QUEST_BOSS_LV1', world: '210',
      monsters: [{ mover: 'MI_GIANT', x: 267.8, z: 338, count: 1 }, { mover: 'MI_AIBATT1', x: 256, z: 216, count: 1 }],
    }]);
    const guild = `QUEST_WARMON_LV1
      {
        World = WI_WORLD_MADRIGAL
        Wormon = MI_GIANT
        Position = 3892.785, 78.038, 3960.506
      //  Position = 1, 2, 3
      }`;
    expect(readGuildQuestSpawns(guild)).toEqual([{
      quest: 'QUEST_WARMON_LV1', world: 'WI_WORLD_MADRIGAL', monsters: [{ mover: 'MI_GIANT', x: 3892.785, z: 3960.506, count: 1 }],
    }]);
  });
});
