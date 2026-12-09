// What each bot holds of its supplies (potions, upgrade materials and spares, shop stock), written to a file now and
// then, so that a refill sends each bot only what it lacks (the install's refill reads it).
import { writeFileSync } from 'node:fs';
import type { InventoryItem } from '@flyffweb/protocol';

/** The bag's count of each of `ids` (stacks summed, single pieces counted), 0 for one it has none of. */
export function supplyCounts(bag: ReadonlyMap<number, InventoryItem>, ids: readonly number[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const id of ids) out[id] = 0;
  for (const item of bag.values()) if (Object.hasOwn(out, item.itemId)) out[item.itemId]! += item.count;
  return out;
}

/** A bot's counts and when they were taken (ms). */
export interface Counted { held: Record<number, number>; at: number }

/** `{ at, bots: { account: { itemId: count } }, taken: { account: when its counts were taken } }`: a bot out of the game
 * keeps its last counts (2026-12-09 review), and the refill trusts them only for the sends handed over before `taken`. */
export function writeStock(file: string, bots: ReadonlyMap<string, Counted>, at: Date = new Date()): void {
  const held: Record<string, Record<number, number>> = {};
  const taken: Record<string, string> = {};
  for (const [account, c] of bots) {
    held[account] = c.held;
    taken[account] = new Date(c.at).toISOString();
  }
  writeFileSync(file, `${JSON.stringify({ at: at.toISOString(), bots: held, taken }, null, 1)}\n`, 'utf8');
}
