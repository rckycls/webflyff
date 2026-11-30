# The guild window in the V15 look (2026-11-30)

The owner asked (2026-11-30) to compare the guild window with V15's and fix it for desktop and phone, as the party
window was the same day. Compared against `_Interface/WndGuild*.cpp`, `WndControl.cpp` (CWndTabCtrl, CWndText),
`WndBase.cpp` and resdata.inc (APP_GUILD 5243, its five tabs). Code: `apps/client/src/world/hud/guild/guildWindow.ts`,
`guild/guildRules.ts`, `style.css`. Tests: `test/guildWindowLook.test.ts`, `e2e/guildWindowLook.spec.ts` (pictures with
`GUILD_SHOTS=<folder>`).

## Fixed

| What | V15 | Was |
|---|---|---|
| The tab control's edit tiles | WndEditTile00-08 over the control, 15 px short of its right (`WndControl.cpp:4319-4365`) | none: the pages sat on WndTile07 |
| The tab strip | 401 px, 50 tiles, the last tab closed with tiles 2 and 5 (`:4396-4436`) | 416 px hand-made, a stray tab start at its end; now the shared `tabStrip` |
| Tab titles | Verdana 12, 80 px each, 3 px down (`:4222-4283`) | Arial 11, 83 px, centred |
| Page place | `InsertItem` moves each page to 0,0 of the control; a framed page's client 4 px in: 22,10, 404 x 292 | 23,6, 404 x 304 |
| The notice | `WBS_VSCROLL`: a scroll bar on its right; lines 5 px apart (`m_nLineSpace`) | no bar; 14 px lines |
| The member list | exactly 14 rows; its scroll bar at 372,36, 256 high (`WndGuildTabMember.cpp:666-673`); text at the row's top + 4; the first row chosen (blue) on open | 14.5 rows; the bar at 364,0 beside the heads; text 2 px high; nothing chosen |
| Offline job icons | times 0xffff6464 | a sepia filter; now an SVG colour matrix |
| The Master's icon | moves left by its class too (`:271-282`) | always at 22 |
| Guild Duel buttons | never greyed; a press checks the master (`WndGuildTabWar.cpp:149-179`) | greyed; now drawn normal, a press says "Guild Duel is not available yet." (their windows are not built) |
| Scaling | never | fitted on short desktop browsers too; now on a phone only |

Phone: the window still fitted whole above the task bar; the tab titles in the phone's 14 px, Arial (Verdana cut
"Information" in an 80 px tab), with a finger's reach round them, as the party's; the "Public guild" box's reach 6 px further down.

## Left as they were (rulings)

- Labels are not cut at their box's edge as V15 cuts them ("Maintenance Fee" would read "Maintenanc"): the words stay
  whole.
- Row and button tooltips stay the browser's own (as everywhere in the web client), not V15's theme tooltips.

Pictures: the session notes folder `guild-window/before` and `guild-window/after` (desktop `chromium-*`, phone
`phone-*`, with `-screen` for the whole phone screen). The "before" pictures already show the new "Public guild" check
box of the Guild Finder work (`2026-11-30-guild-finder.md`).
