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

The settings file is checked by `src/settings.ts`, which says what each field holds. A region's places file is checked
against the converted map with `scripts/checkPlaces.ts`, which walks every route and town link as a bot walks it, with
the client's own movement (`--write-links` writes the town walks a bot gets along):

```
npx tsx apps/townbots/scripts/checkPlaces.ts <places.json> <assets dir> <world id> [--write-links]
```
