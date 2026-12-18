// custom (owner 2026-12-18, "Add inventory lock item"): lock a bag item in place so it is not sold, dropped, deleted or
// traded by mistake, and so the bag's Sort leaves it where it is. Not in V15: the outer repo's
// patches/2026-12-18-item-lock.patch adds PACKETTYPE_ITEM_LOCK 0x8FFF01C0 (`CDPSrvr::OnItemLock`) and the lock bit of the
// item's flag byte (`CItemElem::locked`, 0x08). The World answers with the item's new flag (UPDATE_ITEM, UI_FLAG).

import { PacketType } from '../constants';
import { clientPacket } from './packet';

/** The item's flag byte bit the lock sets (`CItemElem::locked`; 0x01 expired, 0x02 binds, 0x04 isusing). */
export const ITEM_LOCKED = 0x08;

/** ITEM_LOCK: a BYTE, the bag item's id; a BYTE, 1 to lock it and 0 to unlock it. */
export function encodeItemLock(itemId: number, on: boolean): Uint8Array {
  return clientPacket(PacketType.ITEM_LOCK).u8(itemId).u8(on ? 1 : 0).toBytes();
}
