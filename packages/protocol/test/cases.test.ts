// custom (owner 2026-12-19): case opening. The web client's three packets as the World reads them (CDPSrvr::OnCase*, outer repo
// patches/2026-12-19-case-opening.patch), and SNAPSHOTTYPE_CASE as CUser::AddCaseList / AddCaseState write it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeCaseList, writeCaseState } from '@flyffweb/testkit';
import { ArWriter, CaseMessageType, CaseResult, PacketType, WORLD_READERS, decodeWorldPacket, encodeCase, readBundle } from '../src';
import type { CaseDetail, CaseMessage, CasePacket } from '../src';
import type { ScriptMessage } from '@flyffweb/testkit';

const PLAYER = 9;

function read(message: ScriptMessage) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, [message]), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  expect(result.messages[0]?.objectId).toBe(PLAYER);
  return result.messages[0]?.value;
}

const DETAIL: CaseDetail = {
  id: 'starter', name: 'Starter Case', picture: 20283, price: 1, weights: [6000, 2500, 1000, 400, 100],
  prizes: [{ item: 10211, num: 1, tier: 0 }, { item: 20344, num: 3, tier: 4 }],
};

describe('case opening (custom, owner 2026-12-19)', () => {
  it('the ids are MsgHdr.h\'s', () => {
    expect([PacketType.CASE_LIST, PacketType.CASE_VIEW, PacketType.CASE_OPEN]).toEqual([0x8fff01f0, 0x8fff01f1, 0x8fff01f2]);
    expect(CaseMessageType.CASE).toBe(0x9a25);
  });

  it('the packets: the bytes after the type, and back', () => {
    const cases: Array<[CasePacket, number[]]> = [
      [{ type: 'caseAsk' }, []],
      [{ type: 'caseView', id: 'ab' }, [2, 0, 0, 0, 97, 98]],
      [{ type: 'caseOpen', id: 'ab', price: 3 }, [2, 0, 0, 0, 97, 98, 3, 0, 0, 0]],
    ];
    for (const [packet, rest] of cases) {
      const bytes = encodeCase(packet);
      expect([...bytes.slice(8)]).toEqual(rest);
      expect(decodeWorldPacket(bytes)).toEqual(packet);
    }
  });

  it('the list reads back, byte for byte as the World writes it', () => {
    const fields = new ArWriter().u8(0).u8(1).string('starter').string('Starter Case').u32(20283).u16(1).toBytes();
    const list: CaseMessage = { type: 'caseList', cases: [{ id: 'starter', name: 'Starter Case', picture: 20283, price: 1 }] };
    expect(read({ objectId: PLAYER, type: CaseMessageType.CASE, fields })).toEqual(list);
    expect(writeCaseList(PLAYER, list.type === 'caseList' ? list.cases : []).fields).toEqual(fields);
  });

  it('an opened case reads back, with what was won', () => {
    const w = new ArWriter().u8(1).u8(CaseResult.OPENED).string('starter').u8(1).string('Starter Case').u32(20283).u16(1);
    for (const weight of DETAIL.weights) w.u16(weight);
    w.u16(2).u32(10211).u16(1).u8(0).u8(0).u8(0).u32(20344).u16(3).u8(4).u8(0).u8(0);
    const fields = w.u32(20344).u16(3).u8(4).u8(0).toBytes();
    const state: CaseMessage = {
      type: 'caseState', result: CaseResult.OPENED, id: 'starter', detail: DETAIL, won: { item: 20344, num: 3, tier: 4 },
    };
    expect(read({ objectId: PLAYER, type: CaseMessageType.CASE, fields })).toEqual(state);
    expect(writeCaseState(PLAYER, state).fields).toEqual(fields);
  });

  it('an upgraded prize: the levels it can come with, and the one it was won with', () => {
    const detail: CaseDetail = { ...DETAIL, prizes: [{ item: 20212, num: 1, tier: 1, up: 6, upMax: 12 }] };
    const state: CaseMessage = {
      type: 'caseState', result: CaseResult.OPENED, id: 'starter', detail, won: { item: 20212, num: 1, tier: 1, up: 9 },
    };
    const message = writeCaseState(PLAYER, state);
    // the prize: item, count, tier, up, upMax; then the won one: item, count, tier, up
    expect([...message.fields.slice(-17)]).toEqual([0xf4, 0x4e, 0, 0, 1, 0, 1, 6, 12, 0xf4, 0x4e, 0, 0, 1, 0, 1, 9]);
    expect(read(message)).toEqual(state);
  });

  it('a refusal without the case, and with nothing won', () => {
    const state: CaseMessage = { type: 'caseState', result: CaseResult.GONE, id: 'old', detail: null, won: null };
    const message = writeCaseState(PLAYER, state);
    expect(message.fields.length).toBe(1 + 1 + 7 + 1 + 8);
    expect(read(message)).toEqual(state);
  });
});
