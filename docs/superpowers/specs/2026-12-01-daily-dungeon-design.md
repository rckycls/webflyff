# Daily dungeon (CUSTOM) — design

The owner, 2026-12-01: "Plan daily/weekly dungeon with me. I want to make something like Dragon Nest with the daily
dungeon where players can clear like daily and weekly and get rewards." Then: one dungeon at a time, a progress
dungeon with several bosses; daily dungeons and weekly dungeons are separate dungeons; **the daily is built first**.
Desktop and phone (web client). Mechanics only: our own maps, monsters and rewards, nothing copied from Dragon Nest.

## Why

Give players a reason to come back every day (and, later, every week): a short run through several bosses that pays
a reward once per reset. Every rule is a per-dungeon setting so more dungeons, daily or weekly, can be added later by
writing settings, not code.

## Owner's answers (as decided)

- **Progress inside one run.** Monsters, boss 1, more monsters, boss 2, … final boss, in one sitting. Fail or leave
  and the next try starts again from the beginning.
- **Daily and weekly dungeons are different dungeons.** This build: the daily. The weekly comes later on the same parts.
- **As dynamic as possible:** every rule is a setting of the dungeon, so later dungeons reuse it.
- **Entry rules:** a level range, **no job rule** (Vagrant, Master and Hero alike), a player cap per dungeon (4, 6, 8,
  any number).
- **Solo is allowed.** Playing with others means being in a party; the party shares one copy.
- **No re-entry after a clear**, not even to help others.
- **Unlimited tries.** Only clears are counted; a failed or abandoned run can be started again at once. The owner
  chose this after hearing that it lets players farm the first bosses' drops and EXP in private copies. No
  "tries per reset" count is built.
