// custom (owner 2026-12-08, "a dedicated quick sell/buy window where you can open anywhere ... click sell in the window
// and you can buyback items as well"): Quick Sell, the NPC shop's sale and Shop Buyback from anywhere, no vendor NPC near.
// Not in V15: the outer repo's patches/2026-12-08-quick-sell.patch adds both packets to the World.
//
//   packet  PACKETTYPE_QUICK_SELL 0x8FFF0162, web client -> World (CDPSrvr::OnQuickSell): PACKETTYPE_SELLITEM's body,
//           BYTE the bag item's id, short the number. The World makes every check of OnSellItem's (worn, quest, event,
//           Perin, seal, the vagrant board, an item a window holds, the 2,100,000,000 penya limit) and pays the same price
//           (GetCost / 4, the Event.lua factor, less the Lord's tax); the sale goes on the Shop Buyback list.
//   packet  PACKETTYPE_QUICK_BUYBACK 0x8FFF0163, web client -> World (CDPSrvr::OnQuickBuyback): PACKETTYPE_SHOP_BUYBACK's
//           body, DWORD the sale's key.
//
// In place of the shop's NPC checks the World refuses a dead player, a trade, a personal shop (the own or one browsed),
// the bank open, and a chaotic player the shops refuse; it says why in a line starting "Quick Sell". The list itself is
// Shop Buyback's (PACKETTYPE_SHOP_BUYBACK_LIST, SNAPSHOTTYPE_SHOP_BUYBACK, world/shopBuyback.ts).

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';
import { INVENTORY_SLOTS } from './bagSlots';

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type QuickSellPacket = { type: 'quickSell'; id: number; count: number } | { type: 'quickBuyback'; key: number };

/** QUICK_SELL: the bag item's id and the number sold, as SELLITEM's (`encodeSellItem`). */
export function encodeQuickSell(id: number, count: number): Uint8Array {
  if (!Number.isInteger(id) || id < 0 || id > INVENTORY_SLOTS - 1) throw new RangeError('Invalid shop quantity or slot.');
  if (!Number.isInteger(count) || count < 1 || count > 32767) throw new RangeError('Invalid shop quantity or slot.');
  return clientPacket(PacketType.QUICK_SELL).u8(id).i16(count).toBytes();
}

/** QUICK_BUYBACK: the sale's key, as SHOP_BUYBACK's (`encodeShopBuyback`). */
export function encodeQuickBuyback(key: number): Uint8Array {
  if (!Number.isInteger(key) || key < 1 || key > 0xffffffff) throw new RangeError('invalid buy-back key');
  return clientPacket(PacketType.QUICK_BUYBACK).u32(key).toBytes();
}

/** The two packets' bodies, after the type (`decodeWorldPacket`). */
export function readQuickSellPacket(packetType: number, r: ArReader): QuickSellPacket {
  if (packetType === PacketType.QUICK_SELL) {
    const id = r.u8(), count = r.i16();
    r.expectEnd();
    return { type: 'quickSell', id, count };
  }
  const key = r.u32();
  r.expectEnd();
  return { type: 'quickBuyback', key };
}
