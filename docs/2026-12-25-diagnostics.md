# Diagnostics: why players lag, drop or crash (2026-12-25)

Phase 2, step 1 of the FPS and stability work. Before this, nothing about a player's device, frame rate, drops or
crashes left the browser, and the gateway's log could not say who a dropped connection belonged to. This adds the
measuring only. It changes no graphics setting, no reconnect rule and nothing a player sees.

Branch `diagnostics` (FlyffWeb). Not merged, not on the live server.

## What you get

### 1. Admin panel: Health tab (Overview group)

Pick the last 24 hours, 3 days or 7 days. It shows:

- **Why players dropped**: the message the game showed, how many times, how many of those had the game in the
  background (screen locked, another app) and how many had no network on the device. Drops per hour played. How many
  came back by themselves and how fast.
- **Could not enter the world**: entries that failed before the world came on screen. Counted apart from drops.
- **How the run before ended**: closed normally, ended on screen with no goodbye (a crash, a freeze, out of memory),
  ended in the background (the phone took the memory back), or the browser closed the hidden tab.
- **Frame rate by graphics step**: FPS, share of slow frames (over 50 ms), freezes per hour, for phones and PCs apart.
- **By device** and **by graphics chip**: which ones drop or end badly most, and their FPS.
- **Errors** the game caught on players' devices.

### 2. Gateway log: who and what

Each connection's lines now end with more. Example:

```
open 1.2.3.4 172.31.238.55:5400 page=3f9a12c7 dev=android-chrome
close 1.2.3.4 172.31.238.55:5400 code=1006 up=5120 down=88211 why=browser ms=421733 page=3f9a12c7 dev=android-chrome
close 1.2.3.4 172.31.238.55:23000 code=1000 up=96 down=310 why=browser ms=812 page=3f9a12c7 dev=android-chrome account=Webby
close 1.2.3.4 172.31.238.55:5400 code=4004 up=... why=rate run=901 runMs=5495 pause=619 types=ff00a1:612,14:203 ms=...
```

- `ms`: how long the connection was open.
- `page`: the start of the page's random id. The same id is on the game's own reports, so a line here and a row in the
  reports file can be matched.
- `dev`: system and browser, as one word from a fixed list. The browser's full text is never written.
- `account`: on the login connection, the account name of the last login attempt it passed on. It says who tried, not
  that the password was right.
- `types`: on a rate cut (4004), which packet types were sent too fast and how many. This is what was missing to find
  the sender behind the 19 rate cuts in the 12-19 log.

### 3. Gateway log report

```
npm run gateway:log-report -- C:\flyff-logs\gateway.log
```

Prints: how World connections ended by cause, mass drops (many players within 10 seconds) with the address ranges that
dropped and the ranges that stayed, the rate cuts with their numbers, and (with the new lines) ends by device. It only
reads the file. It works on old logs too. On the 12-19 log it finds the same three mass drops as the hand reading.

## What the game sends

To `POST /api/diag` on the website service, kept one line each in `client-reports.jsonl` beside `signups.jsonl`:

| Report | When | What |
| --- | --- | --- |
| start | once a page, 2 s after loading | GPU name, cores, memory, screen, phone model (Chrome on Android only), graphics step, how the run before ended |
| fps | first minute in a world, then every 5 minutes of play | frames by time bucket, freezes, graphics step, frame cap, memory, draw calls, drawing size |
| drop | the world ended by itself | the message shown, page hidden or not, device online or not, seconds in the world, FPS before it |
| back | an automatic reconnect got back in | how long after the drop |
| error | an error the page caught | the message (first 5 different ones a page) |

Never a password, a password hash, or anything a player typed. The account name and the address are kept, as the
sign-ups file already does. The file is started again at 20 MB (the one before is kept as `.1`), so it never takes more
than 40 MB. An address may send 600 reports an hour; a report is at most 2 KB.

## Putting it on the server

No SQL, no config file change, no Caddy change.

1. **Website service** (`web`): update the files and restart it. Players in the game are not touched. The Health tab
   and `/api/diag` work from then on.
2. **Game page** (the built `dist`): players get the reporter with their next page load.
3. **Gateway**: restart it for the new log lines. This drops every player (they reconnect by themselves), so do it at a
   maintenance. Until then the old lines keep coming and the log report still works on them.

The order does not matter: a game page that reports to an older website service gets a 404 and goes on.

## Checked

- Unit tests: gateway (lines, rate-cut types, account), log report, `/api/diag` (limits, bad input, file rollover),
  Health numbers, the reporter (frame counting, hidden page, drops, run mark). 284 related tests pass.
- Browser tests, Chromium, desktop and a Pixel 7 landscape page (an emulation, not a real phone): the game sends its
  device report, a drop with its message, the reconnect, and the first minute's frame times
  (`apps/client/e2e/diag.spec.ts`); the Health tab shows them (`apps/web/e2e/insights.spec.ts`).
- The log report on the real 12-19 gateway log.
- The reconnect tests still pass, but for one that failed before this work too: "a reload goes back to the same
  character" finds six Password fields where it expects none.

## Baseline for the later fixes

30-minute session before any fix (desktop Chromium on the dev laptop, Flaris with the test crowd, one world): 33 laps,
memory 360.9 MB at the start and 361.8 MB at the end (GPU 193.5, heap 167.4 to 168.3), the same 613 geometries, 702
textures and 19 programs throughout, 60 FPS. No leak shows in one world on a desktop. World changes and real phones
are not in this number.

## Not checked

- Nothing here has run on the live server or on a real phone.
- The phone model comes only from Chrome and Samsung Internet on Android. iPhones tell no model: they show as
  `ios-safari` with the screen size and "Apple GPU".
- "Ended on screen with no goodbye" cannot tell a crash from a browser the player force-closed. It is a count to
  compare between devices and over time, not a verdict on one player.
- Two game tabs in one browser share the run mark and can blur each other's ending.

## How to read the numbers (from the 12-25 review)

- **Frame rate by graphics step:** Fastest is capped at 30 frames on every device, and Fast at 30 on phones. A low number
  in those rows is the cap, not a slow game. Compare the slow-frame and freeze columns instead.
- **Drops per hour played** counts play up to each drop. Play before a normal log-out that was shorter than the next
  report is not counted, so the real rate is a little lower than shown.
- **A reconnect that fails is one drop, not many:** "came back" is counted when the world draws again.
  An Arena move to the PK Channel and back is not counted as a drop.
- **3 and 7 days:** the reports file keeps about 40 MB. With many players that is less than 7 days, and the longer
  ranges then show only what is kept.
- **Gateway log report:** players behind one shared address (a cafe, a phone network) are told apart by address only,
  so another player's log-in can be read as the dropped player's return.
- **Errors:** one error can show as two rows (the browser's text and the game's own).
- Anyone can post a report to the website, so a number here is a hint to look, not proof. Reports that no game page could
  have made are left out.
