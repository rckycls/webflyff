// custom (owner 2026-12-08): Quick Sell. The web client's two packets as the World's patch reads them (CDPSrvr::OnQuickSell
// / OnQuickBuyback, outer repo patches/2026-12-08-quick-sell.patch): SELLITEM's body and SHOP_BUYBACK's, new ids.
import { describe, expect, it } from 'vitest';
import { PacketType, decodeWorldPacket, encodeQuickBuyback, encodeQuickSell, encodeSellItem, encodeShopBuyback } from '../src';

describe('the Quick Sell packets (custom, owner 2026-12-08)', () => {
  it('the ids, after Shop Buyback\'s', () => {
    expect([PacketType.QUICK_SELL, PacketType.QUICK_BUYBACK]).toEqual([0x8fff0162, 0x8fff0163]);
  });

  it('QUICK_SELL: BYTE the bag item\'s id, short the number (SELLITEM\'s body)', () => {
    const quick = encodeQuickSell(132, 32767), sell = encodeSellItem(132, 32767);
    expect(quick.length).toBe(sell.length);
    expect([...quick.slice(8)]).toEqual([...sell.slice(8)]);
    expect(decodeWorldPacket(quick)).toEqual({ type: 'quickSell', id: 132, count: 32767 });
    expect(() => encodeQuickSell(133, 1)).toThrow(RangeError);
    expect(() => encodeQuickSell(0, 0)).toThrow(RangeError);
    expect(() => encodeQuickSell(0, 32768)).toThrow(RangeError);
    expect(() => encodeQuickSell(1.5, 1)).toThrow(RangeError);
  });

  it('QUICK_BUYBACK: DWORD the sale\'s key (SHOP_BUYBACK\'s body)', () => {
    const quick = encodeQuickBuyback(0xfffffffe);
    expect([...quick.slice(8)]).toEqual([...encodeShopBuyback(0xfffffffe).slice(8)]);
    expect(decodeWorldPacket(quick)).toEqual({ type: 'quickBuyback', key: 0xfffffffe });
    expect(() => encodeQuickBuyback(0)).toThrow(RangeError);
  });
});
