// custom (owner 2026-12-01): the Shop Buyback list as the World's patch writes it (`CUser::AddShopBuyback`, under the
// player's own id, outer repo patches/2026-12-01-shop-buyback.patch), in the order of the reader (`@flyffweb/protocol`
// world/shopBuyback.ts).

import { ArWriter, ShopBuybackMessageType } from '@flyffweb/protocol';
import type { ShopBuybackEntry } from '@flyffweb/protocol';
import { writeItemElem } from './world';
import type { ScriptMessage } from './world';

/** SHOP_BUYBACK: the sales, newest first; each item written with its key as its object id (`CItemElem::Serialize`). */
export function writeShopBuybackList(objectId: number, entries: readonly ShopBuybackEntry[]): ScriptMessage {
  const w = new ArWriter().u8(entries.length);
  for (const e of entries) {
    w.u32(e.key).u32(e.secondsLeft).i32(e.price);
    writeItemElem(w, { ...e.item, objectId: e.key });
  }
  return { objectId, type: ShopBuybackMessageType.SHOP_BUYBACK, fields: w.toBytes() };
}
