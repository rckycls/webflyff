# Graphics presets: the Video page's Fastest-to-Best-Looking slider (2026-11-28)

The owner, after last week's lag reports: more ways to make the game smoother on mobile browsers while it still looks
great, then "add these options as display video options, with presets like Dota 2 does: Fastest to Best Looking". The
owner chose **today's look + speed**: Best Looking is the game as it looks today, each step down trades a little look
for speed. No new looks this round (V15's shadows, bloom, sky and weather are for later).

Design: `docs/superpowers/specs/2026-11-28-graphics-presets-design.md`; plan: `docs/superpowers/plans/2026-11-28-graphics-presets.md`.
Branch `graphics-presets` (from main 4627df7). Client code only: no server change, no convert, no new assets.

## The page

Start → Option → Video. Desktop: V15's rows where V15 has them, the new rows in the page's free lower half; the Graphics
slider at the bottom. Phone: the slider across the top, the rest in the four columns.

![desktop](2026-11-28-graphics-presets/graphics-first-desktop.png)
![phone](2026-11-28-graphics-presets/graphics-first-phone.png)

- **Graphics** (the slider): Fastest, Fast, Balanced, Good, Best Looking. Moving it sets every setting below that it
  covers, at once (no reload; Anti-Aliasing excepted). Under it, the step's name, or **Custom** once any of those
  settings is changed by hand; the knob stays where it was, and a press on it (or an arrow toward its end) puts that
  step's settings back. Names and camera settings are never the slider's.
- **Resolution**: High, Middle, Low as last week, plus **Auto**: sharp, made softer a step only while frames are slow
  (about 2 s over budget), then tried a step sharper after about 5 s on budget, and kept there if frames stay on
  budget. A step that did not make frames faster (the processor was the limit, not the graphics chip) is taken back;
  a step that was taken back is not tried again for 30 s, then 60, then 120. Changing Frame Rate starts Auto again
  from sharp.
- **Detail** (new): the other characters' lighter models by distance, as V15's Object Detail. High: everyone at full
  detail (as before). Middle: lod1 from 20 m, lod2 from 40 m (V15's High). Low: 10 m and 20 m (V15's default). The own
  character, the target, the party and the own pets are always at full detail.
- **Effects** (new): High every skill and hit effect; Middle others' only within 25 m (yours, your pet's and your
  party's everywhere); Low only yours, your pet's and your party's. Arrows and wand shots count as effects (they still
  fly and hit; only their picture is left out). Level ups, spawns and effects at a place always show.
- **Frame Rate** (new): 30, 60 or Max (the screen's own rate, as before).
- **Anti-Aliasing** (new): smooth edges; read when the page starts, so a change says "Applies after a reload."

### The steps

| Setting | Fastest | Fast | Balanced | Good | Best Looking |
|---|---|---|---|---|---|
| Resolution | Low | Middle | Auto | High | High |
| Object Range | Low | Low | Middle | Middle | High |
| Characters | Low | Low | Middle | High | High |
| Detail | Low | Low | Middle | High | High |
| Effects | Low | Middle | Middle | High | High |
| My Items' glow | on | on | on | on | on |
| Others' Items' glow | off | off | on | on | on |
| Frame Rate, phone | 30 | 30 | 60 | 60 | 60 |
| Frame Rate, PC | 30 | 60 | 60 | Max | Max |
| Anti-Aliasing | off | off | off | on | on |

**First visit after this update:** a phone starts at Balanced, a PC at Best Looking. A player who changed Resolution,
Object Range, Characters or an Item effect check last week keeps those choices and sees Custom (the new settings take
the device's first step's values). Hidden names stay hidden: they never decide the step.

**Left out: Water and Cloud Sea.** Off would have drawn exactly the same pixels (the cloud sea's two layers are one
draw; still water only stops switching textures), so there was nothing to save.

## Always on (no setting)

- **The ground in 2 x 2 pieces a tile**, each culled by the camera on its own (it was one piece over a whole 512 m tile
  while the fog ends at 400 m). Same picture.
- **Shaders prepared during loading** (`compileAsync`, at most 3 s more on the loading screen): the first hit no longer
  builds the effect shader in the middle of the fight.

## Measured

`townCrowd.spec.ts`, the owner's laptop, a Pixel 7 landscape page (so a phone's settings), 100 players.

