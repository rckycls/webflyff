# Daily dungeon goals, walls and timer (2026-12-02): hand-over, web client

CUSTOM. The owner's Ivillis daily dungeon gets a goal list, an elapsed timer and walls that close the passages off the
route. The server side (World, `Resource/RunDungeon.lua` `AddGoal` / `AddWall`, the new start point) is in the outer
repository's `dungeon-goals` branch, with its spec `docs/daily-dungeon/2026-12-02-goals-walls-timer-spec.md`. This is the
web client's part.

## Protocol

`packages/protocol/src/world/dungeon.ts`: snapshot `DUNGEON_GOAL` 0x9A0B, read into `{ type: 'dungeonGoal', inside: false }`
or `{ type: 'dungeonGoal', inside: true, worldId, elapsed, running, goal, goals, title, lines, walls }`:

| field | type |
| --- | --- |
| bInside | u8; 0: nothing else follows |
| dwWorldId, dwElapsed (s) | u32, u32 |
| bRunning, nGoal, nGoals | u8, u8, u8 |
| title | CAr string (at most 256) |
| nLines, then per line dwMonsterId, wKilled, wTotal | u8, (u32, u16, u16) |
| nWalls, then per wall x1, z1, x2, z2 (server x/z) | u8, 4 x f32 |

The testkit writes it (`writeDungeonGoal(objectId, goal | null)`). The World sends it after the REPLACE into the run
(before the arrival), after each counted kill and stage change, at the clear, and `inside: false` on leaving.

## Client

- `apps/client/src/world/dungeon/dungeonGoal.ts`: the rules without the page. It covers:
  - the timer text, "Elapsed time HH:MM:SS". It counts from the World's seconds plus the time since the snapshot came,
    and is frozen while not running;
  - the list's header ("<dungeon name> · Goal n of m", or "Dungeon" when the dungeon list never came) and its rows
    ("Kill <monster name>" plus "k/t", done when all are dead);
  - the walls' distance and crossing checks, and `wallGround`.
- **The timer and the list** (`world/dungeon/goalHud.ts`, styles `.hud-dungeon-timer` and `.hud-dungeon-goals` in
  `style.css`). Both show only inside a run and in its world.
  - The timer sits at the top centre, 110 px down, in V15's Secret Room look: white text with a 0xff990099 outline.
  - The list sits at the left, in the quest tracker's text. Its top follows what is open over its column (the status
    window, and the party quick view, which grows 34 px a member), so no window covers it. `WorldScreen.leftColumnBottom`
    sets `--dungeon-goals-top`.
  - On a phone the list takes the quest tracker's place, and the tracker hides while it shows
    (`.world[data-has-dungeon-goals]`).
  - After the clear the list shows the header, the title, and "Clear time HH:MM:SS".
  - **Leave** (owner 2026-12-02, "add leave dungeon button"): V15's `ButtLeave.bmp` under the rows (the phone: beside
    the list's top right, so the list grows no taller), always in sight inside a run. It asks the Dungeons window's own question (`DungeonWindow.askLeave`, the `.hud-dungeon-leave` box);
    Yes sends `DUNGEON_LEAVE` once. The World ends the run for this player and sends them to the dungeon's
    `SetLeavePos` (Ivillis: Flaris). The panel takes no press; the button alone does.
