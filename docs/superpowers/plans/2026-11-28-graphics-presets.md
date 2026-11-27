# Graphics Presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A five-step Graphics slider (Fastest to Best Looking) on the Option window's Video page that sets the Video settings, six new speed settings behind it, and two always-on speed fixes, so phones run smoother while Best Looking stays today's look.

**Architecture:** The options model (`options/gameOptions.ts`) owns the new fields, the steps table and the first-visit rules as pure functions. Each speed setting is a small, separately tested unit (frame pacer, auto resolution, character detail, effect filter, water quality, anti-aliasing) wired into `WorldScreen` through `applyDisplay`. The Video page (`hud/optionWindow.ts`) gets the new rows and the slider, reusing the Game / Audio page's slider. The ground split and the shader warm-up live in `packages/scene`.

**Tech Stack:** TypeScript, three.js r186 (WebGL 2), Vitest (unit), Playwright Chromium (e2e and `@perf`).

**Spec:** `docs/superpowers/specs/2026-11-28-graphics-presets-design.md` (read it with this plan).

## Global Constraints

- Work only in the worktree `Bakbak/FlyffWeb-worktrees/graphics-presets`, branch `graphics-presets` (from main 4627df7). Run `npm install` there first. Never merge into main or push: the owner decides.
- Client code only: no server change, no convert, no new assets.
- Best Looking on a PC draws exactly what today draws, apart from Object Range High.
- The steps table (step 0 Fastest ... 4 Best Looking), copied from the spec:

| Setting | 0 Fastest | 1 Fast | 2 Balanced | 3 Good | 4 Best Looking |
|---|---|---|---|---|---|
| resolution | Low | Middle | Auto | High | High |
| objectRange | Low | Low | Middle | Middle | High |
| crowd | Low | Low | Middle | High | High |
| detail | Low | Low | Middle | High | High |
| effects | Low | Middle | Middle | High | High |
| myItemGlow | on | on | on | on | on |
| othersItemGlow | off | off | on | on | on |
| frameRate, phone | 30 | 30 | 60 | 60 | 60 |
| frameRate, PC | 30 | 60 | 60 | Max | Max |
| water | off | off | on | on | on |
| antiAliasing | off | off | off | on | on |

- "Phone" means `matchMedia('(pointer: coarse)').matches`, as `highestPixelRatio` (packages/scene/src/boot.ts) and `WorldScreen.pointerKind` decide it.
- The slider never touches names (`showMyName`, `showOthersName`, `showMonsterName`, `showPetName`) or camera settings (`zoomLimit`, `cameraLock`, `invertCameraUp`, `invertCameraTurn`).
- Detail: the own character always full; others at `floor(distance to camera / d)`, at most 2, d = none (always 0) / 20 / 10 m for High / Middle / Low; target, party and own pet always full; portraits stay lod0.
- Effects: Middle draws others' effects within 25 m of the own character; Low only effects from or onto the own character, own pet or party; requests with no source are always drawn.
- Frame Rate: 30, 60 or Max (no cap). Phones are never at Max by a step.
- Resolution Auto: about 2 s of frames over budget by about 20% → one step down; well under (about 70%) for about 5 s → one step up; scales between 100% and 50% of the highest; a step down that did not help goes back up and holds about 30 s.
- First visit (no `graphics` stored): if any of resolution, objectRange, crowd, myItemGlow, othersItemGlow differs from last week's default (0, 1, 0, true, true), the slider is Custom, those choices are kept and the new settings take step 4 (PC) or step 2 (phone) values; otherwise the whole step 4 (PC) or step 2 (phone). Names and camera settings never count.
- Proof (spec anti-goals): CPU settings show in the crowd test's frame times; chip-only settings (detail, antiAliasing, water, Auto) show fewer triangles or pixels plus a run with `E2E_SOFTWARE_GL=1`.
- Never edit `src` while an e2e run is going (Vite reloads the pages). Measure speed only with runs made back to back.
- Automated tests are Chromium only (desktop and Pixel 7 landscape); iPhone and Android are checked by the owner by hand.

## Review Focus

