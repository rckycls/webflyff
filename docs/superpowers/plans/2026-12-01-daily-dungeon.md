# Daily Dungeon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Dungeons window from which a solo player or a ready-checked party is teleported into a private copy of
the outlined Ivillis route (monsters → Guardian → monsters → Quaker → monsters → Mushellizer). Each player clears it
once per day, with item rules inside and a pick of 4 hidden chests at the end, and every rule is a setting in one Lua
file.

**Architecture:** the World is the only judge. A new instance type (`IDTYPE_SOLO` slot, class `CInstanceDungeonRun`)
reuses V15's layer, stage and Core bookkeeping. The base class gains N stages, a per-type copy cap and two hooks
(layer created, clear). A World-only `CRunDungeonMng` holds runs, ready checks, chest offers and a per-character
clear cache. Clears are saved in SQL through a new database-server controller. The web client adds 7 client→World
packets, 4 snapshots, the Dungeons window, a ready prompt and a chest window. New world and mover ids are patched into
the client's game data at load, so no convert is needed.

**Tech Stack:** C++ (VS 2022, Release|Win32, `Source\all\all.sln`, targets WorldServer, CoreServer, DatabaseServer),
Lua 5 (server scripts), SQL Server 2022, TypeScript (Vite, vitest, Playwright Chromium).

**Spec:** `docs/superpowers/specs/2026-12-01-daily-dungeon-design.md` (FlyffWeb). The owner's route picture is outer
`docs/daily-dungeon/2026-12-01-ivillis-route-owner.webp`.

## Global Constraints

- **Outer repo:** worktree `C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash-worktrees\daily-dungeon`, branch
  `daily-dungeon` from main (note `git log -1`).
  - `Source` is git-ignored. Copy main's `Source` with `robocopy /E /XJ`, then `git init` inside it with a first commit
    "base: main Source", as `party-finder` did. Commit each task there as "T<n>: …".
  - One patch, `patches/2026-12-01-daily-dungeon.patch` = `git -C Source diff <base>`. It must pass `git apply --check`
    on main `Source`.
  - `Resource` changes are committed on the outer branch itself.
  - `Resource\World.inc` is committed as **UTF-16 LE**: edit it in that encoding. Never touch the owner's re-saved
    working copy in the main checkout.
  - C++ files are CP949 (legacy): keep the encoding and add English comments only.
- **FlyffWeb:** worktree `C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\daily-dungeon`, branch `daily-dungeon`
  from main.
  - Run `npm install`. Copy `dist/assets` and `dist/basis` from main with `robocopy /E /XJ`. Never a junction or
    symlink.
  - FlyffWeb is a public repo: no personal details, and no real reward lists.
