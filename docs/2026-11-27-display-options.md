# Display options: the Option window's Video page (2026-11-27)

The owner (after the town lag reports): players with weaker PCs and phones should be able to lighten what is drawn:
hide monster names, other players' names with everything over them, pet names, the item glow of other players and of
one's own items, a camera zoom that works on phones, and "other stuff to adjust graphics".

Built on branch `perf` (bcd43c0: culling to the nearest 60 / 30, one animation pass, the wisps' cost, the glow within
25 m), as branch `display-options`.

## Where

The Option window's **Video** tab, greyed until now, is V15's Video page (`APP_OPTEX_AV12`, `CWndOptVideo`,
`Source/_Interface/WndOption.cpp:616-1270`). Its options keep V15's names and places where V15 has the option; the
custom ones say so in the code. The window still opens on Game / Audio, then on the tab last chosen. Desktop: V15's
rects. Phone: four columns, as the Game / Audio page (Start → Option → Video).

Every option is kept in the browser with the others (`localStorage` `flyffweb.gameOptions`, options/gameOptions.ts) and
applies at once, no reload.

## The options

| Option (V15 name) | V15 | What it does here | What it saves |
|---|---|---|---|
| Resolution: High / Middle / Low | custom (in Field Detail's row) | the 3D view's pixel ratio at 100% / 75% / 50% of the screen's (at most 2, 1.5 on touch) | GPU fill: Middle draws 56% of the pixels, Low 25% |
| Object Range: High / Middle / Low | `m_nObjectDistant` | V15's `fDistant` row: how far trees and buildings are drawn (Middle is what was drawn) | draw calls and triangles of far objects |
| Characters: High / Middle / Low | custom (in Object Detail's row) | the nearest 60 / 30 / 15 movers on screen drawn (touch: 30 / 20 / 10); and (branch `weapon-glow`) the weapon glow of the nearest 16 / 10 / 6 other players holding a glowing weapon (touch: 8 / 5 / 3) | the CPU's posing and the GPU's skinned meshes per mover left out; the glow's particles past the limit |
| Item effect: My Items | `m_nSfxLevel` (split) | the own weapons' upgrade/element glow and the own wing cape cards' wisps | the glow's particles; the wisps' steps and points |
| Item effect: Others' Items | `m_nSfxLevel` (split) | the same for every other player | the same, for the whole crowd |
| Expand Camera Viewpoint | `!m_bZoomLimit` | the wheel and the pinch zoom out to 15, not 7 | (comfort) |
| Show Monster Name | `m_nMonName` (V15: "Show NPC Name") | monsters' tags; NPCs keep theirs (custom) | a sprite each |
| Show My Name | `m_nPlayerName` | the own tag | a sprite |
| Show Others Name | `m_nOtherPlayerName` | other players' whole tag (name, title, guild line and logo, Master/Hero mark, VIP star, badges, trophy) and the party HP bars over them (`RenderHP`, as V15) | a canvas texture and a sprite each, drawn without depth test |
| Show Pet Name | custom | raised pets' and pick-up / buff pets' tags | a sprite each |
| Camera Fix | `m_bCameraLock` | the camera turns behind you as you walk (already an option, now shown) | (comfort) |

Left out, as the browser has nothing behind them: Field Detail (one ground detail), Object Detail (movers have one
LOD), Shadow Detail (no shadows), BG effect (it hides 20 of mdlObj.inc's 1,207 models), Gamma / Brightness / Shade,
Display Damage, Weather, Window Mode, View Mask.

### "An option that is off costs nothing per frame"

- A hidden name: `nameTagOf` is not asked, no tag is made (`WorldScreen.tagOf`, `nameShown`), so nothing is placed or
  drawn. A check changed drops or makes the tags at once (`NameTagLayer.recolor`).
- Glow off: the movers it covers are skipped before `heldWeapons`; with both checks off one last empty tick ends the
  glow shown and then `tickGlows` returns at once. A wing cape's glow is set to none, and `WingGlow.step` returns at once.
- Characters, Object Range, Resolution: numbers read where they already were (`drawnLimit`, `ObjectPool.setRange`,
  `setRenderScale`).

## The phone's zoom

There was a two-finger pinch on the world already (cameraControls.ts), and no zoom buttons. Three things made it feel
broken, all fixed:

1. **A wide pinch walked the character.** The floating joystick takes any touch that lands on the left 40% of the
   world; at its first 8 px of movement it took the pointer, which ended the pinch (`lostpointercapture`), and the
   character walked. A pinch with fingers wider than about a fifth of the screen nearly always has one finger there.
   Now, while a pinch is on, the joystick gives that finger to the pinch (`JoystickOptions.mayClaim`,
   `CameraControls.pinching`). The joystick with one thumb and a camera drag with the other work as before.
2. **It hardly zoomed out.** The camera starts at zoom 6 and V15's ZOOMLIMIT (on) stops the zoom out at 7. The phone's
   Video page now has Expand Camera Viewpoint (out to 15).
3. **It was slow:** 40 px of spread a notch (0.5 of zoom), so a 200 px pinch moved 2.5 of the range. Now 25 px: 4.

Measured in the phone e2e (Pixel 7 landscape): a 200 px pinch apart 6 → 2; two 240 px pinches together 2 → 6.8 → 7
(the limit); with Expand Camera Viewpoint two more → 15. Before the joystick fix the same two pinches together moved
2 → 3.6 (only the first move of each counted).

## Checks

- Unit: optionWindow, gameOptions, nameTags, scene objects (`setRange`), cameraControls, worldGestures (the wide pinch);
  the whole client and scene suites pass (289 files, 3,937 tests). Typecheck: client, client node, scene, scene node,
  viewer.
- e2e also run: viewEquipOptions, cameraInvert, controls, landscape, mobileUx (its phone bag scroll fails as on main,
  one of the six fixed on `fix-stale-e2e`).
- e2e (`displayOptions.spec.ts`, chromium + phone): each option applied at once and kept, the next visit drawn with
  them, the phone's pinch in and out, to 7 and with Expand Camera Viewpoint past 10.
- Town crowd (`townCrowd.spec.ts`, `--project=perf`: a Pixel 7 landscape page on the owner's laptop, 100 players,
  half walking, half in wing capes; `DISPLAY_OPTIONS=light` or a JSON of options, `WEAPONS=1` arms every third with a
  +10 sword). The page's own work a frame ("cpu") and draw calls; "4x" is the CPU slowed to a phone's:

| Run | full speed | 4x slower | draws |
|---|---|---|---|
| default (bcd43c0's drawing) | 60 fps, 13.0 ms | 9.2 fps, 96 ms | 424 |
| names off (others, monsters, pets) | 60 fps, 13.0 ms | 9.2 fps, 96 ms | 394 |
| Characters Low | 60 fps, 9.1 ms | 9.2 fps, 92 ms | 291 |
| Resolution Low | 60 fps, 12.2 ms | 9.0 fps, 97 ms | 424 (the laptop's GPU was never the limit) |
| light (all of the above + Object Range Low, glow off) | 58-60 fps, 9.2 ms | 8.7 fps, 92 ms | 251 |
| **34 players with +10 swords**, default | **13.5-14.6 fps, 66-71 ms** | the page stalled (the test timed out) | **~7,100** |
| the swords, both glows off | 59 fps, 12.3 ms | 9.0 fps, 98 ms | 436 |
| the swords, light | 60 fps, 6.5 ms | 12.1 fps, 65 ms | 258 |

  The weapon glow is by far the largest cost a player can switch off: about 200 draw calls for each glowing weapon
  within 25 m (its 28 + 16 effects, `CPartsFire`'s slots). The names cost little on the CPU (their sprites are already
  placed only for the drawn movers). Resolution saves GPU fill, which a phone's GPU feels and the laptop's did not.
  At a phone's CPU speed most of the frame is the crowd's simulation and posing, which only Characters touches.

## The weapon glow's cost (branch `weapon-glow`)

The measurement above found the held weapons' upgrade glow by far the largest cost: about 200 draw calls for each
glowing weapon within 25 m. Its cause, from a CPU profile of the town crowd with 34 +10 swords (`PROFILE=1`, 17 fps):
each of a weapon's 28 effects (`sfx_itemnon01adv`: a quad, three particle sprays, two 82-point cones, all GLOW) was a
mesh a part, each its own draw call, each cone's buffers uploaded every frame (three.js's draw path ~30% of the
frame); each effect worked out its weapon's world matrix up the whole skeleton each step (~12%); the particles' step
made three arrays a particle a tick (~10%); the effects' maths (`drawList`) the rest.

- **Batched:** an effect played `batched` (the weapon glow's, `EffectRequest.batched`) has its additive quads and cones
  in one mesh a texture (`EffectRenderer`'s `GlowBatch`), the vertices placed on the CPU, the key alpha a vertex's.
  Additive blending with the depth write off sums the same in any order, so this draws what the meshes drew (pictures
  of a +10 and a +10 fire sword compared); the batches draw before the sorted effects, so a BLEND effect is drawn
  over a glow whatever their distances. Every other effect is drawn as before.
- **A weapon placed once a step** for all its effects (`WeaponGlows`' `stepOf`, the world screen's `stepsRun`).
- **Particles stepped in place** (`EffectModel.advance`, the same float sums).
- **The nearest only:** others' glow for the nearest 16 / 10 / 6 players holding a glowing weapon by Characters
  (touch 8 / 5 / 3), the own always (`GLOW_LIMITS`). Past the limit a weapon's glow ends, and grows back in (its 28
  effects, about 2 s) when it is among the nearest again.

| Town crowd, 34 +10 swords (`WEAPONS=1`) | full speed | 4x slower | draws |
|---|---|---|---|
| display-options (da62af1) | 17.3 fps, 55.7 ms | stalled | 7,113 |
| batched, placed once, particles in place | 42.4 fps, 21.3 ms | 4.2 fps, 229 ms (no stall) | 444 |
| and the nearest 8 (the perf page is a touch screen) | 58.1 fps, 14.6 ms | 9.1 fps, 99.8 ms | 444 |
| (the swords with both glows off, above, for comparison) | 59 fps, 12.3 ms | 9.0 fps, 98 ms | 436 |
