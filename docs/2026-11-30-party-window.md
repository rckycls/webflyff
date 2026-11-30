# The party window in the V15 look (2026-11-30)

The owner: "Visit how party window looks and compare it to the original v15 party window look and make the necessary
changes. Make the update for desktop and mobile."

Compared against the V15 sources (Neuz can't run beside the servers on the laptop): `Source/_Interface/WndParty.cpp`,
`WndPartyQuick.cpp`, `WndControl.cpp` (CWndStatic, CWndTabCtrl), `ITheme.cpp` (RenderGauge, RenderWndButton),
`WndNeuz.cpp` (CreateControl), `_Common/ResManager.h`, `Resource/resdata.inc` APP_PARTY / APP_PARTY_QUICK and
`Resource/propLang.txt` (English: Verdana 9).

## Differences found, and what changed

| # | Part | V15 | Web before | Now |
|---|---|---|---|---|
| 1 | Group boxes "Party Information", "EXP Share", "Distribute Item" | a static of style 1 keeps DEF_CTRL_GROUP `WndEditTile200.tga`, tiled (WndNeuz.cpp:588-595, ResManager.h:9); title white at (4, 4), drawn twice | blue bold text, no bar | the WndEditTile200 bar, white title |
| 2 | Name / Level / Exp / Points and their values | plain statics: blue 0xff2e70a9 at (2, 2), drawn twice (WndControl.cpp:44-52, :178-200) | black, normal weight | blue, doubled (as `ResWindow` statics) |
| 3 | Tab control area | WndEditTile00-08 over the whole control, 15 px short of its right (CWndTabCtrl::AdditionalSkinTexture) | no box: the member list on the window's lined tile | the white edit box, 416 x 148, the pages on it |
| 4 | Tab strip | 423 px (`rect.right -= 15`), titles in the theme font at x + 2, 17 px above the bottom | 426 px, its own copy of the strip code, Arial 11 | the shared `tabStrip` at 423 px, Verdana 12 at x + 2, 3 px down |
| 5 | Member HP bars | `RenderGauge`: picture cut in three, middle stretched, whole 4 px slices (110 → 108), the fill GauEmptyNormal x 0x64ff0000 | whole picture stretched to 110 x 12 | the shared `Gauge` (empty white, fill red at alpha 0x64) |
| 6 | Member text | `TextOut( x, y )` with y = 10 + 15 i | 2 px higher | at y |
| 7 | Skill tab grid | cell = page width / 3, page 438 x 130 | 426 / 3 | 438 / 3 (146 px cells) |
| 8 | The 10 x 10 button (quick view on/off) | `RenderWndButton` with no picture: grey rings, a 6 px gradient; looks the same disabled | grey gradient box, half-faded when disabled | the rings and gradient; not faded |
| 9 | Quick view ("Party Window") bars | `RenderGauge` of GauEmptySmall / GauFillSmall at the picture's 8 px height | pictures stretched | the shared `Gauge` (GauFillSmall added to its table) |
| 10 | Quick view text | the theme font, Verdana 9 (12 px), not clipped at the row | Verdana 11 px, clipped (the "..." of a long name was lost) | 12 px, not clipped |
| 11 | Quick view lit row | the fill over the row's tiles, under its text | an inset shadow, painted under the row's tiles | its own layer between the tiles and the text |

Unchanged (already as V15): the window size and frame, the radios, the Leave / Change / Hand Over pictures and places,
the rows' colours, columns, cut names and the selection fill, the leader's green, the level marks.

## Phone

Same window, fitted whole (`fitWhole`, 0.93 on a Pixel 7 held sideways), above the task bar, so every change above shows
there too. Added for fingers only (nothing drawn): a 34 px touch area round the 10 px buttons of the party window and the
quick view, and the tab titles' touch area 10 px taller.

## Files

- `apps/client/src/world/hud/party/partyWindow.ts`, `memberList.ts`, `partyQuick.ts`; `hud/gauge.ts` (GauFillSmall);
  `src/style.css` (the party block and the phone block).
- Tests: `test/partyWindow.test.ts`, `test/partyQuick.test.ts`, `e2e/party.spec.ts`.

No convert (every picture was converted already), no server change.
