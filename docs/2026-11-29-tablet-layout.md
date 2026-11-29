# Tablets get the phone HUD (2026-11-29)

Owner, with a tablet screenshot from the live game: "check why ipads and tablets look like this". It showed the PC's bottom
task bar (Start, F1-F9, Action Slot) and PC chat, the phone's S, Jump and Attack (with the Auto Play gear) on the right,
no quick slots, and the buff icons floating at a third of the screen above the character. Owner's pick from three layouts:
"Phone HUD" (the phone's HUD at the phone's size on tablets; a bigger tablet HUD can come later).

## Why tablets looked like that

Two rules said "touch screen", and a tablet answered them differently:

- The HUD's layout (bar, chat, windows, panels, buffs, Start icons, quick slots) was the phone's only on a touch screen
  **at most 1000 px wide**: `(max-width: 1000px) and (pointer: coarse)`, written ~90 times in `style.css`, `lobby.css`
  and ~15 TS files (`frame.ts`, `buffStatus.ts`, `WorldScreen.ts`, ...), and `width <= 1000` in `taskBar.ts`.
- The touch controls (the joystick, Attack, Jump, the S button) come with **any** touch screen
  (`watchTouch`, `packages/scene/src/input/touch.ts`: `(pointer: coarse)`).
- Every tablet is wider than 1000 CSS px in landscape: an iPad 1133-1376, an Android tablet 1280 and up. An upright iPad
  is turned (`turn/turnedFrame.ts`) and then reads 1180 px wide too. So tablets got the PC HUD **plus** the touch
  controls. The buffs stood where V15 puts them on a PC (`CWndBuffStatus`, `left: 33.3vw; top: 33.3vh`); the phone's
  place beside the status window (147, 8) is under the phone rule. The joystick is the floating kind: it shows where a
  thumb comes down, so it was never missing.

Reproduced in Chromium (tablet viewports with touch): 1280 x 800 matched the owner's screenshot, `(pointer: coarse)`
true and the phone rule false, the buffs at (426, 266).

## What changed

- The phone's layout reaches **1600 px**: every `(max-width: 1000px) and (pointer: coarse)` is now `(max-width: 1600px)
  and (pointer: coarse)` (style sheets and TS), the short-phone steps `(max-width: 1000px) and (max-height: 400/360px)`
  likewise, and the computer's chat width `(min-width: 1001px), (pointer: fine)` is `(min-width: 1601px), ...`. 1600
  covers a 13" iPad Pro (1376), a Galaxy Tab Ultra (1480) and a Windows tablet at 125% (1536). The narrow phones' own
  steps (599 px, 730 px) are unchanged.
- `taskBar.ts`: a touch screen up to 1600 px has the phone's bar; a computer whose mouse is the main pointer and that was
  touched (`touch()`) keeps the old 1000 px, so a touch laptop's bar does not go to the phone's while its style sheet
  stays the computer's.
- Phones (all at most 1000 px) and computers (`pointer: fine`) are unchanged.

## Tests

- `test/tabletLayout.test.ts`: every phone rule in `src` is on the one cut-off (1600), the narrow-phone steps only 599
  and 730; the computer's chat rule answers 1601.
- `test/hud.test.ts`: the bar of a 1180/1280/1366/1600 px touch screen is the phone's (no applet slots, 403 px), 1601 the
  computer's; a touched laptop at 1280 keeps the computer's bar; a 1024 x 900 touch screen's Start menu is a phone's (at
  most 0.85), a 1700 x 900 one's up to twice.
- `e2e/tablet.spec.ts` (desktop project, Chromium with touch): iPad Air 1180 x 820, 12.9" iPad Pro 1366 x 1024, Android
  tablet 1280 x 800, iPad Air upright (turned): the phone's bar and docked chat, Attack with the quick slots, Jump, S,
  the buffs half size at (147, 8).

## To check by hand on a real iPad / Android tablet

Safari and real tablets are not in the automated tests.

- Landscape and upright (turned): the phone's bar at the bottom left, chat docked on it, the Start icons at the top right,
  Attack with the quick slots at the bottom right, the buffs beside the status window.
- The joystick under a thumb on the left; Jump, S and the quick slots answer taps; windows open at the phone's size and can
  be dragged and closed; the Start menu.
- Character select / create and the login screen in the phone's layout.
- The home-screen app mode and the full screen button.
- A touch laptop, if one is at hand: it stays on the PC HUD after a tap.
