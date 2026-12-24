# Admin panel: easier to use (2026-12-25)

Owner: "review admin panel to make it more ux friendly and more functional for me as an admin". Page only
(`apps/web/admin`): no change to the panel's server, the SQL scripts or the game servers.

## What changed

- **Side panel.** An account or a character opens in a panel beside its list (`drawer` in `js/ui.js`); it used to open
  below the list, off the screen. Esc or the X closes it.
- **Addresses.** Each tab has its own address (`#accounts`, `#characters/0000003`, `#codes`), so a reload stays where it
  was and the browser's Back works (`route` in `panel.js`).
- **Search box** in the top bar (`js/finder.js`): part of an account or character name, or a whole email, from any
  tab. "/" puts the cursor in it, Enter opens the first result. It asks the list pages the tabs already use: names
  match from their start, an email whole.
- **Needs you** card on Status: VIP requests waiting, failed panel logins in the last 24 hours (of the last 10
  logins), servers that are not up. The VIP menu button shows the count of waiting requests.
- **Tables.** Tags for rank (staff purple, VIP gold), ban and online / offline / deleted; job names for job numbers;
  "Rank" for the GM letter (was "Level" / "Own level"), "Lv" for the game level.
- **Log filter** lists every recorded action in groups (codes, Give / End VIP, gift box, quiz and bots were missing).
- **Codes** is its own menu entry (was the 7th view inside VIP); the form starts with one item row, "Add an item"
  shows the next (6 at most).
- **Help text** sits behind a small "?" (`hint`).

## Left out (need a database script, so not in this round)

- Quick filters on the lists (online, banned, staff, VIP): the list pages come from stored procedures that only take
  a name or an email.
- A date range on the Log, and a count of all sends not yet delivered: same reason.

## Checked

`npx vitest run apps/web/test/admin` (142 pass) and `npm run test:e2e:admin` (34 pass, desktop and phone).
