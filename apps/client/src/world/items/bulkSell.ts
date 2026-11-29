// custom (owner 2026-11-29, "a button in inventory when shop is open ... select then a bulk sell should happen when sell
// button in shop is clicked with all the selected items"): the NPC shop's bulk sale. The bag's Select ticks items; the
// shop's Sell asks once (CWndMessageBox) and sells each ticked stack whole, one PACKETTYPE_SELLITEM a stack, a little
// apart. The server is unchanged: OnSellItem (Source/WORLDSERVER/DPSrvr.cpp:13446-13567) checks each sale as ever. What it
// refuses is never ticked here:
//
//   IsUsableItem          an item a window holds (m_dwExtra: the trade, a personal shop, an upgrade window)
//   IK3_EVENTMAIN         event items                     IsQuest     quest items (IK3_QUEST)
//   IsEquip               worn items (TID_GAME_EQUIPTRADE) II_SYS_SYS_SCR_SEALCHARACTER, II_SYS_SYS_SCR_PERIN
//   PARTS_RIDE + JOB_VAGRANT  the vagrant's board          IsUsing     an item in use (TID_GAME_CANNOT_DO_USINGITEM)
//
// and a sale that would bring the penya to 2,100,000,000 or more is dropped (`fTmpGold >= 2100000000`): the plan leaves
// those in the bag and says so.

import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';

/** OnSellItem's limit: a sale that brings the penya to this or more is refused (DPSrvr.cpp, `fTmpGold >= 2100000000`). */
export const SELL_GOLD_LIMIT = 2_100_000_000;
/** The packet's count is a `short` (`ar >> nId >> nNum`). */
const MAX_SELL_COUNT = 32767;
/** The pause between two sales of a bulk sale, in ms (ten a second: far under the Cache server's 200 packets a second). */
export const BULK_SELL_GAP_MS = 100;

/** `IK3_EVENTMAIN`, `IK3_QUEST` (Resource/defineItemkind.h:117-118). */
const IK3_EVENTMAIN = 42, IK3_QUEST = 43;
/** `II_SYS_SYS_SCR_PERIN`, `II_SYS_SYS_SCR_SEALCHARACTER` (Resource/defineItem.h:4888, :4910). */
const II_PERIN = 26456, II_SEALCHARACTER = 26476;
/** `PARTS_RIDE` (sim/constants.ts), `JOB_VAGRANT` (Resource/defineJob.h). */
const PARTS_RIDE = 13, JOB_VAGRANT = 0;

/** Why the shop takes no bag item: worn, a quest item, one never sold (event, Perin, seal, the vagrant board), held. */
export type SellRefusal = 'equipped' | 'quest' | 'notForSale' | 'inUse';

/** The words the shop says when a refused item is tapped (a worn one says the game's TID_GAME_EQUIPTRADE instead). */
export const REFUSAL_TEXT: Readonly<Record<Exclude<SellRefusal, 'equipped'>, string>> = {
  quest: 'Quest items cannot be sold.',
  notForSale: 'This item cannot be sold to a shop.',
  inUse: 'This item is in use.',
};

/** What OnSellItem would refuse of `item` (null: the shop takes it). */
export function sellRefusal(
  item: Pick<InventoryItem, 'itemId'>, prop: Pick<WebItemProp, 'kind3' | 'part' | 'job'> | undefined, equipped: boolean, held: boolean,
): SellRefusal | null {
  if (equipped) return 'equipped';
  if (prop === undefined) return 'notForSale';
  if (prop.kind3 === IK3_QUEST) return 'quest';
  if (prop.kind3 === IK3_EVENTMAIN || item.itemId === II_PERIN || item.itemId === II_SEALCHARACTER) return 'notForSale';
  if (prop.part === PARTS_RIDE && (prop.job ?? -1) === JOB_VAGRANT) return 'notForSale';
  if (held) return 'inUse';
  return null;
}

/** One stack of a bulk sale: the bag item, how many, and the penya they bring (`unit` x `count`). */
export interface BulkSale {
  objectId: number;
  count: number;
  total: number;
}

/** A stack's sale: the whole stack (at most the packet's 32767), at `unit` each. */
export function saleOfStack(item: Pick<InventoryItem, 'objectId' | 'count'>, unit: number): BulkSale {
  const count = Math.max(1, Math.min(MAX_SELL_COUNT, item.count));
  return { objectId: item.objectId, count, total: Math.max(1, unit) * count };
}

/**
 * The sales that go, in order, as OnSellItem takes them one by one from `gold`: one that would reach the limit is left
 * (the server would drop it) and the next is tried. `total` is what the sales that go bring.
 */
export function bulkSellPlan(sales: readonly BulkSale[], gold: number): { go: BulkSale[]; left: BulkSale[]; total: number } {
  const go: BulkSale[] = [], left: BulkSale[] = [];
  let running = Math.max(0, gold), total = 0;
  for (const sale of sales) {
    if (running + sale.total >= SELL_GOLD_LIMIT) { left.push(sale); continue; }
    go.push(sale);
    running += sale.total;
    total += sale.total;
  }
  return { go, left, total };
}

/** The confirm box's words (CWndMessageBox, OK / Cancel). */
export function bulkSellQuestion(plan: { go: readonly BulkSale[]; left: readonly BulkSale[]; total: number }, premium: number): string {
  const n = plan.go.length;
  const lines = [`Sell ${n} ${n === 1 ? 'item' : 'items'} for about ${plan.total.toLocaleString('en-US')} penya?`];
  // the single sale's CWndWarning (APP_WARNING) for a charged item, as one line
  if (premium > 0 && n === 1) lines.push('It is a premium item. Once it is sold, it cannot be recovered.');
  else if (premium > 0) lines.push(`${premium} of them ${premium === 1 ? 'is a premium item' : 'are premium items'}. Once sold, they cannot be recovered.`);
  if (plan.left.length > 0) {
    const k = plan.left.length;
    lines.push(`${k} more ${k === 1 ? 'stays' : 'stay'} in the bag: your penya would pass ${SELL_GOLD_LIMIT.toLocaleString('en-US')}.`);
  }
  return lines.join('\n');
}
