# Advance Assist System (CUSTOM) — design

The owner, 2026-12-02 (relayed by a parent session): after logging in the main character, the player opens an
**Advance Assist System** window, enters a **support account's** ID and password, picks an Assist or Ringmaster
character on it, and that character then plays as the main's support (follow, heal, buff, resurrect, potions,
skills by priority), run from the main's interface, **with no second game window**. A Summon brings it to the main,
on a long server-enforced cooldown. While it supports, it can't receive items, and it earns EXP only within the party
level gap.

## Why

A player gets a dedicated support at their side without multi-boxing two windows. And the server makes sure that this
sanctioned duo is not a new way to launder items, to teleport for free or to double EXP.

## Owner's answers (as decided, 2026-12-02)

- **The Assist's brain runs in the game tab.** A second, hidden connection inside the same browser tab plays the
  support character. There is no server-side bot service, and it stops when the tab closes, as the main does.
- **Teleports: comes along free.** When the main changes map or teleports, the World moves a summoned Assist with it,
  at no cooldown, when the new place allows Assists. Elsewhere it stays behind and the window says why.
- **Summon cooldown: 10 minutes by default.** The owner picked it over my suggested 30. It can be changed later.
- **EXP: "fair gap, no free x2".**
  - Within 19 levels of the highest real (non-Assist) member in range, the Assist is a normal party member: the
    party gets the party x2 and the usual split, so at equal levels each gets about its solo EXP.
  - Outside that gap, the Assist counts for nothing: it gets no EXP, and the main and party get exactly what they
    would get without it.
- **Party boss dungeons: kept out** (Ominous, Dreadful Cave, Rustia, and every instance dungeon). The Assist waits
  outside and comes along again, free, when the main comes out.
- **Weekly Auto Play hours: counted on the main's account**, as Support mode's time is (section 9).
- Then: **"Yes, build it."**
- From the spec:
  - Only Assist or Ringmaster characters can be support characters, and the server validates the class.
  - 0 eligible characters: refuse with a notice. 1: select it automatically. 2 or more: show a picker.
  - The control window has Join My Party, party and connection status, skills with priorities and on/off, Heal with
    HP thresholds (main first), auto Resurrect, auto HP/MP items with separate thresholds, Summon, login/logout and
    Clear notifications.
  - Summon is refused, with a reason, in arenas and PvP, restricted dungeons, daily dungeons, sieges, events and
    anywhere summoning is restricted.
  - The cooldown is enforced by the server. Logging out, reconnecting, changing characters or reopening the window
    never resets it.

## What exists today (the facts this rests on)

Full notes with file:line citations: shared notes folder, `advance-assist-client-research.md` and
`advance-assist-server-research.md`.

**Client (FlyffWeb)**

- `LoginFlow` and `WorldSession` use no page globals, so a second pair can run in the page.
  - It shares the page's WebSocket channel opener and certifier address.
  - The lobby's own flow is reused by Reconnect, so the Assist needs its own `LoginFlow`.
  - `LoginFlow.relogin(account, passwordHash)` already reconnects with a password **hash** kept in memory.
- `apps/townbots` runs headless sessions with the client's own world code (`BotBody`).
  - Its Node-only parts are disk assets/terrain, the `ws` link and `process.env`. Everything else, including
    `HeadlessLobby` and the townbots Auto Play hooks, is plain client code.
  - The browser's terrain is `WorldScreen.ground`, which is streamed around the main. A hidden session in the same
    world and layer can share it.
- Auto Play's Support mode (`world/autoplay/support.ts`) has pieces we reuse:
  - follow, heal partner/self, keep up to 8 buffs on the partner, resurrect;
  - party-skill reach (`skillReach`);
  - pure potion picking (`potions.ts`).

  Its stop rules ("partner gone", "left the area", whispers) are wrong for an Assist.
- Party: the main invites with `sendPartyMemberRequest`, and the invitee accepts with `sendAddPartyMember`.
- Custom packets are free from `0x8FFF0170` and snapshots from `0x9A0A`. Applet id `9014` is free.

**Server (World)**

- Every move of a player goes through `CMover::Replace` (queued) and `CWorld::_replace` (applied), the one choke
  point. A same-world/layer move becomes SETPOS; another world or layer becomes REPLACE.
