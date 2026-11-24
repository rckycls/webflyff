/**
 * custom (owner 2026-11-15): Auto Play's "bag full": no free position among the bag's usable ones (2026-11-24,
 * vip-bag-slots: the first `limit`, `OwnState.bagLimit`; the locked ones after them take nothing).
 */
import type { InventoryItem } from '@flyffweb/protocol';

/** Whether every one of the bag's usable positions holds an item (the locked and the worn slots after them do not count). */
export function bagIsFull(inventory: ReadonlyMap<number, InventoryItem> | null, slots: readonly number[], limit: number): boolean {
  if (inventory === null || slots.length < limit) return false;
  for (let i = 0; i < limit; i++) if (!inventory.has(slots[i]!)) return false;
  return true;
}
