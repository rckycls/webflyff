# Asset cache (2026-12-02): load once, share, keep a while

Branch `asset-cache` (FlyffWeb). Web client only: no server, data or convert change.

## What changed

- **Textures** a model no longer uses stay in memory for a while (up to a cap), so the next model that needs them
  does not download and decode them again.
- **World objects** (trees, houses, rocks) are loaded once for the whole page, not once per world. Going
  Flaris -> dungeon -> Flaris finds Flaris' objects still there.
- **Map tiles** you walk or teleport away from are parked (taken out of the scene but kept whole) instead of thrown
  away. Teleporting back to where you were is instant. The oldest parked tiles go first when over the cap; a world
  change lets them all go.
- **Movers** (players, monsters, NPCs, pets), held weapons, rides, mounts and ground drops: each model file is parsed
  once and shared. 100 players with the same hair use one copy of its shape on the GPU. Each mover still has its own
  colours (hair dye, hit flash, see-through) so nothing leaks from one to another.
- **Motions** (walk, attack, ...) are loaded once for the page.
- **Effect models** (spell shapes) are kept across world changes.

Every cache has a cap, smaller on phones and tablets (touch screens):

| Kept while unused | PC | Phone / tablet |
|---|---|---|
| Textures | 256 MB | 64 MB |
| World-object models (shapes and their textures) | 128 MB | 32 MB |
| Mover models | 64 MB, 300 models | 16 MB, 100 models |
| Parked map tiles | 25 | 9 |
| Motions | 400 | 150 |

2026-12-09: these caps were lowered (about half or less) against the white screen; see `2026-12-09-white-screen.md`.

## Before / after

The laptop was busy with other work while measuring (CPU 37% before a run started), so all numbers are higher than on
a quiet machine. Both columns ran back to back under the same load, so they compare fairly. (Before = `5255780`,
after = this branch.)

| Phase (`loadTimes` perf spec) | Before | After |
|---|---|---|
| Enter Flaris (first time, nothing cached yet) | 8442 ms | 8747 ms (same, noise) |
| A crowd arrives | 4492 ms | 3771 ms |
| More of the same crowd | 3801 ms | 2643 ms |
| Teleport away (new place) | 1203 ms | 1253 ms (same) |
| **Teleport back** | 2121 ms | **69 ms** |
| Arena (another world) | 1311 ms | 822 ms |
| **Back to Flaris** | 1998 ms | **621 ms** |
| A crowd after a world change | 3972 ms | 2817 ms |

The first round (CPU 85% busy, very noisy) showed the same pattern: teleport back 2243 -> 41 ms, back to Flaris
3842 -> 953 ms.

| Town crowd of 100 (`townCrowd`, CROWD=100) | Before | After |
|---|---|---|
| Full speed | 36.4 fps (CPU 23.5 ms) | 34.6 fps (CPU 25.1 ms), within noise |
| CPU 4x slower | 7.3 fps | 7.2 fps |
| 40 arrive at once, frames over 50 ms | 10 of 109 | 1 of 139 |
| Draw calls / triangles | 374 / 357,586 | 374 / 357,586 (same) |
| GPU geometries | 446 | 274 |
| JS heap | 61 MB | 58 MB |

The frame does the same work (same draws and triangles), so fps is not lower; the GPU holds fewer copies of the same
shapes. The first entry into the game is not faster: the caches only help what is loaded again.

## Phone checklist (by hand, iPhone and Android)

Do each on an iPhone (Safari) and an Android phone (Chrome):

1. Enter Flaris. The town draws as before (houses, trees, NPCs).
2. Stand in a crowd (town centre). Players' hair colours and weapons are their own; no one's dye shows on another.
3. Flaris -> Saint Morning -> Flaris. Coming back is quicker than the first time; nothing is missing or black.
4. Enter a dungeon and come back. Monsters, drops and spell effects still draw.
5. Play 10 minutes (walk, fight, teleport a few times). No reload, no crash, no "page reloaded" from the phone.

If a phone reloads the page by itself, tell me: its caps can be made smaller (`packages/scene/src/assets/cacheBudgets.ts`).

## How to measure again

```powershell
npx playwright test -c apps/client/playwright.config.ts --project=perf loadTimes
```

```powershell
$env:CROWD = '100'; npm run test:perf:client -- townCrowd
```

Run `loadTimes` twice and keep the second (the first warms the disk). Close other heavy programs first.
