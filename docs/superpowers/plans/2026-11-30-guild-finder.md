# The Guild Window's V15 Look, Public Guilds and the Guild Finder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the guild window matches V15 on desktop and phone; a guild master can make the guild public; anyone can list
public guilds in a V15-style Guild Finder and join one without an invite; the Core enforces invites and V15's rules.

**Architecture:** the Public flag is a spare bit (`PF_PUBLIC_GUILD` 0x00010000) of the Rookie rank's rights, saved and
broadcast by V15's own rights path. The Core decides every join (a raw join needs a recent World-delivered invite; a
Finder join needs a public, open guild and an over wait). The World checks the master, records invites, serves the
list and applies V15's invite rules to Finder joins. The web client gets three client→World packets, one snapshot, a
check box on the Info tab and a `ResWindow` Guild Finder, the Party Finder's way.

**Tech Stack:** C++ (VS 2022, Release|Win32, `Source\all\all.sln`), TypeScript (Vite, vitest, Playwright Chromium).

**Spec:** `docs/superpowers/specs/2026-11-30-guild-finder-design.md` (this branch).

## Global Constraints

- FlyffWeb: worktree `C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\guild-finder`, branch `guild-finder` from
  main 6412ae0. `npm install`; `dist/assets` + `dist/basis` from main's checkout by `robocopy /E /XJ` (never a junction).
- Outer repo: worktree `C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash-worktrees\guild-finder`, branch `guild-finder`
  from main cad2d7b; a robocopy of main's `Source` (`/XD Release Debug .vs ipch x64`, no .obj/.pch/.pdb) with a scratch
  git; one patch `patches/2026-11-30-guild-finder.patch` (`-text` in `.gitattributes`) that passes `git apply --check`
  on main `Source`. Legacy files are CP949 with mixed CRLF/LF: edit them with the byte-safe helper (match `\n` as
  `\r?\n`, write the matched ending, ASCII additions only), as the Party Finder did.
- Ids (free on main 2026-11-30):
  - client → World: `PACKETTYPE_GUILD_PUBLIC` **0x8FFF0146** (`BYTE` 1/0), `PACKETTYPE_GUILD_FINDER` **0x8FFF0147**
    (empty), `PACKETTYPE_GUILD_FINDER_JOIN` **0x8FFF0148** (`u_long` guild id);
  - World → Core: `PACKETTYPE_GUILD_PUBLIC_CORE` **0x8FFF0149** (`u_long` guild, `u_long` master, `BYTE`),
    `PACKETTYPE_GUILD_INVITE_CORE` **0x8FFF014A** (`u_long` guild, `u_long` player),
    `PACKETTYPE_GUILD_FINDER_JOIN_CORE` **0x8FFF014B** (`u_long` guild, `u_long` player);
  - World → client snapshot `SNAPSHOTTYPE_GUILD_FINDER` **0x9A04**: `BYTE` count, then per guild `u_long` id, name
    (`WriteString`), `LONG` level, `BYTE` members, `BYTE` cap, master's name (`WriteString`);
  - the flag bit `PF_PUBLIC_GUILD` **0x00010000** in `m_adwPower[GUD_ROOKIE]` (`_Common/guild.h`, with the PF_ list);
  - applet `GUILD_FINDER` **9012**, Start → Community → "Guild Finder" after "Party Finder", the Guild applet's own
    icon (`APPLETS`' APP_GUILD entry), as the Party Finder uses the Party applet's.
- Exact lines: "That guild is no longer open." (World refusals), "Leave your guild first.", "You can join a guild again
  in N hours." (N = hours left, rounded up), "No public guilds right now.", check box label "Public guild", window title
  "Guild Finder". V15's own TIDs where V15 refuses (`IsInviteAbleGuild`'s three, `TID_GAME_BATTLE_NOTGUILD`,
  `TID_GAME_GUILDNOTINCLUDE`, `TID_GAME_COMOVERMEMBER`, `TID_GAME_GUILDWARNOINVATE`, `TID_GAME_COMHAVECOM`).
- Invite records 180 000 ms, per (player, guild), all of the player's records gone on a join. List at most 50, highest
  level first, then most members. 2 000 ms waits, one for lists and one for joins.
- Only the guild master toggles, not during a guild war. The Core keeps the bit through `OnGuildAuthority`.
- No convert. No personal details in commits. Desktop + phone (`(max-width: 1600px) and (pointer: coarse)`); Chromium
  tests only.

## Review Focus

