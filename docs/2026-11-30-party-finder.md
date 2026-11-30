# Public parties and the Party Finder (2026-11-30): hand-over

CUSTOM. The owner: "make an option to make parties public like a checkbox ... a party finder where people can find public
parties and join themselves without getting an invite ... still a v15 theme". Desktop and phone.

- Design: `docs/superpowers/specs/2026-11-30-party-finder-design.md`. Plan: `docs/superpowers/plans/2026-11-30-party-finder.md`.
- Branch `party-finder` from `party-window` (the party window in the V15 look, not merged yet): merge `party-window` first,
  or this branch brings it along.
- Server: outer branch `party-finder` (worktree `Blouflash-worktrees/party-finder`), `patches/2026-11-30-party-finder.patch`,
  `Program/7. World.exe` + `Program/4. Core.exe`, steps in `docs/2026-11-30-party-finder-deploy.md`. World and Core go out
  **together**. The Core now refuses a join without a recent invite (V15's force-join hole).
- No convert: every picture was converted already (ButtCheck, ButtGWRefresh, WndEditTile00 and 200, Icon_Troupe).

## Client

- `world/hud/party/partyWindow.ts`: the "Public party" check box (ButtCheck.bmp) at (190, 94) under the EXP Share radios.
  The leader's press sends PARTY_PUBLIC; the box follows the World's PARTY_PUBLIC snapshot; a member's press gets
  TID_DIAG_0008; disabled out of a party.
- `world/hud/party/partyFinderWindow.ts`: the Party Finder (`ResWindow`, 448 x 336):
  - a V15 list under a group-box bar of column titles: Party, Leader, Level, Job, Members, P.Lv;
  - Refresh (ButtGWRefresh) and Join (FlyffWeb's own ButtJoin, drawn in V15's word-button template by
    `apps/client/scripts/drawJoinButton.ts`; owner: "make the buttons uniformed");
  - a click / tap chooses a row, a double click joins; in a party: "Leave your party first.";
  - a refusal (errors 210 and 211) prints its line and asks the list again; a join that works closes the window.
- Start → Community → Party Finder (applet 9011). Phone: fitted whole as the party window, rows 24 px.
- Protocol: `packages/protocol/src/world/partyFinder.ts`; testkit `writePartyPublic`, `writePartyFinderList`.

## Tests

- Unit: protocol `partyFinder.test.ts`; client `partyFinderWindow.test.ts`, `partyState.test.ts`,
  `partyWindow.test.ts`, `partyHud.test.ts`.
- e2e `partyFinder.spec.ts` (chromium + phone): list, join, refused join, the check box, fits above the task bar.
- Live: the owner's VM list in the outer deploy doc.

## Left for later (final review's minors)

- An invite accepted after 3 minutes does nothing and says nothing (the Core could send error 210).
- A failed invite join (party full, or the player in another party) still clears that player's kick note.
- Kick notes stay in the Core's memory when a party ends by its timer or by Guild Siege (a few bytes; ids only grow).
- A World restarted on its own, while the Core runs, loads every party as private until its leader ticks the box again
  (restart both, as the deploy doc does).
