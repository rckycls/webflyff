// custom (owner 2026-11-30): public parties and the Party Finder (docs/superpowers/specs/2026-11-30-party-finder-design.md).
// Not in V15: the outer repo's patches/2026-11-30-party-finder.patch adds them to the World and the Core.
//
//   packet    PACKETTYPE_PARTY_PUBLIC 0x8FFF0140, web client -> World (CDPSrvr::OnPartyPublic): BYTE 1 public, 0 private
//   packet    PACKETTYPE_PARTY_FINDER 0x8FFF0141, web client -> World (CDPSrvr::OnPartyFinder): empty, asks for the list
//   packet    PACKETTYPE_PARTY_FINDER_JOIN 0x8FFF0142, web client -> World (CDPSrvr::OnPartyFinderJoin): u_long the party
//             id, u_long its leader's player id
//   snapshot  SNAPSHOTTYPE_PARTY_PUBLIC 0x9A02, World -> web client (CUser::AddPartyPublic), under the player's own id:
//             BYTE the own party's flag; it follows every party block (CUser::AddPartyMember)
//   snapshot  SNAPSHOTTYPE_PARTY_FINDER 0x9A03, World -> web client (CUser::AddPartyFinder): BYTE count, then per party
//             u_long party, u_long leader, the leader's name, LONG level, LONG job, BYTE sex, BYTE members, LONG party
//             level, BYTE kind, the party's name
//
// The Core decides every join; a World without the patch ignores the packets.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

/** The snapshots' types (`MsgHdr.h`, after Craft Card's 0x9A01). */
export const PartyFinderMessageType = { PARTY_PUBLIC: 0x9a02, PARTY_FINDER: 0x9a03 } as const;

/** A name's buffer as the World's strings are read elsewhere: a player's (`MAX_PLAYER`), a party's (`m_sParty[33]`). */
const PLAYER_NAME_BUFFER = 64;
const PARTY_NAME_BUFFER = 33;

/** One public party of the list. `kind` 0 a normal party, 1 an advanced one; `name` empty for a normal party. */
export interface PartyFinderEntry {
  partyId: number;
  leaderId: number;
  leaderName: string;
  leaderLevel: number;
  leaderJob: number;
  leaderSex: number;
  /** Logged-off members included (V15 keeps their place for 10 minutes). */
  members: number;
  partyLevel: number;
  kind: number;
  name: string;
}

export type PartyFinderMessage =
  | { type: 'partyPublic'; isPublic: boolean }
  | { type: 'partyFinderList'; parties: PartyFinderEntry[] };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type PartyFinderPacket =
  | { type: 'partyPublicSet'; isPublic: boolean }
  | { type: 'partyFinderAsk' }
  | { type: 'partyFinderJoin'; partyId: number; leaderId: number };

function checkId(id: number): void {
  if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new RangeError('invalid id');
}

export function encodePartyPublic(isPublic: boolean): Uint8Array {
  return clientPacket(PacketType.PARTY_PUBLIC).u8(isPublic ? 1 : 0).toBytes();
}

export function encodePartyFinder(): Uint8Array {
  return clientPacket(PacketType.PARTY_FINDER).toBytes();
}

export function encodePartyFinderJoin(partyId: number, leaderId: number): Uint8Array {
  checkId(partyId);
  checkId(leaderId);
  return clientPacket(PacketType.PARTY_FINDER_JOIN).u32(partyId).u32(leaderId).toBytes();
}

/** The three packets' bodies, after the type (`decodeWorldPacket`). */
export function readPartyFinderPacket(packetType: number, r: ArReader): PartyFinderPacket {
  if (packetType === PacketType.PARTY_PUBLIC) {
    const isPublic = r.u8() !== 0;
    r.expectEnd();
    return { type: 'partyPublicSet', isPublic };
  }
  if (packetType === PacketType.PARTY_FINDER) {
    r.expectEnd();
    return { type: 'partyFinderAsk' };
  }
  const partyId = r.u32(), leaderId = r.u32();
  r.expectEnd();
  return { type: 'partyFinderJoin', partyId, leaderId };
}

function readPartyPublic(r: ArReader): PartyFinderMessage {
  return { type: 'partyPublic', isPublic: r.u8() !== 0 };
}

function readPartyFinderList(r: ArReader): PartyFinderMessage {
  const count = r.u8();
  const parties: PartyFinderEntry[] = [];
  for (let i = 0; i < count; i++) {
    const partyId = r.u32(), leaderId = r.u32();
    const leaderName = r.string(PLAYER_NAME_BUFFER);
    const leaderLevel = r.i32(), leaderJob = r.i32(), leaderSex = r.u8();
    const members = r.u8(), partyLevel = r.i32(), kind = r.u8();
    const name = r.string(PARTY_NAME_BUFFER);
    parties.push({ partyId, leaderId, leaderName, leaderLevel, leaderJob, leaderSex, members, partyLevel, kind, name });
  }
  return { type: 'partyFinderList', parties };
}

export const PARTY_FINDER_READERS: ReadonlyArray<[number, (r: ArReader) => PartyFinderMessage]> = [
  [PartyFinderMessageType.PARTY_PUBLIC, readPartyPublic],
  [PartyFinderMessageType.PARTY_FINDER, readPartyFinderList],
];
