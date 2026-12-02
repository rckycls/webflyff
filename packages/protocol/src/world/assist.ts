// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md). A support
// account's Assist or Ringmaster, logged in from the main's game tab, paired with the main by the World. Not in V15: the
// outer repo's patches/2026-12-02-advance-assist.patch adds it to the World (WORLDSERVER/AssistMng.h).
//
//   packet    PACKETTYPE_ASSIST_BIND 0x8FFF0170, web client -> World (CDPSrvr::OnAssistBind): u_long the other side's
//             player id, BYTE the own role (0 main, 1 support). Both sides must ask within 30 s.
//   packet    PACKETTYPE_ASSIST_SUMMON 0x8FFF0171, the main -> World (CDPSrvr::OnAssistSummon): empty
//   packet    PACKETTYPE_ASSIST_UNBIND 0x8FFF0172, either side -> World (CDPSrvr::OnAssistUnbind): empty
//   snapshot  SNAPSHOTTYPE_ASSIST_STATE 0x9A0A, World -> both sides (CUser::AddAssistState), under the player's own id:
//             BYTE state, BYTE role, u_long main, u_long support, BYTE with the main, DWORD cooldown seconds left,
//             DWORD cooldown seconds in all, WORD note (event in the low byte, place in the high byte)
//
// The World decides everything (the pair, the summon and its places, the cooldown, the items, the EXP); a World without
// the patch ignores the packets and never sends the state.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

/** The snapshot's type (`MsgHdr.h`, after Shop Buyback's 0x9A09). */
export const AssistMessageType = { ASSIST_STATE: 0x9a0a } as const;

/** 0 the main's session, 1 the support's. */
export type AssistRole = 0 | 1;

/** What the World says about the pair, to each side. */
export interface AssistState {
  /** 0 no pair, 1 waiting for the other side's request, 2 paired. */
  state: 0 | 1 | 2;
  role: AssistRole;
  mainPlayerId: number;
  supportPlayerId: number;
  /** The Assist came to the main (a Summon, coming along, or close at pairing) and has not moved away on its own. */
  withMain: boolean;
  cooldownLeftSec: number;
  cooldownTotalSec: number;
  /** The last event: `assistNoteEvent` / `assistNotePlace`; 0 none. */
  note: number;
}

export type AssistMessage = { type: 'assistState' } & AssistState;

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type AssistPacket =
  | { type: 'assistBind'; otherPlayerId: number; role: AssistRole }
  | { type: 'assistSummon' }
  | { type: 'assistUnbind' };

/** The note's event (the plan's table: 1 paired, 2-7 refused, 10-15 summon, 20 came along, 21 left behind, ...). */
export function assistNoteEvent(note: number): number {
  return note & 0xff;
}

/** The note's place (1-11), for a summon refused or a left behind because of where the main is; 0 none. */
export function assistNotePlace(note: number): number {
  return (note >> 8) & 0xff;
}

export function encodeAssistBind(otherPlayerId: number, role: AssistRole): Uint8Array {
  if (!Number.isInteger(otherPlayerId) || otherPlayerId < 0 || otherPlayerId > 0xffffffff) throw new RangeError('invalid id');
  return clientPacket(PacketType.ASSIST_BIND).u32(otherPlayerId).u8(role).toBytes();
}

export function encodeAssistSummon(): Uint8Array {
  return clientPacket(PacketType.ASSIST_SUMMON).toBytes();
}

export function encodeAssistUnbind(): Uint8Array {
  return clientPacket(PacketType.ASSIST_UNBIND).toBytes();
}

/** The three packets' bodies, after the type (`decodeWorldPacket`). */
export function readAssistPacket(packetType: number, r: ArReader): AssistPacket {
  if (packetType === PacketType.ASSIST_BIND) {
    const otherPlayerId = r.u32(), role = r.u8() === 1 ? 1 : 0;
    r.expectEnd();
    return { type: 'assistBind', otherPlayerId, role };
  }
  r.expectEnd();
  return packetType === PacketType.ASSIST_SUMMON ? { type: 'assistSummon' } : { type: 'assistUnbind' };
}

function readAssistState(r: ArReader): AssistMessage {
  const state = r.u8(), role = r.u8();
  const mainPlayerId = r.u32(), supportPlayerId = r.u32(), withMain = r.u8() !== 0;
  const cooldownLeftSec = r.u32(), cooldownTotalSec = r.u32(), note = r.u16();
  return {
    type: 'assistState',
    state: state === 2 ? 2 : state === 1 ? 1 : 0,
    role: role === 1 ? 1 : 0,
    mainPlayerId, supportPlayerId, withMain, cooldownLeftSec, cooldownTotalSec, note,
  };
}

export const ASSIST_READERS: ReadonlyArray<[number, (r: ArReader) => AssistMessage]> = [
  [AssistMessageType.ASSIST_STATE, readAssistState],
];
