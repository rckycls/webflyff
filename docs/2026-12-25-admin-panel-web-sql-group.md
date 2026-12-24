# Admin panel: Economy, Reports, history, send to many, backups, Discord alerts (2026-12-25)

Owner picked the "Web and SQL group" of the list of further features. On top of
`2026-12-25-admin-panel-server-functions.md`. No game server build. Never run on the live server yet: the SQL was
written against `Database.sql`'s tables and has not been run on a real database.

## What is new

**Economy tab** (Records)
- The penya in the game: all, in bags, in banks, in guild banks.
- Gained the most: the 20 characters whose bag + bank grew the most since the day before. The panel writes each
  character's penya down once a day (`ADMIN_GOLD_DAY_TBL`, only 1,000,000 or more, kept 30 days), so this starts the
  day after the SQL is run.
- Richest characters: the top 20.
- Who has an item: pick an item, see every holder with a count: bags (worn items too), banks, pocket bags, guild
  banks, and mails. It only reads. While the servers run a bag is as the game last saved it.
- Taking an item away is NOT in the panel: that rewrites the game's saved bag texts and needs the servers stopped, as
  `deploy\BB_RemoveDiorItems.ps1` does. The list here tells you whether such a script is needed.

**Reports tab** (Records): bar charts of the last 30 days: most players online each day, accounts that played each
day, new accounts each day, logins by hour of the day (last 7 days), and approved Support / VIP requests by month
with the dollar and peso sums the players were asked to pay.

**Account history** (an account's side panel, "Show history"): other accounts seen on the same addresses, the
addresses it played from, its last 30 game sessions, and what the panel did to it. From the game's own login log
(`LOG_LOGIN_TBL`); times are the server's clock.

**Send to many** (Send tab, at the bottom): one item or an amount of penya to a list of names, to everyone in the
game now (no bots), or to the highest-level character of every VIP account (or one tier). "See who gets it" shows the
list and sends nothing; "Send to all of them" asks once more. 500 characters at most. One Log row (`sends.many`);
each delivery can still be cancelled from its character's list. Penya skips a character it would lift over the limit.

**Database backups** (Status tab): the backup folders with time and size; "Needs you" warns when the newest is over
26 hours old or there is none.

**Discord alerts**: with `DISCORD_ADMIN_ALERTS_WEBHOOK_URL=` in `C:\flyff-web\.env` (a webhook of a private channel),
the service posts when: the World server is down while the Database server runs (and when it is up again), a panel
login fails, a server button's job fails, the newest backup is over 26 hours old (once a day). Each kind at most once
in 10 minutes. Without the line nothing is posted.

## What the live server needs

1. The web service updated.
2. `apps/web/sql/admin-login.sql` run again (`Install-AdminLogin.ps1`). New: `usp_AdminNewAccountsByDay`,
   `ADMIN_GOLD_DAY_TBL`, `usp_AdminGoldSnapshot`, `usp_AdminEconomy`, `usp_AdminItemHolders`, `usp_AdminLoginHistory`,
   `usp_AdminLoginStats`. Before it is run the Economy tab, the history and three charts say so or stay empty; the rest
   of the panel works.
3. In the `admin` section of `C:\flyff-web\web.config.json`: `"backupDir": "C:\\flyff-backups"` (and `"gameDir"` from
   the round before). `deploy\4-Setup-FlyffWeb.ps1` writes both (server repo, branch `admin-ux`).
4. For the alerts: the `DISCORD_ADMIN_ALERTS_WEBHOOK_URL` line in `.env`. No restart needed for that line.

## To check on the server (not checked here)

- `LOG_LOGIN_TBL` must have rows with `account` and `remoteIP` for the history and two charts. If this server's
  Database build does not fill them, those parts stay empty.
- "Who has an item" scans every saved bag text: on a big database it can take a few seconds.
- The item count trusts the record layout `place,item id,...,count at field 5` (as `DiorItems-Strings.ps1` reads it).

## Tests

`apps/web/test/adminInsights.test.ts` (6) and `apps/web/e2e/insights.spec.ts` (4, desktop and phone). The demo has
made-up numbers for all of it.
