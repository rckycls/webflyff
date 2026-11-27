# Graphics presets: a Fastest-to-Best-Looking slider on the Video page (2026-11-28)

Branch `graphics-presets` (FlyffWeb, from main 4627df7). Client code only: no server change, no convert.

## Why

The owner (2026-11-27 and 2026-11-28): players feel lag, glitching and fps drops, most of all on phones in crowded
towns. The game should be smoother on mobile browsers and still look great. The owner showed Dota 2's graphics
settings and asked for the same here: one slider from **Fastest** to **Best Looking** that sets everything, and the
separate settings below it for players who want to pick.

Today's numbers (`townCrowd.spec.ts`, 100 players on Flaris square, owner's laptop, main c37296b): 40.5 fps (17.6 ms of
work a frame) at full speed, 8.1 fps with the CPU 4x slower, 424 draw calls, 518k triangles. The 2026-11-27 run said
60 fps and 11 fps: the laptop was probably busier on 2026-11-28 (not checked). Always compare runs made back to back.

## Goals

- A **Graphics** slider with five steps on the Option window's Video page, desktop and phone: Fastest, Fast,
  Balanced, Good, Best Looking. Moving it sets every setting it covers at once, with no reload (Anti-Aliasing excepted).
- **Best Looking is the game as it looks today.** Each step down trades a little look for speed.
- New settings, each a real trade of look for speed: Detail, Effects, Frame Rate, Resolution "Auto", Water and Cloud
  Sea, Anti-Aliasing.
- Two speed fixes that change nothing on screen, always on (no setting): the ground drawn only where the camera can see
  it, and the shaders prepared during loading.
- Phones start at Balanced, PCs at Best Looking. A player who already changed a Video setting keeps every choice.

## Non-goals (this round)

- No new looks: V15's shadows, bloom (glow), sky box, weather stay for a later round. No Dota-only boxes with nothing
  behind them in Flyff's art (normal maps, grass, tree wind, cloth, compute shaders, ambient occlusion).
