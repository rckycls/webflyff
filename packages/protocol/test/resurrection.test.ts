// 2026-12-02 (resurrection-confirm, owner: "assist ressurection ... seems like its not working"): an Assist's Resurrection
// on a dead player. The World asks the dead player (SNAPSHOTTYPE_RESURRECTION_MESSAGE, `CUser::AddResurrectionMessage`,
// WORLDSERVER/User.cpp:3043-3051) and revives them only on their Yes (PACKETTYPE_RESURRECTION_OK,
// `CDPSrvr::OnResurrectionOK`, DPSrvr.cpp:4736-4772), which everyone in view sees as SNAPSHOTTYPE_RESURRECTION
// (DPSrvr.cpp:4760). The browser had none of the three, so a web player was never raised.
import { describe, expect, it } from 'vitest';
import {
  ArWriter, BUNDLE_MARKER, DPID_UNKNOWN, MessageType, PacketType, WORLD_READERS, bytesToHex, decodeWorldPacket,
  encodeResurrectionCancel, encodeResurrectionOk, readBundle,
} from '../src';

const PLAYER = 0x1234;

interface Msg { objectId: number; type: number; fields: Uint8Array }

/** A SNAPSHOT body: the 10-byte header, the messages, and (by default) the table of contents. */
function body(messages: Msg[], indexed = true): Uint8Array {
  const w = new ArWriter().u32(PacketType.SNAPSHOT).u32(PLAYER).u16(messages.length);
  const starts: number[] = [];
  let at = 0;
  for (const m of messages) {
    starts.push(at);
    w.u32(m.objectId).u16(m.type).bytes(m.fields);
    at += 6 + m.fields.byteLength;
  }
  if (indexed) {
    for (const s of starts) w.u32(s);
    w.u16(messages.length).u32(BUNDLE_MARKER);
  }
  return w.toBytes();
}

describe('the resurrection (resurrection-confirm)', () => {
  it('copies the types of MsgHdr.h', () => {
    expect(MessageType.RESURRECTION_MESSAGE).toBe(0x0027); // MsgHdr.h:972
    expect(MessageType.RESURRECTION).toBe(0x00eb); // MsgHdr.h:1193
    expect(PacketType.RESURRECTION_OK).toBe(0xffffff78); // MsgHdr.h:386
    expect(PacketType.RESURRECTION_CANCEL).toBe(0xffffff79); // MsgHdr.h:387
  });

  it('the Yes and the No are DPID_UNKNOWN and the type, no fields (SendResurrectionOK / Cancel)', () => {
    expect(bytesToHex(encodeResurrectionOk())).toBe('ffffffff78ffffff');
    expect(bytesToHex(encodeResurrectionCancel())).toBe('ffffffff79ffffff');
    expect(bytesToHex(encodeResurrectionOk())).toBe(bytesToHex(new ArWriter().u32(DPID_UNKNOWN).u32(PacketType.RESURRECTION_OK).toBytes()));
    expect(decodeWorldPacket(encodeResurrectionOk())).toEqual({ type: 'resurrectionOk' });
    expect(decodeWorldPacket(encodeResurrectionCancel())).toEqual({ type: 'resurrectionCancel' });
  });

  it('reads both snapshots, no fields, with and without the table of contents, and what follows them', () => {
    const messages: Msg[] = [
      { objectId: PLAYER, type: MessageType.RESURRECTION_MESSAGE, fields: new Uint8Array(0) },
      { objectId: 0x77, type: MessageType.RESURRECTION, fields: new Uint8Array(0) },
      { objectId: 0x77, type: MessageType.SETPOINTPARAM, fields: new ArWriter().i32(38).i32(120).toBytes() },
    ];
    for (const indexed of [true, false]) {
      const result = readBundle(body(messages, indexed), WORLD_READERS);
      expect(result.skipped).toEqual([]);
      expect(result.mismatched).toEqual([]);
      expect(result.stoppedAt).toBeNull();
      expect(result.messages.map((m) => [m.objectId, m.value])).toEqual([
        [PLAYER, { type: 'resurrectionMessage' }],
        [0x77, { type: 'resurrection' }],
        [0x77, { type: 'setPointParam', param: 38, value: 120 }],
      ]);
    }
  });

  it('a byte more than the handlers read drops the message (with the table)', () => {
    for (const type of [MessageType.RESURRECTION_MESSAGE, MessageType.RESURRECTION]) {
      const result = readBundle(body([{ objectId: PLAYER, type, fields: new Uint8Array(1) }]), WORLD_READERS);
      expect(result.mismatched).toEqual([type]);
    }
  });

  it('before: with no reader the table skipped them, and a World without the table stopped the bundle there', () => {
    const readers = new Map(WORLD_READERS);
    readers.delete(MessageType.RESURRECTION_MESSAGE);
    const messages: Msg[] = [
      { objectId: PLAYER, type: MessageType.RESURRECTION_MESSAGE, fields: new Uint8Array(0) },
      { objectId: 0x77, type: MessageType.SETPOINTPARAM, fields: new ArWriter().i32(38).i32(120).toBytes() },
    ];
    const indexed = readBundle(body(messages, true), readers);
    expect([indexed.skipped, indexed.messages.length]).toEqual([[MessageType.RESURRECTION_MESSAGE], 1]);
    const inOrder = readBundle(body(messages, false), readers);
    expect([inOrder.stoppedAt, inOrder.messages.length]).toEqual([MessageType.RESURRECTION_MESSAGE, 0]);
  });
});
