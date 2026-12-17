// custom (owner 2026-12-01): the daily dungeon's seven packets and five snapshots (world/dungeon.ts; DUNGEON_GOAL 2026-12-02).
// 2026-12-06 (Dark Ivillis): the difficulty in the list, the ready check, the entry, the run and the goal; DUNGEON_BOSS.
// 2026-12-08: each difficulty's level and boss rates, the chest's +N, DUNGEON_LOOT.
import { describe, expect, it } from 'vitest';
import {
  DARK_IVILLIS_DIFFICULTIES, encodeBundle, writeDungeonBoss, writeDungeonChestOffer, writeDungeonChestPeek, writeDungeonChestResult, writeDungeonGoal,
  writeDungeonGrade, writeDungeonList, writeDungeonLoot, writeDungeonRank, writeDungeonReady, writeDungeonRun,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  DungeonMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeDungeonChestPeek, encodeDungeonChestPick, encodeDungeonEnter,
  encodeDungeonLeave, encodeDungeonList, encodeDungeonRank, encodeDungeonReadyAnswer, encodeDungeonReadyCheck, encodeDungeonReturn,
  readBundle,
} from '../src';
import type { DungeonEntry, DungeonGoal, DungeonGrade, DungeonRankEntry } from '../src';
import { ArWriter } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

function typeOf(bytes: Uint8Array): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
}

const IVILLIS: DungeonEntry = {
  worldId: 245, name: 'Ivillis Dungeon', kind: 'daily', minLevel: 45, maxLevel: 0, minPlayers: 1, maxPlayers: 4,
  clearsPerReset: 1, myClears: 0, secondsToReset: 3600,
  difficulties: [{ name: 'Normal', hp: 100, damage: 100, exp: 100, bossDrops: 1, minLevel: 45, bossDamage: 0, midBossHp: 0, finalBossHp: 0, bossBars: 0 }],
  description: '',
};

