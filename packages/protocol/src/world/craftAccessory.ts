// custom (owner 2026-12-23): Bozman's Craft Accessory (outer repo docs/superpowers/specs/2026-12-23-aurora-accessories-design.md).
// Not in V15: the outer repo's patches/2026-12-23-craft-accessory.patch adds both sides to the World server.
//
//   packet    PACKETTYPE_CRAFT_ACCESSORY 0x8FFF0111, web client -> World (CDPSrvr::OnCraftAccessory): DWORD Bozman's object id,
//             BYTE the kind (0 ring, 1 earring, 2 necklace). One try a packet; the World finds the kind's pieces and the Craft
//             Stones in the bag
//   snapshot  SNAPSHOTTYPE_CRAFT_ACCESSORY 0x9A11, World -> web client (CUser::AddCraftAccessory), under the player's own id: BYTE
//             code (`CraftCardCode`'s numbers), DWORD the item made, 0 for a fail
//
// The World decides everything (the chance, the stacks, the bag's room); a World without the patch ignores the packet.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

export const CraftAccessoryMessageType = { CRAFT_ACCESSORY: 0x9a11 } as const;

export type CraftAccessoryMessage = {
  type: 'craftAccessory';
  /** `CraftCardCode`: ran, too far, bag full, refused. */
  code: number;
  /** The item made; 0 for a fail or a refusal. */
  made: number;
};

/** `kind`: 0 ring, 1 earring, 2 necklace. */
export function encodeCraftAccessory(npcId: number, kind: number): Uint8Array {
  if (!Number.isInteger(npcId) || npcId < 0 || npcId > 0xffffffff) throw new RangeError('invalid object id');
  if (![0, 1, 2].includes(kind)) throw new RangeError('invalid kind');
  return clientPacket(PacketType.CRAFT_ACCESSORY).u32(npcId).u8(kind).toBytes();
}

/** The packet as the pretend servers read it (`decodeWorldPacket`). */
export function readCraftAccessoryPacket(r: ArReader): { type: 'craftAccessory'; npcId: number; kind: number } {
  const npcId = r.u32(), kind = r.u8();
  r.expectEnd();
  return { type: 'craftAccessory', npcId, kind };
}

export const CRAFT_ACCESSORY_READERS: ReadonlyArray<[number, (r: ArReader) => CraftAccessoryMessage]> = [
  [CraftAccessoryMessageType.CRAFT_ACCESSORY, (r) => ({ type: 'craftAccessory', code: r.u8(), made: r.u32() })],
];
