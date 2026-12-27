// 2026-12-25 (Trail tab, Watch tab): what the game's own logs say about trades and item moves. A trade's penya and
// items are filed under the player who GAVE them (_Database/DbManagerLog.cpp: the item log's sender is that player).

export interface TradeItem { itemId: number; count: number; upgrade: number }
/** One trade, from one character's side. */
export interface CharacterTrade {
  tradeId: number; at: string; ip: string; otherId: string | null; otherIp: string;
  gavePenya: number; gotPenya: number; gave: TradeItem[]; got: TradeItem[];
}
export interface ItemTrade { tradeId: number; at: string; giverId: string; otherId: string | null; count: number; upgrade: number; gotPenya: number }
/** A line of the game's item log: `at` is the server's clock, `yyyymmddhhmmss`; `state` the game's one-letter code. */
export interface ItemLogLine { at: string; state: string; name: string; other: string; item: string; count: number; upgrade: number; gold: number; goldAfter: number }
export interface SharedAddress { ip: string; accounts: string[] }
/** What `giverId` gave and got back in one trade. 2026-12-28: Perins and Red Chips are their own numbers; `itemsBack` counts the other items. */
export interface BigTrade {
  tradeId: number; at: string; giverId: string; otherId: string | null; penya: number; penyaBack: number; itemsBack: number;
  perins: number; chips: number; perinsBack: number; chipsBack: number;
}
