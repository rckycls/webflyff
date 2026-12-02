# Advance Assist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A player logs a support account (Assist / Ringmaster line) in from the main's game tab; it follows, heals, buffs,
resurrects and uses potions for the main, with a server-enforced Summon, cooldown, item lock and EXP gap.

**Architecture:** The World (C++, one patch) pairs the two characters and enforces every rule (class, consent, summon
places, cooldown, coming along, no items, EXP). The browser client runs the support as a second, hidden login inside
the same tab (as the town bots run headless sessions), with a pure decision function for its brain and a V15 window.

**Tech Stack:** C++ (VS 2022, WorldServer.vcxproj), TypeScript (FlyffWeb client, protocol, testkit), vitest, Playwright
(Chromium desktop + Pixel 7 landscape).

**Spec:** `docs/superpowers/specs/2026-12-02-advance-assist-design.md` (FlyffWeb worktree). Research with file:line
citations: shared notes folder `advance-assist-client-research.md`, `advance-assist-server-research.md`.

## Global Constraints

- Branches `advance-assist` only (FlyffWeb worktree `FlyffWeb-worktrees/advance-assist`, outer worktree
  `Blouflash-worktrees/advance-assist`). Never merge or push.
- The support password is never stored, logged or sent anywhere but `LoginFlow`'s CERTIFY; only `LoginFlow`'s hash is
  kept, in memory, cleared at Log out.
