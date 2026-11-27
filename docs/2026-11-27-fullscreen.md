# Full screen button (2026-11-27)

The owner: "can we do a full screen button?". Custom: Neuz has no such button (its full screen is a start-up setting).
The earlier rule stands: no log-in or Enter tap asks for full screen (landscape.ts); only this button does.

## Where

With the top-right window shortcuts (`.hud-mobile-tools`), in a third row under the first of them (Character), on
the desktop and the phone (under the last of them, a 320 px high phone's Action Slot button met it). Same size and
look as the shortcuts: FlyffWeb's own icon (`scripts/drawWindowIcons.ts`, `src/icons/bare/icon_fullscreen.png`): a pale blue screen with four blue corners pointing out; in full screen the four
corners point in (`icon_fullscreenexit.png`) and the button's name is "Exit Full Screen". Under the mouse it shows the
shortcuts' tooltip with its name. With `?stats`, the phone's Stats button follows it in that row.

## What a press does (`src/fullscreen.ts`)

- The whole page (`<html>`) goes full screen, without the browser's bar (`navigationUI: 'hide'`); a second press leaves.
  The browser's own way out (Esc held, a phone's back) turns the button back too (`fullscreenchange`).
- **PC:** Esc is held for the game while in full screen (Keyboard Lock, Chrome and Edge): Esc clears the target,
  closes a window and opens the Start menu, and a plain press would leave full screen first. The browser says "Press
  and hold Esc to exit full screen". Firefox has no Keyboard Lock: there the first Esc leaves full screen.
- **Phone:** the landscape lock is asked for, which Android grants only in full screen: the screen turns for real.
- **iPhone Safari** has no full screen for a page (only for a video): no button. iPad Safari has the `webkit` names.
- Every refusal (no gesture, not allowed, not supported) is ignored: the page stays as it was.

## Checks

- Unit: `test/fullscreen.test.ts` (12): which browsers can, in and out, Esc held on a PC, the landscape lock on a
  phone, refusals, iPad's webkit names, the change event.
- e2e `fullscreen.spec.ts` (chromium + phone): the button's place (under Character, as wide, clear of the
  Navigator, target bar, buffs, AUTO, Action Slot and status window), in and out, the icon and name, the locks asked
  for, the tooltip, leaving by the browser; no button when the browser cannot.
- e2e also run: topRightIcons (its names list has the button now; its short phones check every icon against the Action
  Slot, AUTO and target bar), phoneSizes, controls (it checked the Piece 5 button was gone), mouseDrag; the whole
  chromium + phone suite ran once before the move (518 passed; the failures were these specs).

Code only: no convert, no gear sync, no server change.
