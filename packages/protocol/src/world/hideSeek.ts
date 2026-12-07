// custom (owner 2026-12-07): Hide and Seek (docs/superpowers/specs/2026-12-07-hide-and-seek-design.md in the outer repo).
// Twice a day the NPC Openg hides somewhere in Madrigal; players find him and say "Found You!" for a point a round. Not in
// V15: the outer repo's patches/2026-12-07-hide-and-seek.patch adds it to the World (WORLDSERVER/HideSeekMng.h).
//
//   packet    PACKETTYPE_HIDESEEK_FOUND 0x8FFF0190, web client -> World (CDPSrvr::OnHideSeekFound): u32 Openg's object id
//   snapshot  SNAPSHOTTYPE_HIDESEEK_STATE 0x9A0D, World -> web client (CUser::AddHideSeekState), under the player's own id:
//             BYTE phase (0 idle, 1 notice, 2 round, 3 break), BYTE round (1-based: in a notice or a break the next one; 0 idle), BYTE rounds, WORD seconds
//             left in the phase, BYTE the account's points, BYTE the points the lowest prize needs
//
// The World decides everything (the spots, the rounds, who found him, the points, the prizes); the client shows the badge
// and sends the one packet. A World without the patch never sends the state and ignores the packet.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

/** The snapshot's type (`MsgHdr.h`, after the dungeon's 0x9A0B; 0x9A0C is the dark-ivillis branch's). */
export const HideSeekMessageType = { HIDESEEK_STATE: 0x9a0d } as const;

/** 0 idle (no event), 1 the 10-minute notice, 2 a round, 3 the break between rounds. */
export type HideSeekPhase = 0 | 1 | 2 | 3;

/** What the World says about the event, to each player. */
export interface HideSeekState {
  phase: HideSeekPhase;
  /** The current round, 1-based; in a notice or a break the next one (HideSeekPhaseAt); 0 idle. */
  round: number;
  rounds: number;
  /** Seconds left in the phase (the notice's 600 included). */
  secLeft: number;
  /** The account's points this event. */
  points: number;
  /** The points the lowest prize (Tier 3) needs. */
  minPoints: number;
}

export type HideSeekMessage = { type: 'hideSeekState' } & HideSeekState;

/** The packet as the pretend servers read it (`decodeWorldPacket`). */
export type HideSeekPacket = { type: 'hideSeekFound'; objectId: number };

export function encodeHideSeekFound(objectId: number): Uint8Array {
  if (!Number.isInteger(objectId) || objectId < 0 || objectId > 0xffffffff) throw new RangeError('invalid id');
  return clientPacket(PacketType.HIDESEEK_FOUND).u32(objectId).toBytes();
}

/** The packet's body, after the type (`decodeWorldPacket`). */
export function readHideSeekPacket(r: ArReader): HideSeekPacket {
  const objectId = r.u32();
  r.expectEnd();
  return { type: 'hideSeekFound', objectId };
}

function readHideSeekState(r: ArReader): HideSeekMessage {
  const phaseByte = r.u8();
  const phase: HideSeekPhase = phaseByte === 1 || phaseByte === 2 || phaseByte === 3 ? phaseByte : 0;
  const round = r.u8(), rounds = r.u8();
  const secLeft = r.u16();
  const points = r.u8(), minPoints = r.u8();
  return { type: 'hideSeekState', phase, round, rounds, secLeft, points, minPoints };
}

export const HIDESEEK_READERS: ReadonlyArray<[number, (r: ArReader) => HideSeekMessage]> = [
  [HideSeekMessageType.HIDESEEK_STATE, readHideSeekState],
];