- **The Navigator inside a run** (owner 2026-12-02, "show the navigation inside dungeon" and "design a better
  minimap"; `world/dungeon/dungeonMap.ts`). V15 draws an instance dungeon's navigator with no dots, and the web client
  drew nothing at all in an indoor world. Now, inside a run, the Navigator shows the run's own map:
  - `routeFloor`: a flood fill on a 2 m grid from where the player stands, over land a walker can stand on (not
    NOWALK, NOMOVE or DIE) and never over a wall (`wallBlocks`, the walk's own rule). The paths the walls shut off are
    left out. More than 250,000 cells is no map (an open world).
  - `drawDungeonMap`: drawn once on a canvas, 1 px a metre, 12 m round the floor: a soft violet glow, a bright violet
    rim, the dark stone floor, and the walls as glowing pink lines (the barriers' colours).
  - `buildDungeonMap` loads every tile of the world itself (the stage keeps only those near the player).
    `WorldScreen.syncDungeonMap` builds it at the arrival and again when the walls change (each stage), only for the
    run world's own Navigator (in a change of world the old one stands a while).
  - `Minimap.setDungeonMap` places it as a landscape picture and draws the dots over it even indoors: round dots
    (`.navigator-map[data-dungeon]` in `style.css`), and the monsters the current goal still needs (`goal` on the marker,
    `[data-goal]`) bigger, red and pulsing.
- **The walls** apply only to the own player. `WorldState.ownGround` is the ground the own mover alone steps on; monsters
  and other players are not held back by the client. Its `landAttr` is NOMOVE:
  - within 1.5 of a wall, for a move that starts outside that band;
  - for any move over the line (touching counts).

  A player already inside the band when the walls came can still walk out, so nobody gets stuck. The walk, a tap's walk
  and Auto Play's walk all go through the same step, so they all stop at the band and slide along it.
- **The barriers** (`world/dungeon/dungeonBarriers.ts`): one see-through curtain per wall.
  - Its foot follows the land along the line (sampled every 0.5 m). Its top is flat, 8 m over the lowest land, so it
    fills the passage and disappears into the rock walls.
  - The look: purple at the floor fading to blue, moving bands, additive, both sides, no depth write.
  - The curtains are rebuilt per stage and removed when the goal goes or the world changes. `.world[data-dungeon-barriers]`
    holds how many are drawn.
- **Across world changes:** `WorldScreen` keeps the goal (`dungeonGoal`) and the dungeons' names (`dungeonNames`) across
  the world change, as it keeps the run.

## Behaviour to know

- **Click-to-move** walks straight (there is no path-finding). Toward a wall it stops at the band or slides along it, as
  at any land Neuz may not walk on.
- **Auto Play** walks the same way. A target behind a wall is dropped once 5 s pass without getting closer (30 s at most
  on the way), and is then left alone for a while (`autoplay/targets.ts`, the stuck watch and skip list). This is not
  covered by an e2e with walls.
- **Blinkpool** and other teleports do not check the walls client-side. The World's wall check puts the player back.
- Monsters and other players walk through the walls on screen. The World's wall check covers the run's members only
  (the server spec's anti-cheat section).

## Tests

- Unit tests:
  - `packages/protocol/test/dungeon.test.ts`: the round trip, the not-inside form, the after-clear form and a short
    snapshot;
  - `apps/client/test/dungeonGoal.test.ts`: the timer, rows, wall distance and crossing, `wallGround`, a walk that stops
    at the band, and the curtain's shape;
  - `apps/client/test/dungeonHud.test.ts`: shown in the run world only, ticking, the clear, `setGoal`, `placeUnder`;
  - `apps/client/test/dungeonMap.test.ts`: the route floor (NOWALK land, a wall that splits, a wall with a gap, the
    start's 8 m, an open world), the picture's square, and the Navigator with a run map (placed, dots indoors, goal dots).
- e2e `apps/client/e2e/dungeonGoals.spec.ts` (Chromium desktop and phone). The test:
  1. enters Ivillis by a REPLACE with the goal behind it;
  2. checks the timer, the list and its place clear of the HUD, and both barriers drawn;
  3. walks into wall 1 (desktop) and checks the player stops 1.5 short of it;
  4. opens a party of four and checks the list moves under the quick view;
  5. checks the kills update, the clear freezes the time, and "not inside" hides it all.

  A second test enters with three monsters near: the Navigator draws the run's map (the player's pixel is the floor
  colour), the goal monsters' dots are marked and lose the mark when their kind is done; the goal list's Leave opens
  the same question, No sends nothing, Yes sends `DUNGEON_LEAVE` once, and the World's answer (out, to Flaris) removes
  the list and the map.

  Pictures are taken when `DUNGEON_SHOTS=<folder>` is set:

  ```
  E2E_CLIENT_PORT=5291 DUNGEON_SHOTS=<folder> npx playwright test -c apps/client/playwright.config.ts --project=chromium --project=phone dungeonGoals
  ```
