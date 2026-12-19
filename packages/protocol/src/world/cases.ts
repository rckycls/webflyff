// custom (owner 2026-12-19): case opening. A case takes Perins and gives one prize of five tiers; every miss raises a tier's
// chance until it is won. Not in V15: the outer repo's patches/2026-12-19-case-opening.patch adds it to the World
// (WORLDSERVER/CaseMng.h) and the Database.
//
//   packets   web client -> World (CDPSrvr::OnCase*):
//             0x8FFF01F0 CASE_LIST
//             0x8FFF01F1 CASE_VIEW   string the case
//             0x8FFF01F2 CASE_OPEN   string the case, i32 the price the window shows
//   snapshot  SNAPSHOTTYPE_CASE 0x9A25 (CUser::AddCaseList / AddCaseState), under the player's own id: BYTE kind.
//             0: BYTE count, each: string id, string name, u32 picture, u16 price
//             1: BYTE result, string id, BYTE has; if has: string name, u32 picture, u16 price, 5 x u16 weight (0.01%),
//                u16 n, n x ( u32 item, u16 num, BYTE tier, BYTE up, BYTE upMax ); then u32 item, u16 num, BYTE tier,
//                BYTE up: what was won, or zeros. up..upMax: the upgrade levels a prize can come with (0: none)
//
// The World decides everything; the client shows the case and asks. An old World ignores the packets.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

export const CaseMessageType = { CASE: 0x9a25 } as const;

/** CASE_R_* (CaseMng.h). */
export const CaseResult = {
  VIEW: 0, OPENED: 1, NO_PERIN: 10, BAG_FULL: 11, BUSY: 12, GONE: 13, PRICE: 14, LOADING: 15, ERROR: 16, WAIT: 17,
} as const;

/** CASE_TIERS (CaseRules.h): Common to Legendary. */
export const CASE_TIERS = 5;
/** CASE_MAX_ID + 2 and CASE_MAX_NAME + 1: the strings' buffers. */
const ID_SIZE = 26, NAME_SIZE = 33;

export interface CaseSummary { id: string; name: string; picture: number; price: number }
/** `up`..`upMax`: the upgrade levels a listed prize can come with, drawn when won; a won one has `up` alone. Absent: none. */
export interface CasePrize { item: number; num: number; tier: number; up?: number; upMax?: number }
export interface CaseDetail extends CaseSummary { weights: number[]; prizes: CasePrize[] }

export type CaseMessage =
  | { type: 'caseList'; cases: CaseSummary[] }
  | { type: 'caseState'; result: number; id: string; detail: CaseDetail | null; won: CasePrize | null };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type CasePacket =
  | { type: 'caseAsk' }
  | { type: 'caseView'; id: string }
  | { type: 'caseOpen'; id: string; price: number };

export function encodeCase(packet: CasePacket): Uint8Array {
  switch (packet.type) {
    case 'caseAsk': return clientPacket(PacketType.CASE_LIST).toBytes();
    case 'caseView': return clientPacket(PacketType.CASE_VIEW).string(packet.id).toBytes();
    case 'caseOpen': return clientPacket(PacketType.CASE_OPEN).string(packet.id).i32(packet.price).toBytes();
  }
}

/** A packet's body, after the type (`decodeWorldPacket`). */
export function readCasePacket(packetType: number, r: ArReader): CasePacket {
  let packet: CasePacket;
  if (packetType === PacketType.CASE_VIEW) packet = { type: 'caseView', id: r.string(ID_SIZE) };
  else if (packetType === PacketType.CASE_OPEN) packet = { type: 'caseOpen', id: r.string(ID_SIZE), price: r.i32() };
  else packet = { type: 'caseAsk' };
  r.expectEnd();
  return packet;
}

const times = <T>(n: number, read: () => T): T[] => Array.from({ length: n }, () => read());
const readSummary = (r: ArReader, id: string): CaseSummary => ({ id, name: r.string(NAME_SIZE), picture: r.u32(), price: r.u16() });

function readPrize(r: ArReader, listed: boolean): CasePrize {
  const prize: CasePrize = { item: r.u32(), num: r.u16(), tier: Math.min(r.u8(), CASE_TIERS - 1) };
  const up = r.u8(), upMax = listed ? r.u8() : 0;
  if (up > 0) prize.up = up;
  if (upMax > 0) prize.upMax = upMax;
  return prize;
}

function readCase(r: ArReader): CaseMessage {
  if (r.u8() === 0) return { type: 'caseList', cases: times(r.u8(), () => readSummary(r, r.string(ID_SIZE))) };
  const result = r.u8(), id = r.string(ID_SIZE);
  let detail: CaseDetail | null = null;
  if (r.u8() !== 0) {
    const summary = readSummary(r, id);
    const weights = times(CASE_TIERS, () => r.u16());
    detail = { ...summary, weights, prizes: times(r.u16(), () => readPrize(r, true)) };
  }
  const won = readPrize(r, false);
  return { type: 'caseState', result, id, detail, won: won.item === 0 ? null : won };
}

export const CASE_READERS: ReadonlyArray<[number, (r: ArReader) => CaseMessage]> = [
  [CaseMessageType.CASE, readCase],
];
