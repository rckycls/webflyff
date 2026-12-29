# Combine Stone - web client (2026-12-29)

Custom feature (owner 2026-12-29). The web client half; the server half (the item, its drops and the World packet handler)
is in the outer repo's `combine-stone` branch (`docs/2026-12-29-combine-stone-deploy.md` there).

## What players get

- One stone, stack 9999, tradeable, **sold nowhere**, with its own icon (two crystals grown into one on a rock, one family
  with the Transfer Stones). It drops where the Transfer Stones drop, as rarely as one of them.
- It joins the blessings of two fashion pieces of the same kind (suit with suit, hat with hat, gloves, shoes, cloak): each
  piece holds one blessing line; the **main** piece keeps its look and ends with both lines; the **second** piece and one
  stone are used up. It always works.
- A double-click on the stone in the bag (a phone: tap, then Use; a task bar slot too) opens the **Combine** window. Not in
  the Start menu. The window closes with the bag and when the stone stack is used up; it stays open after a combine, with
  both piece slots empty.
- The window: three slots in a row, each with its name small and bold under it: **Main**, **Second**, **Stone** (the stone
  is put in by itself; bag pieces go in by a double-click or a tap: the first into Main, the next into Second, further ones
  replace Second; a drop on a slot goes to that slot; a right click or a tap on a slot takes the piece out). Under them three
  boxes: **Main holds**, **Second holds** and **After** (the main piece's line, then the second's), in the tooltip's
  blessing blue, "No blessing" in grey for an empty slot. Then Combine and Cancel.
- A combined piece takes no Scroll of Blessing: the World refuses it with a chat line and keeps the scroll (the scroll would
  wipe both lines and roll one). The blessing-removal NPC clears both lines to start over. This is a World rule (outer repo).
- **Info button** (owner 2026-12-29, "add instructions on how it works like a button for info beside x button"): the title
  bar has the game's own "?" button left of the X. A press shows the **How it works** box: the three steps, what is kept and
  used up, the rules, and where the stone drops. A second press, its Close or its X hides it; it closes with the Combine
  window. On a PC it opens beside the Combine window; on a phone over the panel and the bag. It changes nothing in the slots.
- Combine asks Yes/No (no "don't ask again"): "The second piece and 1 Combine Stone are used up. The main piece gets both
  blessings. Combine?"
- From the task bar, the Combine window and the transfer windows close each other (one stone window at a time).
- The Rates page's Coral Isle card ends "... and, on Hard, a Transfer Stone or a Combine Stone."

## Item id

`COMBINE_STONE = 20787` (`II_SYS_SYS_SCR_COMBINE_BLESS`) in `apps/client/src/world/items/newScrolls.ts`; the server half
uses the same id. The client adds the item's row itself (`withNewScrolls`), so it shows before the next data conversion.

## Packet

`COMBINE_BLESSING` = `0x8fff0272`, client to World: `DWORD stone, DWORD main, DWORD second` (bag object ids), after the
usual `DPID_UNKNOWN` and type. `encodeCombineBlessing` in `packages/protocol/src/world/upgrade.ts`,
`WorldSession.sendCombine`. The World answers with the usual item updates (the main piece's `UI_RANDOMOPTITEMID`, the
second piece removed, the stone's count), which the window redraws from. A World without the patch ignores the packet.

## Rules (client side, `combineRules.ts`; the World decides in the end)

- A worn piece (`TID_GAME_EQUIPPUT`) and an expired piece (flag 0x01) are refused.
- Only fashion that takes a blessing: parts 27 suit, 26 hat, 28 gloves, 29 shoes, 8 cloak (`isBlessable`, itemTooltip.ts).
- Exactly one blessing line on each piece: "This piece has no blessing." / "This piece already holds two blessings."
- The two pieces are different items of the same part: "Both pieces must be of the same kind: suit with suit, hat with hat,
  and so on."
- A locked second piece is refused, with Main empty or not: "That item is locked." A locked main piece is fine.
- A mismatch is refused at the moment the piece is put in (a line on the screen, as the transfer windows') and again at
  Combine.
- After Yes the button stays locked until the main piece's blessing changes (the answer: both pieces leave their slots), or
  2 seconds (no answer, an old World: the pieces stay and Combine works again).

## Files

- `apps/client/src/world/items/combineRules.ts` (pure rules), `combineWindow.ts` (window), `itemWindowLayouts.ts`
  (`combineLayout`, `COMBINE_CONFIRM`), `itemWindows.ts` / `itemWindowFlows.ts` (use kind `combine`, `openCombine`),
  `bagIntoWindow.ts` (bag routing), `newScrolls.ts` (the item's row), `itemTooltip.ts` (`isBlessable`), `WorldScreen.ts`
  (wiring), `style.css` (desktop + phone grid, `.hud-combine`), `WorldSession.ts`, protocol `constants.ts` / `upgrade.ts`.
- Icon `apps/client/src/icons/items/itm_syssysscrcombinebless.png`, drawn by `apps/client/scripts/drawWindowIcons.ts`
  (`COMBINE_STONE_ART`; `--only itm_syssysscrcombinebless`, with `FLYFFWEB_DIST` set to a checkout that has `dist`).
- Admin item list: `20787` in `apps/web/src/admin/itemCatalog.ts`. Rates page: `apps/client/src/site/rates.ts`.

## Info button checks (2026-12-29, later)
- `combineWindow.test.ts`: 15 cases (the new one failed first: no button), then 9 related files: 259 passed, 4 skipped.
- `npm run typecheck`: exit 0.
- Playwright, chromium + phone: `combineStone` 3 passed, 1 skipped; `transferScrolls` 4 passed. The box was looked at on
  both: beside the Combine window on a PC, over the panel and the bag on a phone, all its words in view without a scroll.

- Later the same day (owner: "which stats will it keep if the stats of the second one is better", "Add the line"): the box
  also says "Main keeps its look and its own stats ... Put the better piece in Main." The browser test now checks that the
  box of words needs no scroll (it failed by 2 px with the new line; the box got 6 px taller). `combineStone` 3 passed,
  1 skipped on chromium + phone.

## Checks run (2026-12-29)

- `npm run typecheck`: exit 0.
- vitest, 14 files, 356 passed and 4 skipped (the 4 need the outer repo's `Resource` beside the checkout): protocol
  `upgrade`; client `newScrolls`, `gameData`, `combineRules`, `combineWindow`, `itemWindowFlows`, `bagIntoWindow`,
  `itemWindows`, `transferWindow`, `transferRules`, `itemTooltip`, `hud`, `siteFacts`; web `adminSends`.
- Playwright, Chromium desktop and the landscape phone project, against the pretend World:
  `e2e/combineStone.spec.ts` 3 passed, 1 skipped (the task bar test is desktop only), and `e2e/transferScrolls.spec.ts`
  4 passed (unchanged). The Combine test: the stone opens the window, a suit with no blessing and a hat beside a suit are
  refused with their lines, two suits go in, the boxes, Yes/No, the packet's three ids, the answer drawn, the window closing
  with the last stone, the main suit's tooltip with both lines.
- The screenshots of the open window on desktop and phone were looked at: slots, names under them, boxes, no blank area.

## Not seen

- A real game session (a real World with the patch, a real combine, the icon in the bag next to real art).
- The server half in play; the packet words were checked against the World patch's handler by reading, not by a run.
- iPhone and iPad by hand.
