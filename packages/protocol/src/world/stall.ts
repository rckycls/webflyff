// custom (owner 2026-12-16, vendor-stall): a shop that stands on its own as a figure in town
// (docs/superpowers/specs/2026-12-16-vendor-stall-design.md, outer repo). Not in V15: the outer repo's
// patches/2026-12-16-vendor-stall.patch adds it to the World (WORLDSERVER/StallMng.cpp).
//
//   packet    PACKETTYPE_STALL 0x8FFF01D0, web client -> World: BYTE op, then its fields
//               1 set up     string title, DWORD avatar item id (0: a copy of the owner)
//               2 view       DWORD stall
//               3 buy        DWORD stall, BYTE slot, DWORD item id, WORD num, DWORD price, BYTE currency (as shown to the
//                            buyer: refused if they changed)
//               4 offer      DWORD stall, BYTE slot, DWORD item id, DWORD penya, DWORD perin, DWORD chips
//               5 my stall   6 collect   7 take down   8 take back (BYTE slot)   9 open again
//   snapshot  SNAPSHOTTYPE_STALL 0x9A40, World -> web client, under the player's own id: BYTE kind, then
//               1 add        DWORD stall, string owner, string title, float x, y, z, angle, DWORD avatar mover (0: the
//                            owner's look), BYTE sex, DWORD hair mesh, head mesh, hair colour, BYTE n x (BYTE part,
//                            WORD item id, BYTE flag)
//               2 remove     DWORD stall
//               3 items      DWORD stall, string owner, string title, BYTE n x (BYTE slot, CItemElem, WORD left,
//                            DWORD price, BYTE currency)
//               4 my stall   BYTE state (0 none, 1 open, 2 closed, 3 another character's), string that character, int
//                            seconds left (-1: no limit), BYTE slots allowed, the items as in 3, int64 penya, int perin,
//                            int chips, BYTE n x (DWORD item, WORD num, DWORD price, BYTE currency, string buyer,
//                            DWORD time), WORD n x (BYTE slot, string buyer, BYTE online, DWORD penya, perin, chips,
//                            DWORD time)
//               5 message    string
//               6 news       BYTE 1 an offer, 2 a sale

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import type { Vec3 } from '../constants';
import { ProtocolError } from '../errors';
import { chatBytes } from './chat';
import { readInventoryItem } from './own';
import { clientPacket } from './packet';
import type { InventoryItem, WornPart } from './types';
import { MAX_VENDORNAME } from './vendor';

/** The snapshot's type (`MsgHdr.h`). */
export const StallMessageType = { STALL: 0x9a40 } as const;

/** The most slots a stall has (VIP 4). */
export const STALL_SLOTS = 20;

/** The slots of VIP 0 to 4 (the World's StallMng.cpp); 0 = no stall. */
export const VIP_STALL_SLOTS = Object.freeze([0, 4, 8, 12, STALL_SLOTS] as const);

/** The hours a day a stall stays open, VIP 0 to 4; 0 = no limit (VIP 4) or no stall (VIP 0). */
export const VIP_STALL_HOURS = Object.freeze([0, 10, 14, 18, 0] as const);

/** A name as the World's strings are read elsewhere. */
const NAME_BUFFER = 64;
/** A line of the World's. */
const LINE_BUFFER = 1024;

export interface StallLook {
  sex: number;
  hairMesh: number;
  headMesh: number;
  hairColor: number;
  worn: WornPart[];
}

/** A stall as it stands: `avatar` is the mover it is drawn as, 0 for a copy of its owner (`look`). */
export interface StallFigure {
  stallId: number;
  owner: string;
  title: string;
  pos: Vec3;
  angle: number;
  avatar: number;
  look: StallLook;
}

export interface StallGood {
  slot: number;
  item: InventoryItem;
  /** How many are left. */
  count: number;
  price: number;
  /** 0 penya, 1 Perin, 2 Red Chips. */
  currency: number;
}

