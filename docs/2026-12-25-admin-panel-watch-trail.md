# Admin panel: Watch and Trail (2026-12-25)

Owner: "more advanced", then "go" on the two recommended: automatic watch rules, and the trade and item trail. On top
of `2026-12-25-admin-panel-web-sql-group.md`. No game server build. Never run on the live server: the SQL was written
against `Database.sql` and the game's log code, not run on a real database.

## Watch tab (Overview)

The service looks every 10 minutes (`src/admin/watch.ts`) and keeps what it found until it is marked "Looked at".
A new finding also shows in "Needs you" on Status, as a count on the Watch button, and on Discord (when
`DISCORD_ADMIN_ALERTS_WEBHOOK_URL` is set). Each thing is found once.

| Rule | Default | What raises it |
|---|---|---|
| Penya gain | 500,000,000 | a character's bag + bank grew by that much since the day before |
| Accounts on one address | 5 | that many different accounts played from one address in the last day |
| Penya in one trade | 1,000,000,000 | one player gave that much in one trade (the text says what came back) |
| Watched items | none | an item's count in the whole game grew by its "jump" since the count an hour before |

0 turns a rule off. The limits and the watched items (20 at most) are changed on the tab and kept in
`admin-watch.json` next to the sign-up log, with the findings (the last 200). "Look now" looks at once.

A finding is a reason to look, not proof: a big gain can be an honest sale. "Open trail" shows the trades behind it.

## Trail tab (Records)

- A character: its last 100 trades (with whom, what it gave, what it got; marked "one-sided" when things went one
  way only, and "same address" when both players were on one address), and its last 200 item log lines.
- An item: the last 100 trades that moved it (from, to, for how much penya), and its last 200 item log lines.
- A click on a trade row follows the other player. A character's side panel has "Trades and item log".
- From the game's own logs: `tblTradeLog`, `tblTradeDetailLog`, `tblTradeItemLog` (every finished trade) and
  `LOG_ITEM_TBL` (trades, shops, banks, guild bank, upgrades), all in `LOGGING_01_DBF`.

## What the live server needs

1. The web service updated.
2. `apps/web/sql/admin-login.sql` run again (`Install-AdminLogin.ps1`). New: `usp_AdminCharacterTrades`,
   `usp_AdminItemTrades`, `usp_AdminItemLog`, `usp_AdminWatchAddresses`, `usp_AdminWatchTrades`. Before it is run the
   Trail shows an error and the watch only warns in the service log; the rest works.

## To check on the server (not checked here)

- Which side a trade's penya is filed under. Read from the code: `tblTradeDetailLog.TradeGold` is what that player
  GAVE (`DbManagerLog.cpp`: his penya before = what he has left + that number). One test trade settles it: give 1,000
  penya from A to B and see which side the Trail shows it on. If it is the other way round, "Gave" and "Got" penya
  swap in one place (`usp_AdminCharacterTrades`, `usp_AdminWatchTrades`).
- The item log's "What" column names the codes read from this server's code (trade, NPC sale, bank, guild bank,
  player shop, pocket bag, upgrade, piercing); any other shows as "code X".
- Names in the item log are the names of that time: a renamed character's older lines are under the old name.
- `LOG_ITEM_TBL` can be large; the reads take the newest 200 lines by name or item, which may need an index if slow.

## Tests

`apps/web/test/adminWatch.test.ts` (4) and two more in `apps/web/e2e/insights.spec.ts` (desktop and phone). The demo
has a made-up one-sided trade, a shared address and item log lines.
