// custom (owner 2026-12-23): Bozman's Craft Accessory. PACKETTYPE_CRAFT_ACCESSORY (0x8FFF0111) as the World's patch reads it
// (CDPSrvr::OnCraftAccessory), and its answer SNAPSHOTTYPE_CRAFT_ACCESSORY (0x9A11) as CUser::AddCraftAccessory writes it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeCraftAccessory } from '@flyffweb/testkit';
import { CraftCardCode, PacketType, WORLD_READERS, decodeWorldPacket, encodeCraftAccessory, readBundle } from '../src';

const PLAYER = 9;

describe('CRAFT_ACCESSORY (custom, owner 2026-12-23)', () => {
  it("is 0x8fff0111 with Bozman's object id and the kind", () => {
    const bytes = encodeCraftAccessory(0x3001, 2);
    expect(PacketType.CRAFT_ACCESSORY).toBe(0x8fff0111);
    expect(bytes.length).toBe(4 + 4 + 4 + 1); // DPID_UNKNOWN, the type, the id, the kind
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'craftAccessory', npcId: 0x3001, kind: 2 });
    expect(() => encodeCraftAccessory(-1, 0)).toThrow(RangeError);
    expect(() => encodeCraftAccessory(0x3001, 3)).toThrow(RangeError);
  });

  it('reads the answer: the code and the item made', () => {
    const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, [
      writeCraftAccessory(PLAYER, CraftCardCode.RAN, 20611), writeCraftAccessory(PLAYER, CraftCardCode.RAN, 0),
      writeCraftAccessory(PLAYER, CraftCardCode.BAG_FULL, 0),
    ]), WORLD_READERS);
    expect(result.skipped).toEqual([]);
    expect(result.mismatched).toEqual([]);
    expect(result.messages.map((m) => [m.objectId, m.value])).toEqual([
      [PLAYER, { type: 'craftAccessory', code: 0, made: 20611 }],
      [PLAYER, { type: 'craftAccessory', code: 0, made: 0 }],
      [PLAYER, { type: 'craftAccessory', code: 3, made: 0 }],
    ]);
  });
});
