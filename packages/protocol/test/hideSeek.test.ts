// custom (owner 2026-12-07): Hide and Seek. The web client's "Found You!" packet as the World's patch reads it
// (CDPSrvr::OnHideSeekFound, outer repo patches/2026-12-07-hide-and-seek.patch), and the World's HIDESEEK_STATE snapshot
// as CUser::AddHideSeekState writes it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeHideSeekState } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { HideSeekMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeHideSeekFound, readBundle } from '../src';
import type { HideSeekState } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

describe('the Hide and Seek packets (custom, owner 2026-12-07)', () => {
  it('the ids', () => {
    expect(PacketType.HIDESEEK_FOUND).toBe(0x8fff0190);
    // MsgHdr.h's SNAPSHOTTYPE_HIDESEEK_STATE; 0x9A0C is the dark-ivillis branch's
    expect(HideSeekMessageType).toEqual({ HIDESEEK_STATE: 0x9a0d });
  });

  it('found bytes: the header and the NPC\'s object id, little-endian', () => {
    const bytes = encodeHideSeekFound(0x01020304);
    expect(bytes.length).toBe(4 + 4 + 4);
    expect([...bytes.slice(4, 8)]).toEqual([0x90, 0x01, 0xff, 0x8f]);
    expect([...bytes.slice(8)]).toEqual([0x04, 0x03, 0x02, 0x01]);
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'hideSeekFound', objectId: 0x01020304 });
    expect(() => encodeHideSeekFound(-1)).toThrow(RangeError);
    expect(() => encodeHideSeekFound(1.5)).toThrow(RangeError);
  });

  it('state round trip', () => {
    const s: HideSeekState = { phase: 2, round: 3, rounds: 5, secLeft: 84, points: 2, minPoints: 3 };
    const [m] = read([writeHideSeekState(PLAYER, s)]);
    expect(m?.objectId).toBe(PLAYER);
    expect(m?.value).toEqual({ type: 'hideSeekState', ...s });
  });

  it('secLeft 600 survives u16', () => {
    const s: HideSeekState = { phase: 1, round: 0, rounds: 5, secLeft: 600, points: 0, minPoints: 3 };
    const msg = writeHideSeekState(PLAYER, s);
    // u8 phase, u8 round, u8 rounds, u16 secLeft, u8 points, u8 minPoints
    expect(msg.fields.length).toBe(7);
    expect(read([msg])[0]?.value).toEqual({ type: 'hideSeekState', ...s });
  });

  it('the idle form (phase 0) reads back', () => {
    const s: HideSeekState = { phase: 0, round: 0, rounds: 5, secLeft: 0, points: 0, minPoints: 3 };
    expect(read([writeHideSeekState(PLAYER, s)])[0]?.value).toEqual({ type: 'hideSeekState', ...s });
  });
});
