# Admin panel: Perins and Red Chips in Economy and Watch (2026-12-28)

Owner: "Can you include the Perins and Redchip in Watch log and Economy".

Before this the panel counted penya only. A character who keeps his wealth in Perins (item 26456, 100,000,000 penya
each) or Red Chips (item 26460) was invisible to both tabs.

## What changed

**Economy**
- Totals: Perins and Red Chips in the game (bags, banks, pocket bags, guild banks, mail), and "Penya and Perins" as
  one number.
- Richest characters: ranked by penya and Perins together; columns Penya, Perins, Together, Red Chips.
- Gained the most: a Perin counts as 100,000,000 penya.
- New card Red Chips: who gained the most since the day before, and who has the most.

**Watch**
- The penya gain rule counts Perins. The finding says how many Perins then and now.
- The trade rule counts Perins the giver put in. What came back in penya and Perins is taken off first, so Perins
  sold for penya raise nothing.
- Two new limits, both 1,000 until changed (0 turns one off): Red Chips gained in a day, Red Chips given in one trade.
- A trade's finding names each side in full: penya, Perins, Red Chips, other items.

Red Chips have no price in penya, so they are never added to penya.

## The first day

The day's rows written before this update have no Perins or Red Chips. Until the next day:
- the gains compare penya only (the Economy tab says so);
- nobody is found for a Red Chip gain.

The install writes today's rows again with the counts, so this lasts one day.

## Live server

1. Run `apps\web\sql\Install-AdminLogin.ps1` again (it runs `admin-login.sql`).
2. Restart the web service.

The script checks its own counting function on four made-up item texts and stops with "fn_AdminItemCount counts
wrong" if a number is off. In that case the old procedures are still in place and the panel works as before.

A panel updated without step 1 keeps working: Perins and Red Chips read as 0 and the trade rule looks at penya only.

To check after the install: Economy > Who has an item > Perin gives a total counted by the panel itself. It should
match the Perins tile, as long as no place holds more than 300 holders.

## Not run

The SQL was never run on a real database: this PC has no SQL Server. The unit tests check the script's text and that
the install check's four texts give the same counts in the panel's own counter.

## Files

- `apps/web/sql/admin-login.sql`: `fn_AdminItemCount`, `fn_AdminCurrencies`, two new columns in
  `ADMIN_GOLD_DAY_TBL`, `usp_AdminGoldSnapshot`, `usp_AdminEconomy` (five results), `usp_AdminWatchTrades`
  (`@minChips`).
- `apps/web/src/admin/insights.ts`, `watch.ts`, `trail.ts`, `adminStore.ts`, `sqlAdminStore.ts`.
- `apps/web/admin/js/economy.js`, `watch.js`.
- Tests: `adminInsights`, `adminWatch`, `adminSql`, e2e `insights.spec.ts`; demo data in `scripts/adminDemo.ts`.
