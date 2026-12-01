// custom (owner 2026-12-01): Shop Buyback. The web client's two packets as the World's patch reads them
// (CDPSrvr::OnShopBuybackList / OnShopBuyback, outer repo patches/2026-12-01-shop-buyback.patch), and the list snapshot as
// CUser::AddShopBuyback writes it (CShopBuyback::Serialize).
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeShopBuybackList } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  PacketType, SHOP_BUYBACK_MAX, ShopBuybackMessageType, WORLD_READERS, decodeWorldPacket, encodeShopBuyback,
  encodeShopBuybackList, readBundle,
} from '../src';
import type { ShopBuybackEntry } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

const SWORD: ShopBuybackEntry = {
  key: 7, secondsLeft: 1795, price: 1250,
  item: { objectId: 7, itemId: 21, count: 1, abilityOption: 10, piercing: [2532, 0], randomOption: 0x1234n },
};
const POTIONS: ShopBuybackEntry = { key: 3, secondsLeft: 12, price: 2_100_000_000, item: { objectId: 3, itemId: 2800, count: 99 } };

describe('the Shop Buyback packets (custom, owner 2026-12-01)', () => {
  it('the ids', () => {
    expect([PacketType.SHOP_BUYBACK_LIST, PacketType.SHOP_BUYBACK]).toEqual([0x8fff0160, 0x8fff0161]);
    expect(ShopBuybackMessageType).toEqual({ SHOP_BUYBACK: 0x9a09 });
    expect(SHOP_BUYBACK_MAX).toBe(20);
  });

  it('SHOP_BUYBACK_LIST: empty; SHOP_BUYBACK: the sale\'s key, a DWORD', () => {
    expect(encodeShopBuybackList().length).toBe(4 + 4);
    expect(decodeWorldPacket(encodeShopBuybackList())).toEqual({ type: 'shopBuybackAsk' });
    expect(encodeShopBuyback(0xfffffffe).length).toBe(4 + 4 + 4);
    expect(decodeWorldPacket(encodeShopBuyback(0xfffffffe))).toEqual({ type: 'shopBuybackBuy', key: 0xfffffffe });
    expect(() => encodeShopBuyback(0)).toThrow(RangeError);
    expect(() => encodeShopBuyback(1.5)).toThrow(RangeError);
  });

  it('the SHOP_BUYBACK snapshot reads every sale with its item whole (options, cards), newest first', () => {
    const [list] = read([writeShopBuybackList(PLAYER, [SWORD, POTIONS])]);
    expect(list?.objectId).toBe(PLAYER);
    expect(list?.value).toEqual({ type: 'shopBuyback', entries: [SWORD, POTIONS] });
  });

  it('an empty list, and more than 20 sales refused', () => {
    expect(read([writeShopBuybackList(PLAYER, [])])[0]?.value).toEqual({ type: 'shopBuyback', entries: [] });
    const many = Array.from({ length: SHOP_BUYBACK_MAX + 1 }, (_, i) => ({ ...POTIONS, key: i + 1, item: { ...POTIONS.item, objectId: i + 1 } }));
    const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, [writeShopBuybackList(PLAYER, many)]), WORLD_READERS);
    expect(result.messages.some((m) => m.value.type === 'shopBuyback')).toBe(false);
  });
});
