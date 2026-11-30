# Public Parties and the Party Finder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a leader can make a party public; anyone can list public parties in a V15-style Party Finder and join one
without an invite; the Core server enforces invites, the public flag and kicks.

**Architecture:** Core is the authority (public flag, invite records, kicked notes, every join). The World relays the
leader's toggle, records delivered invites, applies V15's invite rules to Finder joins, and serves the list from its
own `g_PartyMng`. The web client adds three client→World packets, two World→client snapshots, a check box in the party
window and a new `ResWindow`-based Party Finder.

**Tech Stack:** C++ (VS 2022, Release|Win32, `Source\all\all.sln`), TypeScript (Vite, vitest, Playwright Chromium).

**Spec:** `docs/superpowers/specs/2026-11-30-party-finder-design.md` (this branch).

## Global Constraints

- Outer repo: worktree `C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash-worktrees\party-finder`, branch `party-finder`
  from main `d978da6`; one patch `patches/2026-11-30-party-finder.patch` that passes `git apply --check` on main `Source`.
- FlyffWeb: worktree `C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\party-finder`, branch `party-finder` from
  `party-window` (d018537). `npm install`; `dist/assets` + `dist/basis` from main by `robocopy /E /XJ`. Never a
  junction or symlink. Never edit main's checkouts.
- Ids (all checked free on main, 2026-11-30):
  - client → World: `PACKETTYPE_PARTY_PUBLIC` **0x8FFF0140** (`BYTE` 1/0), `PACKETTYPE_PARTY_FINDER` **0x8FFF0141**
    (empty), `PACKETTYPE_PARTY_FINDER_JOIN` **0x8FFF0142** (`u_long` party id, `u_long` leader id);
  - World → Core: `PACKETTYPE_PARTY_PUBLIC_CORE` **0x8FFF0143** (`u_long` party, `u_long` leader, `BYTE`),
    `PACKETTYPE_PARTY_INVITE_CORE` **0x8FFF0144** (`u_long` leader, `u_long` member),
    `PACKETTYPE_PARTY_FINDER_JOIN_CORE` **0x8FFF0145** (`u_long` party; leader `u_long` id, `LONG` level, `LONG` job,
    `DWORD` sex; member the same four);
  - Core → every World: `PACKETTYPE_PARTY_PUBLIC_CORE` 0x8FFF0143 again (`u_long` party, `BYTE`);
  - World → client snapshots (under the player's own id, as Craft Card's 0x9A01): `SNAPSHOTTYPE_PARTY_PUBLIC`
    **0x9A02** (`BYTE`), `SNAPSHOTTYPE_PARTY_FINDER` **0x9A03** (the list);
  - party errors: `ERROR_PARTY_CLOSED` **210L**, `ERROR_PARTY_KICKED` **211L** (after `ERROR_SAMLEADER` 209L).
- Exact lines: "That party is no longer open." (210), "You were removed from that party." (211), "Leave your party
  first.", "No public parties right now.", check box label "Public party", window title "Party Finder", Start menu
  line "Party Finder" in the Community folder after Guild, applet `PARTY_FINDER` **9011**, icon `Icon_Troupe.dds`.
- Invite records last **180 000 ms**; the list holds at most **50**; one list or join request per **2 000 ms** per player;
  party cap `MAX_PTMEMBER_SIZE_SPECIAL` (8); member counts include logged-off members.
