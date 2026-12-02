// custom (owner 2026-12-02): Advance Assist. The web client's three packets as the World's patch reads them
// (CDPSrvr::OnAssistBind / OnAssistSummon / OnAssistUnbind, outer repo patches/2026-12-02-advance-assist.patch), and the
// World's ASSIST_STATE snapshot as CUser::AddAssistState writes it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeAssistState } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  AssistMessageType, PacketType, WORLD_READERS, assistNoteEvent, assistNotePlace, decodeWorldPacket, encodeAssistBind,
  encodeAssistSummon, encodeAssistUnbind, readBundle,
} from '../src';
import type { AssistState } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

const PAIRED: AssistState = {
  state: 2, role: 1, mainPlayerId: 70002, supportPlayerId: 0x01020304, withMain: true, cooldownLeftSec: 599,
  cooldownTotalSec: 600, note: 0x0615,
};

describe('the Advance Assist packets (custom, owner 2026-12-02)', () => {
  it('the ids', () => {
    expect([PacketType.ASSIST_BIND, PacketType.ASSIST_SUMMON, PacketType.ASSIST_UNBIND]).toEqual([0x8fff0170, 0x8fff0171, 0x8fff0172]);
    expect(AssistMessageType).toEqual({ ASSIST_STATE: 0x9a0a });
  });

  it('ASSIST_BIND: the other side\'s player id and the own role', () => {
    const bytes = encodeAssistBind(0x01020304, 1);
    expect(bytes.length).toBe(4 + 4 + 4 + 1);
    expect([...bytes.slice(8)]).toEqual([0x04, 0x03, 0x02, 0x01, 1]);
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'assistBind', otherPlayerId: 0x01020304, role: 1 });
    expect(decodeWorldPacket(encodeAssistBind(5, 0))).toEqual({ type: 'assistBind', otherPlayerId: 5, role: 0 });
    expect(() => encodeAssistBind(-1, 0)).toThrow(RangeError);
  });

  it('ASSIST_SUMMON and ASSIST_UNBIND: empty', () => {
    expect(encodeAssistSummon().length).toBe(4 + 4);
    expect(decodeWorldPacket(encodeAssistSummon())).toEqual({ type: 'assistSummon' });
    expect(encodeAssistUnbind().length).toBe(4 + 4);
    expect(decodeWorldPacket(encodeAssistUnbind())).toEqual({ type: 'assistUnbind' });
  });

  it('the ASSIST_STATE snapshot reads every field', () => {
    const [msg] = read([writeAssistState(PLAYER, PAIRED)]);
    expect(msg?.objectId).toBe(PLAYER);
    expect(msg?.value).toEqual({ type: 'assistState', ...PAIRED });
    const none: AssistState = { ...PAIRED, state: 0, role: 0, withMain: false, cooldownLeftSec: 0, note: 0 };
    expect(read([writeAssistState(PLAYER, none)])[0]?.value).toEqual({ type: 'assistState', ...none });
  });

  it('the note: event in the low byte, place in the high byte', () => {
    expect(assistNoteEvent(0x0615)).toBe(21);
    expect(assistNotePlace(0x0615)).toBe(6);
    expect(assistNoteEvent(1)).toBe(1);
    expect(assistNotePlace(1)).toBe(0);
  });
});
