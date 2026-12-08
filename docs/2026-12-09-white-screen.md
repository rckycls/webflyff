# White screen (2026-12-09): less GPU memory, and Reload when the picture stays lost

Branch `white-screen` (FlyffWeb). Web client only: no server, data or convert change.

## Why the screen goes white

The "white" is Madrigal's pale sky colour. It is all the game can draw when the browser has dropped the game's 3D
picture (the WebGL context), most often because the graphics card ran short of memory, sometimes a driver hiccup.

- Since 12-08 (`fixes-1207`, ContextRecovery) the client brings the picture back by itself when the browser gives the
  context back. Before that, the screen stayed pale until a reload.
- If the browser never gives it back (Chrome refuses 3D to a site after its GPU process crashed a few times), the
  screen stayed pale with no word why.
- The asset caches (12-03) kept up to 256 + 128 + 64 MB of unused models and textures, plus 25 parked map tiles with
  their objects, on the graphics card of a PC. The first white-screen reports came after that.

## What changed

1. **Smaller caches** (`packages/scene/src/assets/cacheBudgets.ts`):

   | Kept while unused | PC before | PC now | Phone / tablet before | Phone / tablet now |
   |---|---|---|---|---|
   | Textures | 256 MB | 96 MB | 64 MB | 32 MB |
   | World-object models | 128 MB | 48 MB | 32 MB | 16 MB |
   | Mover models | 64 MB, 300 | 32 MB, 150 | 16 MB, 100 | 8 MB, 60 |
   | Parked map tiles | 25 | 12 | 9 | 4 |
   | Motions (CPU only) | 400 | 400 | 150 | 150 |

   A teleport back to where you just were is no longer always instant: about half the old place's tiles are kept.

2. **A box with Reload** when the world has not been drawn for 10 seconds while it should be (the picture lost and not
   given back, its textures never back, or the world's draw failing every frame):
   "The game picture was lost (the graphics card may be short of memory). Reload the page to get it back."
   - **Reload** reloads the page.
   - **Later** closes the box until the picture comes back and is lost again.
   - The box closes by itself once the picture is back. A loss the browser gives back within 10 seconds shows nothing.

## Tests

- `apps/client/test/pictureWatch.test.ts` (unit): the 10-second rule, the box, Later.
- `apps/client/e2e/pictureLost.spec.ts` (PC + phone): drops the picture with `WEBGL_lose_context`, given back after
  1 s (no box), not given back (box), given back late (box goes), Later, and Reload reloading the page.

## By hand (after the website update)

1. Play as usual for a while on a weak PC and a phone: the white screen should come less often.
2. If it still comes and stays, the box with Reload shows after 10 seconds.