- **Ids** (checked free on main and the open branches, 2026-12-01; guild-finder holds 0x8FFF0146-014B, 0x9A04 and
  applet 9012):

  | Id | Name | Direction | Body |
  |---|---|---|---|
  | 0x8FFF0150 | `PACKETTYPE_DUNGEON_LIST` | client → World | empty |
  | 0x8FFF0151 | `PACKETTYPE_DUNGEON_READY_CHECK` | client → World | `u32` world id |
  | 0x8FFF0152 | `PACKETTYPE_DUNGEON_READY_ANSWER` | client → World | `BYTE` 1 ready, 0 not |
  | 0x8FFF0153 | `PACKETTYPE_DUNGEON_ENTER` | client → World | `u32` world id |
  | 0x8FFF0154 | `PACKETTYPE_DUNGEON_RETURN` | client → World | empty |
  | 0x8FFF0155 | `PACKETTYPE_DUNGEON_LEAVE` | client → World | empty |
  | 0x8FFF0156 | `PACKETTYPE_DUNGEON_CHEST_PICK` | client → World | `BYTE` slot 0-3 |
  | 0x8FFF0157 | `PACKETTYPE_DUNGEON_CLEARS` | World → DB | `u_long` player |
  | 0x8FFF0157 | `PACKETTYPE_DUNGEON_CLEARS` | DB → World | `u_long` player, `BYTE` n, n × (`DWORD` world, `DWORD` period, `WORD` clears) |
  | 0x8FFF0158 | `PACKETTYPE_DUNGEON_CLEAR_ADD` | World → DB | `u_long` player, `DWORD` world, `DWORD` period |
  | 0x9A05 | `SNAPSHOTTYPE_DUNGEON_LIST` | World → client | below |
  | 0x9A06 | `SNAPSHOTTYPE_DUNGEON_READY` | World → client | below |
  | 0x9A07 | `SNAPSHOTTYPE_DUNGEON_CHEST` | World → client | below |
  | 0x9A08 | `SNAPSHOTTYPE_DUNGEON_RUN` | World → client | below |

  Snapshots go under the player's own id (as `AddPartyFinder`, `User.cpp:769`):
  - **LIST:** `BYTE` n, then per dungeon:
    - `u32` world id;
    - name (`WriteString`);
    - `BYTE` kind (0 daily, 1 weekly);
    - `WORD` min level, `WORD` max level;
    - `BYTE` min players, `BYTE` max players;
    - `BYTE` clears per reset, `BYTE` my clears this period;
    - `DWORD` seconds to reset.

    Then `u32` the world id of a run the player can Return to (0 = none).
  - **READY:**
    - `BYTE` open (0 = closed or cancelled, then nothing more);
    - `u32` world id, `u32` leader player id, leader name;
    - `BYTE` seconds left, `BYTE` can enter (1 = every member ready);
    - `BYTE` n, then per member: `u32` player id, name, `BYTE` state (0 waiting, 1 ready, 2 not ready, 3 can't go),
      reason (string, empty unless state 3).
  - **CHEST:** `BYTE` phase.
    - Phase 0 (offer): then `BYTE` seconds left.
    - Phase 1 (result): then `BYTE` picked slot, 4 × `BYTE` kind (0 bronze, 1 silver, 2 gold, 3 platinum), `u32` item
      id, `WORD` count, `BYTE` mailed (1 = the bag was full).
  - **RUN:** `BYTE` inside (0/1), `u32` world id, `BYTE` scrolls left (255 = no limit), `WORD` seconds until sent back
    (0 = no countdown).
- **Other ids:**
  - World `WI_DUNGEON_RUN_IVILLIS` **245** (`defineWorld.h`; `MAX_WORLD` is 256), map folder `DuSaTempleRun`.
  - Movers `MI_IBLGUARDER_D` **1157**, `MI_IBLQUAKER_D` **1158**, `MI_IBLMUCILAGER_D` **1159** (`defineObj.h`;
    1157-1163 are unused).
  - Applet `DUNGEONS` **9013**.
- **Rule values:**
  - Ready check 30 s. Chest pick 15 s. 90 s after a clear before players are sent back. An empty run is kept 300 s.
  - Request gate: one LIST or READY_CHECK per 1 000 ms per player.
  - Copy cap for the run type: `nMaxInstanceDungeon = 100` in `RunDungeon.lua`. Party dungeons keep 40 and their own
    count.
  - Daily period = `yyyymmdd` (server local time). Weekly period = the `yyyymmdd` of that week's Monday.
  - The chest set chances and placeholder rewards are in Task 3's Lua.
- **Exact lines:**
  - Window title "Dungeons", Start menu line "Dungeons", the last line of the Extras folder.
  - Prompt text: "<leader> wants to enter <dungeon>. Are you ready?" with V15 Yes / No.
  - Chest window title "Choose a chest".
  - Reasons (state 3):
    - "Not here" (offline or on another channel)
    - "Level <min>-<max> only"
    - "Cleared today"
    - "Cleared this week"
    - "Can't teleport from here"
    - "Loading"
  - Lines (AddText):
    - "Only the party leader can start the ready check."
    - "Your party is too big for this dungeon (max <n>)."
    - "This dungeon needs at least <n> players."
    - "The party changed. Start the ready check again."
    - "Someone in your party can't enter."
    - "This dungeon is busy. Try again shortly."
    - "You have already cleared this dungeon today." (weekly: "this week")
    - "This item can't be used in this dungeon."
    - "No Scrolls of Resurrection left for this run."
    - "Your chest reward was sent by mail."
  - Mail title "Dungeon chest", text "Your <kind> chest from <dungeon>."
- No convert, no gear sync.
- Desktop and phone: `(max-width: 1600px) and (pointer: coarse)`, never 1000 px. Chromium tests only.
- **The 5 V15 dungeons behave exactly as today:** Rustia, Rustia_1, Ominous, Ominous_1 and Dreadful Cave keep their
  portals, cool-downs, 3 states and party rules.

## Review Focus

1. **A player disconnects or ignores the chest window.** At 15 s the server picks a random slot, gives the item (or
   mails it) and the result is waiting at the next login as mail. A pick can never happen twice. Task 6 tests.
2. **The bag is full at the pick.** The item is mailed and the player sees "Your chest reward was sent by mail." Task
   6 tests.
3. **Enter is pressed twice, or while the Core's create echo is pending.** One run only. The second press gets "This
   dungeon is busy. Try again shortly." Task 5 tests.
4. **The party changes during the ready check** (someone joins, leaves or goes offline). The check closes (READY open
   0) and the leader sees "The party changed. Start the ready check again." Task 5 tests (server) and Task 8 tests
   (the prompt and window close).
5. **The clock passes midnight** (or Sunday → Monday) while a run is going or the window is open. A clear counts in
   the period of the final kill. The window asks the list again when its countdown reaches 0. Task 3 tests (period
   keys at 23:59:59 and 00:00:00, Sunday and Monday) and Task 8 tests (re-ask).

---

### Task 1: Worktrees, shared ids and the data (world copy, boss copies)

**Files:**
- Modify: `Source/_Network/MsgHdr.h`: the 9 packet ids and 4 snapshot ids above, each with
  `// custom (owner 2026-12-01): daily dungeon`.
- Modify: `Resource/defineWorld.h`: `WI_DUNGEON_RUN_IVILLIS 245`.
- Modify: `Resource/World.inc` (UTF-16 LE): `WI_DUNGEON_RUN_IVILLIS "DuSaTempleRun"` after the `WI_INSTANCE_*` lines,
  plus a `SetTitle` block copying `WI_DUNGEON_SA_TA`'s.
- Create: `Resource/World/DuSaTempleRun/`: a copy of `DuSaTemple/` without the `.dds` files, renamed
  `DuSaTempleRun.*`.
  - Its `.rgn` keeps only the `"IBL"` title `region3` line. No `respawn` lines and no portal region (the
    `region3 6 10 … 8631.000000` line).
- Modify: `Resource/defineObj.h`: the 3 mover ids.
- Modify: `Resource/propMover.txt`: copies of rows `MI_IBLGUARDER`, `MI_IBLQUAKER`, `MI_IBLMUCILAGER` (same `IDS_`
  name and text columns).
  - Column 36 `dwAddHp` = **500000**, **1000000**, **3000000**. Every other column as the original.
- Modify: `Resource/propMoverEx.inc`: copies of the three blocks (`:18382`, `:18429`, `:18478`) under the new names.
- Modify: `Resource/mdlDyna.inc`: copies of the 3 model entries (`:19079`, `:19104`, `:19129`) under the new names.
- Modify: `Resource/LayeredBossHp.inc`: lines for the new names only if the originals have lines (same bar count).

**Interfaces — Produces:** the ids, `WI_DUNGEON_RUN_IVILLIS`, the 3 mover defines.

- [ ] **Step 1:** create both worktrees as in Global Constraints. For the outer one, use the Source copy and the
  scratch git.
- [ ] **Step 2:** make the changes above. Check `DuSaTempleRun.rgn` with
  `iconv -f UTF-16 -t UTF-8 … | grep -c respawn`. Expected: `0`.
- [ ] **Step 3:** build `"C:\Program Files\Microsoft Visual Studio\2022\Professional\MSBuild\Current\Bin\MSBuild.exe"
  Source\all\all.sln -t:WorldServer;CoreServer;DatabaseServer -p:Configuration=Release -p:Platform=Win32 -m` in the
  background, logged. Expected: 0 errors, no new warnings.
- [ ] **Step 4:** commit, outer `feat(daily-dungeon): world copy, boss copies, ids` and scratch `T1: ids`.

### Task 2: Instance engine — N stages, own copy cap, hooks, the run type

**Files:**
- Modify: `Source/_Common/InstanceDungeonBase.h/.cpp`.
- Create: `Source/_Common/InstanceDungeonRun.h/.cpp`. Add them to `WorldServer.vcxproj` and `CoreServer.vcxproj`
  next to `InstanceDungeonParty.cpp`.

**Interfaces — Consumes:** Task 1 ids. **Produces:**
- `DUNGEON_DATA::nLastState` (int): the highest monster `nType` loaded. `SetNextState` advances while
  `nState < nLastState` instead of `< ID_BOSS`. At load, log (`Error`) when a party dungeon's `nLastState` is not
  `ID_BOSS`.
- `int CInstanceDungeonBase::m_nLayerNum`: incremented and decremented in `CreateDungeonLayer` /
  `DestroyDungeonLayer`. The create gate at `.cpp:694` becomes `m_nLayerNum < m_nMaxInstanceDungeon`. The helper's
  `m_nIDLayerNum` is removed.
- `virtual void OnDungeonLayerCreated( DWORD dwWorldId, DWORD dwDungeonId ) {}`: called at the end of a successful
  `CreateDungeonLayer` (the owning World only).
- `virtual void OnDungeonClear( ID_INFO* pInfo, DWORD dwDungeonId ) {}`: called in `SetNextState`'s clear branch after
  `SendLogInstanceDungeon`.
- `GetDungeonInfo`, `IncreasePlayerCount`, `DecreasePlayerCount`, `CreateMonster`, `GetTeleportPos` become `protected`.
  For `IDTYPE_SOLO`, `DecreasePlayerCount` returns FALSE (the manager destroys runs).
- `class CInstanceDungeonRun : public CInstanceDungeonBase` with `CInstanceDungeonRun() : CInstanceDungeonBase(
  IDTYPE_SOLO )`:
  - `static CInstanceDungeonRun* GetInstance()`;
  - `EnteranceDungeon` and `LeaveDungeon` return FALSE (there is no portal entry);
  - World only: `void LoadScript( const char* )` (Task 3);
  - World only: `BOOL RequestRun( DWORD dwWorldId, DWORD dwRunKey )`, which sends the Core create unless
    `IsCertifying()` or at the cap. FALSE means busy.
  - World only: `void DestroyRun( DWORD dwWorldId, DWORD dwRunKey )`, `BOOL HasRun( DWORD dwWorldId, DWORD dwRunKey )`.
- `CInstanceDungeonHelper::GetDungeonPtr` maps `IDTYPE_SOLO` → `CInstanceDungeonRun::GetInstance()` (World and Core).
  The helper's constructor (World) also calls `CInstanceDungeonRun::GetInstance()->LoadScript( "RunDungeon.lua" )`.
- Also fix `.cpp:411`: use `if( !pWorld || !pWorld->VecInWorld( … ) )`, so the error is logged when the world is
  missing.

- [ ] **Step 1:** make the changes. `CreateMonster` gets one more parameter, `int nState`, so the run type can spawn
  any stage. The party path passes the current state as before.
- [ ] **Step 2:** build World + Core + DB (Task 1 Step 3). Expected: 0 errors.
- [ ] **Step 3:** party dungeons unchanged by reading. `git -C Source diff` shows no change to
  `InstanceDungeonParty.cpp` and `PartyDungeon.lua`. The only party-path differences are `nLastState` (= `ID_BOSS` for
  all 5) and the per-type count.
- [ ] **Step 4:** commit, scratch `T2: N stages, per-type cap, hooks, run type`.

### Task 3: Settings — `RunDungeon.lua`, the rules header and its test

**Files:**
- Create: `Resource/LuaFunc/RunDungeonFunc.lua`. It `dofile`s `InstanceDungeonBase.lua` and adds a `tRun` table and
  these helpers:
  - `AddRunDungeon( strWorldId )`: calls `AddDungeon` with `SetClass( CLASS_NORMAL, CLASS_MASTER, CLASS_HERO )` and
    cool-down 0;
  - `SetName( str )`, `SetKind( KIND_DAILY | KIND_WEEKLY )`, `SetClears( n )`, `SetPlayers( min, max )`;
  - `SetStartPos( x, y, z )`, `SetItemLimit( "II_…", uses )`, `SetLeaveTime( ms )`, `SetTimeLimit( ms )`;
  - `AddChestSet( weight, k1, k2, k3, k4 )` (`CHEST_BRONZE..CHEST_PLATINUM` = 0..3);
  - `AddChestReward( kind, "II_…", count, weight )`;
  - `SetMonster` / `SetTeleportPos` from the base, with any stage number.
- Create: `Resource/RunDungeon.lua`: `nMaxInstanceDungeon = 100` and one dungeon. The Lua file is the source of truth.
  - `WI_DUNGEON_RUN_IVILLIS`, name "Ivillis Dungeon", daily, clears 1, level 45-70, players 1-4.
  - `SetStartPos( 875, 5, 740 )`.
  - Item limits: `II_SYS_SYS_SCR_RESURRECTION` 3, `II_CHR_FOO_COO_REMANTIS` 0.
  - Leave time `SEC(90)`, time limit 0.
  - Chest sets with weights:
    - 40: B S S G
    - 25: B B S G
    - 20: S S S G
    - 14: S G G P
    - 1: G G G P
  - Placeholder rewards, count 1 and weight 1 each: Bronze `II_GEN_POT_DRI_VITAL100`, Silver `…VITAL200`, Gold
    `…VITAL400`, Platinum `…VITAL800`.
  - Stages 0-5 as in the spec: 0 Crashers by the Guardian, 1 `MI_IBLGUARDER_D`, 2 the left side, 3 `MI_IBLQUAKER_D`,
    4 the top corridor, 5 `MI_IBLMUCILAGER_D`.
  - Monsters: every `respawn` region of `DuSaTemple.rgn` whose centre lies in the outline, as `SetMonster` lines
    spread on a grid inside the region's rect, `bRed` = true. Use `n` per region, but at most 3 per region. Outline
    boxes:
    - left side: x 780-960, z 600-1100;
    - top corridor: x 960-1320, z 1040-1215.
  - The 3 boss copies go at the originals' spots: (810, 5, 632), (853, 5, 1070), (1255, 5, 1190).
- Create: outer `tools/daily_dungeon_ivillis.py`: reads the `.rgn` (UTF-16) and prints those `SetMonster` lines.
  Its output is pasted into the Lua.
- Create: `Source/_Common/RunDungeonRules.h` (header-only, no Windows types beyond `DWORD`):
  - `DWORD RunPeriodKey( int nKind, int y, int m, int d, int wday )`: daily → `y*10000+m*100+d`; weekly → the key of
    that week's Monday (wday 0 = Sunday belongs to the week that started 6 days earlier);
  - `DWORD RunSecondsToReset( int nKind, int wday, int h, int mi, int s )`;
  - `int RunPickWeighted( const int* weights, int n, int roll )`, with roll in `[0, sum)`;
  - `void RunShuffle4( BYTE kinds[4], DWORD seed )`.
- Create: outer `tests/run_dungeon_rules_test.cpp`: plain `main()` with asserts.
- Modify: `InstanceDungeonRun.cpp`: `LoadScript` runs the base `LoadScript` (which reads `tDungeon`). It then reads
  `tRun` from a second `CLuaBase` pass on the same file into `std::map<DWORD, RUN_SETTINGS> m_mapRun`.
  - `RUN_SETTINGS` holds the name, kind, clears, min/max players, start pos, `std::map<DWORD,int>` item limits, leave
    ms, time-limit ms, `std::vector<CHEST_SET>` sets, and per-kind `std::vector<CHEST_REWARD>`.
  - On a bad entry: `Error` and `exit(0)`, as the base does.
  - Produces `const RUN_SETTINGS* GetRunSettings( DWORD dwWorldId )` and `void ForEachRun( … )` for the list.

- [ ] **Step 1: test** — `run_dungeon_rules_test.cpp` asserts:
  - `RunPeriodKey(DAILY, 2026,12,1,2)` = 20261201;
  - weekly of Tue 2026-12-01 = 20261130;
  - weekly of Sun 2026-12-06 = 20261130;
  - weekly of Mon 2026-12-07 = 20261207;
  - `RunSecondsToReset(DAILY, *, 23,59,59)` = 1;
  - `RunSecondsToReset(WEEKLY, 0 /*Sun*/, 23,59,59)` = 1;
  - `RunSecondsToReset(WEEKLY, 1 /*Mon*/, 0,0,0)` = 604800;
  - `RunPickWeighted({40,25,20,14,1}, 5, 0)` = 0, `…, 39)` = 0, `…, 40)` = 1, `…, 99)` = 4;
  - `RunShuffle4` keeps the multiset for 100 seeds.
- [ ] **Step 2:** from a VS 2022 x86 developer prompt: `cl /nologo /EHsc /I Source\_Common
  tests\run_dungeon_rules_test.cpp /Fe:%TEMP%\rdr.exe && %TEMP%\rdr.exe`. Expected: FAIL (the header is missing).
- [ ] **Step 3:** write the header, the Lua files, the script and the `LoadScript` reading.
- [ ] **Step 4:** the Step 2 command. Expected: `all pass`. Then the Task 1 build. Expected: 0 errors.
- [ ] **Step 5:** commit, outer (Lua, script, test) and scratch `T3: settings`.

### Task 4: Clear counts in SQL

**Files:**
- Create: outer `BB_DailyDungeon.sql` and `BB_DailyDungeon.ps1` (`-Apply` / `-WhatIf`, in `BB_LordSystem.ps1`'s way).
  - Table `CHARACTER_01_DBF.dbo.DUNGEON_RUN_CLEAR_TBL ( serverindex char(2), m_idPlayer int, nWorld int, nPeriod int,
    nClears smallint, tLast datetime )`, primary key `(serverindex, m_idPlayer, nWorld, nPeriod)`.
  - Rows older than 14 days are deleted by the load query.
- Create: `Source/databaseserver/RunDungeonDBCtrl.h/.cpp`: `CRunDungeonDBCtrl : public CDbController`, in the Campus
  controller's way (`CampusDBCtrl.cpp`), with its manager singleton started in the constructor.
  - `QUERY_RUNDUNGEON_LOAD`: select the player's rows for the last 14 days, delete older rows, answer with
    `CDPTrans::SendRunDungeonClears( idPlayer, rows, dpid )`.
  - `QUERY_RUNDUNGEON_ADD`: upsert `nClears = nClears + 1`, `tLast = getdate()`.
  - Raw SQL through `pQuery->Exec` with `%d` values only (no strings).
- Modify: `Source/databaseserver/dptrans.h/.cpp`: `ON_MSG` for both ids (handlers `PostRequest` to the controller).
- Modify: `Source/WORLDSERVER/DPDatabaseClient.h/.cpp`:
  - senders `SendRunDungeonLoad( u_long idPlayer )` and `SendRunDungeonClearAdd( u_long idPlayer, DWORD dwWorld, DWORD
    dwPeriod )`, using `BEFORESENDDUAL … SEND( ar, this, DPID_SERVERPLAYER )`;
  - handler `OnRunDungeonClears` → `CRunDungeonMng::GetInstance()->OnClearsLoaded( idPlayer, rows )`;
  - in `OnJoin`, next to the Campus request (`:1243-1276`): `SendRunDungeonLoad( pUser->m_idPlayer )`.

**Interfaces — Produces:** `struct RUN_CLEAR_ROW { DWORD dwWorld; DWORD dwPeriod; WORD wClears; }`. Task 5 provides
`CRunDungeonMng::OnClearsLoaded( u_long, const std::vector<RUN_CLEAR_ROW>& )`. Declare it here and stub it, so this
task builds.

- [ ] **Step 1:** write the SQL file and run `BB_DailyDungeon.ps1 -WhatIf`. Expected: prints the statements and
  changes nothing.
- [ ] **Step 2:** write the DB controller and the World side.
- [ ] **Step 3:** the Task 1 build. Expected: 0 errors.
- [ ] **Step 4:** commit, outer (SQL, ps1) and scratch `T4: clear counts`.

### Task 5: World — list, ready check, entry, return, leave and item rules

**Files:**
- Create: `Source/WORLDSERVER/RunDungeon.h/.cpp`: `CRunDungeonMng` (singleton). Add it to `WorldServer.vcxproj`.
- Modify: `DPSrvr.h/.cpp`: `ON_MSG` for 0x8FFF0150-0156, handlers `OnDungeonList`, `OnDungeonReadyCheck`,
  `OnDungeonReadyAnswer`, `OnDungeonEnter`, `OnDungeonReturn`, `OnDungeonLeave`, `OnDungeonChestPick` (the last one
  calls Task 6).
- Modify: `User.h/.cpp`:
  - `AddDungeonList`, `AddDungeonReady`, `AddDungeonChest…`, `AddDungeonRun` (snapshot layouts in Global Constraints);
  - `CUserMng::DestroyPlayer` → `CRunDungeonMng::OnLogout( pUser )` before the save.
- Modify: `ThreadMng.cpp:444`: `CRunDungeonMng::GetInstance()->Process()` next to `CInstanceDungeonParty`'s.
- Modify: `_Common/Mover.cpp:2300-2306` (World): leaving an instance world → `CRunDungeonMng::OnLeftRunWorld( pUser,
  dwOldWorld )` when the old world is a run world.
- Modify: `_Common/party.cpp:157-161` (World): `CRunDungeonMng::OnPartyLeft( idPlayer )`.
- Modify: `_Common/MoverSkill.cpp:1306-1316`: inside a run world, refuse an item whose limit is 0 ("This item can't
  be used in this dungeon.").
- Modify: `DPSrvr.cpp` `OnRevival`, after the `IsDie` check: inside a run world, when the scroll's uses for this run
  are spent, say "No Scrolls of Resurrection left for this run." and `return`. Otherwise count one use when the scroll
  is consumed (`:11527`) and send `AddDungeonRun`.
- Modify: `_Interface/FuncTextCmd.cpp`, inserted **before** the `"open"` entry (`:5291`):
  - `/dungeonreload` (`AUTH_ADMINISTRATOR`) → `LoadScript` again;
  - `/dungeonreset <name>` (`AUTH_GAMEMASTER3`) → clear that character's cache and send a DB reset (a third query mode
    of the Task 4 controller: delete that player's rows).
- Modify: `Neuz` `DPClient.cpp`: skip 0x9A05-0x9A08, as party-finder did for 0x9A02 (Neuz is not rebuilt).

**Interfaces — Consumes:** Tasks 2-4. **Produces:**
- **`CRunDungeonMng` state:**
  - `std::map<DWORD, RUN>`: run key → `{ dwWorld, idOwner, bParty, std::map<u_long, MEMBER> }`.
  - `MEMBER = { int nState /*IN, AWAY_ALIVE, AWAY_DEAD, OUT*/, int nScrollUses, … }`, plus `dwEmptySince`,
    `dwClearTick`, and chest offers (Task 6).
  - `std::map<u_long, std::vector<RUN_CLEAR_ROW>>` the clear cache (absent = "Loading").
  - `std::map<u_long, READY>` ready checks by leader.
  - `std::map<DWORD, PENDING>` entries waiting for the Core echo, by run key.
- **Methods:**
  - `DWORD MakeRunKey()` = `((g_uKey & 0x7F) << 24) | (++m_dwCounter & 0xFFFFFF)`.
  - `CString Reason( CUser*, const RUN_SETTINGS&, DWORD dwWorld )`: empty means it can go. Uses the Teleport window's
    "where a Blinkwing works" check from `TeleportWindow.h`.
  - `BOOL IsRunWorld( DWORD )`, `int ItemLimit( DWORD dwWorld, DWORD dwItemId )` (-1 = no limit), `RUN*
    FindRunOf( u_long idPlayer )`.
- `CInstanceDungeonRun::OnDungeonLayerCreated` → `CRunDungeonMng::OnLayerCreated( dwWorld, dwRunKey )`.

- [ ] **Step 1: list** — the 1 000 ms gate. `AddDungeonList` covers every dungeon in `m_mapRun`, with my clears this
  period and seconds to reset (`RunDungeonRules.h`), plus a Return world id when `FindRunOf` gives `AWAY_ALIVE` and
  the run still exists.
- [ ] **Step 2: ready check** — leader only, else the line. Then the party-size lines (min/max). Then each member:
  `prj.GetUserByID` valid on this World (else "Not here"), then `Reason`.
  - Create `READY{ world, deadline now+30 000, states }`. A member who can't go gets state 3 with the reason, and
    `can enter` stays 0.
  - Send `AddDungeonReady` to every member on this World.
  - Answers update the states. Any "not ready", party change (`OnPartyLeft`, or a member count other than at the
    start) or the deadline closes the check (open 0). A party change also gives the leader the line.
- [ ] **Step 3: enter** — solo: `Reason` for the player alone, party: the READY must be open with every state 1, and
  all checks run again.
  - `MakeRunKey`. If `RequestRun` returns FALSE, say "This dungeon is busy. Try again shortly."
  - Otherwise store `PENDING{ members }` and close the READY.
  - A second Enter from the same leader or solo player while `PENDING` exists is ignored.
- [ ] **Step 4: layer created** — `OnLayerCreated`: for each pending member, check `Reason` again, then:
  - `SetMarkingPos` to their current world and position (`m_idMarkingWorld`, `m_vMarkingPos`);
  - `REPLACE( g_uIdofMulti, dwWorld, start pos, REPLACE_NORMAL, (int)runKey )`, then `IncreasePlayerCount`;
  - state IN, `AddDungeonRun`.

  A member who now fails is skipped with their reason as a line. If nobody went in, `DestroyRun`.
- [ ] **Step 5: leaving and coming back:**
  - `OnLogout` inside a run → `AWAY_ALIVE` or `AWAY_DEAD` by `IsDie()`.
  - `OnLeftRunWorld` while not AWAY → OUT, for good.
  - `OnPartyLeft` → after 180 000 ms, `GoOut` if still IN (then OUT).
  - `OnDungeonLeave` → `GoOut` (then OUT).
  - `OnDungeonReturn`: allowed when AWAY_ALIVE, the run exists and it isn't cleared. `REPLACE` to the start pos (or the
    stage's teleport pos if set), then IN.
  - `Process()`:
    - a run with nobody IN sets `dwEmptySince`;
    - 300 000 ms later it does `DestroyRun` and erases the run;
    - pending entries older than 10 000 ms are dropped with "This dungeon is busy. Try again shortly.";
    - a run whose dungeon has a time limit above 0, not cleared and older than the limit, sends every member still
      inside out with `GoOut` (then OUT). The first daily has none.
- [ ] **Step 6: item rules** — the two refusals above use `ItemLimit`. The scroll count is per MEMBER.
- [ ] **Step 7:** the Task 1 build. Expected: 0 errors.
- [ ] **Step 8:** commit, scratch `T5: entry, ready check, return, leave, item rules`.

### Task 6: World — the clear, chests and the way out

**Files:** `Source/WORLDSERVER/RunDungeon.h/.cpp`, `User.cpp` (`AddDungeonChestOffer`, `AddDungeonChestResult`),
`DPSrvr.cpp` (`OnDungeonChestPick`).

**Interfaces — Consumes:** Tasks 2-5. **Produces:** `CInstanceDungeonRun::OnDungeonClear` → `CRunDungeonMng::OnClear(
dwWorld, dwRunKey )`.

- [ ] **Step 1: clear** — for every MEMBER whose state is IN and who is a valid user inside the layer (alive or dead):
  - add 1 to the cache for this period and `SendRunDungeonClearAdd`;
  - roll a set with `RunPickWeighted` over the set weights (`xRandom`);
  - `RunShuffle4` with a random seed;
  - store `OFFER{ kinds[4], deadline now+15 000, picked -1 }` and send the offer (phase 0, 15).

  Set `dwClearTick`; `AddDungeonRun` with 90 seconds.
- [ ] **Step 2: pick** — `OnDungeonChestPick( slot )`: only with an open offer, `picked == -1` and slot 0-3. Set
  `picked`, then **give**:
  - roll the kind's reward list (`RunPickWeighted` over reward weights);
  - build the `CItemElem` as `MiniGame.cpp:170-191` does (no bind flag);
  - `CreateItem`, or else `SendQueryPostMail` with the mail title and text, and the line;
  - log it with `g_DPSrvr.PutItemLog( pUser, "D", "RUN_CHEST", &itemElem, count )` (the builder checks the exact V15
    log helper name and uses it);
  - send the result (phase 1).
- [ ] **Step 3: timeouts** — in `Process()`, an offer past its deadline gets a random slot and the same give.
  - An offline player's give goes straight to mail: `SendQueryPostMail` needs only `m_idPlayer`.
  - 90 000 ms after `dwClearTick`, `GoOut` every member still inside (then OUT).
  - The run is then empty, so the Task 5 300 s rule destroys it.
- [ ] **Step 4:** the Task 1 build. Expected: 0 errors.
- [ ] **Step 5:** `git -C Source diff <base> > patches\2026-12-01-daily-dungeon.patch`. Then from the main checkout
  `git apply --check --directory=Source` on it. Expected: no output.
- [ ] **Step 6:** commit, outer (patch) and scratch `T6: clear and chests`.

### Task 7: Client protocol, testkit and session

**Files:**
- Create: `packages/protocol/src/world/dungeon.ts`, registered as `partyFinder.ts` is:
  - `readers.ts` spread;
  - `types.ts` union;
  - `messages/world.ts`: `WorldPacket` union, plus the `decodeClientPacket` cases for 0x8fff0150-0156;
  - `index.ts` export;
  - `constants.ts` `PacketType.DUNGEON_LIST … DUNGEON_CHEST_PICK`.
- Create: `packages/testkit/src/dungeon.ts`, exported from `index.ts`.
- Modify: `apps/client/src/world/WorldSession.ts`.
- Test: `packages/protocol/test/dungeon.test.ts`.

**Interfaces — Produces:**
- `DungeonMessageType = { DUNGEON_LIST: 0x9a05, DUNGEON_READY: 0x9a06, DUNGEON_CHEST: 0x9a07, DUNGEON_RUN: 0x9a08 }`.
- `ChestKind = 'bronze' | 'silver' | 'gold' | 'platinum'`.
- `DungeonEntry = { worldId, name, kind: 'daily' | 'weekly', minLevel, maxLevel, minPlayers, maxPlayers,
  clearsPerReset, myClears, secondsToReset }`.
- Messages:
  - `{ type: 'dungeonList'; dungeons: DungeonEntry[]; returnWorldId: number }`;
  - `{ type: 'dungeonReady'; open: false } | { type: 'dungeonReady'; open: true; worldId; leaderId; leaderName;
    secondsLeft; canEnter; members: { playerId; name; state: 'waiting' | 'ready' | 'notReady' | 'cannot'; reason }[] }`;
  - `{ type: 'dungeonChest'; phase: 'offer'; secondsLeft } | { type: 'dungeonChest'; phase: 'result'; picked;
    kinds: [ChestKind, ChestKind, ChestKind, ChestKind]; itemId; count; mailed: boolean }`;
  - `{ type: 'dungeonRun'; inside: boolean; worldId; scrollsLeft: number | null; secondsToLeave }`.
- Encoders: `encodeDungeonList()`, `encodeDungeonReadyCheck(worldId)`, `encodeDungeonReadyAnswer(ready: boolean)`,
  `encodeDungeonEnter(worldId)`, `encodeDungeonReturn()`, `encodeDungeonLeave()`, `encodeDungeonChestPick(slot)`.
- Pretend-server packets: `'dungeonListAsk'`, `'dungeonReadyCheck' {worldId}`, `'dungeonReadyAnswer' {ready}`,
  `'dungeonEnter' {worldId}`, `'dungeonReturn'`, `'dungeonLeave'`, `'dungeonChestPick' {slot}`.
- Testkit: `writeDungeonList(objectId, dungeons, returnWorldId)`, `writeDungeonReady(objectId, ready)`,
  `writeDungeonChestOffer(objectId, secondsLeft)`, `writeDungeonChestResult(objectId, result)`,
  `writeDungeonRun(objectId, run)`.
- `WorldSession.sendDungeonList()`, `.sendDungeonReadyCheck(worldId)`, `.sendDungeonReadyAnswer(ready)`,
  `.sendDungeonEnter(worldId)`, `.sendDungeonReturn()`, `.sendDungeonLeave()`, `.sendDungeonChestPick(slot)`.

- [ ] **Step 1: tests:**
  - each encoder's bytes start with its id and round-trip through `decodeWorldPacket`;
  - a list of 1 "Ivillis Dungeon" daily 45-70 1-4 1/0 with 3600 s and return 245 reads back equal;
  - a ready with 2 members (one `'cannot'` with "Cleared today") reads back equal;
  - an offer of 15 and a result (slot 2, kinds bronze silver gold silver, item 1234 ×1, mailed) read back equal;
  - a run with scrolls 255 reads `scrollsLeft: null`.
- [ ] **Step 2:** `npx vitest run packages/protocol/test/dungeon.test.ts` from the repo root. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** Step 2 again. Expected: PASS. Then `npm run typecheck`. Expected: clean.
- [ ] **Step 5:** commit `feat(daily-dungeon): packets and session`.

### Task 8: Client — Dungeons window, ready prompt, Start menu, game data

**Files:**
- Create: `apps/client/src/world/dungeon/dungeonWindow.ts`, a `ResWindow` 448 × 336 in `PartyFinderWindow`'s way:
  - a list, a status line;
  - buttons Ready check, Enter, Return and Leave, plain V15 word buttons drawn like Join (`scripts/drawJoinButton.ts`
    makes `src/icons/butt{ready,enter,return,leave}.png`).
- Create: `apps/client/src/world/dungeon/readyPrompt.ts`: `DuelConfirmWindow`'s 288 × 128 layout (ButtYes / ButtNo),
  plus a seconds line and a `view.setTimeout` that closes it at 0. The close button counts as No.
- Create: `apps/client/src/world/dungeon/dungeonHud.ts`: owns the three windows, routes `dungeon*` messages and talks
  to the session.
- Create: `apps/client/src/world/dungeon/dungeonData.ts`, chained in `loadGameData` like `withQuizGacha`:
  - `withRunDungeonWorlds(data)`: 245 → `'dusatemple'`, 245 in `noFlyWorlds`, and `audio.worlds[245]` copied from
    `WI_DUNGEON_SA_TA`'s id;
  - `withRunDungeonMovers(data)`: 1157/1158/1159 cloned from 861/862/863 with `index` changed.
- Modify: `hud/applets.ts` (`DUNGEONS: 9013`, `applet('APP_DUNGEONS', <icon>, 'Dungeons')`), using the converted item
  icon `ui/item/itm_syssysevebox01.png`.
- Modify: `hud/taskBar.ts` (Extras: … Quiz Event, **Dungeons**; window map `[AppId.DUNGEONS, 'dungeons']`).
- Modify: `WorldScreen.ts`:
  - build, append and dispose `DungeonHud`;
  - in `openWindow`, `'dungeons'` toggles it;
  - in `apply`, route `dungeon*` messages with `objectId === self.objectId`.
- Modify: `hud/openWindows.ts` (the phone mark), `src/style.css`.
- Modify: `autoplay/zones.ts`: add 245 to `FARM_BLOCKED_WORLDS`.
- Tests: `apps/client/test/dungeonWindow.test.ts`, `readyPrompt.test.ts`, `dungeonData.test.ts`, and the Extras list
  in `hud.test.ts:998`.

**Interfaces — Produces:**
- `DungeonHost = { ask(): void; readyCheck(worldId): void; enter(worldId): void; returnToRun(): void; leave(): void;
  answer(ready: boolean): void; pick(slot): void; party(): { inParty: boolean; isLeader: boolean };
  say(text: string): void }`.
- `DungeonWindow { toggle(); open() /* calls ask() */; close(); setList(dungeons, returnWorldId); setReady(ready);
  setRun(run); isOpen }`.
- `ReadyPrompt { open(ready); close() }`.

- [ ] **Step 1: tests:**
  - **Opening:** opening asks once.
  - **Rows:** `setList` of one entry shows "Ivillis Dungeon", "Lv 45-70", "1-4", "Not cleared" (0/1) or "Cleared"
    (1/1), and "Resets in 1 h 0 m" for 3600.
  - **Solo:** Enter calls `enter(245)`. A row with "Cleared" keeps Enter but calls `say('You have already cleared
    this dungeon today.')` and not `enter`.
  - **Party member:** Ready check and Enter call `say('Only the party leader can start the ready check.')`.
  - **Party leader:** Ready check calls `readyCheck(245)`. Enter does nothing until `setReady({ open: true,
    canEnter: true, … })`, then calls `enter(245)`. A `cannot` member shows its reason in the member column.
  - **Return and Leave:** Return shows only with `returnWorldId` ≠ 0 and calls `returnToRun()`. Leave shows only
    when `setRun({ inside: true })`.
  - **Countdown:** when the shown seconds reach 0 (fake timers), `ask()` is called again.
  - **ReadyPrompt:** the text "Lead wants to enter Ivillis Dungeon. Are you ready?"; Yes → `answer(true)`, No and
    close → `answer(false)`; at 0 s it closes without answering; `open: false` closes it.
  - **dungeonData:** `worlds.get(245) === 'dusatemple'`, `noFlyWorlds.has(245)`, and `movers.get(1157).name ===
    movers.get(861).name` with the same model.
  - **Menu:** the Extras list ends with "Dungeons".
- [ ] **Step 2:** `npx vitest run apps/client/test/dungeonWindow.test.ts apps/client/test/readyPrompt.test.ts
  apps/client/test/dungeonData.test.ts apps/client/test/hud.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement. Run `npx tsx apps/client/scripts/drawJoinButton.ts`-style drawing for the 4 buttons, and
  register them in `hud/ownIcons.ts`.
- [ ] **Step 4:** Step 2 again. Expected: PASS. `npm run typecheck`. Expected: clean.
- [ ] **Step 5:** commit `feat(daily-dungeon): Dungeons window, ready prompt, Start → Extras`.

### Task 9: Client — the chest window

**Files:**
- Create: `apps/client/src/world/dungeon/chestWindow.ts`: a `ResWindow` 320 × 160 titled "Choose a chest":
  - 4 chest buttons, 64 × 64;
  - a seconds line;
  - after the result, each chest shows its kind's picture and word, and the picked one is framed.
- Create: `apps/client/scripts/drawChestIcons.ts`: writes `src/icons/chest_{closed,bronze,silver,gold,platinum}.png`
  (64 × 64) by tinting `dist/assets/ui/item/itm_syssysevebox01.png`.
  - Tints: bronze #b0703a, silver #c8ccd4, gold #e8c04a, platinum #9fe6f0. Closed is untinted.
  - Register them in `hud/ownIcons.ts`.
- Modify: `dungeon/dungeonHud.ts` (offer → open, result → reveal, then a line "You got <item name> x<count>." via the
  item catalog, plus the mail line when `mailed`).
- Test: `apps/client/test/chestWindow.test.ts`.

**Interfaces — Produces:** `ChestWindow { offer(secondsLeft); result(r); close(); isOpen }`. A click calls
`host.pick(slot)` once, and the window ignores clicks after.

- [ ] **Step 1: tests:**
  - `offer(15)` shows 4 closed chests and "15";
  - a click on chest 2 calls `pick(2)` once, and a second click calls nothing;
  - `result({ picked: 2, kinds: ['bronze','silver','gold','silver'], … })` shows the gold picture on chest 2,
    framed, with the words "Bronze", "Silver", "Gold", "Silver";
  - at 0 s it stays open, waiting for the server's random pick;
  - the result closes it after 5 s.
- [ ] **Step 2:** `npx vitest run apps/client/test/chestWindow.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement and draw the icons.
- [ ] **Step 4:** Step 2 again. Expected: PASS. `npm run typecheck`. Expected: clean.
- [ ] **Step 5:** commit `feat(daily-dungeon): chest window`.

### Task 10: End-to-end, desktop and phone

**Files:** create `apps/client/e2e/dungeon.spec.ts` (world harness as `e2e/partyFinder.spec.ts`).

- [ ] **Step 1: tests:**
  - **(a) Solo:** Start → Extras → Dungeons sends `DUNGEON_LIST`. The harness answers `writeDungeonList` (Ivillis,
    0/1). Enter sends `DUNGEON_ENTER` 245. The harness answers `writeDungeonRun` inside, then
    `writeDungeonChestOffer(15)`. A chest click sends `DUNGEON_CHEST_PICK` with that slot. The result shows 4 revealed
    chests.
  - **(b) Party:** as leader, Ready check sends `DUNGEON_READY_CHECK` 245. `writeDungeonReady` with all ready lights
    Enter, and it sends `DUNGEON_ENTER`.
  - **(c) Member:** `writeDungeonReady` (open) shows the prompt, and Yes sends `DUNGEON_READY_ANSWER` 1.
    `writeDungeonReady({ open: false })` closes it.
  - **(d) Phone:** the Dungeons window, the prompt and the chest window sit inside the viewport and above the task bar.
- [ ] **Step 2:** from the repo root in PowerShell: `$env:E2E_CLIENT_PORT='5203'; npx playwright test -c
  apps/client/playwright.config.ts --project=chromium --project=phone dungeon startMenu` (in the background).
  Expected: all pass.
- [ ] **Step 3:** take pictures (the window, the prompt, the chests; desktop and phone) for the hand-over.
- [ ] **Step 4:** commit `test(daily-dungeon): e2e on desktop and phone`.

### Task 11: Deploy notes, the owner's VM test list, memory

- [ ] **Step 1:** outer `docs/2026-12-01-daily-dungeon-deploy.md`:
  - **The three exes:** World, Core and Database (paths, sizes, SHA-256), with **"all three together"**.
  - **The order:** `BB_DailyDungeon.ps1 -Apply` first; then stop the servers (the safe stop), back up the three exes,
    copy them and the `Resource` changes (`World.inc`, `defineWorld.h`, `defineObj.h`, `propMover.txt`,
    `propMoverEx.inc`, `mdlDyna.inc`, `LuaFunc/RunDungeonFunc.lua`, `RunDungeon.lua`, `World/DuSaTempleRun/`), start
    them; then the FlyffWeb bundle. No convert.
  - **The VM test list, with what counts as passed:**
    1. Solo entry from Flaris: the run starts by the Guardian room.
    2. Each boss copy has its HP (500k / 1M / 3M).
    3. The stages open in order.
    4. The chest pick works: let it time out once, and do it once with a full bag (mail).
    5. A second entry the same day is refused.
    6. A server restart keeps the clear.
    7. Remantis Laccotte is refused inside. The 4th Scroll is refused.
    8. Town after death puts you out.
    9. A disconnect while alive allows Return.
    10. A party of 2: the ready check, a refusal (one member over Lv 70), the entry.
    11. Rustia / Ominous / Dreadful Cave still open by portal with their cool-downs.
    12. The open Ivillis Dungeon is unchanged.
    13. `/dungeonreset` and `/dungeonreload` work.
  - **For the owner:** what to change in `RunDungeon.lua` for real rewards and numbers, and that `/dungeonreload`
    applies it.
- [ ] **Step 2:** FlyffWeb `docs/2026-12-01-daily-dungeon.md` (short hand-over, the pictures), and the design doc's
  packet list updated to the ids above.
- [ ] **Step 3:** memory note + MEMORY.md line.
- [ ] **Step 4:** commit both repos. Nothing merged or pushed.
