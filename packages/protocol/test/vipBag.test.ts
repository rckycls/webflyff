// custom (owner 2026-11-19, VIP perks): the bag's VIP buttons. The World server's patch 2026-11-19-vip-bag-buttons
// (outer repo) adds PACKETTYPE_VIP_SORT_INVENTORY 0x8fff0102 and PACKETTYPE_VIP_PERIN_CONVERT 0x8fff0103 (no body), and
// answers a sort with SNAPSHOTTYPE_VIP_INVENTORY_SORT 0x8870: a BYTE count, then each bag slot's object id (m_apIndex).
import { describe, expect, it } from 'vitest';
import { encodeBundle } from '@flyffweb/testkit';
import { ArReader, ArWriter, PacketType, WORLD_READERS, decodeWorldPacket, encodeItemLock, encodeVipPerinConvert, encodeVipSortInventory, readBundle } from '../src';

const body = (bytes: Uint8Array, type: number): ArReader => {
  const r = new ArReader(bytes);
  expect(r.u32()).toBe(0xffffffff); // DPID_UNKNOWN
  expect(r.u32()).toBe(type);
  return r;
};

describe('the VIP bag buttons', () => {
  it('sends the sort and the Perin convert with no body', () => {
    expect(PacketType.VIP_SORT_INVENTORY).toBe(0x8fff0102);
    expect(PacketType.VIP_PERIN_CONVERT).toBe(0x8fff0103);
    body(encodeVipSortInventory(), 0x8fff0102).expectEnd();
    body(encodeVipPerinConvert(), 0x8fff0103).expectEnd();
    expect(decodeWorldPacket(encodeVipSortInventory())).toEqual({ type: 'vipSortInventory' });
    expect(decodeWorldPacket(encodeVipPerinConvert())).toEqual({ type: 'vipPerinConvert' });
  });

  it('reads the new bag order (SNAPSHOTTYPE_VIP_INVENTORY_SORT 0x8870)', () => {
    const w = new ArWriter();
    w.u8(4);
    for (const id of [7, 2, 0xffffffff, 9]) w.u32(id);
    const result = readBundle(encodeBundle(PacketType.SNAPSHOT, 9, [{ objectId: 9, type: 0x8870, fields: w.toBytes() }]), WORLD_READERS);
    expect(result.skipped).toEqual([]);
    expect(result.mismatched).toEqual([]);
    expect(result.messages.map((m) => m.value)).toEqual([{ type: 'vipInventorySort', slots: [7, 2, 0xffffffff, 9] }]);
  });

  // custom (owner 2026-12-09, "Uses left: 5"): the outer repo's patches/2026-12-09-vote-redeem.patch (CUser::AddVipBagUses)
  it('reads the buttons\' uses left today (SNAPSHOTTYPE_VIP_BAG_USES 0x9A13), -1 as no limit', () => {
    const counted = new ArWriter();
    counted.i32(3).i32(0).u32(4_000);
    const unlimited = new ArWriter();
    unlimited.i32(-1).i32(-1).u32(86_399);
    const result = readBundle(encodeBundle(PacketType.SNAPSHOT, 9, [
      { objectId: 9, type: 0x9a13, fields: counted.toBytes() },
      { objectId: 9, type: 0x9a13, fields: unlimited.toBytes() },
    ]), WORLD_READERS);
    expect(result.skipped).toEqual([]);
    expect(result.mismatched).toEqual([]);
    expect(result.messages.map((m) => m.value)).toEqual([
      { type: 'vipBagUses', sort: 3, perin: 0, resetSec: 4_000 },
      { type: 'vipBagUses', sort: null, perin: null, resetSec: 86_399 },
    ]);
  });
});

// custom (owner 2026-12-18, "Add inventory lock item"): the outer repo's patches/2026-12-18-item-lock.patch
describe('Lock Item', () => {
  it('sends the bag item\'s id and 1 to lock, 0 to unlock', () => {
    expect(PacketType.ITEM_LOCK).toBe(0x8fff01c0);
    const lock = body(encodeItemLock(37, true), 0x8fff01c0);
    expect([lock.u8(), lock.u8()]).toEqual([37, 1]);
    lock.expectEnd();
    expect(decodeWorldPacket(encodeItemLock(5, false))).toEqual({ type: 'itemLock', id: 5, on: false });
    expect(decodeWorldPacket(encodeItemLock(5, true))).toEqual({ type: 'itemLock', id: 5, on: true });
  });
});
