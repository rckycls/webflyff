# Public parties and the Party Finder (CUSTOM) — design

The owner, 2026-11-30: "make an option to make parties public like a checkbox for private/public toggle? Then create a
new feature which is a party finder where people can find public parties and join themselves without getting an
invite? Of course make it still a v15 theme." Desktop and phone.

## Why

Players should be able to find a group without knowing anyone. A leader opens the party to anyone; a player looking for
a group sees the open parties and joins one straight away, with no invite and no waiting for the leader.

## Owner's answers

- Approach: **the server checks every join** (not "list only"). "Private" must really mean private.
- A player the leader kicked can't rejoin the same party from the Finder (an invite still works).
- Confirmed: only parties of **2 or more** are listed (V15 forms a party when the first invite is accepted and ends it
  below 2); a lone player can't advertise. New World **and** Core server builds are expected.

## What the V15 server does today (the facts this rests on)

- A join is the client's `PACKETTYPE_ADDPARTYMEMBER` (leader's id, level, job, sex; then its own), which the Cache
  server forwards to the Core (`CACHESERVER/DPCacheSrvr.cpp:113`). `CDPCacheSrvr::OnAddPartyMember`
  (`CORESERVER/DPCacheSrvr.cpp:790-866`) never checks that an invite was sent: a modified client can push itself into
  any party. Invites live only in the World (`CDPSrvr::InviteParty`, `WORLDSERVER/DPSrvr.cpp:7786`).
- The Core sends every party change to every World (`SendAddPartyMember` → `DPID_ALLPLAYERS`), so each World holds all
  parties in its `g_PartyMng`.
