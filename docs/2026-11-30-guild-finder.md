# Public guilds and the Guild Finder (CUSTOM, 2026-11-30): hand-over

The owner, 2026-11-30: "Do the same thing for guilds. Compare the window in the original v15 window. Create a
public/private toggle. Make Guild Finder window for people to join". Design:
`docs/superpowers/specs/2026-11-30-guild-finder-design.md`; plan: `docs/superpowers/plans/2026-11-30-guild-finder.md`.

## What a player sees

- The guild window in V15's look (`docs/2026-11-30-guild-window.md`).
- On the guild window's Information tab, under the four buttons: a V15 check box "Public guild". The master's press
  makes the guild public or private; every member's box follows. Anyone else's press: "Only a Guild master can do it."
  During a guild war the master gets V15's rights-change line.
- Start → Community → Guild Finder: the public guilds (name, level, members of the cap, master), Refresh, Join (the
  Party Finder's picture button). A click chooses, Join or a double click joins. In a guild: "Leave your guild first.".
  A join that works closes the Finder and the guild is joined as after an invite.

## How it works

- The flag is `PF_PUBLIC_GUILD` (0x10000) in the Rookie rank's rights, which V15 saves and sends to every member
  (`guild/guildRules.ts` `isPublicGuild`). The web client's book drops V15's "Authority for each title has been
  changed." when only this bit changed.
- Packets (`packages/protocol/src/world/guildFinder.ts`): GUILD_PUBLIC 0x8FFF0146 (BYTE), GUILD_FINDER 0x8FFF0147,
  GUILD_FINDER_JOIN 0x8FFF0148 (u_long guild); the list snapshot 0x9A04. Testkit: `writeGuildFinderList`.
- Window: `apps/client/src/world/hud/guild/guildFinderWindow.ts`, owned by `guild/guildHud.ts`; applet 9012; the list
  routed in `WorldScreen.ts`; the phone's action buttons stand aside (the `guild` open-window mark).
- Server: outer repo branch `guild-finder`, `patches/2026-11-30-guild-finder.patch`, World + Core exes, deploy notes
  and the owner's VM test list in `docs/2026-11-30-guild-finder-deploy.md`. **World and Core go out together.** The Core
  now refuses a guild join by invite that the World didn't deliver (V15's join-any-guild hole closed).

## Tests

- `packages/protocol/test/guildFinder.test.ts`, `apps/client/test/guildPublic.test.ts`,
  `apps/client/test/guildFinderWindow.test.ts`, `apps/client/test/guildWindowLook.test.ts`.
- e2e (Chromium desktop and phone): `e2e/guildFinder.spec.ts`, `e2e/guildWindowLook.spec.ts`, `e2e/guild.spec.ts`.
- Not run: the live test in the VM (the owner's list in the deploy notes).

## Known limits

- A join the Core refuses in a race (the guild filled or went to war after the World's checks) shows V15's line; the
  list stays until Refresh.
- The World's 2-day check doesn't exempt game masters (the Core does); a GM gets the hours line from the Finder.