- **Picking through hidden detail levels.** three's Raycaster does not skip invisible meshes, so a far player whose lod1 and lod2 hang hidden under the model must be clicked or tapped exactly as before, with only the shown level hit. Test in Task 4.
- **A far player's hair colour and invisible blend.** The hair tint and the invisible mover's alpha must reach lod1 and lod2 too, or far players change hair colour or blink in. Test in Task 4.
- **The first frame after the page comes back.** After a hidden tab or a long freeze, `now` jumps; the frame pacer must draw at once, not wait out a schedule. Test in Task 2.
- **Auto resolution flickering.** Frame times that hover around the threshold must not make the picture soften and sharpen every few seconds. Test in Task 3.
- **Effects that matter to the player.** Under Low, an effect a far monster casts onto the own pet or a party member, and world effects with no source (Awaken, teleport), must still be drawn. Test in Task 5.

---

### Task 1: The options model, steps table and first-visit rules

**Files:**
- Modify: `apps/client/src/world/options/gameOptions.ts`
- Test: `apps/client/test/gameOptions.test.ts`

**Interfaces:**
- Produces:
  - `type GraphicsStep = 0 | 1 | 2 | 3 | 4` and `GRAPHICS_STEP_NAMES: readonly ['Fastest', 'Fast', 'Balanced', 'Good', 'Best Looking']`.
  - `type ResolutionLevel = DetailLevel | 3` (3 = Auto); `type FrameRateChoice = 0 | 1 | 2` (30, 60, Max); `FRAME_RATE_CAPS: readonly [30, 60, null]`.
  - `GameOptions` gains `graphics: GraphicsStep | 'custom'`, `detail: DetailLevel`, `effects: DetailLevel`, `frameRate: FrameRateChoice`, `water: boolean`, `antiAliasing: boolean`; `resolution` becomes `ResolutionLevel`.
  - `PRESET_OPTIONS = ['resolution', 'objectRange', 'crowd', 'detail', 'effects', 'myItemGlow', 'othersItemGlow', 'frameRate', 'water', 'antiAliasing'] as const` and `type PresetOption`.
  - `presetValues(step: GraphicsStep, touch: boolean): Pick<GameOptions, PresetOption>`.
  - `applyPreset(options: GameOptions, step: GraphicsStep, touch: boolean): PresetOption[]`: sets `options.graphics = step` and the step's values; returns the keys whose value changed.
  - `loadGameOptions(storage: Pick<Storage, 'getItem'> | null, touch: boolean): GameOptions` (new second parameter; every caller passes the pointer kind).
  - `LAST_WEEK_VIDEO_DEFAULTS = { resolution: 0, objectRange: 1, crowd: 0, myItemGlow: true, othersItemGlow: true }`: what the first-visit rule compares stored values with (`DEFAULT_GAME_OPTIONS` itself moves to step 4's values, so it can no longer serve). A stored file from before 2026-11-27 lacks these fields: missing counts as unchanged.
  - `RESOLUTION_SCALES` stays `[1, 0.75, 0.5]` for 0-2; Auto is Task 3's.

- [ ] **Step 1: Write the failing tests**

```ts
it('each step sets the table\'s values, phone and PC', () => {
  expect(presetValues(0, true)).toEqual({ resolution: 2, objectRange: 2, crowd: 2, detail: 2, effects: 2, myItemGlow: true, othersItemGlow: false, frameRate: 0, water: false, antiAliasing: false });
  expect(presetValues(2, true)).toEqual({ resolution: 3, objectRange: 1, crowd: 1, detail: 1, effects: 1, myItemGlow: true, othersItemGlow: true, frameRate: 1, water: true, antiAliasing: false });
  expect(presetValues(4, false)).toEqual({ resolution: 0, objectRange: 0, crowd: 0, detail: 0, effects: 0, myItemGlow: true, othersItemGlow: true, frameRate: 2, water: true, antiAliasing: true });
  expect(presetValues(4, true).frameRate).toBe(1);
  expect(presetValues(1, false).frameRate).toBe(1);
  for (const step of [0, 1, 2, 3, 4] as const) expect(presetValues(step, true).frameRate).not.toBe(2);
});
it('a first visit with nothing stored: Balanced on a phone, Best Looking on a PC', () => {
  expect(loadGameOptions(null, true)).toMatchObject({ graphics: 2, ...presetValues(2, true) });
  expect(loadGameOptions(null, false)).toMatchObject({ graphics: 4, ...presetValues(4, false) });
});
it('a first visit after last week\'s Characters Low: Custom, kept, the new settings from the device\'s step', () => {
  const s = memory(); s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, crowd: 2 }));
  expect(loadGameOptions(s, true)).toMatchObject({ graphics: 'custom', crowd: 2, resolution: 0, detail: 1, effects: 1, frameRate: 1, water: true, antiAliasing: false });
});
it('a first visit after only names hidden: the device\'s step, names still hidden', () => {
  const s = memory(); s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, showOthersName: false, cameraLock: false }));
  expect(loadGameOptions(s, true)).toMatchObject({ graphics: 2, ...presetValues(2, true), showOthersName: false, cameraLock: false });
});
it('a stored step or Custom is kept as stored; bad values read as the device\'s step', () => {
  const s = memory();
  s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, graphics: 'custom', resolution: 3, frameRate: 2 }));
  expect(loadGameOptions(s, true)).toMatchObject({ graphics: 'custom', resolution: 3, frameRate: 2 });
  s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, graphics: 7 }));
  expect(loadGameOptions(s, true)).toMatchObject({ graphics: 2, ...presetValues(2, true) });
  s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, graphics: 'custom', frameRate: 5, detail: 9 }));
  expect(loadGameOptions(s, true)).toMatchObject({ graphics: 'custom', frameRate: 1, detail: 1 });
});
it('a blocked storage (private window) gives the device\'s step without throwing', () => {
  expect(loadGameOptions({ getItem: () => { throw new Error('blocked'); } }, false)).toMatchObject({ graphics: 4 });
});
it('applyPreset sets the step and returns only the keys that changed', () => {
  const o = loadGameOptions(null, false);
  expect(applyPreset(o, 4, false)).toEqual([]);
  expect(applyPreset(o, 0, false)).toEqual(['resolution', 'objectRange', 'crowd', 'detail', 'effects', 'othersItemGlow', 'frameRate', 'water', 'antiAliasing']);
  expect(o.graphics).toBe(0);
});
```

`LAST_WEEK` is the 2026-11-27 stored shape: last week's `DEFAULT_GAME_OPTIONS` without the new fields. Update the existing "start as CHwOption::Init sets them" test to the new defaults (`DEFAULT_GAME_OPTIONS` = last week's values + `graphics: 4` + step 4's PC values) and its `loadGameOptions(null)` to `loadGameOptions(null, false)`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/client/test/gameOptions.test.ts`
Expected: FAIL (`presetValues` is not exported).

- [ ] **Step 3: Implement the types, `presetValues`, `applyPreset` and the new `loadGameOptions` in `gameOptions.ts`**

The steps table is one constant array of five rows; `frameRate` comes from a phone column and a PC column. `loadGameOptions` validates each new field (`graphics` 0-4 or `'custom'`, `resolution` 0-3, `frameRate` 0-2, `detail` and `effects` 0-2, booleans); a missing or bad `graphics` is a first visit. Extend the file's header comment with the new fields (CUSTOM, as last week's are). Update every caller of `loadGameOptions` (`WorldScreen.ts:725`, and the type of `resolution` where `RESOLUTION_SCALES[...]` is indexed: index it only for 0-2; Auto is Task 3's).

- [ ] **Step 4: Run them to see them pass, then the typecheck**

Run: `npx vitest run apps/client/test/gameOptions.test.ts` → PASS. Run: `npm run typecheck` → no errors.

- [ ] **Step 5: Commit**

```bash
git add apps/client/src/world/options/gameOptions.ts apps/client/test/gameOptions.test.ts apps/client/src/world/WorldScreen.ts
git commit -m "feat(options): graphics steps table and first-visit rules"
```

### Task 2: Frame Rate (the frame pacer)

**Files:**
- Create: `apps/client/src/world/options/framePacer.ts`
- Modify: `apps/client/src/world/WorldScreen.ts` (`frame`, `applyDisplay`)
- Test: `apps/client/test/framePacer.test.ts`

**Interfaces:**
- Consumes: `FRAME_RATE_CAPS`, `GameOptions.frameRate` (Task 1).
- Produces: `class FramePacer { cap: number | null; shouldDraw(now: number): boolean }`.

- [ ] **Step 1: Write the failing tests**

A helper feeds `shouldDraw` the times of a screen's frames for one second and counts the frames drawn:

```ts
it('draws every frame of a 60 Hz screen at cap 60, and with no cap', ...)        // 60 of 60
it('draws every other frame of a 120 Hz screen at cap 60', ...)                   // 60 of 120
it('draws every other frame of a 60 Hz screen at cap 30', ...)                    // 30 of 60
it('draws two frames of three of a 90 Hz screen at cap 60 (about 60, not 45)', ...) // 59-61 of 90
it('draws about 60 of a 144 Hz screen at cap 60', ...)                            // 59-61 of 144
it('draws at once after a 5 s gap (a hidden tab), then keeps the cap', ...)
it('tolerates a frame arriving 1-2 ms early (rAF jitter) at cap 60 on 60 Hz', ...) // 60 of 60 with ±1.5 ms jitter
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/client/test/framePacer.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement `FramePacer`**

A schedule, not a gap test, so a 90 Hz screen gets 60:

```ts
// interval = 1000 / cap; tolerance = min(4, interval / 4) ms
// shouldDraw(now): no cap → true. First call, or now > next + interval (fell behind or a gap) → next = now + interval, true.
// now >= next - tolerance → next += interval, true. Else false.
```

In `WorldScreen.frame(now)`: return before `simulationClock.pump()` when `!this.pacer.shouldDraw(now)`, except while `paused` (test hooks step frames) and before the world is first drawn. `applyDisplay('frameRate')` sets `pacer.cap = FRAME_RATE_CAPS[game.frameRate]`; set it once at entry too.

- [ ] **Step 4: Run the tests, the client suite and the typecheck**

Run: `npx vitest run apps/client/test/framePacer.test.ts` → PASS. Run: `npx vitest run apps/client` → PASS. `npm run typecheck` → no errors.

- [ ] **Step 5: Commit** — `feat(video): Frame Rate 30 / 60 / Max`

### Task 3: Resolution Auto

**Files:**
- Create: `apps/client/src/world/options/autoResolution.ts`
- Modify: `apps/client/src/world/WorldScreen.ts` (`drawFrame`, `applyDisplay('resolution')`)
- Test: `apps/client/test/autoResolution.test.ts`

**Interfaces:**
- Consumes: `setRenderScale(renderer, scale)` (packages/scene/src/boot.ts), `FRAME_RATE_CAPS` (Task 1).
- Produces: `AUTO_SCALES = [1, 0.85, 0.7, 0.5] as const`; `class AutoResolution { constructor(budgetMs: () => number); scale: number; sample(frameMs: number, now: number): number | null }` (returns the new scale when it changes, else null).

- [ ] **Step 1: Write the failing tests**

```ts
it('starts at 1', ...)
it('steps down one scale after about 2 s of frames over budget by 20% or more', ...)     // budget 16.7: 22 ms frames for 2.1 s → 0.85
it('does not step down for a short spike (under 2 s)', ...)
it('steps up one scale after about 5 s well under budget (70% or less)', ...)
it('never goes above 1 nor below 0.5', ...)
it('a step down that did not make frames at least 10% faster goes back up and holds 30 s', ...) // CPU-bound case
it('frame times hovering at the threshold change the scale at most once per 2 s window', ...)  // Review Focus
```

- [ ] **Step 2: Run them to see them fail** — `npx vitest run apps/client/test/autoResolution.test.ts` → FAIL.

- [ ] **Step 3: Implement `AutoResolution`**

Windows of about 2 s; the window's median frame time against the budget (`1000 / cap`, 1000 / 60 when the cap is Max). After a step down, the next window is the check: not 10% faster → back up, hold 30 s. In `WorldScreen.drawFrame`, with `resolution === 3`, feed it the time since the last drawn frame and call `setRenderScale(renderer, RESOLUTION_SCALES[0] * scale)`; with 0-2 the fixed scale as today. Switching to or from Auto in `applyDisplay` resets it.

- [ ] **Step 4: Run the tests and the typecheck** → PASS, no errors.

- [ ] **Step 5: Commit** — `feat(video): Resolution Auto`

### Task 4: Detail (other characters' lighter models)

**Files:**
- Modify: `packages/scene/src/character/assemble.ts` (keep lod1/lod2, `setLevel`)
- Modify: `apps/client/src/world/render/moverModels.ts` (hair tint on every level; `plainModel` gets a no-op `setLevel`)
- Modify: `apps/client/src/world/render/MoverViews.ts` (`cull` chooses the level)
- Modify: `apps/client/src/world/render/picking.ts` (hidden meshes are not hit), only if the test shows they are
- Modify: `apps/client/src/world/WorldScreen.ts` (passes `game.detail` to `cull`)
- Test: `packages/scene/test/assemble.test.ts`, `apps/client/test/moverDetail.test.ts`, the existing picking test

**Interfaces:**
- Produces: `AssembledCharacter.setLevel(level: 0 | 1 | 2): void` (shows that level of every part that has it, else the nearest lower level it has; lod0 at start); `detailLevelOf(cameraDistance: number, detail: DetailLevel): 0 | 1 | 2` and `DETAIL_STEP_M: readonly [null, 20, 10]` in `apps/client/src/world/render/moverDetail.ts`; `MoverViews.cull(camera, focus, limit, keep, detail: DetailLevel)`.

- [ ] **Step 1: Write the failing tests**

```ts
// assemble.test.ts
it('keeps lod1 and lod2 of each part, re-bound to the skeleton, hidden until setLevel', ...)
it('setLevel(2) shows lod2 only; a part without lod2 shows its lod1, without lod1 its lod0', ...)
it('release() frees every level\'s geometry and gives back every level\'s textures', ...)
// moverDetail.test.ts
it('High draws full detail at any distance', () => { expect(detailLevelOf(500, 0)).toBe(0); });
it('Middle: lod1 from 20 m, lod2 from 40 m', () => { expect([19.9, 20, 39.9, 40, 400].map((d) => detailLevelOf(d, 1))).toEqual([0, 1, 1, 2, 2]); });
it('Low: lod1 from 10 m, lod2 from 20 m', () => { expect([9.9, 10, 20].map((d) => detailLevelOf(d, 2))).toEqual([0, 1, 2]); });
// moverModels: a dyed-hair look's lod1 and lod2 hair carry the tint (Review Focus)
// MoverViews: the own character, the target, the party and the own pet stay at level 0 at 50 m under Low; another player at 50 m gets 2
// picking: a far player at level 2 is picked by a ray through it, and no hidden mesh is ever the hit (Review Focus)
// invisible blend: alphaOf's opacity reaches the shown level's materials at levels 1 and 2 (Review Focus)
```

- [ ] **Step 2: Run them to see them fail** — `npx vitest run packages/scene/test/assemble.test.ts apps/client/test/moverDetail.test.ts` → FAIL.

- [ ] **Step 3: Implement**

`assembleCharacter` takes `lod1` and `lod2` of each part too (rebind their skinned meshes, `applyTextures` them, add them to `root` hidden); textures and geometry are only uploaded once a level is drawn. `cull` computes the camera distance of each drawn view (as V15's `m_fDistCamera`) and calls `view.model?.setLevel(...)`; kept views and the own get 0. Every place that walks a model's meshes to change materials (hair tint, texture set, sparks, `alphaOf`) must reach all levels: `traverse` already does; check each.

- [ ] **Step 4: Run the tests, both suites and the typecheck**

Run: `npx vitest run packages/scene apps/client` → PASS. `npm run typecheck` → no errors.

- [ ] **Step 5: Commit** — `feat(video): Detail, V15's lighter models for far characters`

### Task 5: Effects (the filter)

**Files:**
- Create: `apps/client/src/world/fx/effectFilter.ts`
- Modify: `apps/client/src/world/fx/combatEffects.ts` (each `out.effect` call says who)
- Modify: `apps/client/src/world/WorldScreen.ts` (the `out.effect` closure near line 3912)
- Test: `apps/client/test/effectFilter.test.ts`, `apps/client/test/combatEffects.test.ts`

**Interfaces:**
- Produces: `interface EffectParties { by: number | null; on: number | null }` (object ids); `CombatFxOut.effect(request: EffectRequest, parties: EffectParties): void`; `EFFECT_NEAR_M = 25`; `effectShown(level: DetailLevel, parties: EffectParties, at: Vec3, own: { ids: ReadonlySet<number>; at: Vec3 }): boolean` (`at` and `own.at` both D3D positions; `own.ids` = own character, own pet, party members' movers).

- [ ] **Step 1: Write the failing tests**

```ts
it('High draws every effect', ...)
it('Middle draws others\' effects within 25 m of the own character, not past it', ...)   // 24.9 → true, 25.1 → false
it('Middle and Low draw an effect from or onto the own character, pet or party wherever it is', ...)
it('Low draws a far monster\'s effect onto the own pet', ...)                               // Review Focus
it('Low does not draw another player\'s effect onto a monster next to you', ...)
it('a request with no source and no target (world, Awaken, teleport) is always drawn', ...) // Review Focus
// combatEffects.test.ts: each out.effect call passes the caster or attacker as `by` and the target or victim as `on`
```

- [ ] **Step 2: Run them to see them fail** — `npx vitest run apps/client/test/effectFilter.test.ts apps/client/test/combatEffects.test.ts` → FAIL.

- [ ] **Step 3: Implement**

Each of the 17 `out.effect` calls in `combatEffects.ts` passes the ids it already has in scope (`caster`/`target`, `attacker`/`victim`, `mover`), or `null`. The `WorldScreen` closure returns before `keep(played.effects, ...)` and `effects.play` when `effectShown` says no. The other `effects.play` callers (auras at :4578, party effects at :6036, :5893) are not filtered.

- [ ] **Step 4: Run the tests, the client suite and the typecheck** → PASS, no errors.

- [ ] **Step 5: Commit** — `feat(video): Effects High / Middle / Low`

### Task 6: Water and Cloud Sea

**Files:**
- Modify: `packages/scene/src/world/water.ts` (`WaterSurfaces.setHighQuality`)
- Modify: `packages/scene/src/world/WorldStage.ts` (`setWaterQuality`)
- Modify: `apps/client/src/world/WorldScreen.ts` (`applyDisplay('water')`, and at entry)
- Test: `packages/scene/test/water.test.ts`

**Interfaces:**
- Produces: `WaterSurfaces.setHighQuality(on: boolean): void`; `WorldStage.setWaterQuality(on: boolean): void`.

- [ ] **Step 1: Measure first (the spec's drop rule)**

Hack locally, not committed: with the cloud shader's second layer off and the water frame fixed, run the crowd test with `E2E_SOFTWARE_GL=1` in a world spot with cloud sea in view, against the same run without the hack, back to back. No gain (the cloud sea is one pass for both layers, so only a texture sample per pixel is saved) → skip Steps 2-5, leave `water` out of the page and the steps table's effect (keep the field, ignored), and write the finding in the feature doc (Task 11).

- [ ] **Step 2: Write the failing tests**

```ts
it('off: every water list shows its first frame and stays there as time goes on', ...)
it('off: the cloud material draws one layer (its uniform says so); on: two, as before', ...)
it('on again: the animation goes on from the time it is', ...)
```

- [ ] **Step 3: Run them to see them fail** — `npx vitest run packages/scene/test/water.test.ts` → FAIL.

- [ ] **Step 4: Implement** — a `uOneLayer` uniform in the cloud fragment shader (a uniform, not a define, so no shader is rebuilt); `update` skips the frame change when off.

- [ ] **Step 5: Run the tests and the typecheck, then commit** — `feat(video): Water and Cloud Sea`

### Task 7: Anti-Aliasing at the page's renderer

**Files:**
- Modify: `packages/scene/src/boot.ts` (`createRenderer`)
- Modify: `apps/client/src/world/page3d.ts`
- Test: `packages/scene/test/boot.test.ts` (create if absent), `apps/client/test/page3d.test.ts` (create if absent)

**Interfaces:**
- Consumes: `loadGameOptions(storage, touch)` (Task 1).
- Produces: `createRenderer(container: HTMLElement, overlay: Overlay, options?: { antialias?: boolean }): WebGLRenderer` (default true, today); `Page3d.antialias: boolean` (what the page's renderer was made with).

- [ ] **Step 1: Write the failing tests** — `createRenderer` passes `antialias` through to `WebGLRenderer` (mock the constructor); `page3d` reads `antiAliasing` from the stored options with the page's pointer kind, and a phone's first visit (Balanced) makes it without.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement.** The lobby uses the same page renderer: nothing else changes there.
- [ ] **Step 4: Run the tests and the typecheck** → PASS, no errors.
- [ ] **Step 5: Commit** — `feat(video): Anti-Aliasing, read when the page makes its renderer`

### Task 8: The ground drawn only where the camera can see it

**Files:**
- Modify: `packages/scene/src/world/TerrainTile.ts` (meshes per piece)
- Modify: `packages/scene/src/world/terrainGeometry.ts` (`piecePatches`, `patchesBoundingSphere`)
- Test: `packages/scene/test/terrain.test.ts`

**Interfaces:**
- Produces: `GROUND_PIECES_PER_SIDE: 1 | 2 | 4` (exported constant in `TerrainTile.ts`; 1 is today); `piecePatches(patches: Uint8Array, piece: number, perSide: number): Uint8Array`; `patchesBoundingSphere(vertices: BufferGeometry, patches: Uint8Array): Sphere`.

- [ ] **Step 1: Write the failing tests**

```ts
it('the pieces of a layer hold exactly the layer\'s patches, each once', ...)   // for perSide 1, 2, 4: union of piece index sets == layerIndices(patches) as a set of triangles
it('each piece\'s bounding sphere holds every vertex of its patches', ...)
it('a piece with none of the layer\'s patches makes no mesh', ...)
it('pieces keep the layer\'s draw order: the blended ones renderOrder BLENDED_RENDER_ORDER + layer', ...)
it('a camera looking away from a tile\'s corner leaves that corner\'s pieces out of its frustum', ...)
```

- [ ] **Step 2: Run them to see them fail** — `npx vitest run packages/scene/test/terrain.test.ts` → FAIL.

- [ ] **Step 3: Implement** — each layer's `first` and `later` patches split into `perSide x perSide` pieces; each piece a `Mesh` on the tile's shared vertex attributes with its own index buffer and bounding sphere; three's own frustum culling does the rest. Materials and uniforms stay one per layer kind, shared by its pieces.

- [ ] **Step 4: Run the tests, the scene suite and the typecheck** → PASS, no errors.

- [ ] **Step 5: Measure and choose (the spec's rule)**

Back to back, `npm run test:perf:client -- townCrowd` with `GROUND_PIECES_PER_SIDE` 1, 2 and 4, then each again with `E2E_SOFTWARE_GL=1`. Keep the value with the fastest software-graphics frames whose 4x CPU frame time is at most 5% over the value 1 run's; if none, keep 1. Write draws, triangles and frame times of all six runs in the feature doc (Task 11).

- [ ] **Step 6: Commit** — `perf(scene): ground drawn in pieces, culled by the camera`

### Task 9: Shaders prepared during loading

**Files:**
- Modify: `packages/scene/src/effects/EffectRenderer.ts` (`warmUp`)
- Modify: `apps/client/src/world/WorldScreen.ts` (after `await Promise.all([stage.ready(), this.views.settled(), sheets])`, before `showWorld`)
- Test: `apps/client/e2e/fight.spec.ts` (a new case)

**Interfaces:**
- Produces: `EffectRenderer.warmUp(): void` (adds one hidden mesh of each effect material kind it draws with, kept for reuse); `WorldScreen.warmShaders(stage: WorldStage, renderer: WebGLRenderer): Promise<void>` (calls `warmUp`, then `renderer.compileAsync(stage.scene, stage.camera)`, given up after 3 s).

- [ ] **Step 1: Write the failing e2e** — in `fight.spec.ts`: read the renderer's program count once the world is shown, play the first hit and the first skill effect, read it again: no new program for those effects.
- [ ] **Step 2: Run it to see it fail** — `npx playwright test -c apps/client/playwright.config.ts --project=chromium fight` → FAIL (programs grow).
- [ ] **Step 3: Implement.** If `compileAsync` skips hidden objects in r186, make the warm-up meshes visible but off camera (outside the frustum is fine for compiling) for the call, then hide them.
- [ ] **Step 4: Run the e2e, the client suite and the typecheck** → PASS, no errors.
- [ ] **Step 5: Commit** — `perf(client): shaders prepared during loading`

### Task 10: The Video page (slider, new rows, Custom)

**Files:**
- Modify: `apps/client/src/world/hud/optionWindow.ts`
- Modify: `apps/client/src/world/WorldScreen.ts` (`OptionHost` wiring, `applyDisplay` for every `PresetOption`)
- Test: `apps/client/test/optionWindow.test.ts`, `apps/client/e2e/displayOptions.spec.ts`

**Interfaces:**
- Consumes: Task 1's `GraphicsStep`, `GRAPHICS_STEP_NAMES`, `PRESET_OPTIONS`, `applyPreset`; Task 7's `Page3d.antialias`.
- Produces: `OptionHost` gains `touch(): boolean` and `antialiasActive: boolean`. `LEVELS` gains `detail` and `effects` rows (High / Middle / Low); a `frameRate` row (labels `30`, `60`, `Max`); `resolution` gets a fourth radio `Auto` (value 3); `VIDEO_CHECKS` gains `water` ("Water and Cloud Sea", unless Task 6 dropped it) and `antiAliasing` ("Anti-Aliasing"); the Graphics slider (`data-option="graphics"`, `role="slider"`, `aria-valuemax="4"`) with "Fastest" and "Best Looking" at its ends and the step's name or "Custom" at its right; a line "Applies after you reload the page." shown while `game.antiAliasing !== host.antialiasActive`.

- [ ] **Step 1: Write the failing tests**

```ts
// optionWindow.test.ts
it('the slider shows the stored step and its name; Custom shows "Custom"', ...)
it('moving the slider to Fastest sets every preset option, keeps them, applies each changed one, and shows them', ...) // host.display called for exactly applyPreset's keys
it('changing Detail (or any preset option) by hand makes the slider say Custom; a name check does not', ...)
it('Resolution has High, Middle, Low and Auto; Frame Rate 30, 60 and Max', ...)
it('the reload line shows only while Anti-Aliasing differs from the page\'s renderer', ...)
it('the slider takes the arrow keys and a press on the bar moves one step, as the volume sliders', ...)
// displayOptions.spec.ts (chromium + phone)
test('the Graphics slider sets every setting at once and is kept after a reload', ...)
test('one setting changed by hand makes the slider say Custom', ...)
test('the phone\'s Option window fits the landscape screen with the new rows', ...)       // window box inside the viewport
```

- [ ] **Step 2: Run them to see them fail** — `npx vitest run apps/client/test/optionWindow.test.ts` → FAIL.

- [ ] **Step 3: Implement**

Desktop: the spec's sketch. Detail in V15's Shadow Detail row (between Characters at y 70 and Item effect at y 128); Effects, Frame Rate, the two checks and the slider in the free lower half (y 180 and down); four radios in Resolution's row (narrow them to fit 108-284 or move the row's labels as needed). The slider generalises the volume slider (`listen`, `change`, `show`) to a step count of 4 instead of `MAX_STEP`. Phone: the slider as the top row across the four columns; the new rows in the columns (spec "The page"). Moving the slider: `applyPreset(host.game, step, host.touch())`, `saveGame()`, `display(key)` for each returned key, then refresh the shown controls. A hand change of a `PresetOption`: `game.graphics = 'custom'` before `saveGame()`. Tooltips in plain words, as last week's.

- [ ] **Step 4: Run the tests, the client suite, the typecheck and the e2e**

Run: `npx vitest run apps/client` → PASS. `npm run typecheck` → no errors. `npx playwright test -c apps/client/playwright.config.ts --project=chromium --project=phone displayOptions viewEquipOptions` → PASS.

- [ ] **Step 5: Commit** — `feat(video): the Graphics slider, Fastest to Best Looking`

### Task 11: The speed test's new scenes, the measurements and the feature doc

**Files:**
- Modify: `apps/client/e2e/townCrowd.spec.ts` (`FIGHT=1`, `FAR=1`, `GRAPHICS=<step>`)
- Create: `docs/2026-11-28-graphics-presets.md`
- Modify: `docs/superpowers/specs/2026-11-28-graphics-presets-design.md` (only if a measurement dropped a setting)

- [ ] **Step 1: Add the scenes**

`FIGHT=1`: a third of the crowd and ten monsters cast skills and melee-attack, near (under 25 m) and far (over 25 m), with the testkit's `writeUseSkill`, `writeMeleeAttack` and `writeDamage` (as `fight.spec.ts` and `skills.spec.ts` use them). `FAR=1`: half the crowd placed 20-60 m from Webby, in the camera's view. `GRAPHICS=<0-4>`: enter with that step's values (`presetValues`), as `DISPLAY_OPTIONS` does.

- [ ] **Step 2: Run the matrix, back to back**

`npm run test:perf:client -- townCrowd` on main's 4627df7 (in another worktree, built from main) and on the branch, each for `GRAPHICS` 4, 2 and 0, with `FIGHT=1 FAR=1`; then the branch's three again with `E2E_SOFTWARE_GL=1`. Expected: step 4 no slower than main; step 2 and step 0 faster at 4x and in the software run; Detail shows fewer triangles at step 2; Effects shows less CPU at step 2 and 0.

- [ ] **Step 3: Write `docs/2026-11-28-graphics-presets.md`**

As `docs/2026-11-27-display-options.md` is written: what the owner asked; the page and the steps table; what each setting does and what it saves, with the numbers of Step 2 and Tasks 6 and 8; what was dropped and why; the checks run; what the owner checks on real phones (Balanced on an Android 90/120 Hz phone for heat after 15 minutes, iPhone Safari loading time with the warm-up, Anti-Aliasing after a reload).

- [ ] **Step 4: Run the whole check before handing over**

`npx vitest run` → PASS. `npm run typecheck` → no errors. `npm run test:e2e:client` → the same failures as main has, no new ones (list any).

- [ ] **Step 5: Commit** — `docs(video): graphics presets, measured`