- **Same level for solo and party ("Same level").** No scaling: a solo player and a party of 4 face the same monsters
  with the same strength. (My reading of the owner's two words; no scaling setting is built.)
- **No portal.** A **Dungeons window**: a solo player picks a dungeon and enters. A party leader picks one, every member
  gets a ready prompt, and when all are ready an **Enter** button lights up for the leader; everyone is teleported in
  from wherever they are.
- **Item rules per dungeon:** Scroll of Resurrection (`II_SYS_SYS_SCR_RESURRECTION`) limited per run; Remantis
  Laccotte (`II_CHR_FOO_COO_REMANTIS`) not usable inside; the Ringmaster's Resurrection skill always unlimited.
- **Rewards:** the final boss drops as normal, then **every participant** gets a window with **4 hidden chests** and
  picks one. Chest kinds: Bronze, Silver, Gold, Platinum. The 4 chests are one of these sets, shuffled:

  | Set | Owner's words | Chance (my call, setting) |
  |---|---|---|
  | 1 Bronze, 2 Silver, 1 Gold | most of the time | 40% |
  | 2 Bronze, 1 Silver, 1 Gold | sometimes | 25% |
  | 3 Silver, 1 Gold | sometimes | 20% |
  | 1 Silver, 2 Gold, 1 Platinum | mid chance | 14% |
  | 3 Gold, 1 Platinum | really tiny chance | 1% |

  (A Platinum pick is then about 1 in 27 clears.) What each chest kind gives is decided later; **for now one
  placeholder item per kind**.
- **Rewards are tradeable**, not bound. (Clears count per character, so alts each get their own daily clear; the owner
  was told this and did not ask for per-account counting.)
- **Approach 1: a settings file in the World server**, built on V15's own instance dungeon code (below).
- **The first (sample) daily is a copy of the Ivillis Dungeon** (map `DuSaTemple`, world `WI_DUNGEON_SA_TA`), using
  **only the part the owner outlined** on a fan map (saved, not committed, at outer repo
  `docs/daily-dungeon/2026-12-01-ivillis-route-owner.webp`): the left side and the top corridor. **2 mid-bosses and 1
  final boss.** The open Ivillis Dungeon stays as it is.
- **The 3 bosses are copies** with their own stats, because they will differ from the open dungeon's: new monster
  entries for the Guardian, Quaker and Mushellizer, the way V15 made its own `_1` copies (`MI_VEMPAIN01_1`,
  `MI_LYCANOS01_1` for the Master Ominous). Same model, same name, same drops to start. The originals are untouched.
  Starting numbers (my call, the owner tunes them later in `propMover.txt`): **HP x5 for the two mid-bosses, x10 for
  the final boss**, everything else as the original, so a boss is a fight and not a few seconds at x100.

## What the V15 server does today (the facts this rests on)

- V15 has 5 instance dungeons in `Resource/PartyDungeon.lua` (Rustia, Rustia_1, Ominous, Ominous_1, Dreadful Cave),
  loaded by `CInstanceDungeonParty::LoadScript` (`_Common/InstanceDungeonBase.cpp:813`). Each sets a class mask,
  level range, a cool-down, monsters per state and optional teleport points per state.
- Entry is by portal: `CMover` portal code (`_Common/Mover.cpp:2901`) calls `EnteranceDungeon`, which is party-only
  (`InstanceDungeonParty.cpp:38`; the copy's layer is the party id). `IDTYPE_SOLO` exists in the enum but has no class.
- A run has exactly 3 states, `ID_NORMAL → ID_MIDBOSS → ID_BOSS` (`InstanceDungeonBase.h:19`). Killing every monster of
  the current state spawns the next (`SetInstanceDungeonKill` → `SetNextState`, `.cpp:780`, `:460`) and moves players
  to that state's teleport point if it has one. The final kill writes a clear log (`SendLogInstanceDungeon … 'C'`).
- The cool-down is a `GetTickCount` time kept **only in the Core server's memory** (`m_mapCTInfo`, no database code),
  so a restart wipes it.
- Logging in inside an instance puts the player at the dungeon's exit (`DPDatabaseClient.cpp:1253`, `GoOut`). Leaving
  an instance world for any other world lowers its player count (`Mover.cpp:2302`). A member who leaves the party
  inside gets 3 minutes, then is put out (`InstanceDungeonParty::SetPartyLeaveTime`).
- Scroll of Resurrection is spent in `CDPSrvr::OnRevival` (`WORLDSERVER/DPSrvr.cpp:11464`): a dead player with the
  scroll revives in place. Remantis Laccotte is an ordinary food (`IK3_COOKING`, heals 999999999 HP).
- Custom features follow one pattern: World (and Core when needed) patches in `patches/`, new exes in `Program/`, a
  deploy doc in `docs/`; web client windows as applets in FlyffWeb; custom packets in the 0x8FFF01xx range and World →
  client snapshots in the 0x9Axx range (Party Finder took 0x8FFF0140-0145, 0x9A02/03 and applet 9011).

## Approaches

1. **Settings file in the World server, on V15's dungeon code (picked).** Dungeons are written in a Lua file in the
   style of `PartyDungeon.lua`; a GM command (or a World restart) reloads it. The World is the only judge of entry,
   clears, chest sets and rewards. Clear counts are saved in the database. The client gets the list of dungeons from
   the server, so a new dungeon needs no client update. World and Core deploy together.
2. **Same, edited in the admin panel.** Settings in SQL, a panel page to edit them, the World loading them through the
   database server. Rejected for now: much more to build, and monster positions and stage lists are clumsy in web
   forms. A read-only panel page can come later.
3. **Counts and chests on the website** (as the Auto Play weekly limit). Dropped: the client reports its own progress,
   too easy to cheat for tradeable rewards.

## How a run works

### The Dungeons window (web client)

- **Start → Extras → Dungeons** (my call; next to Teleport and Quiz). Desktop and phone, V15 look.
- Lists every dungeon the server sends, grouped Daily / Weekly: name, level range, player cap, solo allowed or not,
  **this period's status** (not cleared / cleared) and the time to the next reset.
- **Solo player:** picks a dungeon → **Enter**.
- **Party:** only the leader can pick and start a **Ready check**. Each member gets a prompt ("<leader> wants to enter
  <dungeon>. Ready? [Ready] [Not ready]"). The leader's window shows each member's state. When every member is Ready,
  **Enter** lights up for the leader; pressing it teleports the whole party in.
- **Whole party or nobody** (my call). Before the check and again at Enter, the server checks every member: level in
  range, not already cleared this period, party size within the cap, and standing somewhere a Blinkwing works (the
  Teleport window's rule: not in arenas, the Siege, another dungeon, dead, trading…). Any failure keeps **Enter** off
  and the leader sees who and why.
- The ready check lasts **30 s** (my call); no answer = Not ready; any Not ready, or a party change, cancels it.
- Neuz players see nothing; a Neuz member can't answer a ready check, so it times out. Accepted.

### Inside

- Each dungeon is a list of **stages**, as many as the settings give. A stage is a set of monsters; killing all of
  them opens the next stage and, if the stage has a move-to point, moves everyone there. The last stage holds the
  final boss. First daily: the Ivillis route below.
- **No time limit** by default (a setting).
- **Item rules:** a per-dungeon list of item → uses per player per run; 0 = can't be used inside ("This item can't be
  used in this dungeon."). First daily: Scroll of Resurrection **3** (my call), Remantis Laccotte **0**. The Ringmaster's
  Resurrection skill is never limited. A player who is out of scroll uses can still be raised by a Ringmaster.
- **Leaving is final** (my call, so the scroll limit means something): going back to town after dying, the Leave
  button, or leaving the party (after V15's 3 minutes) puts the player out of this run for good.
- **Disconnects** (my call): a player who drops **while alive** stays on the run's list. V15 never lowers the player
  count on logout and puts the player in Flaris and then at the exit on login. From there the player can go back into
  the same run from the Dungeons window (**Return**) while the run still exists. A player who drops dead cannot.
- Nobody new joins a run that has started (a player who joins the party later can't enter it).
- **An empty run** (everyone left, or everyone dropped) **stays open 5 minutes** for a Return, then is destroyed (my
  call; the web client reconnects for up to 5 minutes). Leaving for good, in any of the ways above, does not count as
  being away. Nothing short of the final kill counts as a clear.
  (Final review, 2026-12-01: the 5 minutes apply only while a member who dropped alive could still Return; a run with
  nobody inside and nobody who could Return is destroyed at once, and the World takes one Enter per 5 s per player, so
  one player's Enter, Leave, Enter... can't use up the copy cap. Leave asks first: "Leave the dungeon? You can't come
  back to this run.")

### The clear and the chests

- The final boss's death is the clear. It is recorded for **every player in the run at that moment, alive or dead**,
  and each of them gets a chest pick. Anyone who already left gets nothing. **A player who is disconnected at that
  moment is not in the run** (my call): no clear, no chest, and their clear for the period is not used, so they can
  run again.
- For each of those players the server rolls a set (table above) and shuffles it **at the kill**, and keeps it. The
  client gets 4 hidden chests and a **15 s** timer (my call). The player picks one; the server answers with what it
  was and reveals all 4. No pick in time (or a disconnect) → the server picks one at random. A pick is accepted once.
- The chest's reward goes into the bag; **if the bag is full, by mail** (as the Quiz rewards). Tradeable.
- After the clear, players have **90 s** (my call, a setting) to loot the final boss and pick, then everyone left inside
  is sent back. Anyone can leave sooner.
- Every player returns to the spot they were teleported from (V15's leave marking).

### Resets and counts

- **Daily:** resets at **00:00 server time** (the VPS clock). **Weekly** (kind supported now, no weekly dungeon yet):
  **Monday 00:00 server time**, the same week as the Auto Play limit.
- Counted **per character, per dungeon, per period**, in a new SQL table through the database server, so restarts and
  maintenance change nothing. `ClearsPerReset` is 1 for the first daily; with more than 1 the "can't enter" rule means
  "can't enter after N clears".
- GM commands (my call): reload the settings file; reset one character's clears (for testing).

## The first daily: the Ivillis route

Facts from `Resource/World/DuSaTemple/DuSaTemple.rgn` (x grows to the right of the fan map, z grows upward on it; the
open dungeon's entrance and exit portal are at the bottom centre, about x 1037, z 535):

| Monster | Id | Level | Where in the outlined part |
|---|---|---|---|
| Ivillis Guardian (mid-boss) | `MI_IBLGUARDER` 861 | 45 | bottom-left room, x 810, z 632 |
| Ivillis Quaker (mid-boss) | `MI_IBLQUAKER` 862 | 55 | top-left room, x 853, z 1070 |
| Ivillis Mushellizer (mid-boss in V15, **final boss** here) | `MI_IBLMUCILAGER` 863 | 65 | top-right room, x 1255, z 1190 |
| Ivillis Crasher | `MI_IBLCRASHER` 855 | 45 | left side, x 809-917, z 610-852 |
| Ivillis Poisoner | `MI_IBLPOISONER` 856 | 50 | left side above, x 812-974, z 840-1081 |
| Ivillis Wrecker | `MI_IBLWRECKER` 857 | 55 | next to the Quaker, x 841-922, z 1036-1086 |
| Ivillis Thief, Black Otem, Puppet, Boxter | 860, 866, 859, 867 | 70, 63, 65, 65 | along the top corridor and around the Mushellizer |

The run (my reading of the outline, ordered by the monsters' levels):
1. Start at the bottom of the left side, by the Guardian's room.
2. Crashers → **mid-boss 1: Guardian** (Lv 45).
3. Up the left side: Crashers and Poisoners, then Wreckers → **mid-boss 2: Quaker** (Lv 55).
4. Along the top corridor: its Thieves, Black Otems, Puppets and Boxters → **final boss: Mushellizer** (Lv 65).

Each boss is a stage of its own after a monster stage (6 stages). The builder takes the monsters and positions from the
V15 spawn regions **inside the outline** (each region's count placed once, no respawn) and shows the owner the list at
a checkpoint. Everything outside the outline is empty. The ordinary monsters keep their V15 strength; the 3 bosses
are the copies above, placed where the originals stand.

- **Level range (my call): 45-70** (the route's monsters are 45-70), cap 4, solo allowed. Run of about 10-15 minutes.
- **The copy:** a new world id for the run that **has none of the open dungeon's own monsters and no exit portal**.
  Whether it reuses the `DuSaTemple` map files (as the 16 Secret Room ids share `WdHeaven06_1`) with the spawns and
  portal skipped, or uses a copied map folder with an empty region file, is the builder's call; reusing the files is
  preferred, since it needs no new client map assets.

## The settings (one entry per dungeon)

A new file, `Resource/DailyWeeklyDungeon.lua` (name the builder's call), in `PartyDungeon.lua`'s style. Each dungeon:

| Setting | First daily (my calls, all changeable) |
|---|---|
| World id (new `WI_…` in `World.inc`, pointing at an **existing** map) | a copy of `DuSaTemple` (Ivillis Dungeon) |
| Display name | "Ivillis Dungeon" (builder's pick, owner checks) |
| Kind: daily / weekly | daily |
| Clears per reset | 1 |
| Level min / max | 45 / 70 |
| Players min / max (min 1 = solo allowed) | 1 / 4 |
| Start point | bottom of the outlined left side |
| Stages: monsters (id, boss or not, position), optional move-to point | the Ivillis route: Guardian, Quaker, final Mushellizer |
| Item rules: item → uses per run | Scroll of Resurrection 3, Remantis Laccotte 0 |
| Time limit | none |
| Time to leave after the clear | 90 s |
| Chest sets with chances | the table above |
| Chest rewards per kind: items, counts, chances | one cheap placeholder per kind (e.g. a different potion each, so a tester can tell them apart) |

Only **existing** maps and models are used. The one kind of new monster entry is a boss copy (above): a new id with its
own stats in `propMover.txt` (and its text and drop entries), pointing at the original's model. If the web client needs
the new ids in its own data, that is a convert step the deploy doc names. No new map files, no new client art except
chest pictures if V15 has nothing usable.

## Goals, non-goals, anti-goals

- **Goals:** the first daily dungeon working end to end (window, ready check, run, item rules, clear, chests, reset)
  on desktop and phone; every rule above a setting; adding a second dungeon is writing settings only.
- **Non-goals (this build):** the weekly dungeon itself; the real chest rewards; an admin panel page; Neuz support;
  new maps or art (beyond chest pictures if needed); new monsters other than the 3 boss copies; any change to the 5 V15
  dungeons or to the open Ivillis Dungeon and its monsters.
- **Anti-goals:** anything the client decides (entry, counts, chest kind, reward); counts a restart can reset; a way to
  reroll a chest, pick twice, clear twice, or rejoin to dodge the scroll limit; breaking Rustia, Ominous or Dreadful
  Cave (portals and cool-downs stay exactly as V15).

## Constraints

- **World and Core change together** (instance copies are booked through the Core); one deploy doc lists both exes.
- **Copy cap:** V15 caps all instance copies together at `nMaxInstanceDungeon` (read from the instance Lua,
  `InstanceDungeonBase.cpp:384`, checked at `:694`). Solo copies use far more of them, so the builder gives these
  dungeons a cap of their own, or raises the shared one, so a busy evening can't lock out Rustia/Ominous/Dreadful Cave.
  When the cap is reached, Enter says the dungeon is full and to try again shortly.
- `Resource/World.inc` in the owner's working tree is **re-saved as plain ASCII** (committed copy: UTF-16 LE, same
  lines plus one blank). The builder adds the new world id in the encoding the World and the FlyffWeb data tools read,
  and does not commit the owner's re-save without asking.
- If the web client needs the new world id in its own data, that is a **convert** step the deploy doc names.
- FlyffWeb is a public repo: settings with real rewards later stay out of it (the settings file lives in the outer repo
  under `Resource/`).
- Owner's testing habits: quick unit tests and Chromium e2e by the builder; the live run in the VM is the owner's.

## Left to the builder

- Generalising V15's 3 states to N stages without touching how the 5 V15 dungeons behave.
- The solo copy: a layer key for a solo player that can never collide with a party id in the same world.
- Packets and snapshots (free ids in 0x8FFF01xx / 0x9Axx, checked against main and open branches), the applet id.
- The SQL table and the `BB_*.ps1` script; how counts reach the World at login and are written at a clear.
- How a Remantis/scroll refusal is hooked (item use and `OnRevival`), and the exact refusal texts.
- The exact monster list and positions of the Ivillis route (from the spawn regions inside the outline); the owner
  reviews them at a checkpoint and can change them in the file.
- Chest pictures (existing V15 art if any fits, else drawn), the window layouts in V15 look.
- Logging of clears and chest picks.

## Final ids (as built)

Web client to World (`PACKETTYPE_DUNGEON_*`):
- 0x8FFF0150 LIST (empty), 0x8FFF0151 READY_CHECK (u32 world id), 0x8FFF0152 READY_ANSWER (BYTE 1/0),
  0x8FFF0153 ENTER (u32 world id), 0x8FFF0154 RETURN (empty), 0x8FFF0155 LEAVE (empty), 0x8FFF0156 CHEST_PICK (BYTE slot 0-3).

World and Database (never seen by the web client):
- 0x8FFF0157 CLEARS: World to DB asks (u_long player); DB to World answers (player, BYTE n, n x world, period, clears).
- 0x8FFF0158 CLEAR_ADD: World to DB (player, world, period).
- 0x8FFF0159 CLEAR_RESET: World to DB (u_long player), deletes that player's clears (`/dungeonreset`). Added in Task 5.

World to web client (`SNAPSHOTTYPE_DUNGEON_*`, under the player's own id):
- 0x9A05 LIST, 0x9A06 READY, 0x9A07 CHEST (phase 0 offer, phase 1 result), 0x9A08 RUN (inside, world, scrolls left, seconds).
  (0x9A04 is the Guild Finder.)

Applet id 9013 (Dungeons). Layouts of each payload: `packages/protocol/src/world/dungeon.ts`.