- Ready-made checks:
  - `TeleportWindowBlockedHere` / `TeleportWindowBusy` (Teleport window);
  - `GetSummonState` (trading, dead, shop, fighting, flying, duel);
  - `IsInstanceDungeon`, `CRunDungeonMng::IsRunWorld`, `IsGuildHouse`, `IsGuildQuestRegion`, and the region flags
    `RA_FIGHT` / `RA_PK`.
- Items and penya enter a bag through many paths (trade, mail, party loot, penya split, pickup, pet pickup, vendor,
  NPC shops, banks, guild bank). Most use `CreateItem`, but trade and banks don't. One guard per path is needed.
- **ITEM_SEND_TBL deliveries** (web shop, admin "Send items", codes) are made by the **Database server at login**,
  before the World loads the character. There is no in-game delivery, so nothing is delivered while an Assist is
  bound (it binds after login).
- Party EXP (`_Common/Mover.cpp`):
  - `GetPartyMemberFind` collects members within 64 m.
  - A member at or below (highest level − 20) gets nothing but still counts in the split and in the x2 test
    (`1 < nMemberSize`).
- Logout: the custom hooks in `CUserMng::DestroyPlayer` (`FlyPetsLogout`, `CRunDungeonMng::OnLogout`).
- Jobs: `JOB_ASSIST` 3, `JOB_RINGMASTER` 10, `JOB_RINGMASTER_MASTER` 20, `JOB_RINGMASTER_HERO` 28.

## Approaches

1. **Hidden second session in the game tab (picked by the owner).** The browser logs the support account in through
   the normal login path and plays it with the client's own world code (as the town bots do), sharing the main's
   loaded map. The World pairs the two characters and enforces every rule: class, pairing, summon, places,
   cooldown, items, EXP.
   - For: no server CPU, no password sent to any new service, reuse of the town bots' headless code.
   - Against: a little more phone CPU, and the Assist ends with the tab.
2. **A server service like the town bots.** It keeps running without the tab, but costs VPS CPU per Assist (about one
   core per 30), sends the password to a new service, and needs a control channel. Not picked.
3. **An AI companion inside the World (C++).** No client reuse, and by far the most C++. Dropped.

## How it works

### 1. Logging the Assist in (client)

- **Start → Extras → Advance Assist** (applet 9014, my call). The Extras folder keeps the last free top-level Start
  line, and it sits next to Teleport, Quiz and Dungeons. Desktop and phone, V15 look.
- **Login page**: Account, Password, **[Log in]**.
  - The account name is remembered per main character (my call); **the password never is**.
  - The password is hashed by `LoginFlow` for CERTIFY. Only that hash is kept, in memory only, so the Assist can
    reconnect after a drop the same way the main does. It is never written to storage or logs, and it is cleared at
    Log out or when the tab closes.
  - The Assist **never signs in to the website**: the site session cookie stays the main's.
- The hidden session:
  - It joins the **main's channel** (same server and channel). If that channel is missing or full: "Your Assist
    must join your channel; it is full."
  - The same account as the main is impossible (the certifier refuses `alreadyConnected`); this is reported as
    "This account is already logged in."
- **Character list**: only jobs 3, 10, 20 and 28 are eligible.
  - **0**: "This account has no Assist or Ringmaster character." The session logs out.
  - **1**: selected automatically.
  - **2 or more**: a picker with name, level and job.
- The World validates the class again when pairing (below).
- After it enters the world, the window turns into the **control window**, and the client sends the pairing
  requests from both sessions.
- The main logs out, goes back to character select, or closes the tab: the Assist logs out too.
- The main reconnects (auto reconnect): the Assist reconnects with its kept hash and pairs again. The cooldown is
  kept by the server.

### 2. Pairing (server, World only)

- **Both sides must ask, so nobody can pair a stranger's character.**
  - The main's session sends `ASSIST_BIND(supportPlayerId, role = main)`.
  - The support's session sends `ASSIST_BIND(mainPlayerId, role = support)`.
  - The World pairs them when both requests are on the same World process and both arrive within **30 s**.
- The World refuses the pairing (with a reason code) when:
  - the support's job isn't 3/10/20/28;
  - either character is a town bot (letter D / `IsTownBotAccount`);
  - either is already paired;
  - the main is itself a support;
  - both are on the same account.
- **One Assist per main, one main per Assist.**
- A pair ends when either side logs out (`CUserMng::DestroyPlayer`, next to the existing custom hooks) or sends
  `ASSIST_UNBIND`. The other side is told.
- The World writes one log line per pair, summon and refusal (accounts and characters), so a GM can audit abuse.

