# Daily Dungeon (2026-12-01): hand-over

CUSTOM. The owner's daily Ivillis Dungeon: solo or a party of up to 4, Lv 45-70, one clear a day, a chest pick at the end.

- Design: `docs/superpowers/specs/2026-12-01-daily-dungeon-design.md`. Plan: `docs/superpowers/plans/2026-12-01-daily-dungeon.md`.
- Server: outer branch `daily-dungeon`, `patches/2026-12-01-daily-dungeon.patch`, `Program/7. World.exe` +
  `4. Core.exe` + `3. Database.exe` (all three together), steps and the owner's VM test list in
  `docs/2026-12-01-daily-dungeon-deploy.md`. Settings: `Resource/RunDungeon.lua`, applied with `/dungeonreload`.
- No convert: the new pictures (chests, four word buttons) were drawn by scripts and are committed in `apps/client/src/icons/`.
  No gear sync.

## Client

- Start menu applet 9013 "Dungeons" (`world/hud/applets.ts`, `world/dungeon/dungeonWindow.ts`): a list of the dungeons
  (level range, players, clears left, time to reset), with Ready, Enter, Return and Leave buttons
  (`scripts/drawDungeonButtons.ts` draws buttready, buttenter, buttreturn, buttleave in V15's word-button template).
  Enter is lit only when it can go (the party leader once every member is ready; alone, a dungeon not cleared), its
  disabled picture otherwise (a press still says why). Leave asks first in a Yes / No box ("Leave the dungeon? You
  can't come back to this run."). "Leaving in N s." counts down, and its start is said once in the chat.
- `world/dungeon/readyPrompt.ts`: the party's ready check (Yes / No, countdown).
- `world/dungeon/chestWindow.ts`: the four chests and their 15 s pick, then the result; a reward sent by mail says so
  (`scripts/drawChestIcons.ts` draws the chest pictures).
- `world/dungeon/dungeonHud.ts` owns the three windows and routes the snapshots; the run state is kept in
  `WorldScreen.dungeonRun` across the world change into the dungeon. "Revive here" is greyed in a run with no scrolls left.
- World id 245 (`WI_DUNGEON_SA_TA` = 204, 'dusatemple') in `world/autoplay/zones.ts` and the game data.
- Phone: the windows are fitted above the task bar; the Start menu entry uses the existing party mark.
- Protocol: `packages/protocol/src/world/dungeon.ts` (packets 0x8FFF0150-0x8FFF0156, snapshots 0x9A05-0x9A08); the
  World to DB packets 0x8FFF0157-0x8FFF0159 never reach the web client.

## Tests

- Unit (vitest): protocol `dungeon.test.ts`; client `dungeonData.test.ts`, `dungeonWindow.test.ts`,
  `dungeonHud.test.ts`, `readyPrompt.test.ts`, `chestWindow.test.ts` (run `npx vitest run <file>`).
- e2e `apps/client/e2e/dungeon.spec.ts` (chromium + phone), from the repo root:
  `npx playwright test -c apps/client/playwright.config.ts e2e/dungeon.spec --project=chromium --project=phone`
  (the filter is `e2e/dungeon.spec`: a bare `dungeon` also matches a worktree path).
- Pictures of each window: set `DUNGEON_SHOTS` to a folder; the e2e writes them there. Without it nothing is written.
  The ones from this build are in the outer repo's `docs/daily-dungeon/screenshots/`.
- Live: the owner's VM list in the outer deploy doc.

## Left for later (reviews' minors)

- A click at 0 s still sends a (ignored) chest pick and shows "Opening...".
- A phone window's backing is translucent (V15 style): faint world text shows through.
- The Dungeons window asks the list again every second if the server ever sends a reset time of 0 or less.
- A GM teleport from the run to another instance skips the leave hook (the member stays IN until logout or Leave).