- `CParty::Serialize` is **not** changed (the client's party block and Neuz depend on it).
- No convert. No personal details in commits (FlyffWeb's repo is public).
- Desktop + phone (`(max-width: 1600px) and (pointer: coarse)`; never 1000 px); Chromium tests only.

## Review Focus

1. **A party's state changes between the list and the press** (leader changes, it fills, goes private, disbands): the
   joiner gets "That party is no longer open." and the list is asked again — Task 2 (Core refusal), Task 5 (refresh).
2. **Raw ADDPARTYMEMBER without an invite** (today's force-join): refused, nothing changes — Task 2 test step.
3. **A normal invite still works**, including a bot accepting within a second: the World's record reaches the Core
   before the client's accept — Task 3 sends the record before `AddPartyRequest`.
4. **A member (not leader) presses the check box, or someone out of a party**: V15's box TID_DIAG_0008 / disabled; no
   packet — Task 4 tests.
5. **The phone**: the Finder whole on a Pixel 7 sideways (863 x 360) above the task bar, rows a finger can hit — Task 6
   e2e on the `phone` project.

---

### Task 1: Server worktree and the shared definitions

**Files:**
- Modify: `Source/_Network/MsgHdr.h` (the ids and error codes above, each with a one-line `// custom (owner
  2026-11-30)` comment, next to `PACKETTYPE_QUICK_JOB_CHANGE` / `SNAPSHOTTYPE_CRAFT_CARD` / `ERROR_SAMLEADER`)
- Modify: `Source/_Common/party.h`, `Source/_Common/party.cpp` (`BOOL m_bPublic` in `CParty`; FALSE in `InitParty()`)
- Create: `Source/CORESERVER/PartyFinder.h` (core-only state, header-only)

**Interfaces — Produces:**
- `CParty::m_bPublic` (BOOL).
- `class CPartyFinderCore` with a function-local static `Instance()` and, all called under `g_PartyMng.m_AddRemoveLock`:
  `void AddInvite( u_long idLeader, u_long idMember )`, `BOOL TakeInvite( u_long idLeader, u_long idMember )` (TRUE and
  erases when a record from that leader is under 180 000 ms old by `GetTickCount()`), `void NoteKicked( u_long idParty,
  u_long idPlayer )`, `BOOL IsKicked( u_long idParty, u_long idPlayer )`, `void ClearKicked( u_long idParty, u_long
  idPlayer )`, `void ForgetParty( u_long idParty )`. Storage: `std::map<u_long, std::pair<u_long, DWORD>>` invites,
  `std::map<u_long, std::set<u_long>>` kicked.

- [ ] **Step 1:** `git -C "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15" worktree add
  ..\Blouflash-worktrees\party-finder -b party-finder main` (check `git log -1` = d978da6).
- [ ] **Step 2:** make the three changes above.
- [ ] **Step 3:** build `"C:\Program Files\Microsoft Visual Studio\2022\Professional\MSBuild\Current\Bin\MSBuild.exe"
  Source\all\all.sln -t:CoreServer;WorldServer -p:Configuration=Release -p:Platform=Win32 -m` (in the background,
  logged). Expected: 0 errors, no new warnings.
- [ ] **Step 4:** commit `feat(party-finder): shared ids, CParty::m_bPublic, the Core's finder state`.

### Task 2: Core — the flag, invites, kicks and every join

**Files:**
- Modify: `Source/CORESERVER/DPCoreSrvr.h/.cpp` (handlers `OnPartyPublic`, `OnPartyInvite`, `OnPartyFinderJoin`;
  sender `SendPartyPublic( u_long idParty, BYTE bPublic )` to `DPID_ALLPLAYERS`, as `SendPartyChangeItemMode`)
- Modify: `Source/CORESERVER/DPCacheSrvr.cpp` (`OnAddPartyMember`, `OnRemovePartyMember`)

**Interfaces:** Consumes Task 1. Produces the Core → World `PACKETTYPE_PARTY_PUBLIC_CORE` broadcast.

- [ ] **Step 1: `OnPartyPublic`** (`u_long idParty, idLeader; BYTE b`): party exists, `IsLeader( idLeader )`,
  `m_idDuelParty == 0` → set `m_bPublic = ( b != 0 )`, `SendPartyPublic`. Else nothing.
- [ ] **Step 2: `OnPartyInvite`** (`u_long idLeader, idMember`): `AddInvite` under the party lock.
- [ ] **Step 3: raw join** — at the top of `CDPCacheSrvr::OnAddPartyMember`, after `Lock1`: `if( !TakeInvite(
  pLeader->uKey, pMember->uKey ) ) return;` On success clear the member's kicked note on the leader's party
  (`ClearKicked`).
- [ ] **Step 4: Finder join** (`OnPartyFinderJoin`, the body of Global Constraints): players and party locks as
  `OnAddPartyMember`; refuse with `ERROR_PARTY_KICKED` when `IsKicked`, else `ERROR_PARTY_CLOSED` unless: party exists,
  `IsLeader( idLeader )`, `m_bPublic`, `m_nSizeofMember < MAX_PTMEMBER_SIZE_SPECIAL`, `m_idDuelParty == 0`, the member
  in no party (V15's `ERROR_DIFFRENTPARTY` test). Errors go to the **member** (`g_dpCacheSrvr.SendErrorParty( code,
  pMember )`). On success V15's add branch: `NewMember`, `m_uPartyId`, `SendAddPartyMember`, `SendSetPartyMode(
  PARTY_PARSKILL_MODE, FALSE )`.
- [ ] **Step 5: kicks** — in `OnRemovePartyMember`, after a successful `DeleteMember`: when the sender is the leader and
  not the member, `NoteKicked( partyId, idMember )`; where the party is deleted (`< 2`), `ForgetParty`.
- [ ] **Step 6:** build CoreServer (Task 1 Step 3 command, `-t:CoreServer`). Expected: 0 errors.
- [ ] **Step 7:** commit `feat(party-finder): Core checks every join, keeps the public flag and kicked players`.

### Task 3: World — toggle, invite records, the list and Finder joins

**Files:**
- Modify: `Source/WORLDSERVER/DPSrvr.h/.cpp` (`ON_MSG` + handlers `OnPartyPublic`, `OnPartyFinder`, `OnPartyFinderJoin`
  near `OnPartyRequest`; one line in `InviteParty`)
- Modify: `Source/WORLDSERVER/DPCoreClient.h/.cpp` (senders `SendPartyPublic`, `SendPartyInvite`, `SendPartyFinderJoin`
  with `PASS( ar )` as `SendPartyLevel`; handler `OnPartyPublic`; `AddPartyPublic` after each `AddPartyMember( pParty,
  ... )` with a party and in `OnAddPlayerParty`)
- Modify: `Source/WORLDSERVER/User.h/.cpp` (`AddPartyPublic( BYTE )`, `AddPartyFinder( ... )`, `DWORD
  m_tmPartyFinder` = 0 at login)

- [ ] **Step 1: toggle** — `OnPartyPublic`: user valid, in a party, leader, `m_idDuelParty == 0` →
  `g_dpCoreClient.SendPartyPublic( partyId, playerId, b ? 1 : 0 )`. World `CDPCoreClient::OnPartyPublic`: set the
  party's `m_bPublic`, `AddPartyPublic` to each member user on this World.
- [ ] **Step 2: invite record** — in `InviteParty`, immediately **before** `pUser->AddPartyRequest( pLeaderUser, pUser,
  bTroup )`: `g_dpCoreClient.SendPartyInvite( uLeaderid, uMemberid )`.
- [ ] **Step 3: list** — `OnPartyFinder`: ignore when `GetTickCount() - m_tmPartyFinder < 2000`; else set it. Walk
  `g_PartyMng`'s parties; keep public, `< 8`, `m_idDuelParty == 0`, leader a valid user on this World not in
  `WI_WORLD_GUILDWAR` and `m_nDuel == 0`; at most 50, by leader level high to low. `AddPartyFinder` snapshot: `BYTE`
  count, then per party `u_long` party id, `u_long` leader id, leader name (`ar.WriteString`), `LONG` level, `LONG` job,
  `BYTE` sex, `BYTE` members, `LONG` party level, `BYTE` kind, party name (`WriteString`).
- [ ] **Step 4: Finder join** — `OnPartyFinderJoin` (`u_long idParty, idLeader`), same 2 s gate. Refuse with
  `AddText` and nothing sent: in a party → "Leave your party first."; leader not a valid user on this World, party
  missing / not public / full / in a duel / `idLeader` not its leader → "That party is no longer open."; either in
  `WI_WORLD_GUILDWAR` or the joiner `g_GuildCombat1to1Mng.IsPossibleUser` → `TID_GAME_GUILDCOMBAT_CANNOT_PARTY`; either
  `m_nDuel > 0` → "That party is no longer open."; joiner `IsAttackMode()` → `TID_GAME_BATTLE_NOTPARTY`
  (`AddDefinedText`). Else `SendPartyFinderJoin` with both players' level, job, sex.
- [ ] **Step 5:** build World + Core (Task 1 Step 3 command). Expected: 0 errors, no new warnings. Copy
  `Output\WorldServer\Release\WorldServer.exe` and `Output\CoreServer\Release\CoreServer.exe` paths and SHA-256 into the
  deploy doc (Task 7).
- [ ] **Step 6:** `git diff main -- Source > patches/2026-11-30-party-finder.patch`; from the main checkout
  `git apply --check` it. Expected: no output.
- [ ] **Step 7:** commit `feat(party-finder): World toggle, invite records, list and Finder joins` (+ the patch).

### Task 4: Client protocol, session and the party window's check box

**Files:**
- Create: `packages/protocol/src/world/partyFinder.ts`; register in `world/readers.ts`, `world/types.ts`,
  `messages/world.ts` (`decodeWorldPacket`), `index.ts`; ids in `constants.ts` (`PARTY_PUBLIC`, `PARTY_FINDER`,
  `PARTY_FINDER_JOIN`)
- Create: `packages/testkit/src/partyFinder.ts`; export from `index.ts`
- Modify: `apps/client/src/world/WorldSession.ts`, `world/party/partyState.ts`, `world/party/partyHud.ts`,
  `world/hud/party/partyWindow.ts`, `src/style.css`
- Test: `packages/protocol/test/partyFinder.test.ts`, `apps/client/test/partyState.test.ts` (or the file that tests
  `onError`), `apps/client/test/partyWindow.test.ts`

**Interfaces — Produces:**
- `encodePartyPublic(isPublic: boolean): Uint8Array`, `encodePartyFinder(): Uint8Array`,
  `encodePartyFinderJoin(partyId: number, leaderId: number): Uint8Array`;
- messages `{ type: 'partyPublic'; isPublic: boolean }`, `{ type: 'partyFinderList'; parties: PartyFinderEntry[] }`;
  `PartyFinderEntry = { partyId, leaderId, leaderName, leaderLevel, leaderJob, leaderSex, members, partyLevel, kind,
  name }` (numbers but the two names);
- pretend-server packets `{ type: 'partyPublicSet'; isPublic }`, `{ type: 'partyFinderAsk' }`,
  `{ type: 'partyFinderJoin'; partyId; leaderId }`;
- testkit `writePartyPublic(objectId, isPublic)`, `writePartyFinderList(objectId, parties)`;
- `WorldSession.sendPartyPublic(isPublic)`, `.sendPartyFinder()`, `.sendPartyFinderJoin(partyId, leaderId)`;
- `PartyState.isPublic: boolean` (false at start and when the party ends); new `PartyEvent`s
  `{ kind: 'say'; text: string }` and `{ kind: 'finderRefused' }`;
- `PartyWindow.onPublic: (isPublic: boolean) => void`.

- [ ] **Step 1: tests** — protocol round trips (each encoder's bytes start with its id; a list of 2 entries with names
  "Lead", "Winners" reads back equal; an empty list reads `[]`); `PartyState`: `partyPublic` true then a `partyMember`
  with `party: null` → `isPublic` false; `errorParty` 210 → `[{ kind: 'say', text: 'That party is no longer open.' },
  { kind: 'finderRefused' }]`, 211 → `[{ kind: 'say', text: 'You were removed from that party.' }, { kind:
  'finderRefused' }]`; `PartyWindow`: the check box `[data-check="public"]` at left 190 top 94, `aria-checked` follows
  `party.isPublic`; a leader's press calls `onPublic(true)`; a member's press calls `onBox('TID_DIAG_0008')` and not
  `onPublic`; no party → `disabled`.
- [ ] **Step 2:** run `npx vitest run packages/protocol/test/partyFinder.test.ts apps/client/test/partyWindow.test.ts
  apps/client/test/partyState.test.ts` from the repo root. Expected: FAIL (missing exports).
- [ ] **Step 3:** implement. The check box is `sixFrameButton(doc, art, 'ButtCheck.bmp', 14, { left: 190, top: 94,
  width: 118, height: 16 }, { role: 'checkbox', name: 'Public party', label: 'Public party' }, press)`. `partyHud`
  wires `onPublic` → `session.sendPartyPublic`, `say` events → `screen.say(text, OLIVE)` (the full-party line's colour).
- [ ] **Step 4:** the Step 2 run. Expected: PASS. `npm run typecheck`. Expected: clean.
- [ ] **Step 5:** commit `feat(party-finder): packets, party state and the Public party check box`.

### Task 5: The Party Finder window and its opening

**Files:**
- Create: `apps/client/src/world/hud/party/partyFinderWindow.ts`
- Modify: `world/hud/applets.ts` (`PARTY_FINDER: 9011`, `applet('APP_PARTY_FINDER', 'Icon_Troupe.dds', 'Party Finder')`),
  `world/hud/taskBar.ts` (Community folder: Party, Guild, **Party Finder**; window map `[AppId.PARTY_FINDER,
  'partyFinder']`, `'partyFinder'` in the window union), `world/WorldScreen.ts` (`'partyFinder'` toggles it),
  `world/party/partyHud.ts` (owns `finder`, `elements` includes it; `finderRefused` → `finder.ask()`; own party from
  none to some while a join is pending → `finder.close()`), `src/style.css`
- Test: `apps/client/test/partyFinderWindow.test.ts`; the Start menu test that lists the Community folder

**Interfaces — Produces:** `class PartyFinderWindow { constructor(art, texts, host: PartyFinderHost, doc?); readonly
window: ResWindow; toggle(): void; close(): void; setList(parties: PartyFinderEntry[]): void; get joinPending():
boolean }`, `interface PartyFinderHost { ask(): void; join(partyId: number, leaderId: number): void; inParty():
boolean; jobName(job: number): string; say(text: string): void }`.

- [ ] **Step 1: tests** — opening calls `host.ask()` once; `setList` of 2 entries gives 2 rows whose cells read party
  name ("Party" for kind 0; the name, else "Advance Party", for kind 1), leader name, "121-H" for level 121 job 25
  (`levelMark`), the job name, "3/8", the party level; an empty list shows "No public parties right now."; a row
  click marks it chosen, Join calls `host.join(partyId, leaderId)`; a double click joins; Join with `inParty()` true
  calls `host.say('Leave your party first.')` and not `join`; Refresh calls `ask()` again.
- [ ] **Step 2:** run `npx vitest run apps/client/test/partyFinderWindow.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement as a `ResWindow` 448 x 336 titled "Party Finder" in the Teleport window's way: a header
  group static (`WndEditTile200.tga`) over a list (`WndEditTile00.tga`), the count / empty line under it, Refresh
  (`ButtGwRefresh.bmp`, 288 x 20, quarter 72) and Join (a plain V15 button: `.hud-party-quick`'s rings and gradient at
  72 x 20 with the word, white with a black shadow as `RenderWndButton`'s title). Rects, column widths and the phone
  CSS are the builder's; the phone fits the window as `.hud-teleport` does.
- [ ] **Step 4:** the Step 2 run plus the Start menu / taskBar / applets tests. Expected: PASS. `npm run typecheck`.
- [ ] **Step 5:** commit `feat(party-finder): the V15 Party Finder window, Start → Community`.

### Task 6: End-to-end, desktop and phone

**Files:**
- Create: `apps/client/e2e/partyFinder.spec.ts` (world harness as `e2e/party.spec.ts`)

- [ ] **Step 1: tests** — (a) Start → Community → Party Finder opens it and sends `PARTY_FINDER`; the harness answers
  `writePartyFinderList` with one party led by Lead; double click / Join sends `PARTY_FINDER_JOIN` with its party and
  leader; the harness answers `writePartyMember` → the Finder closes, the party window lists 2 rows. (b) The leader's
  check box sends `PARTY_PUBLIC` 1 once; `writePartyPublic` echo → checked; a member's press opens the box. (c) A
  refused join: `ERRORPARTY` 210 → the line "That party is no longer open." and a second `PARTY_FINDER`. (d) The phone:
  the Finder's box inside the viewport and above the task bar.
- [ ] **Step 2:** run `E2E_CLIENT_PORT=5202 npx playwright test e2e/partyFinder.spec.ts e2e/party.spec.ts
  e2e/startMenu.spec.ts --project=chromium --project=phone` (background). Expected: all pass.
- [ ] **Step 3:** before/after pictures (party window with the check box, the Finder, desktop + phone) into the notes
  folder `party-finder/`.
- [ ] **Step 4:** commit `test(party-finder): e2e on desktop and phone`.

### Task 7: Deploy notes, live test steps for the owner, memory

- [ ] **Step 1:** outer `docs/2026-11-30-party-finder-deploy.md`: the two exes (paths, sizes, SHA-256), "World and
  Core together", VPS steps in the quick-job-change doc's way (stop, back up `4. Core.exe` and `7. World.exe`, copy,
  start), the FlyffWeb bundle, and the owner's VM test list with what counts as passed: public join works; private
  join refused; a normal invite still works; a kicked player is refused from the Finder and can be invited back; the
  town bots still party.
- [ ] **Step 2:** FlyffWeb `docs/2026-11-30-party-finder.md` (short hand-over) and the design doc's packet table
  updated to the ids above.
- [ ] **Step 3:** memory note + MEMORY.md line; hand-over note in the shared notes folder.
- [ ] **Step 4:** commit both repos. Nothing merged or pushed.