### 3. Summon (server)

The main presses **Summon Assist**. The World refuses with a reason code when any of these holds:

- not paired;
- the **cooldown** is running (below);
- the main or the Assist is dead;
- the Assist is busy (`GetSummonState` 1 or 3: trade/bank or own shop; it never has those, but the server checks);
- **the main's place doesn't allow Assists** (`CanAssistBeHere`, below).

Otherwise the Assist is moved (`REPLACE_FORCE`) to the main's world, position (on the ground) and layer, and the
cooldown starts.

**`CanAssistBeHere(main)`** refuses:

- everything the Teleport window refuses (`TeleportWindowBlockedHere`): guild siege 202, Kebaras, arena 208, 1:1
  guild war 241-244, secret rooms, rainbow race, housing, quiz 211;
- the secret-room lobby 151;
- the event world 120;
- party-quest dungeons 210/220/230;
- guild houses;
- **instance dungeons** (PartyDungeon.lua and the daily dungeon, 245);
- ticket worlds;
- guild quest regions;
- any layer other than 0;
- a main standing in an `RA_FIGHT` or `RA_PK` region (PvP areas inside normal maps);
- a main in a duel.

The main being in combat or flying does **not** block a summon: that is when an Assist is wanted. The Assist lands on
the ground below the main.

### 4. Coming along (server)

- A pair has a **"with the main"** mark.
  - It is set by a Summon, by coming along, and **at pairing when the Assist is already in the main's world and layer
    within 64 m of it** (my call: after a reconnect or a fresh login next to the main, no Summon is needed, and no
    free teleport comes of it).
  - It is cleared when the Assist moves on its own: death → return to town, a GM teleport, being put out of a place.
- In `CWorld::_replace`, after a **main** with the mark moves to **another world or layer, or more than 32 m in the
  same world** (my number: shorter moves are left to the walking follow), the World checks `CanAssistBeHere` at the
  new spot and the Assist's state.
  - If allowed: the Assist is moved there too. Note: "Your Assist came along." **No cooldown.**
  - If not: the Assist stays where it is and keeps the mark. Note: "Your Assist can't come here: <reason>." When
    the main next moves to a place that allows Assists, the Assist joins it there, still free.
- The main's own return to town after death also brings a marked Assist along.
- **A paired Assist never uses portals itself** (region portals are skipped for it). Dungeon doors and similar
  portals reach it only through coming along, which checks the place. So no route leads an Assist into a restricted
  place.

### 5. Cooldown (server)

- **10 minutes** by default.
  - Set by the line `AssistSummonCooldownMin 10` in `WorldServer.ini`, read at World start.
  - A GM changes it live with `/assistcooldown <minutes>` (admin letter P). Without a number, it shows the current
    value.
  - A deploy script `BB_AssistCooldown.ps1 -Minutes N` writes the ini line on the VPS.
- `/assistcdclear` (GM3) clears every running cooldown, for testing.
- **Admin panel: not built (a change from what I said when asking).** The panel has no way to reach the World
  without new database plumbing. If wanted later, it is a SQL settings row that the World reads.
- **Keyed by account, on both sides.**
  - A successful Summon starts the cooldown for the **main's account** and for the **Assist's account**.
  - A Summon is refused while either is cooling.
  - Logging out, reconnecting, changing the main's or the Assist's character, and reopening the window reset
    nothing.
- **Kept in the World's memory.** A World restart (maintenance) clears running cooldowns. This is accepted for
  10 minutes; persisting them would add Database-server and SQL work (the daily dungeon pattern).
- The World sends the seconds left with every state update. The window shows a countdown on the button, which stays
  disabled until the time is up.

### 6. No items while paired (server)

While paired, the World refuses every way an item or penya could get into the Assist's bag:

| Path | Guard |
|------|-------|
| Trade (either direction) | trade request and confirm refused: "An Assist can't trade." |
| Mail | taking an item or penya refused, before the DB deletes the mail |
| Party loot | the Assist is left out of the receivers |
| Party penya split | the Assist is left out of the split |
| Quest items given to the party | the Assist is left out |
| Ground pick-up, and its pet's pick-up | refused |
| Personal shops | buying refused, and opening its own shop refused |
| NPC shops (buy, sell, buyback, chips) | refused |
| Bank (take item or penya, bank to bank) | refused |
| Guild bank (take) | refused |
| Global giftbox | refused while paired (it stays for a normal login) |