**The ground split** (Balanced, no fight), back to back:

| Ground | Triangles | Draws | 4x CPU | Software graphics |
|---|---|---|---|---|
| whole tile (before) | 499,794 | 358 | 93.8 ms, 9.3 fps | 4.2 fps |
| **2 x 2 (kept)** | 357,586 | 374 | 92.9 ms, 9.2 fps | 6.5 fps |
| 4 x 4 | 313,170 | 430 | 93.2 ms, 9.3 fps | 6.3 fps |

"4x CPU" slows only the processor (a phone's speed); "software graphics" (`E2E_SOFTWARE_GL=1`) draws on the processor,
so triangles cost time there as they do on a phone's graphics chip.

**The steps**, with FIGHT=1 (a third of the crowd using skills on ten monsters) and FAR=1 (half the crowd 20-60 m out):

| Run | Full speed | 4x CPU (a phone) | Draws | Triangles | Software graphics |
|---|---|---|---|---|---|
| Today's look (last week's phone settings) | 21.6 fps, 43.6 ms | 5.9 fps, 159 ms | 3,668 | 387k | 2.2 fps |
| Best Looking | 19.4 fps, 48.9 ms | 5.1 fps, 186 ms | 3,690 | 413k | |
| **Balanced** (a phone's first step) | **60 fps**, 11.5 ms | **9.1 fps**, 94 ms | 539 | 350k | 6.0 fps |
| Fastest | 30 fps (its cap), 6.6 ms | 11.4 fps, 70 ms | 264 | 269k | 9.0 fps |

- A fight is where the old phone drawing fell apart: 34 players' skill effects made about 3,300 draw calls a frame.
  Effects Middle (Balanced) draws only those near you: 539 draws, and the page holds 60 fps.
- Best Looking is about 10% slower than today's look: its Object Range is High (V15's farthest, approved in the steps
  table), 26k more triangles. Everything else at Best Looking is today's drawing.
- "Today's look" is these settings on this branch, so it already has the two always-on fixes (measured above); main
  was not run again for this table.
- Runs that fall under 30 fps "fail" only the test's own 30 fps bar; the numbers are what counts here.

## Checks

- Unit: gameOptions, framePacer, autoResolution, moverDetail, moverViews, moverModels, assemble, effectFilter,
  combatEffects, page3d, boot, terrain, effectRenderer, optionWindow, missiles. Whole suite 6,597 passed; the only 2
  failures are apps/web timeouts (vipImages, vipPerksJob) that fail on main too. Typecheck clean.
- e2e (Chromium desktop + Pixel 7 landscape): displayOptions (the slider at once, Custom, a kept step from the start,
  the window inside a landscape phone), viewEquipOptions, fight (no new shader at the first hit). Whole browser suite
  542 passed, 54 skipped, 1 failed: mouseDrag (a left press walking) fails 3 of 3 on main too. After the review
  fixes, displayOptions, fight, viewEquipOptions, jobs and world again on both: 95 passed, 1 skipped.

## For the owner to check on real phones

1. An Android phone with a 90 or 120 Hz screen, at Balanced, 15 minutes in Flaris: it should stay smooth and not get hot
   (Frame Rate 60). Then try Max to compare.
2. An iPhone in Safari: the loading screen should not take noticeably longer (the shader warm-up).
3. Anti-Aliasing: change it, reload, and the edges change.
4. Resolution Auto in a crowded town: the picture should soften only now and then, never flicker.