export interface StallSale {
  itemId: number;
  count: number;
  price: number;
  currency: number;
  buyer: string;
  /** Unix seconds. */
  at: number;
}

export interface StallOffer {
  slot: number;
  buyer: string;
  online: boolean;
  penya: number;
  perin: number;
  chips: number;
  /** Unix seconds. */
  at: number;
}

export interface MyStall {
  state: 'none' | 'open' | 'closed' | 'other';
  /** The character the account's stall is of, when `state` is 'other'. */
  character: string;
  /** Today's time left; -1: no limit. */
  secondsLeft: number;
  slots: number;
  goods: StallGood[];
  penya: number;
  perin: number;
  chips: number;
  sales: StallSale[];
  offers: StallOffer[];
}

export type StallMessage =
  | { type: 'stallAdd'; stall: StallFigure }
  | { type: 'stallRemove'; stallId: number }
  | { type: 'stallItems'; stallId: number; owner: string; title: string; goods: StallGood[] }
  | { type: 'stallMine'; mine: MyStall }
  | { type: 'stallMessage'; text: string }
  | { type: 'stallNews'; news: 'offer' | 'sale' };

export type StallOp =
  | { op: 'setUp'; title: string; avatarItem: number }
  | { op: 'view'; stallId: number }
  | { op: 'buy'; stallId: number; slot: number; itemId: number; count: number; price: number; currency: number }
  | { op: 'offer'; stallId: number; slot: number; itemId: number; penya: number; perin: number; chips: number }
  | { op: 'mine' }
  | { op: 'collect' }
  | { op: 'takeDown' }
  | { op: 'takeBack'; slot: number }
  | { op: 'open' };

/** The packet as the pretend servers read it (`decodeWorldPacket`). */
export type StallPacket = { type: 'stallRequest'; request: StallOp };

const STATES = ['none', 'open', 'closed', 'other'] as const;
const OPS = ['setUp', 'view', 'buy', 'offer', 'mine', 'collect', 'takeDown', 'takeBack', 'open'] as const;

function integer(value: number, min: number, max: number, what: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(`Invalid ${what}.`);
  return value;
}

const dword = (value: number, what: string): number => integer(value, 0, 0xffffffff, what);
const slotIn = (value: number): number => integer(value, 0, STALL_SLOTS - 1, 'stall slot');

export function encodeStall(request: StallOp): Uint8Array {
  const w = clientPacket(PacketType.STALL).u8(OPS.indexOf(request.op) + 1);
  switch (request.op) {
    case 'setUp': {
      const title = chatBytes(request.title, MAX_VENDORNAME - 1);
      w.i32(title.length).bytes(title).u32(dword(request.avatarItem, 'avatar item'));
      break;
    }
    case 'view':
      w.u32(dword(request.stallId, 'stall'));
      break;
    case 'buy':
      w.u32(dword(request.stallId, 'stall')).u8(slotIn(request.slot)).u32(dword(request.itemId, 'item'))
        .u16(integer(request.count, 1, 0x7fff, 'quantity')).u32(dword(request.price, 'price'))
        .u8(integer(request.currency, 0, 2, 'currency'));
      break;
    case 'offer':
      w.u32(dword(request.stallId, 'stall')).u8(slotIn(request.slot)).u32(dword(request.itemId, 'item'))
        .u32(dword(request.penya, 'penya')).u32(dword(request.perin, 'Perin')).u32(dword(request.chips, 'Red Chips'));
      break;
    case 'takeBack':
      w.u8(slotIn(request.slot));
      break;
  }
  return w.toBytes();
}

