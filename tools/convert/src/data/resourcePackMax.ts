// 2026-12-01 (pot stacks, owner: "Make stacks for pots 9999"): the stack size of every item, from the server's Resource.
//
// The World stacks an item by its Resource row's dwPackMax (CItemContainer::Add, Item.h), and the Database server turns a
// saved stack above it into one piece (CDbManager::GetOneItem, DbManagerFun.cpp). The client packs the converter reads keep
// the old sizes (the food, Refreshers, Vital Drinks and Pills at 99 where Resource now says 9999), so the bag, the bank and
// the shop's quantity box would stack by the wrong number. tools/sync_resource_gear_catalog.ts calls this after a convert.
import type { WebItemProp } from '@flyffweb/formats';

/**
 * Sets each catalog item's `packMax` to its Resource row's, where Resource has the item and a stack of 1 or more.
 * Returns the ids it changed, in catalog order.
 */
export function applyResourcePackMax(catalog: WebItemProp[], rows: ReadonlyMap<number, { packMax: number }>): number[] {
  const changed: number[] = [];
  for (const item of catalog) {
    const packMax = rows.get(item.id)?.packMax;
    if (packMax === undefined || !Number.isInteger(packMax) || packMax < 1 || item.packMax === packMax) continue;
    item.packMax = packMax;
    changed.push(item.id);
  }
  return changed;
}
