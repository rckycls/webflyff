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
- **iPhone** (every browser there is Safari's engine): no full screen for a page (only for a video). The button shows
  and its press opens the game's message box: "Full screen on iPhone: tap Share (or ••• then Share), then Add to Home
  Screen, and play from the new icon." (below). iPad Safari has the `webkit` names: the full screen, as a PC's.
- Every refusal (no gesture, not allowed, not supported) is ignored: the page stays as it was.

## The Home Screen app (owner, "Yes, add it")

The game page (`play/index.html`) links a web app manifest (`play/app/manifest.webmanifest`: "Oldskool FlyFF", short
name "FlyFF", start and scope `/play/`, display full screen, landscape) and the iPhone's tags
(`apple-mobile-web-app-capable`, a black status bar, `apple-touch-icon`). Added to the Home Screen, the game
opens from its icon without the browser's bars: on an iPhone as a Safari-less app, on Android in full screen and
landscape. In such an app the button is not shown (`isHomeScreenApp`). The app keeps its own log-ins and settings,
apart from Safari's: a player logs in there once more.

- Icons (`play/app/icon-180|192|512.png`, `icon-maskable-512.png`, `favicon-32|16.png`): since 2026-11-28 the owner's
  picture (`scripts/appIcon.jpg`: a capped character's face on lime green with OSFLYFF behind), made by
  `scripts/drawAppIcons.ts` (offline). The favicons are the cap and face only, linked from every page; the maskable
  one is the picture at 86 % on its own lime. The manifest's splash background is that lime (#7ac729).
- The build copies `play/app/` to `dist/play/app/` (`homeScreenApp.ts`). The site's Content-Security-Policy allows the
  manifest (same site). Nothing to change on the VPS beyond the usual website update.

## Checks

- Unit: `test/fullscreen.test.ts` (12): which browsers can, in and out, Esc held on a PC, the landscape lock on a
  phone, refusals, iPad's webkit names, the change event. `test/fullscreenButton.test.ts` (6): name and icon, the
  press, both icons loaded, the iPhone's hint, no button in the Home Screen app or where neither exists.
  `hud.test.ts` counts the two new own icons. The whole client suite: 270 files, 3,560 tests pass.
- e2e `fullscreen.spec.ts` (chromium + phone, 10 pass): the button's place (under Character, as wide, clear of the
  Navigator, target bar, buffs, AUTO, Action Slot and status window), in and out, the icon and name, the locks asked
  for, the tooltip, leaving by the browser; an iPhone's hint in the message box (fits, OK closes it); no button in the
  Home Screen app or where neither exists; the manifest and every icon load at their sizes.
- `prod` project (a real build under the site's headers): the headers and the game under the CSP pass. "First load
  stays under 15 MB" fails: `/api/siege/weekly` never ends there (no web service in the test, the preview's proxy
  errors), a request this branch does not touch.
- Not checked on a real iPhone or Android phone: adding to the Home Screen and opening from the icon.
- e2e also run: topRightIcons (its names list has the button now; its short phones check every icon against the Action
  Slot, AUTO and target bar), phoneSizes, controls (it checked the Piece 5 button was gone), mouseDrag; the whole
  chromium + phone suite ran once before the move (518 passed; the failures were these specs).

Code only: no convert, no gear sync, no server change.

## The iPhone app's taps (2026-11-28)

The owner added the game to an iPhone's Home Screen from Chrome and recorded it: "Touch is not accurate". In the
recording (1290 x 2796, a 430 x 932 pt phone held upright, the game turned) the game took 780 pt of the 932:
- 59 pt of black at the top, under the status bar;
- 93 pt of black at the bottom.

That fits the turned frame (`turn/turnRules.ts` `turnBox`) built from a page 873 pt high with insets 59 and 34. With
`black-translucent` the app is drawn under the status bar, but iOS reported the page 59 pt shorter than the screen. In
that state the phone's own hit testing (the keyboard's keys are buttons the browser finds under the finger) did not
match what was drawn. The frame's own sums use one box for the picture and the points, so they cannot drift apart.

The fix: `apple-mobile-web-app-status-bar-style` "black". The app then starts below the status bar, as a Safari page
does, and nothing of the game lies under it. It looks the same: the black band with the status bar was already there.
The `?stats` panel has a line for a report from a real phone: `screen` WxH @Nx, `page` (the visual viewport) with its
offset, `game` (the turned frame), and `app` in a Home Screen app.

Not checked on a real iPhone here; the owner's check is in the update's steps. iOS may keep what it read when the icon was
added, so the check removes the old icon and adds the game to the Home Screen again.
