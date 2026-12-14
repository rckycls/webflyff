// custom (owner 2026-12-12/13): the Christmas exchange. The web client's five packets as the World's patch reads them
// (CDPSrvr::OnXmas*, outer repo patches/2026-12-14-christmas-exchange.patch), and XMAS_STATE as CUser::AddXmasState writes it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeXmasState } from '@flyffweb/testkit';
import { PacketType, WORLD_READERS, XmasMessageType, XmasResult, decodeWorldPacket, encodeXmas, readBundle } from '../src';
import type { XmasPacket, XmasState } from '../src';

const PLAYER = 9, SANTA = 0x01020304;

const BOARD: XmasState = {
  result: XmasResult.TRADED, item: 20283, num: 3,
  board: {
    rerolls: 4, dropsLeft: 1_209_540, closeLeft: 1_555_140, kinds: [20316, 20317, 20318], chances: [50, 35, 10, 5],
    offers: [0, 1, 2, 3, 0].map((tier, i) => ({ serial: 70_000 + i, item: 10211 + i, num: i + 1, tier, price: [20 + i, 0, 190] })),
    tasks: [{ quest: 5112, state: 1, count: 12, need: 30 }, { quest: 5113, state: 3, count: 0, need: 20 }],
  },
};

function read(state: XmasState) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, [writeXmasState(PLAYER, state)]), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages[0];
}

describe('the Christmas exchange (custom, owner 2026-12-12/13)', () => {
  it('the ids are MsgHdr.h\'s', () => {
    expect([PacketType.XMAS_OPEN, PacketType.XMAS_TRADE, PacketType.XMAS_REROLL, PacketType.XMAS_CONVERT, PacketType.XMAS_TASK])
      .toEqual([0x8fff01a0, 0x8fff01a1, 0x8fff01a2, 0x8fff01a3, 0x8fff01a4]);
    expect(XmasMessageType.XMAS_STATE).toBe(0x9a20);
  });

  it('the packets: the bytes after the type, and back', () => {
    const cases: Array<[XmasPacket, number[]]> = [
      [{ type: 'xmasOpen', npcId: SANTA }, []],
      [{ type: 'xmasTrade', npcId: SANTA, serial: 258 }, [2, 1, 0, 0]],
      [{ type: 'xmasReroll', npcId: SANTA, serial: 258 }, [2, 1, 0, 0]],
      [{ type: 'xmasConvert', npcId: SANTA, from: 2, to: 0, count: 7 }, [2, 0, 7, 0, 0, 0]],
      [{ type: 'xmasTask', npcId: SANTA, task: 1 }, [1]],
    ];
    for (const [packet, rest] of cases) {
      const bytes = encodeXmas(packet);
      expect([...bytes.slice(8)]).toEqual([4, 3, 2, 1, ...rest]);
      expect(decodeWorldPacket(bytes)).toEqual(packet);
    }
  });

  it('the board reads back, and has the size the World writes', () => {
    const message = read(BOARD);
    expect(message?.objectId).toBe(PLAYER);
    expect(message?.value).toEqual({ type: 'xmasState', ...BOARD });
    // 10 the answer, 12 + 12 + 4 the head, 5 x 17 the offers, 1 + 2 x 7 the quests
    expect(writeXmasState(PLAYER, BOARD).fields.length).toBe(10 + 28 + 85 + 15);
  });

  it('an answer without a board', () => {
    const far: XmasState = { result: XmasResult.TOO_FAR, item: 0, num: 0, board: null };
    expect(writeXmasState(PLAYER, far).fields.length).toBe(10);
    expect(read(far)?.value).toEqual({ type: 'xmasState', ...far });
  });
});
