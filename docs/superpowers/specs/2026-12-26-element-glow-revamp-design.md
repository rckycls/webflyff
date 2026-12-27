# Element glow revamp: design

2026-12-26. Web client only. No server, Resource or data change.

## What and why

The owner asked for an "element glow revamp" and picked **B + A** from the option pictures
(`docs/element-glow-2026-12-26/options-sword.jpg`, bottom row; `pick-other-weapons.jpg`).

Today a weapon with an element glows the way V15 draws it: the same small sprites along the weapon, in one of five
colours (`render/weaponGlow.ts`). The five elements look alike, electricity has no lightning, and a weapon under +6 with
an element level under 4 shows nothing.

After this change a weapon with an element shows:

- **A sheen (A):** the weapon itself is tinted and edged in the element's colour.
- **Element effects (B):** each element moves its own way along the weapon.

| Element | Effects |
|---|---|
| Fire | flames rising off the weapon, with embers above |
| Water | blue mist, and drops that fall |
| Electricity | lightning arcs along the weapon, with short side branches |
| Wind | pale green streaks that swirl around it |
| Earth | small stones circling it, and falling dust |

## Rules

**Who glows.** Every held weapon with an element (level 1 and up), in either hand, both yoyos included. A weapon skin
with a fixed glow (weapon fashion) follows the same rules with its fixed numbers, as today.

**How strong.** Two numbers, each with its own job:

| Number | Sets | Steps |
|---|---|---|
| Element level | how much effect | 1-3 few, 4-6 some, 7-9 many, 10 and up the most, and the sheen pulses slowly |
| Upgrade (+N) | how bright the sheen is | faint up to +5, brighter each level from +6 to +10; +11 and up as +10 |

An Ultimate weapon's sheen is always at its brightest.

**What does not change.**

- A weapon with no element keeps today's upgrade glow (+6 and up, Ultimate always), drawn as today.
- Option > Video: My Items / Others' Items turn it on and off, as today.
- Other players' weapons glow within 25 m, only for the nearest few (the crowd limit), as today. Your own always glows.
- A hidden player (Dark Illusion) shows no glow, as today.

**Changed on purpose.**

- A weapon with element level 1-3 and under +6 showed nothing; it now shows a faint sheen and a few effects.
- The old element sprites no longer play on a weapon with an element. The new look replaces them.

## Not in this change

- Armor with an element, the armor set glow, wing cape wisps, Bear Doll charms, the black skins' smoke.
- The original Neuz client.
- New options or settings.

## What would make it a failure

- A town of glowing weapons runs slower than today.
- The elements are hard to tell apart at normal camera distance.
- The sheen hides the weapon's own art, or a weapon skin's look.
- One player's sheen shows on another player's copy of the same weapon.

## Approaches

1. **The web client's own effect (chosen).** Drawn by the client's own code, the way the wing cape wisps, the Bear Doll
   charm and the black skins' smoke already are: all weapons' effects in a few draws, the shapes made in the shader. Any
   look is possible and the cost is under our control.
2. **The game's effect files.** Play existing V15 effect files through the effect manager, as the glow does now. The look
   is limited to the art in the files (there is no lightning to reuse), and each small effect is its own object.
3. **A screen-wide glow pass.** A true soft halo round the whole outline, as in the pictures. It costs every frame on
   every phone, for the whole screen. Too heavy.

The owner talked about the look, not how it is made, so approach 1 is my call.

## How it is built (my calls)

- **A new file `render/elementGlow.ts`**, next to `weaponGlow.ts`. `weaponGlow.ts` keeps the plain upgrade glow and
  hands a weapon with an element to the new code. The rules (who glows, the two strength numbers) are plain functions
  with no drawing in them, so they are tested without a browser.
- **Effects:** all weapons' flames, mist, drops, embers, dust and stones are one `Points` draw; lightning arcs and wind
  streaks are one ribbon mesh (as the smoke strands are). They start on the game's own glow line of the weapon (the
  sword-trail points in the model file), as today's glow does and as the pictures show. Flames, drops and dust are left
  behind in the world when the weapon swings; arcs, streaks and stones stay with the weapon.
- **Sheen:** a second, see-through copy of the weapon's meshes in the element's colour, brightest at the edges, added
  over the weapon. It is its own object per held weapon, so shared materials are never changed. One extra draw per
  glowing weapon. Soft colour puffs along the glow line give the halo.
- **Cost limit:** at most 40 points and 6 ribbons per weapon at the top step; the crowd limit already caps how many
  weapons glow.
- **Wiring:** `WorldScreen.tickGlows` already finds the glowing weapons, their options and the limits; it passes them on.
  The test hook that counts glowing weapons counts the new ones too.

## Differences from the pictures

- The pictures are stills painted over the models. In the game the effects move.
- The pictures blur a halo round the whole outline. In the game the halo comes from the puffs along the glow line, so
  the handle gets the coloured edge and tint, not a wide halo.
- On a bow, staff or knuckle the glow line covers only part of the weapon (one limb, the head, the fingers), as in the
  second picture. The sheen covers the whole weapon.

## Checks

- Unit tests: the rules (who glows, the steps from the element level, the sheen from the upgrade, Ultimate, weapon
  skins), and the particle bookkeeping with a fake clock.
- The related existing tests (`weaponGlow.test.ts`, the display-options hooks). Not the full suite.
- Pictures of the real effect from the real code, on the Angel weapons, all five elements at each step, sent to the
  owner before any merge.
- Not run against live servers.

## Where the work goes

FlyffWeb branch `element-glow`, in its own worktree. Not merged and not pushed until the owner says so.
