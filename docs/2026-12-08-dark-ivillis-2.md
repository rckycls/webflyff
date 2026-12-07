# Dark Ivillis 2 (2026-12-08): hand-over, web client

CUSTOM. This builds on Dark Ivillis (`docs/2026-12-07-dark-ivillis.md`), which is already in main.

The owner's asks:
- a minimum level per difficulty and no maximum;
- the bosses' own HP and damage on Medium and Hard;
- upgraded chest items (+N);
- a small green chat line for what every member got from a chest;
- a darker scene than the temple whose map it shows.

The server side (World, `Resource/RunDungeon.lua`, `Resource/LuaFunc/RunDungeonFunc.lua`, `Resource/propMoverEx.inc`)
is the outer repository's `dark-ivillis-2` branch, with its deploy doc `docs/2026-12-08-dark-ivillis-2-deploy.md`.
This is the web client's part. Nothing here is merged or deployed.

## Protocol (`packages/protocol/src/world/dungeon.ts`)

New fields are added at the end, so the old fields keep their order.

| Packet / snapshot | What is new |
| --- | --- |
| `DUNGEON_LIST` 0x9A05 | per difficulty, after its boss drops: u16 `minLevel`, u16 `bossHp` %, u16 `bossDamage` % (0: the bosses take the difficulty's rates). The dungeon's `maxLevel` is sent as 0 (no maximum). |
| `DUNGEON_CHEST` 0x9A07 (result) | after `mailed`: u8 `upgrade` (the item's +N, 0 for none) |
| `DUNGEON_LOOT` 0x9A0E (new) | u32 `playerId`, `name` (string), u8 chest kind, u32 `itemId`, u16 `count`, u8 `upgrade`: `{ type: 'dungeonLoot', ... }`. The World sends one to every member of the clear who is online, for every member's chest. |

The testkit:
- `DARK_IVILLIS_DIFFICULTIES` has the levels 60 / 80 / 120 and boss rates 0 / 500 / 500.
- `DungeonDifficultyInput` lets a test leave out the new fields: the level then defaults to the dungeon's, the boss rates
  to 0.
- `writeDungeonChestResult` takes an optional `upgrade`.
- `writeDungeonLoot(objectId, loot)` is new.

The new World and the new web client go together: an old web client misreads the longer list and chest bodies.

## Client

- **Dungeons window** (`world/dungeon/dungeonWindow.ts`):
  - `levelText(min, max = 0)` gives "Lv 60+", or "Lv 45-70" when a maximum is sent. The row and the line under the
    picture use it.
  - Each difficulty button shows its name and, small under it, its level: two spans, `.hud-dungeons-level-name` and
    `.hud-dungeons-level-min` (`data-cell="difficulty-level"`). The button is 36 px high (`style.css`).
  - The tooltip (`difficultyText`) starts with the level and ends with "Bosses HP x5, damage x5" when the difficulty has
    boss rates.
- **Chest window** (`world/dungeon/chestWindow.ts`):
  - The reward reads "You got Fire Ring +18 x1." (`upgradedName`).
  - The chat no longer gets the "You got" line from the window: the green loot line replaces it. The mail line is still
    said.
  - `whenRevealed(run)` runs `run` once the picked chest has opened. It runs at once when no chest is shaking, and also
    when the window closes during the shake.
- **Loot line** (`world/dungeon/lootLine.ts`, `dungeonHud.ts`):
  - `lootLine()` writes "You got a Fire Ring +7 from a Bronze Chest", "Friend got an Earring +12 from a Silver Chest",
    "Friend got 5 ... from a Gold Chest", or "A party member got ..." when the name is empty.
  - The HUD sends it through the host's new `announce(text, color)`. `WorldScreen` makes it a system line in the chat
    window, green 0xff00ff00 (`LOOT_COLOR`, the World's own game-line colour). A host with no `announce` uses `say`.
  - The own line waits for the chest to open (`whenRevealed`), so the 2 s shake keeps the surprise. The others' lines
    come at once.
- **Darker scene** (`RUN_DUNGEON_LIGHT` in `world/dungeon/dungeonData.ts`, 0.7):
  - Dark Ivillis (world 245) shows the Sa Ta temple's map, so it used the temple's light. `WorldScreen.openStage` now
    passes `lightScale` to `WorldStage.open` for that world. Every other world passes 1 and looks as before.
  - `WorldStage` scales the stage's ambient and sun light (`dimLight` in `packages/scene/src/world/lighting.ts`), so the
    ground, objects, monsters and players are darker. It also scales the sky and fog colour.
  - Hair is unlit (`hairLight`) and keeps the noon tint. On dark hair this doesn't show.
  - To tune it, change the one number: 1 is as bright as the temple, lower is darker.

## Tests

- Unit: `packages/protocol/test/dungeon.test.ts` (the list's level and boss rates, the chest's +N, LOOT, a bad loot
  kind), and in `apps/client/test`: `dungeonWindow.test.ts`, `chestWindow.test.ts`, `dungeonHud.test.ts` and the new
  `lootLine.test.ts`; `packages/scene/test/lighting.test.ts` (`dimLight`, `lightFactor`).
- e2e: `apps/client/e2e/dungeon.spec.ts`, the Dark Ivillis test. It checks "Lv 60+", the buttons' levels and the Hard
  tooltip, then a Platinum chest with a +18 item: the reward's "+18" and both loot lines in the chat, the other
  member's in green.
