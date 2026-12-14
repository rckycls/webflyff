// 2026-12-10 (custom, the owner's request): what the Event GM tab and the Discord #gm-trades posts show of one Event GM
// (letter K): the commands the World logged for them, and the items they gave by trade. Both admin stores (SQL Server's
// and the tests') make their rows here, from what usp_AdminEventGmLog returns.

/** How the World starts each line it logs about an Event GM (Source/WORLDSERVER/EventGm.cpp). */
export const EVENT_GM_TAG = '[EventGM] ';
/** The most lines, and the most trades, of one answer (usp_AdminEventGmLog's TOP). */
export const EVENT_GM_MAX = 500;

export interface EventGmItem {
  itemId: number;
  count: number;
  upgrade: number;
  /** 0 none, 1 Fire, 2 Water, 3 Electricity, 4 Wind, 5 Earth. */
  element: number;
  elementLevel: number;
  /** The awakening, a signed 64-bit number as text ('0' none). */
  randomOpt: string;
}

export type EventGmLogRow =
  | { at: string; kind: 'command'; text: string }
  /** `to` received the items (and `penya`, which the World never lets an Event GM give: more than 0 would be a bug). */
  | { at: string; kind: 'trade'; tradeId: number; to: string; penya: number; items: EventGmItem[] };

/** One row of the procedure's trades: a trade with one of its items, or with none (`itemId` null). */
export interface EventGmTradeRow extends Omit<EventGmItem, 'itemId'> { tradeId: number; at: string; toId: string; penya: number; itemId: number | null }

/** The log, newest first. `nameOf` gives a character's name by its id. */
export function eventGmRows(
  lines: readonly { at: string; words: string }[], tradeRows: readonly EventGmTradeRow[], nameOf: (idPlayer: string) => string | undefined,
): EventGmLogRow[] {
  const rows: EventGmLogRow[] = lines.filter((l) => l.words.startsWith(EVENT_GM_TAG))
    .map((l) => ({ at: l.at, kind: 'command', text: l.words.slice(EVENT_GM_TAG.length).trim() }));
  const trades = new Map<number, Extract<EventGmLogRow, { kind: 'trade' }>>();
  for (const { tradeId, at, toId, penya, itemId, count, upgrade, element, elementLevel, randomOpt } of tradeRows) {
    let trade = trades.get(tradeId);
    if (trade === undefined) {
      trade = { at, kind: 'trade', tradeId, to: nameOf(toId) ?? `character ${toId}`, penya, items: [] };
      trades.set(tradeId, trade);
      rows.push(trade);
    }
    if (itemId !== null) trade.items.push({ itemId, count, upgrade, element, elementLevel, randomOpt });
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
