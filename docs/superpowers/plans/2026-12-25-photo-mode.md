# Photo Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Photo Mode in the web client: the screen hidden but for the world, six camera views, a clean PNG capture with a
small watermark, and everything put back on exit.

**Architecture:** Photo Mode drives the game's own `BackCamera` (heading, `rotY`, zoom), easing those three numbers, so the
camera's limits and `CheckBound` stay in force. The screen is hidden by one class on the world's element (nothing is
closed). The capture copies the WebGL canvas to a 2D canvas in the same task as the frame's draw (no
`preserveDrawingBuffer`), draws the watermark there, and saves through the Dungeon Grade's `ShareEnv`.

**Tech Stack:** TypeScript, three.js, vitest (jsdom for DOM tests), Playwright (Chromium desktop + phone).

**Spec:** `docs/superpowers/specs/2026-12-25-photo-mode-design.md`

## Global Constraints

- Web client only (`apps/client`); no server, gateway or protocol change.
- The camera never leaves `BackCamera`'s limits: zoom -1.5..7 (15 with Zoom Limit off), `rotY` -80..`80 - zoom * 4`.
- Hidden, never closed: no window's `close()` is called on entering.
- Icons with a small bold name under each (owner 12-15); no wide name rows.
- Watermark text `OldSkool` (`siteSeo.ts` `SITE_NAME`), on by default.
- Tests: only the new unit tests and `e2e/photoMode.spec.ts`, Chromium desktop + phone. Never the whole suite.

## Review Focus

1. A second Capture tap while the first is being saved: one picture.
2. The phone's Back after Photo Mode was left another way: no stale history entry, the page is not left.
3. A key held as Photo Mode opens (W): the character stops; the key does nothing until Photo Mode ends.
4. A view button pressed while the last swing still runs, and a drag during a swing: the newest input wins.
5. The WebGL context lost, or the canvas 0 px, at Capture: a line says the picture could not be made; the button unlocks.

---

### Task 1: The views and the swing

**Files:** Create `apps/client/src/world/photo/photoViews.ts`; Test `apps/client/test/photoViews.test.ts`

**Interfaces (produces):**
- `type PhotoView = 'front' | 'back' | 'left' | 'right' | 'drone' | 'default'`
- `interface CameraPose { heading: number; rotY: number; zoom: number }` (BackCamera's own units)
- `viewPose(view: PhotoView, angle: number, now: CameraPose, zoomMax: number): CameraPose`: sides at tilt 10, zoom kept
  (at most `zoomMax`); drone tilt 70, zoom 7; default zoom 6, `rotY` -12, behind. `rotY = tilt - zoom * 4`, kept in limits.
- `nearestTurn(from: number, to: number): number`: `to` moved by whole turns to within pi of `from`.
- `class PoseEase { start(from, to, steps = 30): void; step(): CameraPose | null; cancel(): void; readonly running: boolean }`
  (smoothstep; the last step gives `to` exactly).

- [ ] Tests: each view's camera side by `chaseCamera` (front is opposite back; left is on the character's left); the
  shortest way round (350 to 10 degrees goes 20, not 340); the ease ends exactly on the pose; `cancel` stops it.
- [ ] Implement, run `npx vitest run apps/client/test/photoViews.test.ts`, commit.

### Task 2: The picture and its save

**Files:** Create `apps/client/src/world/photo/photoCapture.ts`; Test `apps/client/test/photoCapture.test.ts`

**Interfaces (produces):**
- `WATERMARK = 'OldSkool'`; `photoName(at: Date): string` gives `oldskool-YYYYMMDD-HHMMSS.png`
- `watermarkPlace(width: number, height: number): { size: number; x: number; y: number }` (text height 2.2% of the short
  side, at least 12 px; right and bottom margins 1.2 x the size)
- `composePhoto(source: HTMLCanvasElement, doc: Document, watermark: string | null): HTMLCanvasElement`
- `photoBlob(canvas: HTMLCanvasElement): Promise<Blob>` (rejects on a 0 px canvas or a null blob)
- `savePhoto(picture: Blob, name: string, env: ShareEnv): Promise<string>`: phone with a share menu for files: share
  (`AbortError` gives `''`, any other error falls to the save); else `env.save` and `PHOTO_LINE.saved`; `canSave` false:
  `SHARE_LINE.otherBrowser`.