- No change to character lighting (the "shine" of MeshStandardMaterial versus Lambert).
- No distance detail on the ground (Neuz's patch LOD): only culling.
- The name tags and the camera settings stay as they are and outside the slider.
- No server change, no convert, no new assets.

## Anti-goals (a failure even if it works)

- Best Looking looking any different from today on a PC (other than Object Range High, V15's own farther distance).
- A setting that saves nothing. What counts as proof depends on where the work is (my call, after the builder check):
  - Settings that save CPU time (Frame Rate, Characters, Effects, Item effect) must show it in the crowd test's
    frame times.
  - Settings that save only graphics-chip work (Detail, Anti-Aliasing, Water and Cloud Sea, Resolution Auto) cannot
    show on the owner's laptop (its chip was never the limit, docs/2026-11-27-display-options.md) nor with CDP's 4x,
    which slows only the CPU. Their proof is fewer triangles or pixels drawn, plus one run with Chromium's software
    graphics (SwiftShader), where chip work becomes CPU time, as a rough timing check. The owner's real-phone check
    comes after and decides nothing in advance.
- Moving the slider freezing the game (a hitch of more than one frame), apart from Anti-Aliasing's reload notice.
- Balanced on a phone being slower than today's defaults.
- Players losing the Video choices they made last week.

## Approaches considered

- **A. The slider plus the separate settings, on the existing Video page (picked).** Dota's way: the slider sets
  everything below it; changing any one of those settings makes the slider say "Custom". Keeps V15's window and last
  week's settings in their places.
- B. The slider alone. Simplest for phone players, but no fine control, and last week's settings would go.
- C. A third "Graphics" tab with a Dota-style grid of boxes. More room, but it no longer looks like V15's Option window.

The owner picked A (2026-11-28) and approved the steps table below.

## The page

Desktop (V15's rects where V15 has the control; the new rows in the page's free lower half, which V15 used for Shadow
Detail, BG effect, Gamma, Brightness and Shade, all left out last week):

```
Video Option
Resolution    ( )High ( )Middle ( )Low ( )Auto       [x] Expand Camera Viewpoint
Object Range  ( )High ( )Middle ( )Low               [x] Show Monster Name
Characters    ( )High ( )Middle ( )Low               [x] Show My Name
Detail        ( )High ( )Middle ( )Low               [x] Show Others Name
Item effect   [x] My Items                           [x] Show Pet Name
              [x] Others' Items                      [x] Camera Fix
Effects       ( )High ( )Middle ( )Low
Frame Rate    ( )30   ( )60     ( )Max
[x] Water and Cloud Sea      [x] Anti-Aliasing

Graphics   Fastest [----|---------] Best Looking    Balanced
```

- **Detail** sits in V15's Shadow Detail row (between Characters and Item effect), as V15's Object Detail is taken by
  Characters since last week.
- The **Graphics** slider uses the Game / Audio page's slider art and behaviour (WndVolumeBar.tga, ButtSpin.tga, a
  press moves one step, arrow keys when focused), with five steps instead of eleven. "Fastest" and "Best Looking" at
  its ends; at its right the current step's name, or "Custom".
- **Phone:** the slider is the page's top row across all four columns; the new rows join the four columns
  (Resolution, Object Range, Characters, Detail / Effects, Frame Rate, Item effect / Names / Camera, Water,
  Anti-Aliasing). The window must still fit a landscape phone (the phone e2e's Pixel 7 landscape).
- Tooltips say what each choice does in plain words, as last week's do.

## The steps

| Setting | Fastest | Fast | Balanced | Good | Best Looking |
|---|---|---|---|---|---|
| Resolution | Low | Middle | Auto | High | High |
| Object Range | Low | Low | Middle | Middle | High |
| Characters | Low | Low | Middle | High | High |
| Detail | Low | Low | Middle | High | High |
| Effects | Low | Middle | Middle | High | High |
| Item effect: My Items | on | on | on | on | on |
| Item effect: Others' Items | off | off | on | on | on |
| Frame Rate (phone) | 30 | 30 | 60 | 60 | 60 |
| Frame Rate (PC) | 30 | 60 | 60 | Max | Max |
| Water and Cloud Sea (left out, see below) | - | - | - | - | - |
| Anti-Aliasing | off | off | off | on | on |

My call, changed from the table the owner saw: on a PC, Good and Best Looking use **Max** (as today), because PC
players with 120/144 Hz screens get that smoothness now and Best Looking must not take it away. Phones stay at 60 at
most in every step, because 90/120 Hz phones heat up and slow down; Max stays available by hand.

"Phone" here means a touch screen (`(pointer: coarse)`), the same test `highestPixelRatio` uses.

## What each setting does

- **Resolution** (last week's, plus **Auto**): High / Middle / Low as now (100% / 75% / 50% of the highest pixel ratio).
  Auto starts at High and lowers the 3D view's resolution only while frames are slow, then raises it again:
  - It looks at the frame times over about 2 seconds. Frames slower than the frame rate's budget (by about 20%) for
    that long: one step down. Frames well under budget (about 70%) for about 5 seconds: one step up. Steps between
    100% and 50%; never above High, never below Low.
  - If a step down did not make frames faster (the CPU, not the graphics chip, is the limit), it goes back up and
    stays there for a while (about 30 seconds) before trying again, so it never softens the picture for nothing.
  - Changes go through `setRenderScale`, which already resizes without a reload.
- **Object Range, Characters, Item effect** (last week's): unchanged; the slider just sets them.
- **Detail** (new, CUSTOM; V15's Object Detail, `m_nObjectDetail`): the lighter models of other characters by
  distance. V15 (`CMover::Render`, MoverRender.cpp:363-384): the own character always at full detail; another one at
  `floor(distance to camera / d)`, at most 2, with d = 20 / 10 / 5 m for High / Middle / Low. Here, to keep Best
  Looking as today:
  - High: every character at full detail (today; CUSTOM).
  - Middle: V15's High (lod1 from 20 m, lod2 from 40 m).
  - Low: V15's Middle, V15's default (lod1 from 10 m, lod2 from 20 m).
  - It applies to every other mover (players, monsters, NPCs), as V15 does (`CMover::Render` covers all of them).
  - Every character part glb already holds lod0, lod1 and lod2 (lod1 about 68% of lod0's triangles, lod2 about 40%,
    measured over 400 parts); `assemble.ts` keeps only lod0 today. The target, party members and the own pet count as
    the own character does: always full detail (my call, as they are what the player looks at). Portraits and window
    models stay at lod0. A part without lod1 or lod2 stays at the level it has.
- **Effects** (new, CUSTOM): the skill and combat effects (`EffectManager.play`).
  - High: all of them (today).
  - Middle: other players' and monsters' effects only within 25 m of the own character (the same reach as the weapon
    glow); every effect that comes from or lands on the own character, pet or party is drawn wherever it is.
  - Low: only effects that come from or land on the own character, pet or party.
  - Effects that are not combat (world, NPC, aura, the Awaken and teleport ones, and any request without a source) are
    always drawn. The combat code knows the attacker and the target when it makes a request; the request carries them
    so the filter can decide.
- **Frame Rate** (new, CUSTOM; Dota's "Maximum frames per second"): 30, 60, or Max (the screen's own rate, today).
  The animation loop skips a frame when less than the cap's interval has passed since the last drawn frame (with a
  little tolerance, so a 60 Hz screen at cap 60 never skips). The simulation and the network keep their own clock, so
  the game's timing does not change; animations already catch up with the time owed (`animationOwed`).
- **Water and Cloud Sea** (new, CUSTOM; Dota's "High Quality Water"): off draws the water still (one frame, no
  animation) and only the cloud sea's lower layer; on is today. Lakes and seas never disappear. The builder measures it:
  if off draws no fewer pixels than on where there is water or cloud sea (and the SwiftShader run shows no gain), the
  box is left out and the doc says so.
  - **Left out (2026-11-28, while building).** Off would draw exactly the same pixels: the cloud sea's two layers are one
    draw of the same meshes (one texture read fewer per pixel), and still water shows a frame where animated water
    switches which texture it shows (no drawing at all). Nothing to measure, so no SwiftShader run: the box, its row in
    the steps table and the `water` option are gone. Water stays as it is.
- **Anti-Aliasing** (new, CUSTOM): the renderer's `antialias`. A WebGL context cannot change it, so the choice is read
  when the page makes its renderer (`createRenderer`); changing it shows a line saying it applies after a reload. The
  slider changing it shows the same line.

## Always on (no setting)

- **The ground drawn only where the camera can see it.** Today each ground layer is one mesh over a whole 512 m tile
  (TerrainTile.ts), culled only per tile, while the fog ends at about 400 m; the 3 x 3 tiles around Flaris hold 641k
  ground triangles. Patches outside the camera's view are no longer drawn. The picture must stay identical (same layer
  order, blending, light maps, fog). Smaller pieces mean more draw calls, which cost the phone's CPU, so the split is
  measured, not guessed (my call while planning, replacing "no more draw calls than today"): the tile in 2 x 2 and in
  4 x 4 pieces against today's whole tile, back to back on the crowd test; the split kept is the one with the fastest
  frames in the software-graphics run (where triangles cost time too), as long as the 4x CPU run is at most 5% slower
  than today's. If neither split meets that, the ground stays as it is and the doc says so. Draws, triangles and frame
  times of all three go in the doc.
- **Shaders prepared during loading.** Today a shader is built the first time something needing it is drawn, which can
  freeze a frame (a new effect, a new monster). While the loading screen is up, the world's shaders are prepared
  (`renderer.compileAsync` with the stage, the characters in view and the effect materials). Browsers that cannot do
  it in the background just take a little longer to load. The crowd test ends with 15-17 shader programs, so the list
  is short.

## Saving and defaults

- The new choices are kept with the others in `flyffweb.gameOptions` (options/gameOptions.ts), plus the slider's step
  (0-4, or Custom).
- First visit after this update (no slider step stored):
  - If any setting the slider covers was changed from last week's defaults (Resolution, Object Range, Characters, the
    two Item effect checks): the slider is Custom and every choice is kept; the new settings take their Best Looking
    values on a PC, Balanced values on a phone.
  - Names and camera settings do not count (my call, after the builder check): last week's doc told laggy players to
    hide names, and such a phone player should still get Balanced. Their hidden names stay hidden, as the slider never
    touches names. Options are saved whole, so "changed" means "differs from last week's default value".
  - Otherwise: a phone gets Balanced, a PC Best Looking.
- Changing any setting the slider covers makes it Custom. Moving the slider again sets them all.
- Names and camera settings are never touched by the slider.

## Checks

- Unit tests: the steps table (each step sets exactly these values, phone and PC); the first-visit rules; the frame
  cap's skipping (60 Hz and 120 Hz screens, caps 30 / 60 / Max); Auto resolution's steps, including the "did not help,
  go back up" case; the Effects filter; the Detail level by distance; the ground culling keeps the same patches in view.
- e2e (`displayOptions.spec.ts`, Chromium desktop + phone): the slider sets every setting at once and is kept after a
  reload; one setting changed makes it Custom; the phone window fits landscape.
- Speed (`townCrowd.spec.ts`, runs back to back on the same laptop): before and after, at full speed and 4x, for
  Best Looking, Balanced and Fastest; the ground's triangles before and after the culling. The numbers go in the doc.
  - The crowd test has no fighting, so Effects needs a fight added (players and monsters casting near and far).
  - The crowd stands 3-25 m away, so Detail needs players placed past 20 m and 40 m too.
  - One run with Chromium's software graphics (SwiftShader) for the chip-only settings (see the anti-goals).
- The owner checks on a real iPhone and Android phone (CDP slows the CPU only, not the graphics chip).

## Left to the builder

- Exact rects of the new rows and the slider, on desktop and phone, as long as the window keeps V15's look and fits.
- How the ground culling is done, within the draw-call limit above.
- Auto resolution's exact thresholds and step sizes, within the behaviour above.
- How the request carries its source and target for the Effects filter.
- The wording of the tooltips and the reload line.
