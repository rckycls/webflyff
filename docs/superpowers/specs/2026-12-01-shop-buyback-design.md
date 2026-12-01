# Shop Buyback (CUSTOM, owner 2026-12-01): design

Owner's words: "Add a buyback options for shops. Like when you sell an item you can buy it back with a price more than you
sold it for".

## Why
Undo a sale: a wrong tick in bulk sell, a sold upgraded/awakened weapon. Not a storage service: the fee and the time
limit keep it a short "undo".

## Owner's choices (AskUserQuestion, 2026-12-01)
- Price: 1.25x what the player got for the sale (after the Lord's sales tax), rounded up; at least 1 penya more.
- Kept: 30 minutes per sale, and cleared sooner at log-out or a World restart. In the World's memory only: no database
  change, no SQL.
- Size: the last 20 sales per character; a 21st sale drops the oldest.
- Shops: any NPC shop that buys items (one list per character, not per NPC).

## Approaches
- **A. The World keeps the list on the character (CUser), custom packets ask for it and buy back (picked).** The only
  way the client is never trusted: the World holds the copies, the prices and the times.
- B. Put the list in the shop's stock (`OnOpenShopWnd`'s containers): changes V15's shop format that Neuz reads, and the
  stock is the NPC's, shared by all players. Dropped.
- C. The client remembers sales and asks to rebuy: the client would name the item and price. Dropped (never trust it).

## How it works
- **Sell** (`CDPSrvr::OnSellItem`, DPSrvr.cpp): after V15's checks pass and before `RemoveItem`, the World copies the
  sold item (`CItemElem::operator=`: upgrade, element, awakening, cards/piercing, pet, keep time, serial) with the
  number sold, and records the penya paid and the time. One entry per sale; bulk sell (one SELLITEM per stack) makes one
  entry per stack.
- **Buy back** (new `PACKETTYPE_SHOP_BUYBACK` 0x8FFF0161, web client -> World: DWORD the entry's key): the World checks
  the player is at an NPC shop it may trade with (V15's sell checks: `m_vtInfo.GetOther()` an NPC, `IsCloseNpc(MMI_TRADE)`),
  the entry is theirs and under 30 minutes old, they have the penya, and the bag has room (`CreateItem` fails ->
  "not enough space", nothing taken). Then it takes the penya, gives the whole stack back, drops the entry, and logs it
  (item log "B", the NPC's name + "_BB").
- **The list** (new `PACKETTYPE_SHOP_BUYBACK_LIST` 0x8FFF0160, web client -> World, empty: "send me my list"; snapshot
  `SNAPSHOTTYPE_SHOP_BUYBACK` 0x9A09, World -> web client): BYTE count, then per entry DWORD key, DWORD seconds left,
  int price, the item (`CItemElem::Serialize`). The web client asks when a shop opens; from then on the World also sends
  the list after each sale and buy-back. Neuz never asks, so it never gets the snapshot.
- Expired entries are dropped whenever the list is touched. Bought-back items can be sold again (new entry).
- Ids after the unmerged daily-dungeon branch (0x8FFF0150-0159, 0x9A05-0x9A08).

## Web client
- Shop window: a **Buyback** tab after the four stock tabs, desktop and phone, shown once the World has answered (so a
  World without the patch shows no tab). Rows: the item (icon, name, tooltip), the count, the buy-back price, minutes
  left (counts down on the client; the World decides). Pick a row -> price box shows the price -> Buy -> the existing
  buy confirm -> packet. Empty list: "Items you sell stay here for 30 minutes."
- Protocol messages in `packages/protocol` (encoders, snapshot reader, testkit writers); unit tests; e2e spec on
  Playwright `chromium` + `phone`.

## As built (2026-12-01)
- World: `WORLDSERVER/ShopBuyback.h` (CShopBuyback, header only), hooks in `CDPSrvr::OnSellItem`, new
  `OnShopBuybackList` / `OnShopBuyback`, `CUser::AddShopBuyback`; outer repo `patches/2026-12-01-shop-buyback.patch`.
  A bought-back stackable gets a new serial (the rest of a split stack may still be in the bag); gear keeps its own.
- Client: `packages/protocol/src/world/shopBuyback.ts`, testkit `writeShopBuybackList`, `hud/shopWindow.ts` (the tab,
  `buybackQuestion`, the 15 s count-down), the tooltip's "Price : %s" line (`buybackPrice`), `style.css`.
- The box: "Buy back <name> [xN] for <price> penya?" (the shop's OK / Cancel message box, as bulk sell's).

## Not in this change
- Saving the list through log-out (database); per-NPC lists; buying back part of a stack; VIP discounts on buy-back.
