# The guild window in the V15 look, public guilds and the Guild Finder (CUSTOM) — design

The owner, 2026-11-30: "Do the same thing for guilds. Compare the window in the original v15 window. Create a
public/private toggle. Make Guild Finder window for people to join". "The same thing" is the party work of the same day:
the party window in V15's look, then public parties and the Party Finder (`2026-11-30-party-finder-design.md`, merged
to main 6412ae0 / server cad2d7b). Desktop and phone.

## Why

Players should find a guild without knowing anyone in it, as they now find a party.

## Owner's answers

- The same approach as parties: **the server checks every join** (closes V15's force-join hole for guilds too).
- A player who left or was removed from a guild waits **V15's 2 days** before a Guild Finder join, surviving logging out
  and restarts. (Builder check, 2026-11-30: V15 already saves this wait in the database and reloads it at log-in, so
  nothing new is stored for it.)
- The Public setting is saved **in the guild's rights** (owner, after the builder check): a spare bit of the Rookie
  rank's rights, which V15 already saves in the database and sends to every member (Approaches, 3). (The owner had first
  picked a Core file while the leave times seemed to need saving too.)

## What V15 does today (the facts this rests on)

- An invite: `CDPSrvr::OnGuildInvite` → `InviteCompany` (`WORLDSERVER/DPSrvr.cpp:7841-7905`) checks the inviter's
  `PF_INVITATION` right and that the guild is not at war, then `AddGuildInvite` to the invited player.
- A join: the invited client sends `PACKETTYPE_ADD_GUILD_MEMBER` (the inviter's id and its own `GUILD_MEMBER_INFO`);
  the Cache passes it to the Core, and `CDPCacheSrvr::OnAddGuildMember` (`CORESERVER/DPCacheSrvr.cpp:1261-1366`) adds
  the player as `GUD_ROOKIE` into **the inviter's guild**. It never checks that an invite was sent: a modified client can
  join any guild that has a member online. Its own checks stay: the 2-day wait (`m_tGuildMember`), the guild not at war,
  the joiner in no guild, the member cap (`GetMaxMemberSize`, by guild level).
- `m_tGuildMember` is set to now + 2 days when a member leaves, is removed, or the guild is disbanded
  (`DPCacheSrvr.cpp:1249`, `:1437`), and the database saves it too (`CHARACTER_TBL.m_tGuildMember`, GUILD_STR 'D1' /
  'D2', `Database.sql` ~8342 and ~8413); at log-in the database sends it to the Core (`OnGuildMemberTime`,
  `CORESERVER/DPDatabaseClient.cpp:413-441`), which overwrites `player.cpp:35`'s "now". The wait survives restarts.
- `InviteCompany` also refuses while the **guild** is registered for Guild Siege, has tendered for 1v1 guild combat or
  for the Secret Room (`IsInviteAbleGuild`, `DPSrvr.cpp:7919-7962`), and checks the invited player for a duel and
  for battle (`IsAttackMode`, `TID_GAME_BATTLE_NOTGUILD`).
- The database saves the Kingpin, Captain, Supporter and Rookie rights, not the master's (`UpdateGuildAuthority`,
  `_Database/DbManager.cpp:3258`); a master's rights change overwrites the whole array (`DPCacheSrvr.cpp:1567`).
- A new member is a Rookie. Every rank's rights start at 0 but the master's (`DPCoreSrvr.cpp:1389`): a Rookie can't take
  penya or items from the guild bank, invite, or touch guild house furniture unless the master grants it
  (Appellation tab).
- Every World holds every guild (`g_GuildMng`, sent by the Core). The town bots refuse guild invites
  (`apps/townbots/src/refusals.ts:68`).

## Approaches

Where the Public setting survives a restart (V15 already saves the leave wait):

1. **A small file of the Core's.** No database change, but the package script copies the whole `Program` folder (a
   test copy would overwrite the live file unless the script learns to skip it), and it is lost if the VPS is built
   again from nothing. Rejected after the builder check.
2. **New database columns.** Needs the Database server, an SQL script on the VPS and three servers out together.
   Rejected: more work and risk.
3. **A spare bit in V15's saved rank rights (picked).** The Rookie rank's rights are a 32-bit number the database saves
   (`GUILD_STR 'U1'`, `@iLv_4 INT`) and the Core sends to every World and member (`SendGuildAuthority` →
   `OnGuildAuthority` → `AddSetGuildAuthority`); V15 uses only bits 0x01-0x40. No new storage, no new message to the
   client; the flag goes with the database's backups.

## Part 1: the guild window in the V15 look

As the party window (FlyffWeb commit d018537, now in main): compare the web guild window
(`world/hud/guild/guildWindow.ts`, `guildDialogs.ts`, its CSS) with V15 (`_Interface/WndGuild*.cpp`, resdata.inc
APP_GUILD 5243, APP_GUILD_TABINFO 5060, APP_GUILD_TABMEMBER_EX 14892, APP_GUILD_TABAPPELLATION 5531,
APP_GUILD_TABGUILDWAR 7355, APP_GUILD_TAPPOWER 4463; `Resource/Theme` pictures): layout, sizes, tabs, member rows,
text, colours, fonts, buttons, group boxes, edit tiles. List every difference, fix them, and keep the phone version
usable (fitted on the screen above the task bar, as the other phone panels). Before/after pictures, desktop and phone.

## Part 2: public guilds and the Guild Finder

### Server (outer repo: Core + World)

