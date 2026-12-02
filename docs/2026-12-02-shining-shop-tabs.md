# 2026-12-02: Shining Oricalkum START, Shift fills a row; no lines in the tabs (branch shining-shop-tabs)

## 1. "Bulk shining oricalkum - make buttons look like the start button style. Use shift to fill whole row. Start and Make is kinda confusing on which one to use. Just use start button and no make button."
- Peach's "Sunstone & Moonstone Use." window (`items/jewelMenuWindows.ts` `MixJewelWindow`, rules `items/mixBulk.ts`).
- No Make button. The row over START is "Make [count] [Max]"; START makes the count box's number (default 1).
  - 1: V15's START (one MAKEITEM, V15's confirm/box/close), its empty slots first filled from the bag.
  - More: yesterday's run (one request after each answer, same stop rules and last line), the slots filled from the
    bag each time so they show the stones going; START shows ButtStop.bmp and is the Stop button while it runs.
- Max is START's own picture with its word cut out and "Max" written over it (`hud/button.ts` `wordButton`: the
  picture's ends and a plain column drawn on a canvas once, the word white with the state's outline).
- Shift: a Sunstone/Moonstone put in with Shift (bag double-click, drop on a slot - a filled one too - or a tap with
  Shift held) fills every empty slot of its row: that stack first, then the row's other stacks (`mixFill`).
## 2. "There are lines in the tabs of shops"
- Cause: every 8 x 20 WndTabTile piece was its own element. The shop also placed and sized them in percent (old
  `ShopWindow.drawTabStrip`, `background-size: 100% 100%`), so pieces were fractions of a pixel. At a device pixel ratio
  that is no whole number (phone 2.625, Windows at 125 %) or a window at a fraction of a device pixel, Chrome draws each
  piece's edge half-covered: a thin light line at every seam. Whole-px grid pieces still showed them at 125 %.
- Fix: `hud/tiles.ts` `tabCanvas` paints a strip's pieces in order on ONE canvas (as Neuz renders into one surface; V15
  layout unchanged: `CWndTabCtrl`, WndControl.cpp:4183-4458). The shop uses `fittedTabPieces` (each tab a whole number of
  px across the row, same tiles 0/4,1,2,3/5 + chosen 10/11,11,12,13+14/15). `tabStrip` (bank, guild, guild bank, party,
  options, quests, motion, couple, post, Backpack, Guild Siege) and the Character and Messenger windows use it too.
## How to test
- Unit: `npx vitest run apps/client/test/mixBulk.test.ts apps/client/test/itemNpcWindows.test.ts apps/client/test/shopWindow.test.ts`
- e2e: `shopBuyback.spec.ts` (reads the strip's pixels back: no light column), `itemNpcWindows.spec.ts -g Shining`.
- In game: Peach with 15+15 stones: Shift + double-click a Sunstone (row fills), Max, START (Stop while it runs).