describe('the daily dungeon packets (custom, owner 2026-12-01)', () => {
  it('the ids', () => {
    expect([
      PacketType.DUNGEON_LIST, PacketType.DUNGEON_READY_CHECK, PacketType.DUNGEON_READY_ANSWER, PacketType.DUNGEON_ENTER,
      PacketType.DUNGEON_RETURN, PacketType.DUNGEON_LEAVE, PacketType.DUNGEON_CHEST_PICK,
    ]).toEqual([0x8fff0150, 0x8fff0151, 0x8fff0152, 0x8fff0153, 0x8fff0154, 0x8fff0155, 0x8fff0156]);
    // MsgHdr.h's SNAPSHOTTYPE_DUNGEON_*; 0x9A0A is the advance-assist branch's SNAPSHOTTYPE_ASSIST_STATE
    expect(DungeonMessageType).toEqual({
      DUNGEON_LIST: 0x9a05, DUNGEON_READY: 0x9a06, DUNGEON_CHEST: 0x9a07, DUNGEON_RUN: 0x9a08, DUNGEON_GOAL: 0x9a0b,
      DUNGEON_BOSS: 0x9a0c, DUNGEON_LOOT: 0x9a0e, DUNGEON_GRADE: 0x9a0f, DUNGEON_RANK: 0x9a23,
    });
    expect(PacketType.DUNGEON_RANK).toBe(0x8fff015b);
  });

  it('each encoder starts with its id and round-trips', () => {
    const cases: Array<[Uint8Array, number, number, unknown]> = [
      [encodeDungeonList(), PacketType.DUNGEON_LIST, 0, { type: 'dungeonListAsk' }],
      [encodeDungeonReadyCheck(245), PacketType.DUNGEON_READY_CHECK, 5, { type: 'dungeonReadyCheck', worldId: 245, difficulty: 0 }],
      [encodeDungeonReadyCheck(245, 2), PacketType.DUNGEON_READY_CHECK, 5, { type: 'dungeonReadyCheck', worldId: 245, difficulty: 2 }],
      [encodeDungeonReadyAnswer(true), PacketType.DUNGEON_READY_ANSWER, 1, { type: 'dungeonReadyAnswer', ready: true }],
      [encodeDungeonReadyAnswer(false), PacketType.DUNGEON_READY_ANSWER, 1, { type: 'dungeonReadyAnswer', ready: false }],
      [encodeDungeonEnter(245), PacketType.DUNGEON_ENTER, 5, { type: 'dungeonEnter', worldId: 245, difficulty: 0 }],
      [encodeDungeonEnter(245, 1), PacketType.DUNGEON_ENTER, 5, { type: 'dungeonEnter', worldId: 245, difficulty: 1 }],
      [encodeDungeonReturn(), PacketType.DUNGEON_RETURN, 0, { type: 'dungeonReturn' }],
      [encodeDungeonLeave(), PacketType.DUNGEON_LEAVE, 0, { type: 'dungeonLeave' }],
      [encodeDungeonChestPick(2), PacketType.DUNGEON_CHEST_PICK, 1, { type: 'dungeonChestPick', slot: 2 }],
    ];
    for (const [bytes, id, bodyLength, packet] of cases) {
      expect(typeOf(bytes)).toBe(id);
      expect(bytes.length).toBe(4 + 4 + bodyLength);
      expect(decodeWorldPacket(bytes)).toEqual(packet);
    }
  });

  it('rejects a slot outside 0-3', () => {
    expect(() => encodeDungeonChestPick(4)).toThrow(RangeError);
    expect(() => encodeDungeonChestPick(-1)).toThrow(RangeError);
  });

  it('2026-12-06: rejects a difficulty outside a byte', () => {
    expect(() => encodeDungeonReadyCheck(245, 256)).toThrow(RangeError);
    expect(() => encodeDungeonEnter(245, -1)).toThrow(RangeError);
    expect(() => encodeDungeonEnter(245, 1.5)).toThrow(RangeError);
  });

  it('LIST reads back, the return world included', () => {
    const [m] = read([writeDungeonList(PLAYER, [IVILLIS], 245)]);
    expect(m?.objectId).toBe(PLAYER);
    expect(m?.value).toEqual({ type: 'dungeonList', dungeons: [IVILLIS], returnWorldId: 245 });
    expect(read([writeDungeonList(PLAYER, [], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [], returnWorldId: 0 });
  });

  it("2026-12-06: LIST reads each dungeon's difficulties (the rates in percent, the boss drops)", () => {
    const dark = { ...IVILLIS, name: 'Dark Ivillis', clearsPerReset: 2, myClears: 1, difficulties: [...DARK_IVILLIS_DIFFICULTIES] };
    expect(read([writeDungeonList(PLAYER, [dark, IVILLIS], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [dark, IVILLIS], returnWorldId: 0 });
    const none = { ...IVILLIS, difficulties: [] };
    expect(read([writeDungeonList(PLAYER, [none], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [none], returnWorldId: 0 });
  });

  it("2026-12-08: LIST reads each difficulty's level; 2026-12-09: its bosses' damage, HP per bar and stacked bars", () => {
    const dark = { ...IVILLIS, name: 'Dark Ivillis', minLevel: 60, difficulties: [...DARK_IVILLIS_DIFFICULTIES] };
    const value = read([writeDungeonList(PLAYER, [dark], 0)])[0]?.value;
    expect(value).toEqual({ type: 'dungeonList', dungeons: [dark], returnWorldId: 0 });
    const read3 = value?.type === 'dungeonList' ? value.dungeons[0]!.difficulties : [];
    expect(read3.map((d) => [d.name, d.minLevel, d.bossDamage, d.midBossHp, d.finalBossHp, d.bossBars])).toEqual([
      ['Easy', 60, 100, 1_250_000, 3_750_000, 1], ['Medium', 80, 200, 2_500_000, 7_500_000, 2],
      ['Hard', 120, 400, 5_000_000, 15_000_000, 4],
    ]);
    // a test leaving the level out writes the dungeon's (and 0 for the boss fields: the bosses as the other monsters)
    const plain = { ...IVILLIS, difficulties: [{ name: 'Normal', hp: 100, damage: 100, exp: 100, bossDrops: 1 }] };
    expect(read([writeDungeonList(PLAYER, [plain], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [IVILLIS], returnWorldId: 0 });
  });

  it("2026-12-07: LIST reads each dungeon's description after its difficulties ('' when the Lua has none)", () => {
    const dark = { ...IVILLIS, name: 'Dark Ivillis', difficulties: [...DARK_IVILLIS_DIFFICULTIES], description: 'Darkness has swallowed the Temple of Ivillis, and its guardians wait in the shadows for a party brave enough to face them.' };
    expect(read([writeDungeonList(PLAYER, [dark, IVILLIS], 245)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [dark, IVILLIS], returnWorldId: 245 });
    const { description: _left, ...noDescription } = dark;
    expect(read([writeDungeonList(PLAYER, [noDescription], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [{ ...dark, description: '' }], returnWorldId: 0 });
  });

  it('READY reads back with a member who cannot go, and the closed form', () => {
    const ready = {
      worldId: 245, leaderId: 70002, leaderName: 'Lead', secondsLeft: 30, canEnter: false,
      members: [
        { playerId: 70002, name: 'Lead', state: 'ready' as const, reason: '' },
        { playerId: 70003, name: 'Friend', state: 'cannot' as const, reason: 'Cleared today' },
      ],
    };
    expect(read([writeDungeonReady(PLAYER, ready)])[0]?.value).toEqual({ type: 'dungeonReady', open: true, ...ready, difficulty: 0 });
    expect(read([writeDungeonReady(PLAYER, { ...ready, difficulty: 2 })])[0]?.value).toEqual({ type: 'dungeonReady', open: true, ...ready, difficulty: 2 });
    expect(read([writeDungeonReady(PLAYER, null)])[0]?.value).toEqual({ type: 'dungeonReady', open: false });
  });

  it('CHEST reads the offer and the result', () => {
    expect(read([writeDungeonChestOffer(PLAYER, 15)])[0]?.value).toEqual({ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 });
    const result = { picked: 2, kinds: ['bronze', 'silver', 'gold', 'silver'] as ['bronze', 'silver', 'gold', 'silver'], itemId: 1234, count: 1, mailed: true };
    expect(read([writeDungeonChestResult(PLAYER, result)])[0]?.value).toEqual({ type: 'dungeonChest', phase: 'result', ...result, upgrade: 0, peek: [] });
    // 2026-12-08: the item's +N
    expect(read([writeDungeonChestResult(PLAYER, { ...result, upgrade: 17 })])[0]?.value)
      .toEqual({ type: 'dungeonChest', phase: 'result', ...result, upgrade: 17, peek: [] });
  });

  it('2026-12-08 (VIP perks): CHEST result reads the peek, what each of the 4 chests held', () => {
    const result = { picked: 1, kinds: ['bronze', 'gold', 'silver', 'platinum'] as ['bronze', 'gold', 'silver', 'platinum'], itemId: 20211, count: 1, mailed: false, upgrade: 12 };
    const peek = [
      { itemId: 20283, count: 5, upgrade: 0 }, { itemId: 20211, count: 1, upgrade: 12 },
      { itemId: 0, count: 0, upgrade: 0 }, { itemId: 3000, count: 999, upgrade: 3 },
    ];
    expect(read([writeDungeonChestResult(PLAYER, { ...result, peek })])[0]?.value).toEqual({ type: 'dungeonChest', phase: 'result', ...result, peek });
    // the next message of the bundle still reads (the tail is the right length)
    const both = read([writeDungeonChestResult(PLAYER, { ...result, peek }), writeDungeonChestOffer(PLAYER, 9)]);
    expect(both[1]?.value).toEqual({ type: 'dungeonChest', phase: 'offer', secondsLeft: 9 });
  });

  it("2026-12-08: LOOT reads who got what from which chest, the item's count and +N", () => {
    const loot = { playerId: 70003, name: 'Friend', kind: 'silver' as const, itemId: 20211, count: 1, upgrade: 12 };
    expect(read([writeDungeonLoot(PLAYER, loot)])[0]?.value).toEqual({ type: 'dungeonLoot', ...loot, vip: 0 });
    const plain = { playerId: 70002, name: '', kind: 'platinum' as const, itemId: 20283, count: 5 };
    expect(read([writeDungeonLoot(PLAYER, plain)])[0]?.value).toEqual({ type: 'dungeonLoot', ...plain, upgrade: 0, vip: 0 });
    // VIP perks: the picker's VIP level
    expect(read([writeDungeonLoot(PLAYER, { ...loot, vip: 3 })])[0]?.value).toEqual({ type: 'dungeonLoot', ...loot, vip: 3 });
  });

  it('RUN reads 255 scrolls as no limit', () => {
    expect(read([writeDungeonRun(PLAYER, { inside: true, worldId: 245, scrollsLeft: 255, secondsToLeave: 90 })])[0]?.value)
      .toEqual({ type: 'dungeonRun', inside: true, worldId: 245, scrollsLeft: null, secondsToLeave: 90, difficulty: 0, difficultyName: '' });
    expect(read([writeDungeonRun(PLAYER, { inside: false, worldId: 0, scrollsLeft: 3, secondsToLeave: 0 })])[0]?.value)
      .toEqual({ type: 'dungeonRun', inside: false, worldId: 0, scrollsLeft: 3, secondsToLeave: 0, difficulty: 0, difficultyName: '' });
  });

  it("2026-12-06: RUN reads the run's difficulty and its name", () => {
    const run = { inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0, difficulty: 2, difficultyName: 'Hard' };
    expect(read([writeDungeonRun(PLAYER, run)])[0]?.value).toEqual({ type: 'dungeonRun', ...run });
  });

  it('GOAL reads back the lines and the walls (floats), and the not-inside form', () => {
    const goal: DungeonGoal = {
      worldId: 245, elapsed: 205, running: true, goal: 1, goals: 3, title: 'Kill the Mid-boss',
      lines: [{ monster: 861, killed: 2, total: 4 }, { monster: 1157, killed: 0, total: 1 }],
      walls: [[1052, 592, 1052, 624], [1298.5, 1010.25, 1345, 1050]], dungeon: 'Dark Ivillis', difficultyName: 'Hard',
    };
    const [m] = read([writeDungeonGoal(PLAYER, goal)]);
    expect(m?.objectId).toBe(PLAYER);
    expect(m?.value).toEqual({ type: 'dungeonGoal', inside: true, ...goal });
    // 1 + 4 + 4 + 1 + 1 + 1 + (4 + 17) + 1 + 2 x 8 + 1 + 2 x 16, and the names (4 + 12) (4 + 4)
    expect(writeDungeonGoal(PLAYER, goal).fields.length).toBe(1 + 4 + 4 + 1 + 1 + 1 + 4 + 17 + 1 + 16 + 1 + 32 + 4 + 12 + 4 + 4);
    expect(read([writeDungeonGoal(PLAYER, null)])[0]?.value).toEqual({ type: 'dungeonGoal', inside: false });
    expect(writeDungeonGoal(PLAYER, null).fields).toEqual(new Uint8Array([0]));
  });

  it('GOAL after the clear: stopped, no lines, the walls still there', () => {
    const cleared: DungeonGoal = {
      worldId: 245, elapsed: 754, running: false, goal: 3, goals: 3, title: 'Dungeon cleared', lines: [], walls: [[940, 816, 940, 868]],
      dungeon: '', difficultyName: '',
    };
    expect(read([writeDungeonGoal(PLAYER, cleared)])[0]?.value).toEqual({ type: 'dungeonGoal', inside: true, ...cleared });
  });

  it('2026-12-06: BOSS reads the monster and its name', () => {
    const [m] = read([writeDungeonBoss(PLAYER, 1157, 'Dark Ivillis Guardian')]);
    expect(m?.objectId).toBe(PLAYER);
    expect(m?.value).toEqual({ type: 'dungeonBoss', monster: 1157, name: 'Dark Ivillis Guardian' });
    expect(read([writeDungeonBoss(PLAYER, 1157, '')])[0]?.value).toEqual({ type: 'dungeonBoss', monster: 1157, name: '' });
  });

  it('2026-12-15: GRADE reads the grade, the time, the deaths, the dungeon and the members', () => {
    const grade: DungeonGrade = {
      grade: 'SSS', seconds: 754, deaths: 1, worldId: 245, dungeon: 'Dark Ivillis', difficulty: 2, difficultyName: 'Hard',
      members: [{ playerId: PLAYER, name: 'Kaizen', job: 7, level: 125 }, { playerId: 70002, name: 'Lumi', job: 9, level: 123 }],
    };
    const [m] = read([writeDungeonGrade(PLAYER, grade)]);
    expect(m?.objectId).toBe(PLAYER);
    expect(m?.value).toEqual({ type: 'dungeonGrade', ...grade });
    // the World's bytes: SSS is 5, then DWORD seconds, WORD deaths, DWORD world
    expect([...writeDungeonGrade(PLAYER, grade).fields.slice(0, 11)]).toEqual([5, 0xf2, 2, 0, 0, 1, 0, 245, 0, 0, 0]);
    for (const [byte, letter] of ['C', 'B', 'A', 'S', 'SS', 'SSS'].entries()) {
      expect(writeDungeonGrade(PLAYER, { ...grade, grade: letter as DungeonGrade['grade'] }).fields[0]).toBe(byte);
    }
  });

  it('a long dungeon name reads back', () => {
    const long = { ...IVILLIS, name: 'x'.repeat(100) };
    expect(read([writeDungeonList(PLAYER, [long], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [long], returnWorldId: 0 });
  });

  it('a bad state, chest kind or list kind byte drops only that message', () => {
    const bad = (type: number, w: ArWriter): ScriptMessage => ({ objectId: PLAYER, type, fields: w.toBytes() });
    const badReady = bad(DungeonMessageType.DUNGEON_READY, new ArWriter().u8(1).u32(245).u32(1).string('L').u8(30).u8(0).u8(1).u32(1).string('L').u8(9).string(''));
    const badChest = bad(DungeonMessageType.DUNGEON_CHEST, new ArWriter().u8(1).u8(0).u8(0).u8(7).u8(0).u8(0).u32(1).u16(1).u8(0));
    const badLoot = bad(DungeonMessageType.DUNGEON_LOOT, new ArWriter().u32(1).string('A').u8(9).u32(1).u16(1).u8(0));
    const badList = bad(DungeonMessageType.DUNGEON_LIST, new ArWriter().u8(1).u32(245).string('A').u8(5).u16(1).u16(2).u8(1).u8(1).u8(1).u8(0).u32(1).u32(0));
    // a goal cut short (its walls missing)
    const shortGoal = bad(DungeonMessageType.DUNGEON_GOAL, new ArWriter().u8(1).u32(245).u32(5).u8(1).u8(1).u8(3).string('T').u8(0).u8(2).f32(1).f32(2).f32(3).f32(4));
    const result = readBundle(
      encodeBundle(PacketType.SNAPSHOT, PLAYER, [badReady, badChest, badList, shortGoal, badLoot, writeDungeonChestOffer(PLAYER, 15)]),
      WORLD_READERS);
    expect(result.mismatched).toEqual([
      DungeonMessageType.DUNGEON_READY, DungeonMessageType.DUNGEON_CHEST, DungeonMessageType.DUNGEON_LIST, DungeonMessageType.DUNGEON_GOAL,
      DungeonMessageType.DUNGEON_LOOT,
    ]);
    expect(result.messages.map((m) => m.value)).toEqual([{ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 }]);
  });
});

describe('the rankings (custom, owner 2026-12-16)', () => {
  const entry: DungeonRankEntry = {
    rank: 3, playerId: 500, name: 'Webby', job: 16, level: 120, grade: 'SS', seconds: 342, deaths: 2,
  };

  it('asks with the world and the difficulty', () => {
    const bytes = encodeDungeonRank(248, 2);
    expect(typeOf(bytes)).toBe(0x8fff015b);
    expect([...bytes.slice(8)]).toEqual([248, 0, 0, 0, 2]);
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'dungeonRankAsk', worldId: 248, difficulty: 2 });
    expect(() => encodeDungeonRank(248, 256)).toThrow(RangeError);
  });

  it('reads the board as the World writes it, field by field', () => {
    const w = new ArWriter().u32(248).u8(1).u8(1)
      .u32(3).u32(500).string('Webby').u8(16).u16(120).u8(4).u32(342).u16(2) // mine
      .u8(2)
      .u32(1).u32(7).string('Ann').u8(1).u16(60).u8(5).u32(200).u16(0)
      .u32(2).u32(8).string('Bob').u8(2).u16(61).u8(255).u32(3725).u16(9);
    expect(read([{ objectId: PLAYER, type: DungeonMessageType.DUNGEON_RANK, fields: w.toBytes() }])[0]?.value).toEqual({
      type: 'dungeonRank', worldId: 248, difficulty: 1, mine: entry,
      top: [
        { rank: 1, playerId: 7, name: 'Ann', job: 1, level: 60, grade: 'SSS', seconds: 200, deaths: 0 },
        { rank: 2, playerId: 8, name: 'Bob', job: 2, level: 61, grade: null, seconds: 3725, deaths: 9 },
      ],
    });
  });

  it('no clear yet and an empty board; a bad grade byte drops the message', () => {
    const empty = { worldId: 245, difficulty: 0, mine: null, top: [] };
    expect(read([writeDungeonRank(PLAYER, empty)])[0]?.value).toEqual({ type: 'dungeonRank', ...empty });
    const ten = { ...empty, mine: entry, top: Array.from({ length: 10 }, (_, i) => ({ ...entry, rank: i + 1 })) };
    expect(read([writeDungeonRank(PLAYER, ten)])[0]?.value).toEqual({ type: 'dungeonRank', ...ten });
    const fields = new ArWriter().u32(245).u8(0).u8(1).u32(1).u32(1).string('A').u8(1).u16(1).u8(6).u32(1).u16(0).u8(0).toBytes();
    const result = readBundle(
      encodeBundle(PacketType.SNAPSHOT, PLAYER, [{ objectId: PLAYER, type: DungeonMessageType.DUNGEON_RANK, fields }]), WORLD_READERS);
    expect(result.mismatched).toEqual([DungeonMessageType.DUNGEON_RANK]);
  });
});

describe("chest peek (custom, owner 2026-12-16)", () => {
  it("sends the slot and reads the peek state", () => {
    const bytes = encodeDungeonChestPeek(1);
    expect(typeOf(bytes)).toBe(PacketType.DUNGEON_CHEST_PEEK);
    expect(decodeWorldPacket(bytes)).toEqual({ type: "dungeonChestPeek", slot: 1 });
    expect(() => encodeDungeonChestPeek(4)).toThrow(RangeError);
    const state = { left: 1, chests: [{ slot: 2, kind: "platinum" as const }] };
    expect(read([writeDungeonChestPeek(PLAYER, state), writeDungeonChestOffer(PLAYER, 9)]).map((m) => m.value)).toEqual([
      { type: "dungeonChest", phase: "peek", ...state }, { type: "dungeonChest", phase: "offer", secondsLeft: 9 },
    ]);
  });
});