1. **The master saves the ranks' rights in the Appellation tab** (Neuz or web, which don't know the bit): the guild
   stays public — Task 3 (Core keeps the bit) and Task 4 (the client's draft carries it).
2. **A guild fills, closes, goes to war or signs up for Siege between the list and the press**: "That guild is no
   longer open." and a fresh list — Task 3 (World) and Task 5 (client).
3. **A player who left yesterday** tries a Finder join: "You can join a guild again in N hours." — Task 3.
4. **A normal invite still works**, including the fast accept — the record goes to the Core before `AddGuildInvite`.
5. **The phone**: the guild window and the Finder whole above the task bar, rows a finger can hit — Tasks 1 and 6.

---

### Task 1: The guild window in the V15 look

**Files:** `apps/client/src/world/hud/guild/guildWindow.ts`, `guildDialogs.ts`, `apps/client/src/style.css`;
tests `apps/client/test/guildWindow.test.ts` (and whichever guild test files cover what changes); a throwaway picture
spec (not committed).

- [ ] **Step 1:** FlyffWeb worktree setup (Global Constraints). Before pictures of all five tabs, desktop + phone, with a
  guild of 6 members (online/offline, several ranks), from a throwaway spec on the world harness (as `e2e/guild.spec.ts`
  sets up a guild) into the notes folder `guild-window/before`.
- [ ] **Step 2:** compare with V15: `_Interface/WndGuild.cpp`, `WndGuildTabInfo.cpp`, `WndGuildTabMember.cpp`,
  `WndGuildTabApp.cpp`, `WndGuildTabWar.cpp`, `WndGuildTabPower.cpp`, the resdata.inc entries in the spec, and the
  shared control code (`WndControl.cpp` CWndStatic/CWndTabCtrl/CWndListBox, `ITheme.cpp` RenderGauge/RenderWndButton).
  Write the list of differences (place, what V15 does, what the web does) into `docs/2026-11-30-guild-window.md`.
- [ ] **Step 3:** for each difference: a failing unit test that pins the V15 value (rects, classes, colours, text,
  picture names), then the fix, as the party window's (`partyWindow.test.ts` "the V15 look" tests). The shared helpers
  are `editTiles`, `tabStrip`, `Gauge`, `.hud-res-static` statics. Phone: fitted as now, whole above the task bar.
- [ ] **Step 4:** `npx vitest run apps/client/test/guild*.test.ts` → PASS; `npm run typecheck` → clean;
  `E2E_CLIENT_PORT=5203 npx playwright test e2e/guild.spec.ts --project=chromium --project=phone` → PASS. After
  pictures into `guild-window/after`.
- [ ] **Step 5:** commit `fix(guild): the guild window in the V15 look`.

### Task 2: Server definitions, the Core's guild state

**Files:** `Source/_Network/MsgHdr.h` (ids above), `Source/_Common/guild.h` (`PF_PUBLIC_GUILD`), new
`Source/CORESERVER/GuildFinder.h` (header-only, as `PartyFinder.h`).

**Interfaces — Produces:** `class CGuildFinderCore { static Instance(); void AddInvite( u_long idGuild, u_long idPlayer );
BOOL TakeInvite( u_long idGuild, u_long idPlayer ); }` — map keyed `(idPlayer, idGuild)` → tick; a sweep past 1024
records; `TakeInvite` erases all of the player's records on success. Called under `g_GuildMng.m_AddRemoveLock`.

- [ ] **Step 1:** outer worktree + Source copy + scratch git (Global Constraints).
- [ ] **Step 2:** the three edits.
- [ ] **Step 3:** commit in the scratch git `T2: guild finder ids, PF_PUBLIC_GUILD, the Core's invite records`.

### Task 3: Core and World

**Files:** `CORESERVER/DPCoreSrvr.h/.cpp`, `CORESERVER/DPCacheSrvr.cpp`; `WORLDSERVER/DPSrvr.h/.cpp`,
`WORLDSERVER/DPCoreClient.h/.cpp`, `WORLDSERVER/User.h/.cpp`; `Neuz/DPClient.cpp` (skip 0x9A04's body if it ever comes:
Neuz never asks, so only if trivial).

**Interfaces:** Consumes Task 2. Produces the packets and snapshot of Global Constraints.

- [ ] **Step 1: Core, the flag** — `CDPCoreSrvr::OnGuildPublic` (0x8FFF0149): guild exists, `IsMaster( idMaster )`, not
  `GetWar()` → set/clear the bit in `m_adwPower[GUD_ROOKIE]`, then V15's `SendGuildAuthority( idGuild, m_adwPower )` and
  `g_dpDatabaseClient.SendGuildAuthority( idGuild, m_adwPower )`.
- [ ] **Step 2: Core, keep the bit** — in `CDPCacheSrvr::OnGuildAuthority`, before the `memcpy`, keep
  `m_adwPower[GUD_ROOKIE] & PF_PUBLIC_GUILD` and put it back into the copied array.
- [ ] **Step 3: Core, invites** — `OnGuildInvite` (0x8FFF014A): `AddInvite`. In `CDPCacheSrvr::OnAddGuildMember`, after
  the guild lookup under `Lock2`: `if( !TakeInvite( pGuild->m_idGuild, pPlayer->uKey ) )` refuse with
  `SendDefinedText( TID_GAME_COMNOEXCOM, ...)` to the player and return. Move V15's add body (from `CGuildMember*
  pMember = new ...` to the member loop) into `CDPCacheSrvr::AddGuildMember( CGuild*, CPlayer*, GUILD_MEMBER_INFO&,
  u_long idInviter )`, called from both paths.
- [ ] **Step 4: Core, Finder joins** — `CDPCoreSrvr::OnGuildFinderJoin` (0x8FFF014B), player lock then guild lock as
  `OnAddGuildMember`: refuse, with V15's TIDs to the player, when the guild is missing or not public
  (`TID_GAME_COMNOEXCOM`), the wait isn't over (`TID_GAME_GUILDNOTINCLUDE`), at war (`TID_GAME_GUILDWARNOINVATE`), the
  player is in a guild (`TID_GAME_COMHAVECOM`), full (`TID_GAME_COMOVERMEMBER`); else `info.idPlayer` = player,
  `info.nMultiNo` = `m_uIdofMulti`, and `AddGuildMember( pGuild, pPlayer, info, pGuild->m_idMaster )`.
- [ ] **Step 5: World** — `OnGuildPublic` (0x8FFF0146): the user's guild master → `SendGuildPublic`. In
  `InviteCompany`, immediately before `AddGuildInvite`: `g_DPCoreClient.SendGuildInvite( guildId, invitedId )`.
  Factor `IsInviteAbleGuild`'s three guild checks into `BOOL IsGuildTakingMembers( CGuild* pGuild, CUser* pTell )`
  (`pTell` NULL: no line) used by both. `OnGuildFinder` (0x8FFF0147, list wait) → `AddGuildFinder` snapshot from
  `g_GuildMng` (public, `!GetWar()`, under `GetMaxMemberSize()`, `IsGuildTakingMembers( g, NULL )`), sorted, capped.
  `OnGuildFinderJoin` (0x8FFF0148, join wait): in a guild → "Leave your guild first."; guild gone/not public/at war/full/
  not taking members → "That guild is no longer open." and a fresh list (`IsGuildTakingMembers( g, NULL )` for the
  list; with the user for V15's own line when it is one of the three); `m_nDuel > 0` → "That guild is no longer open.";
  `IsAttackMode()` → `TID_GAME_BATTLE_NOTGUILD`; `m_tGuildMember` in the future → "You can join a guild again in N
  hours."; else reset the list wait and `SendGuildFinderJoin`.
- [ ] **Step 6:** build `MSBuild all.sln -t:CoreServer;WorldServer -p:Configuration=Release -p:Platform=Win32 -m`
  (background). Expected: 0 errors, no new warnings.
- [ ] **Step 7:** patch from the scratch git (`--src-prefix=a/Source/ --dst-prefix=b/Source/`), `git apply --check` on
  main `Source` → OK; exes into `Program/7. World.exe`, `Program/4. Core.exe` (`git add -f`); commit
  `feat(guild-finder): public guilds and the Guild Finder, World and Core`.

### Task 4: Client protocol, the Public guild check box

**Files:** create `packages/protocol/src/world/guildFinder.ts` (registered as `partyFinder.ts` is), testkit
`packages/testkit/src/guildFinder.ts`; `WorldSession.ts`, `world/guild/guildRules.ts`, `world/guild/guildHud.ts`,
`world/hud/guild/guildWindow.ts`, `style.css`. Tests: `packages/protocol/test/guildFinder.test.ts`,
`apps/client/test/guildWindow.test.ts`, the guildHud test.

**Interfaces — Produces:** `encodeGuildPublic(isPublic: boolean)`, `encodeGuildFinder()`, `encodeGuildFinderJoin(guildId:
number)`; message `{ type: 'guildFinderList'; guilds: GuildFinderEntry[] }`, `GuildFinderEntry = { guildId, name, level,
members, cap, masterName }`; pretend-server packets `guildPublicSet`, `guildFinderAsk`, `guildFinderJoin`; testkit
`writeGuildFinderList(objectId, guilds)`; `WorldSession.sendGuildPublic / sendGuildFinder / sendGuildFinderJoin`;
`guildRules.PF_PUBLIC_GUILD = 0x10000` and `isPublicGuild(power: readonly number[]): boolean` (Rookie's bit);
`GuildWindow.onPublic: (isPublic: boolean) => void`.

- [ ] **Step 1: tests** — protocol round trips (ids, bodies, a list of 2 guilds with names, an empty list);
  `isPublicGuild([0xff,0,0,0,0x10000])` true, `[...,0]` false; the check box `[data-check="public-guild"]` on the Info
  page at left 12, top 284, label "Public guild", `aria-checked` from the guild's Rookie bit; the master's press calls
  `onPublic(true)`; a member's press shows V15's master-only line and no packet; the Appellation draft sent by
  `encodeGuildAuthority` keeps the Rookie bit.
- [ ] **Step 2:** run the three test files → FAIL (missing exports).
- [ ] **Step 3:** implement (`sixFrameButton(…'ButtCheck.bmp', 14, { left: 12, top: 284, width: 130, height: 16 }…)`).
- [ ] **Step 4:** tests → PASS; `npm run typecheck` → clean. Commit
  `feat(guild-finder): packets and the Public guild check box`.

### Task 5: The Guild Finder window

**Files:** create `apps/client/src/world/hud/guild/guildFinderWindow.ts`; `applets.ts` (9012), `taskBar.ts` (Community
folder, window `'guildFinder'`), `WorldScreen.ts`, `guildHud.ts` (owns it; the list from `guildFinderList`; a join that
makes the own guild closes it), `openWindows.ts` (the phone's buttons stand aside: add it to the `party` mark's
selector, or a `guild-finder` mark with the same phone rule), `style.css`. Test `apps/client/test/guildFinderWindow.test.ts`;
`hud.test.ts` if an own picture is added.

**Interfaces — Produces:** `class GuildFinderWindow { constructor(art, host: GuildFinderHost, doc?); readonly window:
ResWindow; toggle(); close(); setList(guilds: GuildFinderEntry[]); get joinPending(): boolean }`,
`interface GuildFinderHost { ask(): void; join(guildId: number): void; inGuild(): boolean; say(text: string): void }`.

- [ ] **Step 1: tests** — opening asks once; rows: name, level, "12/40", master; empty: "No public guilds right now.";
  click chooses, Join joins, double click joins; in a guild: "Leave your guild first." and no join; Refresh asks; Join
  and Refresh are both `hud-picture-button`s of 72 x 20 (Join `ui/buttjoin.png`, the Party Finder's).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement as `partyFinderWindow.ts` (columns Guild, Level, Members, Master).
- [ ] **Step 4:** tests + `hud.test.ts`, `mobileTools.test.ts` → PASS; typecheck. Commit
  `feat(guild-finder): the V15 Guild Finder, Start -> Community`.

### Task 6: End-to-end, desktop and phone

- [ ] **Step 1:** `apps/client/e2e/guildFinder.spec.ts`: Start → Community → Guild Finder sends `GUILD_FINDER`; the
  harness lists one guild; Join sends `GUILD_FINDER_JOIN`; the harness's guild data for the player closes the Finder and
  fills the guild window; the master's check box sends `GUILD_PUBLIC` 1 and the harness's rights update ticks it; a
  member's press shows the line; phone: the Finder whole above the task bar, rows ≥ 30 px, `.hud-attack` hidden.
- [ ] **Step 2:** `E2E_CLIENT_PORT=5203 npx playwright test e2e/guildFinder.spec.ts e2e/guild.spec.ts
  --project=chromium --project=phone` (background) → PASS. Pictures (Finder, Info tab) into `guild-finder/`.
- [ ] **Step 3:** full `npx vitest run` → PASS. Commit `test(guild-finder): e2e on desktop and phone`.

### Task 7: Deploy notes, review, memory

- [ ] **Step 1:** outer `docs/2026-11-30-guild-finder-deploy.md` (exes, sizes, SHA-256, World and Core together, VPS
  steps, the owner's VM list from the spec's Testing); FlyffWeb `docs/2026-11-30-guild-finder.md` hand-over.
- [ ] **Step 2:** final whole-branch review (fresh reviewer), one fix pass.
- [ ] **Step 3:** memory note + MEMORY.md line; notes folder copies. Commit both repos. Nothing merged or pushed.
