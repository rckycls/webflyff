# Asset cache (load once, share, keep a while) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the web client from parsing, transcoding and uploading the same models, textures, tiles and motions again
and again: share mover models, and keep what was just used for a while under per-device caps.

**Architecture:** Page-level caches hang off `SceneServices` (made once a page in `loadSceneServices`): TextureCache
(gains an idle LRU), ObjectModels (world-object templates, moved out of the per-stage ObjectPool), ModelCache (mover glbs,
handed out as clones sharing geometry), MotionCache (first animation of a glb). Per-world: TileStreamer parks tiles that
leave range. Every cap comes from `cacheBudgets()`; a cap of 0 is today's behaviour, so every existing test keeps its
meaning.

**Tech Stack:** TypeScript, three.js 0.186.1, Vitest, Playwright (Chromium, `perf` project).

**Spec:** `docs/superpowers/specs/2026-12-02-asset-cache-design.md`

## Global Constraints

- Caps (PC / touch, `(pointer: coarse)`): textures 256 MiB / 64 MiB; world-object models 128 MiB / 32 MiB; mover models
  64 MiB / 16 MiB and 300 / 100 entries; parked tiles 25 / 9; motions 400 / 150. MiB = 1024 * 1024.
- Over a cap, the least recently used idle entry goes first (tiles: farthest from the player first).
- A cap of 0 (every constructor's default) means today's behaviour: dispose on last release.
- A failed load is never kept: the next acquire tries again.
- No new npm dependencies. No look change. Comments in the repo's voice, dated `2026-12-02 (asset-cache)`.
- Quick checks only: `npm test`, `npm run typecheck`, and the one perf spec this plan adds (owner runs full suites).
- Work in `C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\asset-cache` (branch `asset-cache`); never edit src
  while a Playwright run is going.

## Review Focus

1. A mover whose view goes before its model arrives: the copy's keys must still be given back (no ref leak, template idles).
2. Two movers of one model: one's hit flash, see-through alpha or hair tint must not show on the other.
3. A release path disposing shared geometry: the other movers' meshes would be re-uploaded or vanish.
4. An idle entry evicted and then asked for again (or asked for while it is being evicted): it must load again, not hand
   out disposed geometry/textures.
5. A tile parked while still downloading, then wanted again: it must come back into the scene once it arrives.

---

### Task 1: Load-times perf spec (the "before" numbers)

**Files:**
- Modify: `apps/client/src/testHooks.ts` (ClientHooks), `apps/client/src/world/WorldScreen.ts:1133` (`registerWorld({...})`)
- Create: `apps/client/e2e/loadTimes.spec.ts`

**Interfaces:**
- Produces hooks: `mapReady(): Promise<void>` (the stage's `ready()`; rejects `new Error('no stage')` without one),
  `models(): { done: number; total: number }` (`this.views?.progress() ?? { done: 0, total: 0 }`).

- [ ] **Step 1:** Add both hooks to `ClientHooks` (with doc comments) and to the `registerWorld` object.
- [ ] **Step 2:** Write `loadTimes.spec.ts`, `{ tag: '@perf' }`, `test.setTimeout(300_000)`, built like
  `worldChangeRun.spec.ts` (createWorldScript, playGateway, enterFlaris, writeReplace, writeAddSelf) and `townCrowd.spec.ts`
  (writeAddPlayer/writeAddMonster, `script.later`). It logs one line per phase (`console.log` and a test annotation
  `load times`), each the ms from the push to the condition:
  - `enter`: `enterFlaris` until it resolves;
  - `crowd`: ADD 30 monsters (3 kinds x 10) and 30 dressed players (3 looks x 10) round SQUARE; until `models().done === models().total` and total grew;
  - `more of the same`: ADD 60 more with new object ids and the same kinds and looks (the testkit has no remove
    writer; this is what a respawn or a crowd growing costs); same condition;
  - `teleport away` / `teleport back`: REPLACE within MADRIGAL to `[SQUARE[0] - 2048, groundAt(...), SQUARE[2]]` (4 tiles
    west; check the tile is in the manifest), then back to SQUARE; until `mapReady()` resolves after `perf().loadedTiles`
    holds the destination tile;
  - `arena` / `back to Flaris`: REPLACE to 208 + ADD self (as worldChangeRun), until `data-world-id` changes and the Start
    button is visible; then back the same way.
- [ ] **Step 3:** Run it twice on this commit (the first warms the disk cache; keep the second):
  `npx playwright test -c apps/client/playwright.config.ts --project=perf loadTimes` — expect `1 passed` and the 7 lines.
  Then `CROWD=100 npm run test:perf:client -- townCrowd` once — keep its `full speed` line.
- [ ] **Step 4:** Commit (`test(perf): load times spec + mapReady/models hooks`), and keep the numbers for Task 8.

### Task 2: Cache budgets + idle textures

**Files:**
- Create: `packages/scene/src/assets/cacheBudgets.ts`
- Modify: `packages/scene/src/assets/loaders.ts` (TextureCache), `packages/scene/src/boot.ts` (SceneServices,
  loadSceneServices), `packages/scene/src/index.ts` (exports)
- Test: `packages/scene/test/assets.test.ts`

**Interfaces:**
- Produces:
  `interface CacheBudgets { textureBytes: number; objectModelBytes: number; moverModelBytes: number; moverModels: number; tiles: number; motions: number }`,
  `PC_BUDGETS`, `TOUCH_BUDGETS` (Global Constraints values), `cacheBudgets(coarse?: boolean): CacheBudgets` (default
  from `matchMedia('(pointer: coarse)')`, PC when matchMedia is missing).
- `new TextureCache(store, load, overlay, idleBytes = 0)`; `size()` stays "textures held"; new `idleSize(): number`.
- `SceneServices` gains optional `budgets?: CacheBudgets` (later tasks add their caches beside it).

- [ ] **Step 1: Failing tests** in `describe('TextureCache')`:
  - `'keeps a released texture idle under its cap and hands it back without loading'`: idleBytes 1000, 64-byte texture;
    acquire, release -> `dispose` not called, `size()` 0, `idleSize()` 1; acquire again -> same texture, `load` called once.
  - `'disposes the least recently used idle textures over the cap'`: idleBytes 128, three 64-byte keys a, b, c released in
    that order -> a disposed, b and c not; overlay sum equals 128.
  - `'drops a failed texture instead of keeping it idle'`: load rejects once then resolves -> second acquire loads again.
  - `'keeps a texture released while loading idle once it arrives'`: deferred load, release before arrival -> not disposed,
    `idleSize()` 1.
  - `cacheBudgets(true)` equals TOUCH_BUDGETS, `cacheBudgets(false)` PC_BUDGETS.
- [ ] **Step 2:** Run `npx vitest run packages/scene/test/assets.test.ts` — the new tests fail.
- [ ] **Step 3:** Implement: idle entries stay in `entries` with `refs === 0` and in an insertion-ordered `idle` Map
  (re-inserted on use); `idleTotal` in bytes; an entry bigger than the cap is disposed at once. The checkerboard never
  idles. `loadSceneServices` makes `budgets = cacheBudgets()` and passes `budgets.textureBytes`.
- [ ] **Step 4:** `npx vitest run packages/scene/test/assets.test.ts` — all pass (old tests unchanged).
- [ ] **Step 5:** Commit `feat(scene): idle texture cache with per-device caps`.

### Task 3: World-object models become page-level

**Files:**
- Create: `packages/scene/src/world/objectModels.ts` (templates, moved out of `objects.ts`: `Template`, `ModelEntry`,
  `worldMaterial`, `levelOf`, load/acquire/release/disposeTemplate)
- Modify: `packages/scene/src/world/objects.ts`, `packages/scene/src/world/WorldStage.ts:155`, `packages/scene/src/boot.ts`
- Test: `packages/scene/test/objects.test.ts`

**Interfaces:**
- Produces: `class ObjectModels { constructor(store, loaders, cache, overlay, idleBytes = 0); acquire(key: string): Promise<ObjectTemplate | null>; release(key: string): void; heldCount(): number; idleCount(): number }`
  (`ObjectTemplate` = today's `Template`, exported as a type).
- `new ObjectPool(store, loaders, cache, overlay, models?: ObjectModels)` — without `models` it makes its own with cap 0.
  `modelCount()` returns `models.heldCount()`.
- `SceneServices.objectModels?: ObjectModels`; `WorldStage` passes it to its ObjectPool.

- [ ] **Step 1: Failing tests** (new `describe('ObjectModels')` in objects.test.ts, using the file's `setup()` fakes):
  - `'keeps a model idle after its last tile and gives it to the next pool without parsing'`: one ObjectModels (cap
    10 MB) shared by two pools; pool A places tile 0_0 with BOX, `dispose()`; pool B places BOX -> `parseAsync` called
    once, `cache.release` not called, geometry not disposed.
  - `'disposes idle models past the cap, oldest first'`: cap = bytes of one BOX template; release BOX then TREE -> BOX
    disposed, TREE idle; `idleCount()` 1.
  - `'loads a model again after a failure'`.
- [ ] **Step 2:** `npx vitest run packages/scene/test/objects.test.ts` — new tests fail.
- [ ] **Step 3:** Move the template code; ObjectPool's `acquire`/`release` call `models`. Same LRU rule as Task 2,
  bytes = `template.bytes`. Overlay bytes: added on load, taken back on dispose (idle ones stay counted: they are on the
  GPU). `loadSceneServices` makes it with `budgets.objectModelBytes`.
- [ ] **Step 4:** `npx vitest run packages/scene/test/objects.test.ts packages/scene/test/worldStage.test.ts` — all pass.
- [ ] **Step 5:** Commit `feat(scene): world-object models kept page-wide across worlds`.

### Task 4: Parked tiles

**Files:**
- Modify: `packages/scene/src/world/tileStreamer.ts`, `packages/scene/src/world/WorldStage.ts:158` (pass
  `parked: services.budgets?.tiles ?? 0`)
- Test: `packages/scene/test/streamer.test.ts`

**Interfaces:**
- `StreamerDeps.parked?: number` — tiles kept out of range (default 0). New `parkedCount(): number`.
- `loaded()`, `count()`, `progress()`, `ready()` keep counting only tiles in range (visible + ring). `tileData` and
  `heightAt` may answer for a parked tile (doc comment updated).

- [ ] **Step 1: Failing tests:**
  - `'parks a tile that leaves range and puts it back without loading it again'`: parked 25; update at tile (5,5), then
    (9,5), then (5,5) -> `store.tile` called once per key; the 3 x 3 groups of (5,5) back in the scene; `loaded()` lists only
    the 25 in range.
  - `'unloads the parked tiles farthest from the player first'`: parked 9; jump (5,5) -> (20,5): the 9 kept are the
    3 x 3 round (5,5); the other 16 unloaded (objects `releaseTile` called for them).
  - `'shows a tile parked while downloading once it arrives and is wanted again'` (Review Focus 5).
  - `'parks nothing with the default deps'`: today's behaviour.
  - `dispose()` unloads parked tiles too.
- [ ] **Step 2:** `npx vitest run packages/scene/test/streamer.test.ts` — new tests fail.
- [ ] **Step 3:** In `update`: entries not wanted stay in `entries` (out of the scene via `place`) when `parked > 0`;
  then, while more than `parked` entries are out of range, `unload` the one with the largest Chebyshev distance from the
  new centre (ties: the one parked earliest). Keep a `wanted: Set<string>` for `loaded()`.
- [ ] **Step 4:** `npx vitest run packages/scene/test/streamer.test.ts packages/scene/test/worldStage.test.ts` — pass.
- [ ] **Step 5:** Commit `feat(scene): park map tiles that leave range (same-world teleports back are instant)`.

### Task 5: Shared mover models (ModelCache) and motions (MotionCache)

**Files:**
- Create: `packages/scene/src/assets/modelCache.ts`, `packages/scene/src/assets/motionCache.ts`
- Modify: `packages/scene/src/character/assemble.ts:268-285` (release skips shared geometry), `packages/scene/src/boot.ts`,
  `packages/scene/src/index.ts`
- Test: `packages/scene/test/modelCache.test.ts`, `packages/scene/test/assemble.test.ts`

**Interfaces:**
- `interface ModelCopy { scene: Object3D; animations: AnimationClip[]; release(): void }` (`release` gives the key back once).
- `class ModelCache { constructor(load: (key: string) => Promise<Pick<GLTF, 'scene' | 'animations'>>, idleBytes = 0, idleEntries = 0); acquire(key: string): Promise<ModelCopy>; heldCount(): number; idleCount(): number }`
- `cloneModel(source: Object3D): Object3D` — `source.clone()`; every SkinnedMesh gets
  `new Skeleton(sourceBones.map(b => cloned(b) ?? b), boneInverses cloned)` bound with the source's `bindMatrix`; every
  Mesh's material(s) `.clone()`; geometry shared.
- `isSharedGeometry(geometry: BufferGeometry): boolean` — the template marks its geometries `userData.sharedModel = true`.
- `loadModelCopy(services: Pick<SceneServices, 'store' | 'loaders' | 'models'>, key: string): Promise<ModelCopy>` —
  `services.models?.acquire(key)`, else a fresh `loadGltf` with a no-op `release` (unshared, disposed as today).
- `class MotionCache { constructor(load: (key: string) => Promise<Pick<GLTF, 'animations'>>, limit = 0); first(key: string): Promise<AnimationClip | null> }`
  — LRU by count; a rejected load is forgotten.
- `SceneServices.models?: ModelCache` (cap `moverModelBytes`, `moverModels`), `SceneServices.motions?: MotionCache`
  (cap `motions`), both loading through `loadGltf(store, loaders.gltf, key)`.

- [ ] **Step 1: Failing tests** (`modelCache.test.ts`, fake load giving a scene with a skinned mesh on two bones, a plain
  mesh, materials with `userData.texture`):
  - `'parses a key once for two copies that share geometry and have their own nodes, bones and materials'`.
  - `'a change to one copy's material (opacity, onBeforeCompile, userData.texture) does not reach the other'` (RF 2).
  - `'binds a copy's skinned mesh to the copy's own bones'` (bone positions moved on copy A leave copy B's skeleton alone).
  - `'keeps a released template idle and disposes its geometry only when evicted'` (bytes cap and count cap, LRU).
  - `'gives the key back when a copy is released before the caller used it'` and `release()` twice counts once (RF 1).
  - `'a template with no geometry (a skeleton glb) is still evicted by the entry cap'`.
  - `'loads again after eviction and after a failure'` (RF 4).
  - MotionCache: one load for two `first(key)`; LRU drop past `limit`; null for a glb without animations; retry after failure.
  - assemble.test.ts: `'release leaves shared geometry alone'` — assemble from `cloneModel` copies, `release()` does not
    call `dispose` on geometry marked shared (RF 3), still disposes unshared geometry.
- [ ] **Step 2:** `npx vitest run packages/scene/test/modelCache.test.ts packages/scene/test/assemble.test.ts` — fail.
- [ ] **Step 3:** Implement; template bytes = sum of `geometryBytes` of its geometries (scene's `gpuMemory`); idle when
  refs reach 0; evict past either cap (oldest first): dispose template geometries and materials. ModelCache does not add
  to the overlay (MoverViews counts each view's geometry, as today). In assemble.ts `release`, `if (!isSharedGeometry(...)) mesh.geometry.dispose()`.
- [ ] **Step 4:** the two test files pass; `npm run typecheck` passes.
- [ ] **Step 5:** Commit `feat(scene): shared mover model copies and a motion cache`.

### Task 6: The client loads movers, items and drops through the caches

**Files:**
- Modify: `apps/client/src/world/render/moverModels.ts` (loadMoverModel, plainModel, loadRideModel, wingClips, wingCape,
  loadMountModel, releaser, loadHeldItems), `apps/client/src/world/items/groundModels.ts`,
  `apps/client/src/world/WorldScreen.ts:468` (loadMotion), `apps/client/src/lobby/lobbyPortraits.ts:66`
- Test: `apps/client/src/world/render/moverModels.test.ts` (create if missing, beside the file; fakes as in
  `packages/scene/test/assemble.test.ts`)

**Interfaces:**
- Consumes: `loadModelCopy`, `isSharedGeometry`, `ModelCopy`, `MotionCache.first` (Task 5).
- The loaders' `services` Pick widens to `Pick<SceneServices, 'store' | 'loaders' | 'textures' | 'models' | 'motions'>`.

- [ ] **Step 1: Failing tests:**
  - `'two movers of one look parse each glb once and share geometry'` (services with a ModelCache; two `loadMoverModel` calls).
  - `'releasing a mover gives its copies back and leaves shared geometry'`: release one -> other's geometry not disposed,
    `models.heldCount()` drops by the first's keys.
  - `'a hair tint stays on its own mover'`: two looks with different `hairColor` -> different hair material colours.
  - `'a look that fails part-way gives back what it took'`: skeleton rejects -> parts' copies released (`heldCount()` 0).
- [ ] **Step 2:** run the test file — fails.
- [ ] **Step 3:** Every `loadGltf(...)` in these files becomes `loadModelCopy(services, key)` (models) or
  `services.motions?.first(key)` with a `loadGltf` fallback (motions); each returned object's `release` also calls the
  copies' `release()`; `releaser` and groundModels' release skip `isSharedGeometry` geometry. A failure after some copies
  were taken releases them.
- [ ] **Step 4:** `npx vitest run apps/client/src/world/render` and `npm run typecheck` — pass.
- [ ] **Step 5:** Commit `feat(client): movers, held items, rides, mounts and drops share their models`.

### Task 7: Effect models kept for the world screen

**Files:**
- Modify: `apps/client/src/world/WorldScreen.ts` (`startEffects` ~1925, `disposeWorld` ~7531, `teardown` ~7711)

- [ ] **Step 1:** `startEffects` reuses `this.effectModels` when set (`??=`); `disposeWorld` no longer disposes it;
  `teardown` disposes it after `disposeWorld()`. (The renderer never disposes the provider's geometry,
  EffectRenderer.ts:382.)
- [ ] **Step 2:** `npx vitest run apps/client` (effect and world screen tests) and `npm run typecheck` — pass.
- [ ] **Step 3:** Commit `feat(client): effect models kept across world changes`.

### Task 8: Measure after, check, hand over

**Files:**
- Create: `docs/2026-12-02-asset-cache.md` (owner doc: what changed, before/after table, phone checklist)

- [ ] **Step 1:** `npm test` and `npm run typecheck` — no failures.
- [ ] **Step 2:** `loadTimes` twice (keep the second) and `CROWD=100 townCrowd` once, as in Task 1 Step 3.
- [ ] **Step 3:** Write the owner doc: before/after per phase; fps must not drop (townCrowd within noise of before);
  the phone checklist (iPhone + Android: enter Flaris, crowd, Flaris -> Saint Morning -> Flaris, dungeon and back,
  10 minutes of play without a reload/crash).
- [ ] **Step 4:** Commit `docs: asset cache measurements and phone checklist`.