The web shop, admin sends and code deliveries (ITEM_SEND_TBL) arrive only at a normal login, before pairing, so
nothing is delivered while paired.

The Assist can use its **own** items (potions, scrolls) and skills. It refuses every trade, duel, friend or party
request except a party invite from the main or the main's party leader.

### 7. EXP (server, "fair gap, no free x2")

In `GetPartyMemberFind`:

1. Find the highest level among the **non-Assist** members in range (`topReal`).
2. A paired Assist is a member only if `|assistLevel − topReal| ≤ 19`. Otherwise it is left out entirely: it gets no
   EXP and doesn't count in the member count, the level sums, the party points or the x2 test.
3. The highest level and the reduce factor come from real members only, so an Assist never raises the cutoff for
   anyone.

Also:

- A paired Assist with no real member in range gets nothing.
- A paired Assist never gets solo kill EXP. It never attacks, but the server checks.
- Two fixes that come with this:
  - the early `break` that would skip the rest of the attackers becomes `continue`;
  - the Contribution split's full-party bonus subtracts left-out Assists from the party size.

### 8. The control window (client)

- **Status** tab:
  - the Assist's name, level and job;
  - **Connected** / Reconnecting / Off;
  - **Party**: "In your party" or "Not in your party", with **[Join My Party]**;
  - **Place**: "With you", "Far away" or "Left behind: <reason>";
  - **[Summon Assist]**, with "Ready" or the time left, disabled while cooling or not paired;
  - **[Log out]**;
  - a **Notices** list (the last 20, newest first) with **[Clear]**. Important notices (died, out of potions, summon
    refused, left behind) also show as a line in the main's chat.
- **Heal** tab:
  - heal the main below **%**, the party below **%** and self below **%** (sliders, V15 look);
  - up to 2 heal skills;
  - Resurrect **on/off**;
  - Resurrect the party **on/off**.
  - Order of care: the main first, then self, then the party (lowest HP first).
- **Skills** tab: the support's learned buffs as an ordered list. Each row has an **on** check box, the skill, a
  target (**Main / Party / Self**) and **▲▼** to reorder. The order is the priority.
  - **Setup 1 / 2 / 3** buttons switch whole setups. This is my reading of "per-role configs", for example Farm,
    Party, Boss.
  - Everything is saved per **support character**, so an Assist and a Ringmaster each keep their own. Saved in
    localStorage under `flyffweb.assist.<supportPlayerId>`, with skills by skill id, not slot.
- **Potions** tab: HP item + below **%**, MP item + below **%**. Each picks from the Assist's own bag.
- **Join My Party**:
  - Main not in a party, or the main is its leader: the main invites the Assist, and the Assist accepts invites from
    the main only.
  - Main in a party it doesn't lead: "Ask your party leader to invite <Assist>." The Assist then accepts an invite
    from that leader too.
  - If the main leaves its party, the Assist leaves too (my call).

### 9. The brain (client, runs each simulation step of the main's screen)

Pure decision function, unit-tested, plus a small driver. Order:

1. **Own death**: wait 60 s for a resurrection, then return to town (the server clears "with the main"; Notice:
   "Your Assist died and went back to town. Summon it when ready.").
2. **Potions**: HP and MP thresholds, on their own pacing (the Auto Play potion rules). Notice once when out.
3. **Resurrect** the main, then party members (if on, and the skill is learned and ready).
4. **Heal**: the main below its %, then self, then party members below theirs, lowest first. A party heal is used
   when the hurt member is in the party and in reach (`skillReach`).
5. **Skills by priority**: the first enabled skill whose buff is missing or ending on its target (Main / each party
   member in range / Self), castable now (MP, cooldown, reach).
6. **Follow** the main: walk when farther than 4 m; fly when the main flies (the existing fly follow).
7. Otherwise stand.

More rules:

- The brain runs only when the Assist is in the **main's world and layer and the main is in view**. Then it shares
  the main's loaded map.
- Otherwise it idles, and the window says "Far away" or "Left behind".
- It never starts a fight and never picks anything up.
- It steps only its own mover, the main, its party and nearby monsters, as the town bots do.
- **Assist time counts against the weekly Auto Play limit of the main's account** (owner, 2026-12-02).
  - It counts while the brain is active, ticking the page's own `autoPlayLimit`, which is signed in with the main.
  - The server caps each account's ticks by real time, so an Assist and the main's own Auto Play running together
    count the time once.
  - When the hours run out, the Assist **stands by**: it follows, heals, buffs and resurrects no more, but its own
    potions stay on (auto pots are free, as in Auto Play). The window and a chat line say "Your weekly Auto Play hours
    are used up: your Assist stands by." It resumes when hours are available again.
  - An unknown count (the site is unreachable) holds nothing back, as in Auto Play.
  - The main's own Auto Play is unchanged.

