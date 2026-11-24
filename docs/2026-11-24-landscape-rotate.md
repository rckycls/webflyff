# Phones always in landscape (2026-11-24)

Owner: "i want to be able to rotate view in landscape without help of phone rotate settings", then "actually make it by
default landscape view", then "phones should only have landscape mode. no way to go portrait".

## What it does

- A touch screen held upright (its rotation lock on or off) draws the whole game turned a quarter clockwise: read with the
  phone turned counter-clockwise (its top to the left). The lobby, the world, every window and the floating keyboard are
  laid out exactly as on a landscape phone. There is no option and no portrait.
- A phone really on its side (rotation lock off), a PC, and a PC's narrow window are as before. A PC's window taller than
  wide still gets the cover ("Make the window wider to play.").
- The taps that log in and enter still ask for `screen.orientation.lock('landscape')`: where a browser allows it, the
  phone turns for real and nothing is turned by the page.

## How (`apps/client/src/turn/`)

- `turnRules.ts` (pure): when to turn (`touch && height > width`), the frame's box (the page less its safe-area insets),
  the CSS transform, and the maps page <-> frame for points, boxes and moves; the media-query swap (`max-width` <->
  `max-height`, orientation, aspect ratios) and the rule swap (`vw` <-> `vh`, `env(safe-area-inset-*)` -> `0px`,
  `pan-x` <-> `pan-y`).
- `turnedFrame.ts` (DOM): lays `<body>` on its side (`position: fixed`, frame size, `transform-origin: 0 0`,
  `translate(...) rotate(90deg)`) and marks `<html data-turned>`. So that the game, written for a landscape page, sees
  one, it puts in place, at the first turn only (a PC's page is never touched):
  - `innerWidth`/`innerHeight` and the root's `clientWidth`/`clientHeight`: the frame's size;
  - `clientX/Y`, `x/y`, `pageX/Y`, `movementX/Y` of the browser's own mouse/pointer events (`isTrusted`; the game's own
    events, e.g. second-finger clicks, carry frame points already) and of every `Touch`;
  - `getBoundingClientRect`/`getClientRects` (elements and ranges): boxes in the frame; `elementFromPoint(s)` takes
    frame points;
  - `matchMedia`: a list that answers for the frame (and fires `change` as the game turns);
  - the style sheets' rules: media queries, viewport units, safe-area insets and one-way pans swapped while turned,
    put back as it unturns (new sheets in `<head>` are read as they come).
  Its `resize` listener is in the capture phase, before every game listener; a turn with no page resize (the touch rule
  changing its mind, iOS's late size 300 ms after `orientationchange`) sends a `resize` itself.
- `main.ts` installs it before everything else; `WorldScreen` lets go of the joystick, the camera drag and taps when the
  game turns or unturns (a held finger's points turn with it).

Chromium check (2026-11-24): a turned scroller scrolls along its own axes, but `touch-action: pan-y` is read on the
screen's, so `pan-y` is swapped to `pan-x` while turned. iOS Safari is not checked.

## Tests

- Unit: `test/turnRules.test.ts` (corners, round trips, the CSS transform agreeing with `toPage`, insets, boxes, moves,
  media and style swaps), `test/turnedFrame.test.ts` (jsdom: body laid on its side, window size, event points, boxes,
  `elementFromPoint`, `matchMedia` and its change, style-sheet swaps and their undo, turning back on a real resize, the
  late iOS turn, a PC's page untouched, dispose). The whole client suite: 265 files, 3474 tests passed.
- e2e (Chromium, phone project upright at 390 x 844): `e2e/turnedPhone.spec.ts` - the lobby turned, its Account box
  tapped, the floating keyboard typing and closing; in the world the joystick pushed up the turned screen walks the
  player forward (FMOVE), the Start menu and the Character window's close button answer taps; turned on its side for real,
  nothing turned and Start still answers; upright again, turned. `e2e/landscape.spec.ts`: the cover test is the PC's only;
  the held-joystick test now expects the game to turn and the player to stop. Both specs, both projects: 13 passed,
  11 skipped by design.
- `npm run check:public-build`: ok.

No server change, no data convert. VPS: a code-only FlyffWeb package (`deploy\0-Make-Package.ps1 -FlyffWebOnly -NoAssets`).

## Left for a real phone

See the hand-over list: iPhone Safari with the rotation lock on (taps, joystick, camera drag, scrolling lists, the
floating keyboard, the home bar, Safari's bars collapsing), and Android Chrome with auto-rotate off and on.
