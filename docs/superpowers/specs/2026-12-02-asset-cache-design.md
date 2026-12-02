# Load once, share, keep a while (asset cache) — design

Owner, 2026-12-02: "optimize the map loadings, object loadings and other things that loads repeatedly by caching
efficiently and helps player play smoother and faster." Owner picked option A (load once, share, keep a while).

## Why

Downloads are already cached: Caddy sends every hashed file `immutable` for a year (hosting.md step 8), and the
character list prefetches the saved place (lobby/worldPrefetch.ts). What players feel is the work done again after the
download: glb parsing, Basis transcoding, building meshes, and uploading to the GPU. Today:

- each mover parses its own copy of its skeleton and parts and uploads its own geometry (moverModels.ts
  `loadMoverModel`): 20 monsters of one kind = 20 parses and 20 GPU copies. This is crowd pop-in and respawn hitching;
- a world change (`disposeWorld`) frees everything: the textures' refs drop to 0 and they are disposed at once, so do the
  world objects' models (ObjectPool, per stage), the motions (MoverViews.clips, per world) and effect models
  (effectModelProvider, per world). Coming back rebuilds all of it;
- tiles leaving the 5 x 5 window are unloaded at once (tileStreamer.ts `update`); a same-world REPLACE (town-to-town
  teleports in Madrigal keep the stage) unloads all 25 and a trip back loads all 25 again.

## Goals

1. Movers of the same model share one parse and one GPU copy of the geometry.
2. Things a player just used stay ready for a while: textures, world-object models, mover models, motions, effect
   models (across world changes), and map tiles (within a world).
3. Phones must not run out of memory: everything kept after its last use has a cap, smaller on touch devices, and the
   least recently used goes first.

Non-goals: storing files on the device (service worker / Cache Storage, option C, later if wanted); shader program
reuse across worlds (the warm-up already covers it); server-side loading; any look change.

Anti-goals: a monster's hit flash, see-through (invisible/siege) or hair colour leaking onto other movers that share
its model; a stale file after a patch (keys are content-hashed, nothing new here); memory growth without a cap.

## Approaches (picked: A)

- **A. Load once, share, keep a while.** Shared mover templates + idle caches with caps. Covers crowds, respawns,
  teleports back and walking back. Medium risk (shared geometry must never be disposed by one mover).
- B. Keep a while, no sharing. Lower risk, but crowds and respawns stay as slow as today.
- C. A plus files stored on the device. More work and an update risk; deferred.

## Design

**Idle caps (`cacheBudgets.ts`, scene package).** One place for the caps, picked by `(pointer: coarse)` like the pixel
ratio. My calls, tunable:

| What is kept after last use | PC | Phone / tablet |
| --- | --- | --- |
| Textures (GPU estimate) | 256 MB | 64 MB |
| World-object models (geometry bytes) | 128 MB | 32 MB |
| Mover models (geometry bytes) | 64 MB | 16 MB |
| Map tiles of this world | 25 | 9 |
| Motions | 400 | 150 |

**1. TextureCache keeps idle textures.** When a texture's refs reach 0 it moves to an idle LRU instead of being
disposed; `acquire` takes it back from there. Over the cap, the oldest idle ones are disposed. The cache is already
page-level (`SceneServices`), so this works across world changes by itself, effects' textures included.

**2. World-object models become page-level.** The model templates move out of ObjectPool (per stage) into a page-level
`ObjectModels` in `SceneServices`, ref-counted by tiles, with an idle LRU under its cap. Each stage's ObjectPool keeps
its tiles and instanced meshes and borrows templates from it.

**3. Tiles are parked, not dropped.** A tile leaving the 5 x 5 window is taken out of the scene but kept (ground, water,
objects, shapes) up to the cap; coming back into range puts it back without loading. Over the cap the parked tile
farthest from the player goes first, so after a teleport the old 3 x 3 is what stays. `loaded()`/`count()` keep
reporting only the tiles in range. Parked tiles go with the stage (a world change).

**4. Mover models are shared.** A page-level `MoverModels` cache keeps one parsed glb per key (skeletons, parts, held
items, rides, mounts, angels), ref-counted, idle LRU under its cap. Each mover gets a clone (`SkeletonUtils.clone`):
its own nodes, bones and materials (cloned, so flash, alpha, hair tint and texture sets stay per mover), sharing the
template's geometry. Shared geometry is marked; the release paths (assemble.ts, moverModels.ts `releaser`) skip
disposing it and give the key back instead. The template's geometry is disposed when it leaves the idle LRU.

**5. Motions and effect models live for the page.** The motion loader gets a page-level memo (LRU by count; clips are
CPU only and never changed). The effect model provider is made once per world screen instead of once per world.

ObjectPool's own glb path stays separate from mover models (it changes materials and drops skin attributes).

## Proof

- `npm test` + `npm run typecheck`; unit tests for each cache (reuse, release, cap eviction, a clone's material
  changes not reaching another clone, shared geometry not disposed by a release).
- Measured before (main) and after, same laptop: `townCrowd` (fps, time until the 100 models are in, GPU estimate) and
  a new `@perf` load-times spec: enter Flaris; same-world teleport away and back; world change into a dungeon and back.
- The owner's checks after: real phones (iPhone, Android) in town and on teleports, per the hand-over list.

## Left to the builder

Exact file names; how ObjectPool borrows from `ObjectModels`; the clone helper's shape; the load-times spec's
places (any town pair in Madrigal and one dungeon the test kit can REPLACE into).
