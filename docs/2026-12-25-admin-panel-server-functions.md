# Admin panel: server functions (2026-12-25)

Owner: "how about more server functions", then "Start with 1, 3, 5". On top of `2026-12-25-admin-panel-easier.md`.
Nothing here needs a new game server build. Never run on the live server yet.

## What is new

**Server controls** (Status tab, under the server list): Start, Safe stop, Restart, Back up now, Maintenance on/off.
- Each button runs the owner's own script in `<gameDir>\deploy`, as he runs it by hand: `Start-Servers.ps1`,
  `Stop-Servers.ps1`, `Stop-Servers.ps1 -Restart`, `Backup-Databases.ps1`, `Maintenance.ps1 -On` / `-Off`.
  The page only picks a job by name; nothing it sends reaches a command line (`src/admin/serverControl.ts`).
- Each run asks once more in place and for a **new authenticator code**. A code works once: the code that logged in
  cannot start a job. A wrong code counts as a failed login for that address.
- One job at a time. While it runs its last lines show (read again every 3 seconds); a job is ended after 30 minutes.
- The Log has two rows for each run: `servers.run` (started, or refused) and `servers.done` (exit code, last lines).

**Server error files** (Status tab, bottom): the last 40 lines of the 3 newest `error*.txt` files in `<gameDir>` and
`<gameDir>\Program`. Shown as plain text.

**Needs you** card, two new rows:
- "The World server is down while the others run: it may have crashed" (World not up, Database up).
- "N sends not yet delivered" (every character's, not one character's).

**Quick filters**: Accounts has All / Banned / Staff / VIP, Characters has All / Online / Staff / Deleted. They work
together with the search box. These pages are read each time (never kept 30 seconds).

**Log**: From and To days (this browser's days), and a "Servers" group in the Action list.

## What the live server needs

1. The web service updated (the usual FlyffWeb update).
2. `apps/web/sql/admin-login.sql` run again (`Install-AdminLogin.ps1`): it adds `@show` to the two page procedures,
   `@from` / `@to` to `usp_AdminLogRead`, and the new `usp_AdminItemSendCount`. Before it is run the panel still
   works: only the quick filters, the Log days and the sends count fail or stay empty.
3. `"gameDir": "C:\\FlyFF"` (the game's folder) in the `admin` section of `C:\flyff-web\web.config.json`, then the web
   service restarted. `deploy\4-Setup-FlyffWeb.ps1` writes it by itself from now on (server repo, branch `admin-ux`).
   Without it the buttons and the error files say they are off.

## To check on the server (not checked here)

- The scripts need administrator. The web service (NSSM `flyffweb-site`) has no account set, so it runs as SYSTEM,
  which passes that check. If the service was changed to another account the buttons fail with the scripts'
  "Run this as administrator" line, shown in the panel.
- `Start-Servers.ps1` with no options starts the "FlyFF Servers" scheduled task, so the servers do not live inside
  the web service.
- Safe stop from the panel while players are on: the wait for the saves is the script's own.

## Tests

`apps/web/test/adminServers.test.ts` (8 tests): the code rules, one job at a time, the fixed script names, the error
file reader, `admin.gameDir`, the quick filters, the Log's time range, the sends count. The demo (`npm run admin:demo`)
has made-up buttons that run nothing.

## Left out

Live player actions (notice, kick, instant ban), looking into a bag, and one-off scripts as pages: each needs more
than the web service (owner picked 1, 3, 5 of the six).
