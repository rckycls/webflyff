// custom (owner 2026-12-01): the daily dungeon's seven packets and four snapshots (world/dungeon.ts).
import { describe, expect, it } from 'vitest';
import {
  encodeBundle, writeDungeonChestOffer, writeDungeonChestResult, writeDungeonList, writeDungeonReady, writeDungeonRun,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  DungeonMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeDungeonChestPick, encodeDungeonEnter,
  encodeDungeonLeave, encodeDungeonList, encodeDungeonReadyAnswer, encodeDungeonReadyCheck, encodeDungeonReturn, readBundle,
} from '../src';
import type { DungeonEntry } from '../src';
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
  worldId: 245, name: 'Ivillis Dungeon', kind: 'daily', minLevel: 45, maxLevel: 70, minPlayers: 1, maxPlayers: 4,
  clearsPerReset: 1, myClears: 0, secondsToReset: 3600,
};

describe('the daily dungeon packets (custom, owner 2026-12-01)', () => {
  it('the ids', () => {
    expect([
      PacketType.DUNGEON_LIST, PacketType.DUNGEON_READY_CHECK, PacketType.DUNGEON_READY_ANSWER, PacketType.DUNGEON_ENTER,
      PacketType.DUNGEON_RETURN, PacketType.DUNGEON_LEAVE, PacketType.DUNGEON_CHEST_PICK,
    ]).toEqual([0x8fff0150, 0x8fff0151, 0x8fff0152, 0x8fff0153, 0x8fff0154, 0x8fff0155, 0x8fff0156]);
    expect(DungeonMessageType).toEqual({ DUNGEON_LIST: 0x9a05, DUNGEON_READY: 0x9a06, DUNGEON_CHEST: 0x9a07, DUNGEON_RUN: 0x9a08 });
  });

  it('each encoder starts with its id and round-trips', () => {
    const cases: Array<[Uint8Array, number, number, unknown]> = [
      [encodeDungeonList(), PacketType.DUNGEON_LIST, 0, { type: 'dungeonListAsk' }],
      [encodeDungeonReadyCheck(245), PacketType.DUNGEON_READY_CHECK, 4, { type: 'dungeonReadyCheck', worldId: 245 }],
      [encodeDungeonReadyAnswer(true), PacketType.DUNGEON_READY_ANSWER, 1, { type: 'dungeonReadyAnswer', ready: true }],
      [encodeDungeonReadyAnswer(false), PacketType.DUNGEON_READY_ANSWER, 1, { type: 'dungeonReadyAnswer', ready: false }],
      [encodeDungeonEnter(245), PacketType.DUNGEON_ENTER, 4, { type: 'dungeonEnter', worldId: 245 }],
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

  it('LIST reads back, the return world included', () => {
    const [m] = read([writeDungeonList(PLAYER, [IVILLIS], 245)]);
    expect(m?.objectId).toBe(PLAYER);
    expect(m?.value).toEqual({ type: 'dungeonList', dungeons: [IVILLIS], returnWorldId: 245 });
    expect(read([writeDungeonList(PLAYER, [], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [], returnWorldId: 0 });
  });

  it('READY reads back with a member who cannot go, and the closed form', () => {
    const ready = {
      worldId: 245, leaderId: 70002, leaderName: 'Lead', secondsLeft: 30, canEnter: false,
      members: [
        { playerId: 70002, name: 'Lead', state: 'ready' as const, reason: '' },
        { playerId: 70003, name: 'Friend', state: 'cannot' as const, reason: 'Cleared today' },
      ],
    };
    expect(read([writeDungeonReady(PLAYER, ready)])[0]?.value).toEqual({ type: 'dungeonReady', open: true, ...ready });
    expect(read([writeDungeonReady(PLAYER, null)])[0]?.value).toEqual({ type: 'dungeonReady', open: false });
  });

  it('CHEST reads the offer and the result', () => {
    expect(read([writeDungeonChestOffer(PLAYER, 15)])[0]?.value).toEqual({ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 });
    const result = { picked: 2, kinds: ['bronze', 'silver', 'gold', 'silver'] as ['bronze', 'silver', 'gold', 'silver'], itemId: 1234, count: 1, mailed: true };
    expect(read([writeDungeonChestResult(PLAYER, result)])[0]?.value).toEqual({ type: 'dungeonChest', phase: 'result', ...result });
  });

  it('RUN reads 255 scrolls as no limit', () => {
    expect(read([writeDungeonRun(PLAYER, { inside: true, worldId: 245, scrollsLeft: 255, secondsToLeave: 90 })])[0]?.value)
      .toEqual({ type: 'dungeonRun', inside: true, worldId: 245, scrollsLeft: null, secondsToLeave: 90 });
    expect(read([writeDungeonRun(PLAYER, { inside: false, worldId: 0, scrollsLeft: 3, secondsToLeave: 0 })])[0]?.value)
      .toEqual({ type: 'dungeonRun', inside: false, worldId: 0, scrollsLeft: 3, secondsToLeave: 0 });
  });

  it('a long dungeon name reads back', () => {
    const long = { ...IVILLIS, name: 'x'.repeat(100) };
    expect(read([writeDungeonList(PLAYER, [long], 0)])[0]?.value).toEqual({ type: 'dungeonList', dungeons: [long], returnWorldId: 0 });
  });

  it('a bad state, chest kind or list kind byte drops only that message', () => {
    const bad = (type: number, w: ArWriter): ScriptMessage => ({ objectId: PLAYER, type, fields: w.toBytes() });
    const badReady = bad(DungeonMessageType.DUNGEON_READY, new ArWriter().u8(1).u32(245).u32(1).string('L').u8(30).u8(0).u8(1).u32(1).string('L').u8(9).string(''));
    const badChest = bad(DungeonMessageType.DUNGEON_CHEST, new ArWriter().u8(1).u8(0).u8(0).u8(7).u8(0).u8(0).u32(1).u16(1).u8(0));
    const badList = bad(DungeonMessageType.DUNGEON_LIST, new ArWriter().u8(1).u32(245).string('A').u8(5).u16(1).u16(2).u8(1).u8(1).u8(1).u8(0).u32(1).u32(0));
    const result = readBundle(
      encodeBundle(PacketType.SNAPSHOT, PLAYER, [badReady, badChest, badList, writeDungeonChestOffer(PLAYER, 15)]), WORLD_READERS);
    expect(result.mismatched).toEqual([DungeonMessageType.DUNGEON_READY, DungeonMessageType.DUNGEON_CHEST, DungeonMessageType.DUNGEON_LIST]);
    expect(result.messages.map((m) => m.value)).toEqual([{ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 }]);
  });
});