- The Assist never signs in to the website (`autoPlayLimit` stays the main's).
- FlyffWeb is public: no secrets, no bot names or lines.
- Packets `0x8FFF0170` ASSIST_BIND `u32 otherPlayerId, u8 role`, `0x8FFF0171` ASSIST_SUMMON, `0x8FFF0172` ASSIST_UNBIND;
  snapshot `0x9A0A` ASSIST_STATE `u8 state, u8 role, u32 mainPlayerId, u32 supportPlayerId, u8 withMain,
  u32 cooldownLeftSec, u32 cooldownTotalSec, u16 note`.
- `note` = event (low byte) | place (high byte), the table below. Both sides use these exact numbers.
- Eligible jobs: 3, 10, 20, 28. EXP gap: `|assistLevel − topReal| ≤ 19`. Pair window 30 s. Come-along distance 32 m.
  Pair-at-login range 64 m. Cooldown default 10 min (`AssistSummonCooldownMin`), range 0-1440. 1 request/s/player.
- Applet id 9014, Start → Extras. localStorage `flyffweb.assist.<supportPlayerId>` (settings),
  `flyffweb.assist.account.<mainPlayerId>` (account name only).
- Resource files: node latin1 + CRLF, never sed. No Python. PowerShell 5.1 scripts.

**Note codes** (`note & 0xff` = event, `note >> 8` = place):

| event | meaning | | place | meaning |
|---|---|---|---|---|
| 1 | paired | | 1 | Teleport-window-blocked place (siege, Kebaras, arena, 1:1, secret room, race, housing, quiz) |
| 2 | refused: not an Assist/Ringmaster | | 2 | secret-room lobby 151 |
| 3 | refused: already paired | | 3 | event world 120 |
| 4 | refused: town bot | | 4 | party-quest dungeon 210/220/230 |
| 5 | refused: same account | | 5 | guild house |
| 6 | refused: no answer in 30 s | | 6 | instance dungeon (incl. daily 245) |
| 7 | refused: role clash (main is a support) | | 7 | ticket world |
| 10 | summoned | | 8 | guild quest region |
| 11 | summon refused: cooldown | | 9 | layer ≠ 0 |
| 12 | summon refused: dead | | 10 | PvP area (RA_FIGHT / RA_PK) |
| 13 | summon refused: busy | | 11 | duel |
| 14 | summon refused: not paired | | | |
| 15 | summon refused: place | | | |
| 20 | came along | | | |
| 21 | left behind: place | | | |
| 22 | back in town (mark cleared) | | | |
| 30 | unpaired: the other side left | | | |
| 31 | unpaired: by request | | | |

## Review Focus

1. **The main logs out while the Assist is mid-summon or mid-come-along** (a REPLACE still queued): the Assist must not
   land in a restricted place, and the pair must be gone. Test: S4 unit rule + live list.
2. **Two mains try to pair the same support** (or a stranger sends ASSIST_BIND with someone's player id): only a mutual,
   in-window pair binds; the stranger gets "waiting" forever and no effect. Test: S2 rule test `PairMatch`.
3. **A level 120 Assist with a level 15 main**: the main's EXP is exactly what it would be solo-party-less. Test: S6
   rule test `AssistExpIncluded` with these numbers.
4. **The support's tab-side session drops (network) while the main stays**: the window shows Reconnecting, the hash
   relogin pairs again, the cooldown is unchanged. Test: C2 `reconnects with the kept hash`.
5. **The weekly hours run out mid-fight**: the brain stops healing and buffing but potions continue. Test: C4
   `stands by when hours are used up, pots stay on`.

---

## Part A: Server (outer worktree `Blouflash-worktrees/advance-assist`)

Setup (once, part of S1): `git worktree add ../Blouflash-worktrees/advance-assist -b advance-assist` from the outer
repo; robocopy `Source\` from the main checkout into it (`/E`, no junctions); `git init` a scratch repo inside the
worktree's `Source\` with one baseline commit; build with MSBuild `Source\all\all.sln` target WorldServer (Release,
Win32), output `Output\WorldServer\Release\WorldServer.exe`. Logs go to `Blouflash-worktrees\advance-assist-*.log`.

### Task S1: Pure rules + test host

**Files:**
- Create: `Source/WORLDSERVER/AssistRules.h` (header-only, no World includes)
- Create (outer repo, committed): `tools/assist-rules-test/AssistRulesTest.cpp`, `tools/assist-rules-test/Run.ps1`

**Interfaces (Produces):**
- `enum AssistEvent`, `enum AssistPlace` with the numbers above; `inline WORD AssistNote(BYTE event, BYTE place = 0)`.
- `inline bool AssistEligibleJob(int nJob)` — 3/10/20/28.
- `struct AssistPlaceFacts { DWORD worldId; int layer; bool teleportBlocked, secretLobby, eventWorld, partyQuest,
  guildHouse, instance, ticket, guildQuestRegion, pvpRegion, duel; }` and `inline BYTE AssistPlaceRefusal(const
  AssistPlaceFacts&)` — first match in table order, 0 = allowed. World ids 151, 120, 210/220/230 decided inside from
  `worldId`; the flags come from the World.
- `inline bool AssistExpIncluded(int assistLevel, int topRealLevel)` — `topRealLevel > 0 && abs(diff) <= 19`.
- `inline DWORD AssistCooldownLeftSec(DWORD endTick, DWORD now)` — wrap-safe (`(int)(endTick - now) > 0`), rounded up.
- `inline bool AssistComesAlong(bool sameWorldLayer, float distSq)` — other world/layer, or `distSq > 32*32`.
- `struct AssistPending { u_long idOther; BYTE role; DWORD tick; }` and `inline bool AssistPairMatch(u_long idA,
  const AssistPending& a, u_long idB, const AssistPending& b, DWORD now)` — `a.idOther == idB && b.idOther == idA &&
  a.role != b.role && now - a.tick <= 30000 && now - b.tick <= 30000`.

- [ ] Write `AssistRulesTest.cpp` (plain `main`, `CHECK(cond)` macro, exit code = failures) with cases: every eligible
  and a few ineligible jobs (1, 2, 4, 9, 11, 21, 29); each place flag alone gives its code and `{}` gives 0; worlds
  151/120/210/220/230; layer 1 → 9; `AssistExpIncluded(120,15)` false, `(34,15)` true, `(35,15)` false, `(15,34)`
  true, `(x,0)` false; cooldown left at end−1 ms = 1, at end = 0, across a `0xFFFFFF00` wrap; comes along at 32 m
  false, 32.1 m true, other world true; pair match both ways, same role false, 30 001 ms false, a stranger's one-sided
  request false.
- [ ] `Run.ps1`: finds `vcvars32.bat` under VS 2022, `cl /EHsc /I <Source\WORLDSERVER>`, runs, prints `PASS n` / exits 1.
- [ ] Run it, see it fail to compile (no header), write the header, run: `PASS`.
- [ ] Commit (outer worktree): `tools/assist-rules-test/*` + scratch-git commit of the header.

### Task S2: Pairing manager, packets, state snapshot, logout

**Files:**
- Create: `Source/WORLDSERVER/AssistMng.h/.cpp` (add both to `WORLDSERVER/WorldServer.vcxproj` + `.filters`)
- Modify: `Source/_Network/MsgHdr.h` (3 packet ids, 1 snapshot id), `Source/WORLDSERVER/DPSrvr.h/.cpp` (3 ON_MSG +
  handlers, next to Party Finder's), `Source/WORLDSERVER/User.h/.cpp` (`CUser::AddAssistState`, a hook in
  `CUserMng::DestroyPlayer` next to `CRunDungeonMng::OnLogout`), `Source/Neuz/DPClient.cpp` (skip 0x9A0A).

**Interfaces (Produces):** `extern CAssistMng g_AssistMng;` with
- `void OnBind(CUser* p, u_long idOther, BYTE role)`, `void OnUnbind(CUser* p)`, `void OnLogout(CUser* p)`;
- `CUser* GetSupportOf(CUser* pMain)`, `CUser* GetMainOf(CUser* pSupport)`, `bool IsSupport(CMover* p)` (paired
  support, any mover type safe), `bool IsPairedMain(CMover* p)`;
- `void SendState(CUser* p, WORD note)` (to one side) and `void SendBoth(pair, WORD note)`;
- `bool RateOk(CUser* p)` (1/s, `GetTickCount`);
- log line per pair/unpair/summon/refusal via `Error("ASSIST ...")` with accounts + character names.
- Pair record: main id, support id, `withMain`, `expectMove` (S4), and pending map `u_long → AssistPending`.

- [ ] Add rule-level cases already covered by S1 (`AssistPairMatch`); no new test host case here.
- [ ] Implement: refusals in order class (2) → town bot either side (4) → already paired (3) → same account
  (`m_playAccount.lpszAccount`, `_stricmp`) (5) → role clash (7); pending entries older than 30 s answered with 6 when
  the other side's request comes late. At pairing, set `withMain` when same world + layer 0 rule + within 64 m.
- [ ] Build World (log `advance-assist-s2-build.log`): `0 error(s)`.
- [ ] Commit (scratch git).

### Task S3: Summon, place check, cooldown, settings, GM commands

**Files:** `AssistMng.cpp` (summon + `CanAssistBeHere`), `WORLDSERVER/WorldServer.cpp` (ini line in `Script()`),
`_Interface/FuncTextCmd.cpp` (2 commands before the "open" stop, ~line 5329).

**Interfaces (Produces):** `BYTE CAssistMng::CanAssistBeHere(CUser* pMain)` (fills `AssistPlaceFacts` from
`TeleportWindowBlockedHere`, `IsGuildHouse`, `CInstanceDungeonHelper::IsInstanceDungeon`,
`CRunDungeonMng::IsRunWorld`, `CTicketProperty::IsTarget`, `prj.IsGuildQuestRegion`, `IsRegionAttr(RA_FIGHT|RA_PK)`,
duel state); `void OnSummon(CUser* pMain)`; `DWORD m_dwCooldownMin` (default 10); cooldown map
`std::map<std::string, DWORD>` keyed by lower-case account name, set for both accounts on success.

- [ ] Summon refusals in order: not paired 14 → cooldown 11 → dead either 12 → `GetSummonState` 1/3 of the support 13 →
  place 15|place<<8. Success: `REPLACE(..., REPLACE_FORCE, layer)` to the main's world/pos with y = 0 (ground), set
  `expectMove`, `withMain`, cooldown, note 10 to both.
- [ ] `/assistcooldown [min]` (`AUTH_ADMINISTRATOR`): shows or sets 0-1440; `/assistcdclear` (`AUTH_GAMEMASTER3`).
- [ ] `AssistSummonCooldownMin` read with the other custom ini lines; clamp 0-1440.
- [ ] Build: `0 error(s)`. Commit.

### Task S4: Coming along, mark clearing, no portals

**Files:** `_Common/World.cpp` (`CWorld::_replace`, both player branches: capture old world/layer/pos before the move,
call after), `_Common/Mover.cpp` (`ProcessRegion` portal skip for `g_AssistMng.IsSupport(this)`), `AssistMng.cpp`.

**Interfaces:** `void CAssistMng::OnPlayerReplaced(CUser* p, DWORD oldWorld, int oldLayer, const D3DXVECTOR3& oldPos)`.

- [ ] For a support: `expectMove` → clear it, keep the mark; otherwise clear `withMain`, note 22 when it landed in a
  town lodestar after death, else no note (just the state).
- [ ] For a main with the support marked: if `AssistComesAlong` → place check at the new spot → allowed and the support
  alive and not busy: REPLACE_FORCE there, `expectMove`, note 20; else note 21|place<<8, keep the mark.
- [ ] Ignore moves while either side is being destroyed (`m_dwDestroyTime`), and the login JOIN (not `_replace`).
- [ ] Build: `0 error(s)`. Commit.

### Task S5: No items, refused requests

**Files:** `WORLDSERVER/DPSrvr.cpp` (trade 6480/6543, mail 5272/5320, vendor 6827/7020, NPC shop 13504/13655/13784/13932,
guild bank 1455, bank 1171/1632/1755, party/friend/duel/guild invite handlers), `_Common/MoverActEvent.cpp` (party loot
member list ~2350, `DoLoot` 2576), `_Common/MoverEquip.cpp` (penya split ~2344), `_Common/Mover.cpp` (party quest items
~7549), `WORLDSERVER/AIPet.cpp` (~320), `WORLDSERVER/dpaccountclient.cpp` (giftbox ~44). Line numbers are the
research's; find each by the function name.

- [ ] One guard per path: `if( g_AssistMng.IsSupport( pUser ) ) { pUser->AddText( "An Assist can't ..." ); return; }`
  (or leave the support out of a member list). Requests to a support (trade, duel, friend, guild, party) are refused
  for the sender with "<name> is an Assist and can't accept that."; a party invite from the main or the main's party
  leader passes.
- [ ] Build: `0 error(s)`. Commit.

### Task S6: EXP fair gap

**Files:** `_Common/Mover.cpp` (`GetPartyMemberFind` 6117-6151, `AddExperienceKillMember` 6153-6238 incl. the `break` at
6216-6217, Contribution bonus ~6385), solo EXP path for a support.

- [ ] Two passes: `topReal` = max level of non-support members in range; a support joins only if
  `AssistExpIncluded(level, topReal)`; max level / reduce factor from real members. Excluded supports are out of
  member count, sums, points and the x2 test. `break` → `continue`. Full-party bonus subtracts excluded supports.
  A support gets no solo kill EXP.
- [ ] Build: `0 error(s)`. Commit.

### Task S7: Patch and exe on the branch

- [ ] Scratch git diff baseline..HEAD with `--src-prefix=a/Source/ --dst-prefix=b/Source/` →
  `patches/2026-12-02-advance-assist.patch` (outer worktree). Check: `git apply --check` against a clean copy of main
  Source (`--directory` not needed: paths start with `Source/`).
- [ ] Copy the built exe to `Program/7. World.exe`; record its CRC32 (first 8 hex, as earlier notes) in the deploy doc.
- [ ] Commit on outer `advance-assist`: patch, exe, tools test host.

---

## Part B: Client (FlyffWeb worktree)

### Task C1: Protocol

**Files:** Create `packages/protocol/src/world/assist.ts`; modify `packages/protocol/src/constants.ts`,
`world/readers.ts`, `world/types.ts`, `messages/world.ts`, `index.ts` (the Party Finder pattern); create
`packages/testkit/src/assist.ts`; test `packages/protocol/test/assist.test.ts`.

**Interfaces (Produces):**
- `PACKET_ASSIST_BIND = 0x8fff0170`, `PACKET_ASSIST_SUMMON = 0x8fff0171`, `PACKET_ASSIST_UNBIND = 0x8fff0172`,
  `SNAPSHOT_ASSIST_STATE = 0x9a0a`.
- `type AssistRole = 0 | 1`; `encodeAssistBind(otherPlayerId: number, role: AssistRole): Uint8Array`,
  `encodeAssistSummon(): Uint8Array`, `encodeAssistUnbind(): Uint8Array`.
- Message `AssistStateMessage = { type: 'assistState'; state: 0|1|2; role: AssistRole; mainPlayerId; supportPlayerId;
  withMain: boolean; cooldownLeftSec; cooldownTotalSec; note: number }`.
- `assistNoteEvent(note) = note & 0xff`, `assistNotePlace(note) = note >> 8`.
- Testkit: `assistStateSnapshot(objectId: number, s: Omit<AssistStateMessage, 'type'>): Uint8Array` and
  `readAssistPacket(body): { kind: 'bind', otherPlayerId, role } | { kind: 'summon' } | { kind: 'unbind' } | undefined`.

- [ ] Tests: bind bytes for `(0x01020304, 1)`; summon/unbind = header only; snapshot round trip with note `0x0615`
  (event 21, place 6).
- [ ] `WorldSession.sendAssistBind/sendAssistSummon/sendAssistUnbind` (`apps/client/src/world/WorldSession.ts`, next to
  the Party Finder sends).
- [ ] `npm test -w packages/protocol` (or the repo's vitest filter) PASS. Commit.

### Task C2: The hidden session

**Files:** Create `apps/client/src/world/assist/assistSession.ts`, `assistBody.ts`; test
`apps/client/test/assistSession.test.ts` (fakeChannel).

**Interfaces (Produces):**
- `eligibleAssists(characters: CharacterSummary[]): CharacterSummary[]` (jobs 3/10/20/28).
- `class AssistSession` ctor `(deps: { open: OpenChannel; certifierAddress: string; mainChannel: { serverId: number;
  channelId: number }; mainPlayerId: number; data: GameData; ground: () => Ground | undefined;
  onEvent: (e: AssistSessionEvent) => void })`.
- `login(account, password): Promise<{ kind: 'none' } | { kind: 'pick'; characters } | { kind: 'entered'; character }
  | { kind: 'error'; message }>` — 1 eligible enters at once; `pick(slot): Promise<void>`; `logout(): Promise<void>`
  (sends UNBIND, leaves, forgets the hash); `reconnect(): Promise<void>` (`LoginFlow.relogin(account, hash)`, same
  slot); `status: 'off' | 'connecting' | 'connected' | 'reconnecting'`; `body: AssistBody | undefined`.
- `AssistSessionEvent = { type: 'status' } | { type: 'state'; state: AssistStateMessage } | { type: 'party';
  request } | { type: 'ended'; message }`.
- `class AssistBody` — BotBody's browser twin: `world()`, `own()`, `self()`, `session`, `focus()`, `skillUse()`,
  `itemUse()`, `ownMover()`, `worldId()`, `step(role?)`, `walkTo(pos)`; terrain = `deps.ground()` (the main's, only
  stepped while in the main's world); views = `MoverViews` on a detached `Scene` with a box-only model and the page's
  motion loader (casting ends on real end frames); steps only own, main, party, monsters.
- Errors: wrong channel → "Your Assist must join your channel; it is full."; `alreadyConnected` → "This account is
  already logged in."; 0 eligible → "This account has no Assist or Ringmaster character." (then logs out).

- [ ] Tests: 0/1/2+ eligible; channel full message; already connected message; `reconnects with the kept hash` (the
  fake certifier sees the same hash, never the password); the password is in no `localStorage` key after login.
- [ ] Implement, run `npx vitest run apps/client/test/assistSession.test.ts` PASS. Commit.

### Task C3: Settings

**Files:** Create `apps/client/src/world/assist/assistSettings.ts`; test `apps/client/test/assistSettings.test.ts`.

**Interfaces (Produces):** `AssistSettings = { heal: { mainPct: number; partyPct: number; selfPct: number; skills:
number[] /* ≤2 */; resurrect: boolean; resurrectParty: boolean }; setups: [AssistSetup, AssistSetup, AssistSetup];
setup: 0|1|2; pots: { hpItem: number | null; hpPct: number; mpItem: number | null; mpPct: number } }`,
`AssistSetup = { skills: { skill: number; on: boolean; target: 'main' | 'party' | 'self' }[] }`;
`loadAssistSettings(storage, supportPlayerId)`, `saveAssistSettings(storage, supportPlayerId, s)`,
`defaultAssistSettings()` (heal 70/50/50, pots HP 50 / MP 30, resurrect on, party resurrect off).

- [ ] Tests: defaults; clamps 1-99; drops unknown fields and duplicate skills; >2 heal skills cut to 2; bad JSON →
  defaults. Implement. PASS. Commit.

### Task C4: Brain + driver

**Files:** Create `apps/client/src/world/assist/assistBrain.ts` (pure), `assistDriver.ts`; test
`apps/client/test/assistBrain.test.ts`.

**Interfaces:**
- Consumes: `pickPotion`, `skillReach`, `buffDue` (`world/autoplay`), `AssistSettings`.
- Produces: `pickAssistAction(view: AssistView, s: AssistSettings): AssistAction` with `AssistAction = { kind: 'pot';
  itemId } | { kind: 'cast'; skill; targetId; why: 'res' | 'heal' | 'buff' } | { kind: 'follow'; pos; fly } | { kind:
  'town' } | { kind: 'stand' }`; `AssistView` = own (hp/mp %, dead since, pos, flying), main, party members in range,
  known + ready skills, buffs per target, bag pots, `now`, `standBy: boolean`.
- `class AssistDriver` (`step(now)`): builds the view from the body + main's world, carries out the action
  (focus + skill use as `WorldScreen.autoPlayHooks` cast does; `walkTo`; revival to lodestar after 60 s), ticks the
  page's `autoPlayLimit` while active, raises notices once (out of potions, died, stands by).

- [ ] Tests: own death < 60 s stand, ≥ 60 s town; HP pot below %; res main before party; heal main before self before
  party lowest; skill order respected, disabled skipped, target Self/Party; follow > 4 m, fly when main flies;
  `stands by when hours are used up, pots stay on`; never an attack action.
- [ ] Implement. PASS. Commit.

### Task C5: The window and wiring

**Files:** Create `apps/client/src/hud/advanceAssist/advanceAssistWindow.ts`; modify `hud/applets.ts` (9014),
`hud/taskBar.ts` (Extras), `hud/ownIcons.ts` (+ icon), `WorldScreen.ts` (create on demand, step after Auto Play,
dispose with the world, notices to chat, party invite/accept rules, log out with the main), `style.css`; test
`apps/client/test/advanceAssistWindow.test.ts` (jsdom).

**Interfaces:** `AdvanceAssistWindow` deps `{ session(): AssistSession | undefined; login(account, password); pick(slot);
logout(); summon(); joinParty(); clearNotices(); settings…; now() }`; pages: login → picker → control (tabs Status,
Heal, Skills, Potions), V15 frame (`WindowFrame` + `TabPages`), phone scale as Auto Play's window.

- [ ] Tests: login page has no password value after submit; picker shows 2+; control shows countdown "Summon (9:59)"
  disabled while cooling and "Summon Assist" enabled at 0; Clear empties notices; Join My Party calls invite (main
  leads / no party) or shows "Ask your party leader to invite <name>." Implement. PASS.
- [ ] `npx tsc -p apps/client --noEmit` clean. Commit.

### Task C6: e2e

**Files:** modify `apps/client/e2e/worldHarness.ts` (per-connection scripts, per-account character lists, per-session
cache push/close); create `apps/client/e2e/advanceAssist.spec.ts`.

- [ ] Spec (both projects): Extras → Advance Assist → log in `helper` → picker (2) → pick → control window → paired
  snapshot → Summon disabled with countdown after a summoned snapshot → Join My Party sends MEMBERREQUEST → Log out
  sends UNBIND and closes the second connection. Existing autoPlay/partyFinder specs keep passing (owner runs them).
- [ ] Run once: `npx playwright test e2e/advanceAssist.spec.ts` (from `apps/client`). Commit.

---

## Part C: Deploy (Task D1)

- [ ] Outer `docs/2026-12-02-advance-assist-deploy.md`: what ships, `BB_AssistCooldown.ps1 -Minutes N [-WhatIf]`
  (writes/updates the `AssistSummonCooldownMin` line in `WorldServer.ini`, CRLF, backup), VM test list (pairing and
  each refusal, Summon + each place refusal, coming along via Blinkwing + Teleport window + death, items refused per
  path, EXP in/out of gap, cooldown across re-log, phone).
- [ ] VPS bundle in the usual style (UPDATE-STEPS, World exe + script + client dist), from the current live bundle.
- [ ] Hand-over note in the shared notes folder; memory note updated. No merge, no push.