- [ ] Tests: the name; the watermark's place for 1920x1080 and 320x200; `savePhoto` on a PC, a phone with and without a
  share menu, a closed share menu, an in-app browser.
- [ ] Implement, run the test, commit.

### Task 3: The mode

**Files:** Create `apps/client/src/world/photo/photoMode.ts`; Test `apps/client/test/photoMode.test.ts`

**Interfaces (produces):**
- `interface PhotoHost { camera: CameraPose & { heading: number | null }; zoomMax(): number; ownAngle(): number;
  refusal(): string | null; shown(on: boolean): void; capture(watermark: boolean): Promise<string>;
  history: PhotoHistory; say(line: string): void }`
- `class PhotoMode { on; busy; options: { players, names, watermark }; enter(): boolean; exit(): void; view(v);
  zoom(direction: 1 | -1); reset(); manual(); step(); capture(): Promise<void>; toggle(option); dispose() }`
- Back button: `enter` pushes one history entry and listens for `popstate`; `exit` goes back once if the entry is still on top.

- [ ] Tests: Review Focus 1, 2 and 4; refusal says its line and does not open; exit restores the pose; options start
  players on, names on, watermark on.
- [ ] Implement, run the test, commit.

### Task 4: The toolbar, the button and the icons

**Files:** Create `photo/photoBar.ts`, `photo/photoButton.ts`, `photo/photoIcons.ts`; Modify `src/style.css`,
`scripts/drawWindowIcons.ts`, `src/world/hud/ownIcons.ts`; Test `apps/client/test/photoBar.test.ts`

- [ ] `PhotoBar(doc, actions)`: a `role="toolbar"` named "Photo Mode"; buttons by `aria-label` (Capture, Front, Back,
  Left, Right, Drone, Default, Zoom In, Zoom Out, Reset, Exit); switches `aria-pressed` (Players, Names, Watermark);
  `flash()`, `say(line)`, `setBusy(on)` (Capture disabled).
- [ ] `PhotoButton(art, doc, onPress)`: as `FullscreenButton`, icon `ui/bare/icon_photo.png`, label "Photo Mode".
- [ ] CSS: `.world.world-photo` hides every element but `.world-view`, the bar and the flash; the bar's look.
- [ ] Draw `icon_photo` (`npx tsx apps/client/scripts/drawWindowIcons.ts --only icon_photo`), test, commit.

### Task 5: Wiring in the world screen

**Files:** Modify `apps/client/src/world/WorldScreen.ts`, `apps/client/src/testHooks.ts`

- [ ] The button into the shortcuts; the host; `photo.step()` in `step`; `photo.manual()` from the camera's input.
- [ ] The lock: no move, jump, tap or skill while on (beside `isFrozen`); keys at the top of `onEscape` (Escape exits,
  arrows and PageUp/PageDown pass, the rest stop).
- [ ] The switches: other players' bodies through `alphaOf`, name tags through `nameShown` and the layer.
- [ ] The capture right after `renderStage` in `drawFrame`.
- [ ] Exits: an own hit, death, a world change, the screen's end, a modal box, one more open window than at the start.
- [ ] `__client.photo()` for the tests: `{ on, busy, options }`.

### Task 6: Browser test and pictures

**Files:** Create `apps/client/e2e/photoMode.spec.ts`

- [ ] Desktop and phone: open; nothing visible but the canvas and the bar; each view moves the camera to its side; drag
  and wheel / pinch; Capture downloads one PNG of the canvas' size that is not one colour and has no bar; two fast taps,
  one file; Esc / Back / Exit restore the camera and the windows; a key does not open the bag; an own hit exits.
- [ ] A phone held upright (the turned frame): the bar is on screen, the picture is wide.
- [ ] Run `npx playwright test -c apps/client/playwright.config.ts e2e/photoMode.spec.ts --project=chromium --project=phone`.
