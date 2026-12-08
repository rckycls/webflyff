# Town bots

Bot characters for livelier towns. One Node program logs a list of bot accounts in through the normal login flow and
plays them with the client's own world code (no browser, no graphics): they farm with Auto Play, walk around, upgrade,
keep a shop or stand idle (now and then in combat stance), and switch between those now and then. They never sit, and
never stand on a town place another bot holds. Each lives in one region (a town and its fields), and every 5-7 hours
renames itself with a Scroll of Name Change. They say no to every request. A bots' hunting party is public in the
Party Finder; a player who joins one from there gets a friendly whisper and is taken out of it again. Its leader makes
it an advanced party with the name the settings give it, and keeps the party skills on while the party hunts (the
World keeps a party of town bots only at a high party level, with points: server patch townbots-hunt).

Nothing here names any bot. Everything specific (the accounts, names, word lists, lines, places and items) is in the
settings file the server's install script writes.

```
npm run townbots -- --config <settings.json>            run the bots until stopped
npm run townbots -- --config <settings.json> --setup    first-time setup of each bot's character
```

How the program runs (2026-12-09): the main thread is the manager and the bots play in worker threads, one per group
of regions (`workerGroups` in the settings; none: one worker for all). The manager decides who is in the world: with a
`schedule` in the settings, a number of bots for each Philippine hour between a night and a peak, each bot playing by
its own habit (how long a day, how long a session, which hours, days off), vendors always on; without one, every bot,
as before. Logins and logouts are spaced (a few a minute, never all at once); a bot that fails to enter waits 30 s,
then twice as long each time up to 10 minutes. After a start the count ramps up over an hour. A worker that ends is
started again (10 s, then longer), and its bots come back spaced.

The manager keeps its day (minutes played, deaths, held bots, a pause, the targets, the events) in `stateFile`, so a
restart goes on where it stopped. With `control` in the settings it answers the admin panel's Bots tab on 127.0.0.1:
`GET /status` and `POST /command` (log in, log out, restart, pause, resume, targets), each with the shared secret in
the `x-townbots-secret` header. A stop (Ctrl+C, the service's stop) saves the state and the stock and ends within 5 s.

The settings file is checked by `src/settings.ts`, which says what each field holds. A region's places file is checked
against the converted map with `scripts/checkPlaces.ts`, which walks every route and town link as a bot walks it, with
the client's own movement (`--write-links` writes the town walks a bot gets along):

```
npx tsx apps/townbots/scripts/checkPlaces.ts <places.json> <assets dir> <world id> [--write-links]
```