- A party is deleted when it drops below 2 members (`OnRemovePartyMember`).
- The town bots only send ADDPARTYMEMBER after a real invite from their party's leader (`apps/townbots/src/
  controller.ts:699-704`), so an invite check does not touch them.

## Approaches

1. **The server checks joins (picked).** The Core keeps each party's Public flag and a short record of each invite the
   World delivers. A join is accepted when it matches a recent invite, or when the party is public and not full.
   Closes today's force-join hole. Needs World + Core patches and builds (the Cache is untouched).
2. **List only.** The World keeps the flag and serves the list; joining uses today's unchecked ADDPARTYMEMBER. World
   only, quicker, but "Private" is a label: a modified client can still join any party. Rejected: it works against
   the point of a Private setting.
3. **Ask the leader** (a join request the leader accepts). Dropped: the owner asked for joining without an invite.

## Server (outer repo: Core + World; `_Common` where shared)

Branch `party-finder` in `Blouflash-worktrees/party-finder` from main `d978da6`; one patch
`patches/2026-11-30-party-finder.patch` that applies to main `Source` as is (`git apply --check`) and stacks with the
other patches in flight.

New packets (custom range; the builder checks every id is free on main and the open branches: 0x8FFF0101-0105, 0110,
0120, 0130 are taken):

| Packet | Way | Body |
|---|---|---|
| `PARTY_PUBLIC` 0x8FFF0140 | web client → World | `BYTE` 1 public, 0 private |
| `PARTY_FINDER` 0x8FFF0141 | web client → World | empty: asks for the list |
| `PARTY_FINDER_JOIN` 0x8FFF0142 | web client → World | `u_long` the party id, `u_long` its leader's player id |
| snapshot `PARTY_PUBLIC` 0x9A02 | World → web client | `BYTE` the own party's flag |
| snapshot `PARTY_FINDER` 0x9A03 | World → web client | the list (below) |
| `PARTY_PUBLIC_CORE` 0x8FFF0143, `PARTY_INVITE_CORE` 0x8FFF0144, `PARTY_FINDER_JOIN_CORE` 0x8FFF0145 | World ↔ Core | the plan's bodies (a World → Core path like `CDPCoreSrvr::OnGCAddParty`, `CORESERVER/DPCoreSrvr.cpp:2247`) |

(World → web client messages are snapshots under the player's own id, as Craft Card's answer 0x9A01. Ids fixed in the
plan, `docs/superpowers/plans/2026-11-30-party-finder.md`.)

**The flag.** `CParty` (`_Common/party.h`, shared) gets `BOOL m_bPublic`, FALSE for every new party. Only the leader
may change it, not during a party duel. Path: the leader's `PARTY_PUBLIC` → World (checks leader and duel) → Core
(sets it, the authority) → every World (sets its copy) → `PARTY_PUBLIC_STATE` to that party's members on the World.
A member also gets `PARTY_PUBLIC_STATE` when it joins a party and when it logs in into one, so every member's
checkbox shows the current setting. The flag stays through a leader change and goes with the party.

**Invites.** When the World delivers an invite (`InviteParty` → `AddPartyRequest`), it tells the Core
"leader L invited member M". The Core keeps one record per member: (leader, time), valid **3 minutes**, used up by the
join it allows.

**Joins by invite** (`CDPCacheSrvr::OnAddPartyMember`, the client's raw ADDPARTYMEMBER, before anything else changes):
accepted only with a recent invite record from this leader to this member, then V15's code as it is (add, or make a
new party). Without one: refused, nothing changes. A raw ADDPARTYMEMBER never joins a public party.

**Joins from the Finder** go through the World, so they obey the rules V15 puts on invites (builder check, 2026-11-30;
my call). `PARTY_FINDER_JOIN` → the World refuses, with V15's own line where it has one, when `InviteParty`
(`WORLDSERVER/DPSrvr.cpp:7786-7838`) would refuse an invite between this leader and this joiner: either in the Guild
Siege world, the joiner in a 1v1 guild combat, either in a duel, the joiner in battle (`TID_GAME_BATTLE_NOTPARTY`);
also when the joiner is already in a party ("Leave your party first."). Otherwise the World asks the Core, which
accepts only when the party exists, the given leader **is** its leader, it is **public**, under
`MAX_PTMEMBER_SIZE_SPECIAL` (8), not in a party duel, and the joiner is in no party (V15's add branch, the same
broadcasts); else it changes nothing and the **joiner** gets "That party is no longer open." (a new party error code
the web client turns into that line).

A new party (the leader in no party) always needs an invite.

**Kicked players stay out** (owner, 2026-11-30: "No, keep them out"). When a leader removes another member
(`CDPCacheSrvr::OnRemovePartyMember` with the sender not the member), the Core notes that player on the party, for the
rest of the party's life (the note goes with the party; a Core restart ends every party anyway). A Finder join by a
noted player is refused with the line "You were removed from that party." The leader can still invite them back; a join
by invite clears the note. A player who left by themselves is not noted and may rejoin from the Finder. The list still
shows the party to a kicked player (only the Core knows the notes).

**The list.** `PARTY_FINDER` from a web client → the World answers from its own `g_PartyMng`: at most 50 parties that
are public, under 8 members, not in a party duel and whose leader is not in the Guild Siege world or a duel (a join
would be refused), each with the party id, the leader's player id, name, level, job and
sex, the member count, the party level, its kind (0 normal, 1 advanced) and its name. One request per 2 seconds per
player; more are ignored. Names, levels and jobs from `CPlayerDataCenter`.

The World and the Core must go out **together**: a new Core without the World's invite records would refuse every
invite.

## Web client (FlyffWeb, branch `party-finder` from `party-window`)

**Party window.** A V15 check box (`ButtCheck.bmp`, six frames, as the Option window's `sixFrameButton`) "Public
party" at (190, 94)-(308, 110), under the EXP Share radios, where the window has room. It shows the party's flag from
`PARTY_PUBLIC_STATE`. The leader's press sends `PARTY_PUBLIC` and the box follows the echo, as the radios do. A member's
press gets V15's message box TID_DIAG_0008, as a member's radio press does. Out of a party: unchecked and disabled.

**The Party Finder window (new).** In the Teleport window's way (`ResWindow`, 448 x 336, `WndTile00` frame):

- a V15 list box (`WndEditTile00`) of the open parties, one row each: the party's name ("Party" for a normal one, the
  advanced party's name or "Advance Party"), the leader's name, the leader's level with its -M / -H mark, the leader's
  job, the members as "3/8" and the party level; headers in the window's group-box look (`WndEditTile200`, white);
- a row is chosen by a click / tap; a double click / double tap joins; a join sends `PARTY_FINDER_JOIN` (the party id
  and its leader's id);
- **Refresh** (V15's `ButtGwRefresh.bmp`) asks the list again; **Join** is a V15 plain text button (no picture:
  `CTheme::RenderWndButton`'s rings and gradient, as the party window's 10 px button);
- a line under the list: how many parties are open, or "No public parties right now.";
- Join while in a party: the line "Leave your party first." and nothing is sent. A refused join: "That party is no
  longer open." and the list is asked again. A join that works: the window closes and the party window shows the new
  party as after an invite.
- The list is asked when the window opens and on Refresh, not on a timer.

**Opening it.** Start → Community → "Party Finder" (after Party, Guild), applet `PARTY_FINDER` 9011 (9010 is the Quiz).

**Phone.** The same window fitted as the Teleport window is on a phone: whole on the screen, above the task bar, rows
tall enough for a finger, the same buttons.

## Testing

- Server: both exes build (VS 2022, Release|Win32) with no new warnings; `git apply --check` on main `Source`.
- Client: unit tests for the packets, the check box and the window; e2e on desktop and phone against the pretend world
  server (the harness answers `PARTY_FINDER` and `PARTY_FINDER_JOIN`, and echoes `PARTY_PUBLIC`).
- Live: in the Hyper-V VM (World + Core + gateway), two web clients: public join works, private join is refused, a
  normal invite still works, the town bots still party.

## Non-goals

- Lone players in the list; level ranges, search or filters; a leader's approval; a party description; Neuz (PC client)
  windows. Neuz players keep normal invites, which still work.
- No convert: every picture named here is converted already.

## Calls made after the builder check (2026-11-30)

- Finder joins go through the World with V15's invite rules (above); the raw ADDPARTYMEMBER is invite-only.
- The member count counts members who logged off: V15 keeps them in the party for 10 minutes
  (`CPartyMng::Worker`, `_Common/party.cpp:1117-1121`) and they hold a place, so "3/8" and the cap agree.
- The Start menu line uses the Party applet's own icon (`Icon_Troupe.dds`).

## Left to the builder

- The internal packet ids and bodies, where the World sends the flag at join and login, and the list's order.
- The window's exact rects, column widths and the phone CSS.
- How the e2e harness and the Start menu tests are updated.
