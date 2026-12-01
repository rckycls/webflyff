// custom (owner 2026-12-01): Shop Buyback (docs/superpowers/specs/2026-12-01-shop-buyback-design.md). "when you sell an
// item you can buy it back with a price more than you sold it for". Not in V15: the outer repo's
// patches/2026-12-01-shop-buyback.patch adds it to the World (WORLDSERVER/ShopBuyback.h).
//
//   packet    PACKETTYPE_SHOP_BUYBACK_LIST 0x8FFF0160, web client -> World (CDPSrvr::OnShopBuybackList): empty, asks for
//             the own list; from then on the World sends it again after each sale and buy-back
//   packet    PACKETTYPE_SHOP_BUYBACK 0x8FFF0161, web client -> World (CDPSrvr::OnShopBuyback): DWORD the sale's key
//   snapshot  SNAPSHOTTYPE_SHOP_BUYBACK 0x9A09, World -> web client (CUser::AddShopBuyback), under the player's own id:
//             BYTE count, then per sale DWORD key, DWORD seconds left, int price, the item (CItemElem::Serialize).
//             Newest first; at most 20 sales, each kept 30 minutes.
//
// The World decides every buy-back (the sale still kept, the penya, the bag's room); a World without the patch ignores
// the packets and never sends the list.

import type { ArReader } from '../ar/ArReader';
import { ProtocolError } from '../errors';
import { PacketType } from '../constants';
import { clientPacket } from './packet';
import { readInventoryItem } from './own';
import type { InventoryItem } from './types';

/** The snapshot's type (`MsgHdr.h`, after the daily dungeon's 0x9A05-0x9A08). */
export const ShopBuybackMessageType = { SHOP_BUYBACK: 0x9a09 } as const;

/** The sales the World keeps per character (`SHOP_BUYBACK_MAX`). */
export const SHOP_BUYBACK_MAX = 20;
/** How long a sale stays, in seconds (`SHOP_BUYBACK_LIFE`). */
export const SHOP_BUYBACK_SECONDS = 30 * 60;

/** One sale the character may buy back. */
export interface ShopBuybackEntry {
  /** The World's number for the sale (never 0), named by the buy-back packet; also the item's `objectId` here. */
  key: number;
  /** The seconds left when the World wrote the list. */
  secondsLeft: number;
  /** The buy-back price in penya, for the whole stack. */
  price: number;
  /** The item sold, as it was (options, awakening, cards, pet), its `count` the number sold. */
  item: InventoryItem;
}

export type ShopBuybackMessage = { type: 'shopBuyback'; entries: ShopBuybackEntry[] };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type ShopBuybackPacket = { type: 'shopBuybackAsk' } | { type: 'shopBuybackBuy'; key: number };

export function encodeShopBuybackList(): Uint8Array {
  return clientPacket(PacketType.SHOP_BUYBACK_LIST).toBytes();
}

export function encodeShopBuyback(key: number): Uint8Array {
  if (!Number.isInteger(key) || key < 1 || key > 0xffffffff) throw new RangeError('invalid buy-back key');
  return clientPacket(PacketType.SHOP_BUYBACK).u32(key).toBytes();
}

/** The two packets' bodies, after the type (`decodeWorldPacket`). */
export function readShopBuybackPacket(packetType: number, r: ArReader): ShopBuybackPacket {
  if (packetType === PacketType.SHOP_BUYBACK_LIST) {
    r.expectEnd();
    return { type: 'shopBuybackAsk' };
  }
  const key = r.u32();
  r.expectEnd();
  return { type: 'shopBuybackBuy', key };
}

function readShopBuybackList(r: ArReader): ShopBuybackMessage {
  const count = r.u8();
  if (count > SHOP_BUYBACK_MAX) throw new ProtocolError('Too many buy-back sales', r.position());
  const entries: ShopBuybackEntry[] = [];
  for (let i = 0; i < count; i++) {
    const key = r.u32(), secondsLeft = r.u32(), price = r.i32();
    entries.push({ key, secondsLeft, price, item: readInventoryItem(r, key) });
  }
  return { type: 'shopBuyback', entries };
}

export const SHOP_BUYBACK_READERS: ReadonlyArray<[number, (r: ArReader) => ShopBuybackMessage]> = [
  [ShopBuybackMessageType.SHOP_BUYBACK, readShopBuybackList],
];