Branch `guild-finder` in `Blouflash-worktrees/guild-finder` from main `cad2d7b` (it has the Party Finder), a Source copy
with a scratch git as the Party Finder's; one patch `patches/2026-11-30-guild-finder.patch`.

**The flag.** `PF_PUBLIC_GUILD` (a new bit, 0x00010000) in `m_adwPower[GUD_ROOKIE]`; it grants nothing (`IsCmdCap`
reads only V15's bits). Only the **guild master** changes it (a guild-wide policy), not during a guild war (as V15's
rights change). Path: the master's client → World (checks the master) → Core (sets or clears the bit, then V15's own
`SendGuildAuthority` to every World and `g_dpDatabaseClient.SendGuildAuthority` to the database) → every online member
gets V15's rights update, so every member's check box follows. **Kept through a rights change:** when the master saves
the ranks' rights (`OnGuildAuthority`, `DPCacheSrvr.cpp:1567`, which copies the client's whole array), the Core keeps
the bit as it was, whatever the client sent (Neuz and the web client don't know it).

**Invites.** When the World delivers a guild invite (`InviteCompany` → `AddGuildInvite`) it tells the Core "guild G
invited player P", sent before the invite reaches the client (as the party's). The Core keeps a record per (player,
guild), 3 minutes (30 after the final review: V15's invite window has no time limit), all of the player's records gone on a join.

**Joins by invite** (`OnAddGuildMember`, the client's raw ADD_GUILD_MEMBER): accepted only with a recent record for the
inviter's guild; then V15's code as it is (its own checks and V15's in-memory wait unchanged). Without a record:
refused, nothing changes, the joiner gets a line.

**Joins from the Finder** go through the World first, which applies V15's invite rules (`InviteCompany`,
`IsInviteAbleGuild`) with V15's own lines: the guild is not registered for Guild Siege, nor tendered for 1v1 guild combat
or the Secret Room; the joiner is not in a duel and not in battle (`TID_GAME_BATTLE_NOTGUILD`). Then the Core accepts
only when: the guild exists and is public, not at war, under its cap, the joiner is in no guild, and the joiner's 2-day
wait (`m_tGuildMember`, saved by V15) is over. The joiner becomes a Rookie through V15's own add path
(the same messages to the members, the same database write, with the guild master's id where V15 writes the inviter's).
A refusal goes to the joiner with a line: the guild is no longer open, or "You can join a guild again in N hours.".

**The list.** The World answers from its own `g_GuildMng`: at most 50 public guilds not at war, under their cap and
not registered or tendered as above,
each with its id, name, level, members, cap, and the master's name; the highest level first. One list or join request
per 2 seconds per player (separate waits, as the party's).

World and Core go out **together** (a new Core without the World's invite records refuses every guild invite).

### Web client (FlyffWeb, branch `guild-finder` from main)

- **The toggle:** a V15 check box "Public guild" (`ButtCheck.bmp`, as "Public party") on the guild window's Info tab,
  where the tab has room. It shows the bit of the guild's Rookie rights the client already has. The master's press
  sends the change and the box follows V15's rights update; the Appellation tab neither shows nor clears the bit; anyone else's
  press gets V15's "only the master" message (the guild's own TID where one fits); out of a guild it is not shown.
- **The Guild Finder window:** the Party Finder's way (`ResWindow`, V15 list box under a group-box bar of titles,
  Refresh with `ButtGWRefresh`, a picture button for Join drawn like `ButtJoin` by the same script): columns Guild,
  Level, Members ("12/40"), Master. A click chooses, a double click or Join joins; in a guild: "Leave your guild
  first."; a refusal prints its line and asks the list again; a join that works closes the window and the guild
  window shows the new guild as after an invite.
- **Opening:** Start → Community → "Guild Finder" (after Party Finder), its own applet id (the next free, 9012 after
  the Party Finder's 9011 and any taken since).
- **Phone:** fitted whole above the task bar, rows a finger can hit (about 32 px on screen), the action buttons stand
  aside while it is open, as the Party Finder.

## Testing

- Server: both exes build with no new warnings; the patch passes `git apply --check` on main `Source`.
- Client: unit tests for the packets, the check box and the window; e2e on desktop and phone for the guild window look
  (pictures), the check box, the Finder's list, a join and a refused join.
- Live (the owner, in the VM): public join works; a private guild can't be joined; a normal invite still works; a player
  who left waits 2 days even after logging out and a server restart; the toggle survives a server restart, and the
  master saving the ranks' rights keeps the guild public.

## Calls made after the builder check (2026-11-30)

- No leave-time storage: V15's saved `m_tGuildMember` is the 2-day wait, for Finder joins and invites alike.
- Finder joins obey all of V15's invite rules, the guild-level ones too (Guild Siege registration, 1v1 and Secret Room
  tenders); such guilds are left out of the list.
- The flag lives in the Rookie rank's rights (saved by V15) as `PF_PUBLIC_GUILD` 0x00010000; the Core keeps it through
  a rights change.

## Non-goals

- A guild's approval of applicants; a guild description or recruiting text; level filters or search.
- Changing V15's in-memory wait for invites.
- Neuz windows (Neuz only learns to skip the new snapshot, as for the party flag).
- No convert expected (the pictures are the party's and V15's own).

## Left to the builder

- Packet and snapshot ids (the next free after the Party Finder's 0x8FFF0140-0145 and 0x9A02-0x9A03), error codes,
  internal Core ↔ World bodies, where the World sends the flag at log-in.
- The exact place of the check box in the Info tab; the Finder's rects, column widths and phone CSS.
- The list of the guild window's differences from V15 and their fixes (part 1).