### 10. Packets

| Id | Direction | Body |
|----|-----------|------|
| `0x8FFF0170` ASSIST_BIND | client → World | `u32 otherPlayerId, u8 role` (0 = I am the main, 1 = I am the support) |
| `0x8FFF0171` ASSIST_SUMMON | main → World | empty |
| `0x8FFF0172` ASSIST_UNBIND | either → World | empty |
| `0x9A0A` SNAPSHOT ASSIST_STATE | World → both | see below |

ASSIST_STATE carries:

```
u8  state             0 none, 1 waiting, 2 paired
u8  role              0 main, 1 support
u32 mainPlayerId
u32 supportPlayerId
u8  withMain
u32 cooldownLeftSec
u32 cooldownTotalSec
u16 note
```

`note` is the last event's code: paired, refused (class / already / bot / same account / timeout), summoned, summon
refused (cooldown / dead / busy / place:<kind>), came along, left behind (place:<kind>), unpaired (other side left).

- The World takes one request per second per player.
- Neuz gets the `DPClient.cpp` skip line for 0x9A0A in the patch (it isn't rebuilt).

## Who enforces what

| Rule | Enforced by |
|------|-------------|
| Class (Assist / Ringmaster line) | **server** (pairing) + client (picker) |
| Both sessions consent to the pair | **server** |
| One Assist per main | **server** |
| Summon places, cooldown, dead/busy | **server** |
| Coming along only to allowed places; no portals | **server** |
| No items or penya in while paired | **server** |
| EXP gap and no free x2 | **server** |
| Following, healing, buffing, potions, skill order | client (it is the player's own support; a tampered client can do no more than a second window could today) |

**Not enforced**, and the same as today: a player can still log a second account in another tab or PC and play it by
hand (multi-boxing). It is just not paired, so it gets none of the Assist's privileges (summon, coming along) and
none of its limits.

## Goals / non-goals / anti-goals

- **Goals:**
  - one tab, one main, one Assist;
  - everything the spec lists;
  - every rule that protects the economy and EXP is decided by the World.
- **Non-goals (this build):**
  - Neuz support;
  - an admin panel page for the cooldown;
  - cooldowns surviving a World restart;
  - the Assist attacking;
  - an auto-buy of potions;
  - showing the Assist's whispers to the main.
- **Anti-goals:**
  - the Assist becoming a free EXP doubler, an item mule or a free teleport;
  - storing or logging the support password;
  - the Assist logging in to the website.

## Deploy

- **World.exe only** (no Core, Database or SQL changes): `patches/2026-12-0x-advance-assist.patch` in the outer
  repo, and the rebuilt `Program/7. World.exe`.
- One new optional `WorldServer.ini` line, and the script `BB_AssistCooldown.ps1`.
- A FlyffWeb client update (no convert).
- A VPS update bundle in the usual style, with UPDATE-STEPS and the owner's VM test list.

## Tests

- **vitest**:
  - protocol encode/decode;
  - the brain's decision cases;
  - settings (load, clamp, setups);
  - the hidden session's eligibility (0 / 1 / 2+) with the fake channel;
  - the window (jsdom): login → control, summon countdown and disabled state, Clear, Join My Party.
- **Chromium e2e, desktop and landscape phone**: `advanceAssist.spec.ts` through `playGateway`.
  - `playGateway` must first learn per-connection scripts and per-account character lists, for the second login.
  - The spec covers: open from Extras → log in → picker → control window → a paired snapshot → Summon disabled with
    a countdown → Join My Party sends the invite → Log out.
- **Server**:
  - the pure rules (eligible job, refused worlds, EXP inclusion, cooldown math) live in a small `AssistRules.h`,
    checked by a cl-built test host;
  - the World build.
- **Live, in the VM (the owner's)**: pairing, Summon and its refusals, coming along through Blinkwing and the Teleport
  window, items refused, EXP with an Assist in and out of the gap, the cooldown across a re-log, and the phone.

## Left to the builder

- exact hook lines;
- reason-code numbers;
- window pixel layout and icon;
- how the hidden session shares the main's step;
- the playGateway changes.
