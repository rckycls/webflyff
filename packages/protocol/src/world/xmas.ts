// custom (owner 2026-12-12/13): the Christmas exchange. Santa, next to the tree in Flaris, has five offers for each account;
// each is an item for Ornaments, Holly and Mistletoe. Not in V15: the outer repo's patches/2026-12-14-christmas-exchange.patch
// adds it to the World (WORLDSERVER/XmasMng.h) and the Database.
//
//   packets   web client -> World, each starting with Santa's object id (CDPSrvr::OnXmas*):
//             0x8FFF01A0 XMAS_OPEN
//             0x8FFF01A1 XMAS_TRADE    u32 the offer's serial
//             0x8FFF01A2 XMAS_REROLL   u32 the first offer's serial (so a double click is one re-roll)
//             0x8FFF01A3 XMAS_CONVERT  BYTE from, BYTE to (0-2), i32 how many to get, 3 for 1
//             0x8FFF01A4 XMAS_TASK     BYTE which daily quest: taken, or turned in when finished
//   snapshot  SNAPSHOTTYPE_XMAS_STATE 0x9A20 (CUser::AddXmasState), under the player's own id, the answer to each: BYTE result,
//             u32 item and i32 number the press gave, BYTE 1 when the board follows
//
// The World decides everything; the client shows the board and asks. An old World ignores the packets.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

export const XmasMessageType = { XMAS_STATE: 0x9a20 } as const;

/** XMAS_R_* (XmasMng.h). */
export const XmasResult = {
  OPEN: 0, TRADED: 1, REROLLED: 2, CONVERTED: 3, TASK_TAKEN: 4, TASK_DONE: 5,
  NOT_ENOUGH: 10, BAG_FULL: 11, NO_REROLL: 12, TOO_FAR: 13, CLOSED: 14, LOADING: 15, STALE: 16, BUSY: 17, TASK_LATER: 18, ERROR: 19,
} as const;

/** XMAS_KINDS, XMAS_TIERS, XMAS_OFFERS (XmasRules.h). */
export const XMAS_KINDS = 3;
export const XMAS_TIERS = 4;
export const XMAS_OFFERS = 5;

export interface XmasOffer {
  serial: number;
  item: number;
  num: number;
  /** 0 Mini, 1 Minor, 2 Major, 3 Grand. */
  tier: number;
  /** How many of each kind. */
  price: number[];
}

/** 0 can be taken, 1 taken, 2 finished (turn it in), 3 paid today, 4 the hunt is over. */
export type XmasTaskState = 0 | 1 | 2 | 3 | 4;

export interface XmasTask { quest: number; state: XmasTaskState; count: number; need: number }

export interface XmasBoard {
  rerolls: number;
  /** Seconds until monsters stop dropping the three kinds (0: they have), and until Santa goes. */
  dropsLeft: number;
  closeLeft: number;
  /** The item ids of Ornaments, Holly and Mistletoe. */
  kinds: number[];
  /** Each tier's chance in percent. */
  chances: number[];
  offers: XmasOffer[];
  tasks: XmasTask[];
}

export interface XmasState { result: number; item: number; num: number; board: XmasBoard | null }

export type XmasMessage = { type: 'xmasState' } & XmasState;

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type XmasPacket =
  | { type: 'xmasOpen'; npcId: number }
  | { type: 'xmasTrade'; npcId: number; serial: number }
  | { type: 'xmasReroll'; npcId: number; serial: number }
  | { type: 'xmasConvert'; npcId: number; from: number; to: number; count: number }
  | { type: 'xmasTask'; npcId: number; task: number };

export function encodeXmas(packet: XmasPacket): Uint8Array {
  switch (packet.type) {
    case 'xmasOpen': return clientPacket(PacketType.XMAS_OPEN).u32(packet.npcId).toBytes();
    case 'xmasTrade': return clientPacket(PacketType.XMAS_TRADE).u32(packet.npcId).u32(packet.serial).toBytes();
    case 'xmasReroll': return clientPacket(PacketType.XMAS_REROLL).u32(packet.npcId).u32(packet.serial).toBytes();
    case 'xmasConvert':
      return clientPacket(PacketType.XMAS_CONVERT).u32(packet.npcId).u8(packet.from).u8(packet.to).i32(packet.count).toBytes();
    case 'xmasTask': return clientPacket(PacketType.XMAS_TASK).u32(packet.npcId).u8(packet.task).toBytes();
  }
}

/** A packet's body, after the type (`decodeWorldPacket`). */
export function readXmasPacket(packetType: number, r: ArReader): XmasPacket {
  const npcId = r.u32();
  let packet: XmasPacket;
  if (packetType === PacketType.XMAS_TRADE) packet = { type: 'xmasTrade', npcId, serial: r.u32() };
  else if (packetType === PacketType.XMAS_REROLL) packet = { type: 'xmasReroll', npcId, serial: r.u32() };
  else if (packetType === PacketType.XMAS_CONVERT) packet = { type: 'xmasConvert', npcId, from: r.u8(), to: r.u8(), count: r.i32() };
  else if (packetType === PacketType.XMAS_TASK) packet = { type: 'xmasTask', npcId, task: r.u8() };
  else packet = { type: 'xmasOpen', npcId };
  r.expectEnd();
  return packet;
}

const times = <T>(n: number, read: () => T): T[] => Array.from({ length: n }, () => read());

function readXmasState(r: ArReader): XmasMessage {
  const result = r.u8(), item = r.u32(), num = r.i32();
  if (r.u8() === 0) return { type: 'xmasState', result, item, num, board: null };
  const rerolls = r.i32(), dropsLeft = r.i32(), closeLeft = r.i32();
  const kinds = times(XMAS_KINDS, () => r.u32()), chances = times(XMAS_TIERS, () => r.u8());
  const offers = times(XMAS_OFFERS, (): XmasOffer => (
    { serial: r.u32(), item: r.u32(), num: r.u16(), tier: r.u8(), price: times(XMAS_KINDS, () => r.u16()) }));
  const tasks = times(r.u8(), (): XmasTask => {
    const quest = r.u16(), state = r.u8();
    return { quest, state: (state <= 4 ? state : 4) as XmasTaskState, count: r.u16(), need: r.u16() };
  });
  return { type: 'xmasState', result, item, num, board: { rerolls, dropsLeft, closeLeft, kinds, chances, offers, tasks } };
}

export const XMAS_READERS: ReadonlyArray<[number, (r: ArReader) => XmasMessage]> = [
  [XmasMessageType.XMAS_STATE, readXmasState],
];