/** The packet's body, after the type (`decodeWorldPacket`). */
export function readStallPacket(r: ArReader): StallPacket {
  const at = r.position(), code = r.u8();
  const op = OPS[code - 1];
  if (op === undefined) throw new ProtocolError(`stall op ${code}`, at);
  let request: StallOp;
  switch (op) {
    case 'setUp': request = { op, title: r.string(MAX_VENDORNAME), avatarItem: r.u32() }; break;
    case 'view': request = { op, stallId: r.u32() }; break;
    case 'buy':
      request = { op, stallId: r.u32(), slot: r.u8(), itemId: r.u32(), count: r.u16(), price: r.u32(), currency: r.u8() };
      break;
    case 'offer':
      request = { op, stallId: r.u32(), slot: r.u8(), itemId: r.u32(), penya: r.u32(), perin: r.u32(), chips: r.u32() };
      break;
    case 'takeBack': request = { op, slot: r.u8() }; break;
    default: request = { op };
  }
  r.expectEnd();
  return { type: 'stallRequest', request };
}

function readLook(r: ArReader): StallLook {
  const sex = r.u8(), hairMesh = r.u32(), headMesh = r.u32(), hairColor = r.u32();
  const worn: WornPart[] = [];
  for (let left = r.u8(); left > 0; left--) worn.push({ part: r.u8(), itemId: r.u16(), flag: r.u8() });
  return { sex, hairMesh, headMesh, hairColor, worn };
}

function readGoods(r: ArReader): StallGood[] {
  const at = r.position(), count = r.u8();
  if (count > STALL_SLOTS) throw new ProtocolError(`${count} stall items`, at);
  return Array.from({ length: count }, () => ({
    slot: r.u8(), item: readInventoryItem(r), count: r.u16(), price: r.u32(), currency: r.u8(),
  }));
}

function readMine(r: ArReader): MyStall {
  const at = r.position(), code = r.u8();
  const state = STATES[code];
  if (state === undefined) throw new ProtocolError(`stall state ${code}`, at);
  const character = r.string(NAME_BUFFER), secondsLeft = r.i32(), slots = r.u8(), goods = readGoods(r);
  const penya = Number(r.i64()), perin = r.i32(), chips = r.i32();
  const sales: StallSale[] = [];
  for (let left = r.u8(); left > 0; left--) {
    sales.push({
      itemId: r.u32(), count: r.u16(), price: r.u32(), currency: r.u8(), buyer: r.string(NAME_BUFFER), at: r.u32(),
    });
  }
  const offers: StallOffer[] = [];
  for (let left = r.u16(); left > 0; left--) {
    offers.push({
      slot: r.u8(), buyer: r.string(NAME_BUFFER), online: r.u8() !== 0, penya: r.u32(), perin: r.u32(), chips: r.u32(),
      at: r.u32(),
    });
  }
  return { state, character, secondsLeft, slots, goods, penya, perin, chips, sales, offers };
}

export function readStall(r: ArReader): StallMessage {
  const at = r.position(), kind = r.u8();
  switch (kind) {
    case 1: {
      const stallId = r.u32(), owner = r.string(NAME_BUFFER), title = r.string(MAX_VENDORNAME);
      const pos: Vec3 = [r.f32(), r.f32(), r.f32()];
      const angle = r.f32(), avatar = r.u32();
      return { type: 'stallAdd', stall: { stallId, owner, title, pos, angle, avatar, look: readLook(r) } };
    }
    case 2:
      return { type: 'stallRemove', stallId: r.u32() };
    case 3: {
      const stallId = r.u32(), owner = r.string(NAME_BUFFER), title = r.string(MAX_VENDORNAME);
      return { type: 'stallItems', stallId, owner, title, goods: readGoods(r) };
    }
    case 4:
      return { type: 'stallMine', mine: readMine(r) };
    case 5:
      return { type: 'stallMessage', text: r.string(LINE_BUFFER) };
    case 6:
      return { type: 'stallNews', news: r.u8() === 1 ? 'offer' : 'sale' };
    default:
      throw new ProtocolError(`stall kind ${kind}`, at);
  }
}

export const STALL_READERS: ReadonlyArray<[number, (r: ArReader) => StallMessage]> = [
  [StallMessageType.STALL, readStall],
];
