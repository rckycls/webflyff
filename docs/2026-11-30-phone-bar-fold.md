# Phone chat and task bar fold away (2026-11-30)

Owner: "For mobile view. Can we add a collapse to left button and expand view for chat and taskbar? Like an extension to
their right side of the window that looks part of their window with a left arrow if open and it collapses to the left
leaving the button only showing with right arrow to expand". Custom: Neuz has no such tab (no touch).

## What it does

- On a phone (and a tablet, which has the phone's layout since 2026-11-29) the chat is docked on the task bar at the
  bar's width (`NeuzChat.dock`), so **one tab** folds both. It stands at their right edge, drawn as the bar's frame
  (the salmon lines of `wndTaskBar800.bmp`'s right edge, the cream inside), open on its left where it meets them.
- Open: ◀. A tap slides the chat, its docked System window and the bar (with the Start menu) off to the left; only the
  tab stays, at the screen's left edge, with ▶. A tap brings them back.
- Folded, they are `visibility: hidden` and `pointer-events: none` once slid out: no taps, no focus, out of the
  accessibility tree. They stay in the page, so chat lines still arrive and are there when they come back. Folding lets
  go of the chat's line and closes the Start menu. Enter (a tablet's keyboard) or another way of opening the chat
  unfolds them first.
- The choice is kept per device: `localStorage['flyffweb.phoneBarFolded'] = '1'` while folded (read and written in
  try/catch; a refusing storage keeps it for the visit only).
- The tab never covers a touch control. It runs from the chat's top to the bar's bottom, unless a quick slot, Attack,
  Jump, the S button, AUTO or a flight button stands beside the chat: then it is only the bar's height. That happens on
  a 667 x 375 phone (iPhone 8 / SE on its side), where the first quick slot stands 6 px right of the chat.
- Desktop: no tab (hidden), the layer is not marked, nothing in its layout changes.

## Files

- `src/world/hud/phoneBarFold.ts` (new): `PhoneBarFold` (the tab, its state, the layer's `data-bar-fold` mark),
  `foldTabRect` (where the tab stands), `foldObstacles` (the controls, from layout offsets: an upright tablet's game is
  drawn turned), `readBarFolded` / `writeBarFolded`.
- `src/style.css`: `.hud-bar-fold` (the tab) and `[data-bar-fold='folded']` (the slide, 0.2 s; none with reduced motion).
- `src/world/hud/taskBar.ts`: `phoneDock` also carries the bar's height.
- `src/world/hud/neuzChat.ts`: `dockedTop`, the docked chat's top (null on a desktop or while closed).
- `src/world/WorldScreen.ts`: the tab made with the bar, put in the HUD beside it, placed each frame after the chat's
  dock (acts on a change only), unfolded before Enter or the Start menu's Chatting open the chat.

## Tests

- `test/phoneBarFold.test.ts`: storage, the tab's place (full height, chat closed, the 667 phone's quick slot), the
  tap's state, start folded, unfold, desktop again, controls read only on a change, `foldObstacles`, `dockedTop`.
- `e2e/phoneBarFold.spec.ts`: phone (Pixel 7 on its side): tap to fold, ▶ at the left edge, the chat and bar hidden and
  taking no taps (Start and the line), a party chat line arriving while folded is there after the tap back, Start
  works again, folded state survives a reload. A 667 x 375 phone: the tab is the bar's height and covers no control.
  Desktop: no tab.
- No server or convert change.
