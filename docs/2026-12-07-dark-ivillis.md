# Dark Ivillis (2026-12-07): hand-over, web client

CUSTOM. The owner's daily dungeon becomes "Dark Ivillis": darker copies of its monsters, three difficulties (Easy,
Medium, Hard), a boss announcement, a chest reveal that takes its time, and a bigger Dungeons window with a picture per
dungeon. The server side (World, `Resource/RunDungeon.lua` `AddDifficulty` / `SetChestWeights`, the new monsters
MI_DARKIBL_* 1170-1180) is the outer repository's `dark-ivillis` branch, with its deploy doc
`docs/2026-12-07-dark-ivillis-deploy.md` and the plan `docs/daily-dungeon/2026-12-06-dark-ivillis-plan.md`. This is the
web client's part. Nothing here is merged or deployed.

## Protocol (`packages/protocol/src/world/dungeon.ts`)

New fields are added at the end of each body, so the order of the old fields does not change.

| Packet / snapshot | What is new |
| --- | --- |
| `DUNGEON_LIST` 0x9A05 | per dungeon, after `secondsToReset`: u8 count, then per difficulty: name (CAr string), u16 HP %, u16 damage %, u16 EXP %, u8 boss drops. Read into `DungeonEntry.difficulties`. 2026-12-07: then `description` (string, '' for none; the Lua's `SetDescription`) |
| `DUNGEON_READY` 0x9A06 (open) | after the members: u8 `difficulty` (the index in the list's difficulties) |
| `DUNGEON_RUN` 0x9A08 | after `secondsToLeave`: u8 `difficulty`, `difficultyName` (string) |
| `DUNGEON_GOAL` 0x9A0B (inside) | after the walls: `dungeon` (string), `difficultyName` (string) |
| `DUNGEON_BOSS` 0x9A0C (new) | u32 `monster` (MoverProp id), `name` (string): `{ type: 'dungeonBoss', monster, name }` |
| `DUNGEON_READY_CHECK`, `DUNGEON_ENTER` (client to World) | u32 world id, then u8 difficulty (body 5 bytes; `encodeDungeonReadyCheck(worldId, difficulty = 0)`, `encodeDungeonEnter(...)`; a difficulty outside 0-255 throws `RangeError`) |

The testkit writes all of them (`writeDungeonList` takes `DungeonEntryInput`, where `difficulties` may be left out and
defaults to one "Normal" x1; `description` may be left out too (''); `writeDungeonGoal` takes `DungeonGoalInput`; `writeDungeonBoss(objectId, monster, name)`;
`DARK_IVILLIS_DIFFICULTIES` is the three the server's Lua sets). `WorldSession.sendDungeonReadyCheck(worldId, difficulty)`
and `sendDungeonEnter(worldId, difficulty)` send the pick.

The new World and the new web client go together: an old web client misreads the longer list, ready and run bodies.

## Client

- **Dungeons window** (`world/dungeon/dungeonWindow.ts`, styles `.hud-dungeons*` in `style.css`). About 1.5x bigger
  (672 x 504):
  - The list on the left, with big rows: a picture, the name, "Lv a-b", "1-4 players", the clears badge and the reset.
  - The clears badge (2026-12-07): "Clears left 1/2" in white on a violet pill, with a pip per clear the reset allows
    (gold while left, hollow when used; no pips past 10). Grey with none left (`data-none`).
  - The reset (2026-12-07): "Resets 12:00 AM" and under it "in 5 h 3 m", counting down (weekly: "Resets Mon 12:00
    AM"). The World's dungeon day is Manila's, so every daily dungeon resets at 12:00 AM whatever time it was cleared.
  - Beside it, the chosen dungeon: its picture big with the name over it and the clears badge in its corner, "Daily ·
    Lv · Resets 12:00 AM", the difficulty buttons (Easy green, Medium orange, Hard red when chosen) and under them the
    dungeon's description in italics (2026-12-07; none when the Lua has none). The rates ("HP x4 · Damage x4 · EXP x4 ·
    Boss drops x2") are each button's tooltip. A dungeon with one difficulty (the World's "Normal") shows no buttons and
    never names it.
  - Below: the party's ready list, the status line and the buttons (Ready check, Enter, Return, Leave).
  - On a phone the window takes the whole height (`fitWhole`).
- **The difficulty rule**:
  - Solo: the button pressed is the one Enter goes in at, remembered per dungeon while the window lives.
  - Party leader: Ready check asks at the leader's pick. A press during an open check asks the check again at the new
    one, and the World asks everyone again.
  - Party member: the buttons show the check's difficulty and are locked; a press says "Only the party leader can choose
    the difficulty." and sends nothing.
  - The status line says the check's difficulty ("Ready check (Medium): 20 s") and the run's ("You are in the dungeon.
    Difficulty: Hard. ...").
- **The ready prompt** (`readyPrompt.ts`): "Lead wants to enter Dark Ivillis (Hard). Are you ready?".
- **The goal list header** (`dungeonGoal.ts` `goalHeader`): "Dark Ivillis · Hard · Goal 1 of 3", from the goal's own
  names (the list's name when the World sent none).
- **The boss announcement** (`dungeonHud.ts`, `bossBanner.ts`, `.hud-dungeon-boss`): on `DUNGEON_BOSS`, "<boss> has
  appeared!" in the chat and big in the middle of the screen for 3 s (white with a violet outline). The name is the
  World's; the game data's when the World sent none.
- **The chest reveal** (`chestWindow.ts`): the result shows the picked chest's kind at once ("Platinum chest!
  Opening..."). That chest shakes and glows in its tier's colour for 2 s (`CHEST_SHAKE_MS`). Then it opens, the other
  three turn over, and the reward line is said; the window closes 5 s later. With reduced motion there is no shake or
  flip, but the timing is the same.
- **A picture per dungeon**: `src/icons/dungeon_<world id>.png` (480 x 270), mapped in `world/hud/ownIcons.ts` as
  `ui/dungeon_<id>.png`. A dungeon without one gets a plain violet ground (`data-plain`). Make one from a screenshot:
  `npx tsx apps/client/scripts/drawDungeonPictures.ts <shot.png> <world id> <x> <y> <width> <height>`. It crops, darkens,
  tints violet and adds a dark edge. `dungeon_245.png` is Ivillis.
- **The dark monsters** (`dungeonData.ts` `RUN_DUNGEON_MOVERS`, `gameData.ts`): MI_DARKIBL_* 1170-1180, each the Ivillis
  monster it copies under its own index and name ("Dark Ivillis Guardian"). It uses its dark model when the asset index
  has it, otherwise the original's. The old copies 1157-1159 are gone. A run monster's max HP is the World's
  (`HP_LAYER`, kept by `WorldState` as `serverMaxHp`, so the difficulty's HP shows right).

## The dark models (assets)

`tools/convert/src/dark/` darkens copies of the ten run models' DDS textures (every mip level, DXT1/3/5 and plain) and
writes copies of the .o3d files that name them. The originals are only read. Run it on the client folder, then convert
only the new files:

```
npm run dark:ivillis -- --client <client folder> --out <work folder>
npm run convert -- --client <work folder> --out dist/assets --only "mvr_dark*,dark_*"
```

The convert run ends with "ui: 2 failed" (DmgEffect.inc, icon_target.inc: the work folder has no ui files). That is
expected; nothing else of the asset index changes. `--tint r,g,b` changes the look (default 0.48,0.38,0.56); run both
commands again after changing it.

## Tests

- Unit: `packages/protocol/test/dungeon.test.ts` (new fields, `DUNGEON_BOSS`, the encoders' range checks),
  `apps/client/test/dungeonWindow.test.ts`, `dungeonHud.test.ts`, `dungeonGoal.test.ts`, `dungeonData.test.ts`,
  `tools/convert/test/darkAssets.test.ts`.
- E2E (`--project=chromium --project=phone`): `e2e/dungeon.spec.ts` (new test: the difficulty buttons, Enter at Hard,
  the chest shaking then open) and `e2e/dungeonGoals.spec.ts` (the Dark Ivillis header, the boss banner). Set
  `DUNGEON_SHOTS=<folder>` for pictures.

## In-game test (VM, GM characters: the dungeon is still admin-only)

| # | Do | Passed when |
|---|---|---|
| 1 | Open Start > Extras > Dungeons | the big window; Dark Ivillis row with its picture, the violet "Clears left 2/2" badge with two gold pips, "Resets 12:00 AM" and the time left; Easy chosen; the description under the buttons; a button's tooltip has its rates |
| 2 | Solo, press Hard, Enter | you go in; the goal list says "Dark Ivillis · Hard · Goal 1 of 3"; the window's status says "Difficulty: Hard" |
| 3 | Look at the monsters | darker, violet look, named "Dark Ivillis ..."; their HP is 4x Easy's (compare a Crasher on Easy and on Hard) |
| 4 | Let a monster hit you on Easy, then on Hard | Hard hits about 4x harder |
| 5 | Kill a monster on Easy and on Hard | Hard gives about 4x the EXP |
| 6 | Clear stage 0 | "Dark Ivillis Guardian has appeared!" in the chat and big in the middle of the screen for 3 s |
| 7 | Kill each boss on Hard | each drops twice (two sets of drops) |
| 8 | Clear the dungeon, pick a chest | the picked chest's tier shows at once and it shakes for 2 s; then all four open and the reward line comes |
| 9 | Clear twice in a day (any difficulties) | the badge says "Clears left 0/2" in grey, no gold pips; Enter refuses a third |
| 9b | After 12:00 AM (Manila time) | "Clears left 2/2" again, whatever time the clears were |
| 10 | Two GMs in a party: the leader picks Medium, Ready check | the member's prompt says "(Medium)"; the member's buttons show Medium and are locked |
| 11 | During that check the leader presses Hard | everyone is asked again; the prompt says "(Hard)" |
| 12 | The member presses a difficulty | "Only the party leader can choose the difficulty."; nothing changes |
| 13 | Phone (landscape) | the Dungeons window fills the height; the buttons and rows can be pressed; the boss banner fits |
| 14 | Reduced motion on (the device's setting) | the chest does not shake or flip, but opens after 2 s as well |
