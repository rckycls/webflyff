# Element Glow Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A held weapon with an element shows a coloured sheen and its element's own moving effects, in place of V15's element sprites.

**Architecture:** Plain rule functions decide a weapon's look from its option. One class owns all drawing: a `Points` draw and a ribbon mesh for every weapon's effects, plus one see-through shell per glowing weapon for the sheen, all in the scene's own space (nothing is added under the weapon, no shared material is touched). `WorldScreen.tickGlows` keeps finding the weapons and limits and hands the element ones to the new class.

**Tech Stack:** TypeScript, three.js 0.186 (`Points` + `ShaderMaterial`, as `render/dollGlow.ts` and `render/wingGlow.ts`; ribbons as `render/weaponSmoke.ts`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-element-glow-revamp-design.md`

## Global Constraints

- Web client only: no server, Resource, protocol or converter change.
- Branch `element-glow` in its own worktree (`../../FlyffWeb-worktrees/element-glow`), `npm ci` there. No junctions into it. Not merged, not pushed.
- A weapon with no element keeps `weaponGlow.ts`'s behaviour unchanged; `test/weaponGlow.test.ts` passes untouched.
- At most 40 points and 6 ribbons per weapon. All effects: one `Points` draw and one ribbon draw. Sheen: one draw per mesh of a glowing weapon.
- Element colours (linear 0-1 from the pictures' 0-255): fire 255,120,40; water 70,160,255; electricity 255,230,90; wind 120,235,150; earth 210,160,90.
- Run only the related tests and `npx tsc --noEmit -p apps/client`; never the full suite.

## Review Focus

1. A weapon whose model has no glow line (`userData.forces` missing or under 2 points): it gets the sheen, no effects, no error. (Task 2)
2. A weapon put away, or its player culled, mid-effect: the sheen and the attached effects go that frame; flames, drops and dust already in the world fade out on their own. (Task 2)
3. The element or its level changes on the same held object (upgraded while held): the new look shows with nothing left of the old element's attached effects. (Task 2)
4. A long frame (`dt` of 5 s, a hidden tab): no burst; the per-weapon caps hold. (Task 2)
5. Two players holding the same model: the weapon meshes' own `material` and `geometry` are the same objects after `update` as before. (Task 2)

---

### Task 1: The rules

**Files:**
- Create: `apps/client/src/world/render/elementGlowRules.ts`
- Modify: `apps/client/src/world/items/weaponFashion.ts` (add `handElementLook` after `handGlow`)
- Test: `apps/client/test/elementGlowRules.test.ts`

**Interfaces:**
- Consumes: `WeaponOption` (`render/weaponGlow.ts`), `shownFashion`, `fashionGlow` (`items/weaponFashion.ts`).
- Produces:
  - `interface ElementLook { element: number; step: 1 | 2 | 3 | 4; sheen: number; pulse: boolean }`
  - `ELEMENT_COLOURS: readonly (readonly [number, number, number])[]` (index = element 1-5, index 0 unused, values 0-1)
  - `elementLook(prop: Pick<WebItemProp, 'referStat1'>, option: WeaponOption): ElementLook | null`
  - `handElementLook(real: WebItemProp | undefined, option: WeaponOption, fashion: WebItemProp | undefined): ElementLook | null`

- [ ] **Step 1: Write the failing tests**

```ts
const plain = { referStat1: 0 }, ultimate = { referStat1: 2 };
it('no element, or level 0: none', () => {
  expect(elementLook(plain, { upgrade: 10, element: 0, elementLevel: 5 })).toBeNull();
  expect(elementLook(plain, { upgrade: 10, element: 1, elementLevel: 0 })).toBeNull();
  expect(elementLook(plain, { upgrade: 10, element: 6, elementLevel: 5 })).toBeNull();
});
it('the element level sets the step: 1-3, 4-6, 7-9, 10 and up; the top step pulses', () => {
  const step = (l: number) => elementLook(plain, { upgrade: 0, element: 1, elementLevel: l })!.step;
  expect([1, 3, 4, 6, 7, 9, 10, 20].map(step)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  expect(elementLook(plain, { upgrade: 0, element: 2, elementLevel: 10 })!.pulse).toBe(true);
  expect(elementLook(plain, { upgrade: 0, element: 2, elementLevel: 9 })!.pulse).toBe(false);
});
it('the upgrade sets the sheen: 0.3 up to +5, +0.14 a level to 1 at +10, past +10 as +10; an Ultimate always 1', () => {
  const sheen = (u: number, p = plain) => elementLook(p, { upgrade: u, element: 3, elementLevel: 1 })!.sheen;
  expect([0, 5, 6, 8, 10, 15].map((u) => sheen(u))).toEqual([0.3, 0.3, 0.44, 0.72, 1, 1].map((v) => expect.closeTo(v, 5)));
  expect(sheen(1, ultimate)).toBe(1);
});
it('a weapon fashion shown over the weapon gives its fixed look, the weapon\'s own option nothing', ...);
// fashion with referTarget2 = 10 + 100 * 2 + 1000 * 7 (water, level 7, +10) over a fire weapon -> { element: 2, step: 3, sheen: 1, pulse: false }
// build the props as `test/weaponFashion.test.ts` builds its fashion and weapon
```

- [ ] **Step 2: Run** `npx vitest run apps/client/test/elementGlowRules.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement** the four exports. `handElementLook` mirrors `handGlow`: `real === undefined` → null; a shown fashion → `elementLook({ referStat1: fixed.referStat1 }, fixed.option)`.
- [ ] **Step 4: Run** the test file and `apps/client/test/weaponFashion.test.ts` — PASS.
- [ ] **Step 5: Commit** `feat(element-glow): the rules - who glows, how strong`.

### Task 2: The drawing

**Files:**
- Create: `apps/client/src/world/render/elementGlow.ts`
- Test: `apps/client/test/elementGlow.test.ts`

**Interfaces:**
- Consumes: `ElementLook`, `ELEMENT_COLOURS` (Task 1); `toWebPosition` (`@flyffweb/formats`); a weapon `Object3D` whose `userData.forces` holds the glow line in game coordinates (`[tip, hilt, tip2?, hilt2?]`, as `weaponGlow.ts` reads it).
- Produces:
  - `MAX_POINTS_PER_WEAPON = 40`, `MAX_RIBBONS_PER_WEAPON = 6`
  - `interface ElementWeapon { object: Object3D; look: ElementLook }`
  - `class ElementGlows { constructor(scene: Object3D); update(weapons: Iterable<ElementWeapon>, dt: number, camera: Camera): void; get glowing(): number; pointsOf(weapon: Object3D): number; ribbonsOf(weapon: Object3D): number; get sheens(): number; dispose(): void }`

**What it draws** (lengths in units of the glow line's length `L`, clamped to at least 0.35 m; counts by step 1-4):

| Element | Attached to the weapon | Left in the world |
|---|---|---|
| all | 6 soft puffs along the line (the halo; alpha by `sheen`) | |
| fire | | flames 6/12/20/28 a second, 0.55 s, rising; embers 0/2/4/6 a second, 1.2 s |
| water | | mist 3/5/7/9 a second, 1 s, drifting up; drops 2/4/7/10 a second, 0.8 s, falling faster |
| electricity | arcs: 1/2/3/5 ribbon slots, each on 0.1-0.18 s then off (off time shorter at higher steps), re-rolled each time; one runs along the line, the others branch off it; a spark point at each end | |
| wind | streaks: 1/2/3/4 ribbons, each a spiral running hilt to tip in 1.1 s with a fading tail | |
| earth | stones 2/4/6/8 circling the line (opaque points) | dust 2/4/6/8 a second, 0.9 s, falling |

- Points: one `Points` in `scene`, attributes `position`, `color` (rgb), `alpha`, `size` (metres), `shape` (0 soft glow, added; 1 stone, opaque), premultiplied blending as `dollGlow.ts` (`CustomBlending`, `OneFactor`, `OneMinusSrcAlphaFactor`), `gl_PointSize = size * uScale * projectionMatrix[1][1] / -mv.z` with `uScale` = half the drawing buffer's height (`onBeforeRender`).
- Ribbons: one `Mesh` in `scene`, camera-facing strips of 10 pieces, `MeshBasicMaterial` with vertex colours, `AdditiveBlending`, no depth write, built as `weaponSmoke.ts` builds its strands.
- Sheen: for each `Mesh` under the weapon (not `SkinnedMesh`), a shell `Mesh` in `scene` sharing its geometry, `matrixAutoUpdate = false`, its `matrix` copied from the mesh's `matrixWorld` every `update`. `ShaderMaterial`: colour × `sheen` × (0.16 + 0.9 × rim), rim = `pow(1 - |n·v|, 2)`; additive, no depth write, `polygonOffset` -1/-1; samples the weapon material's `map` alpha and discards under its `alphaTest`. At `pulse`, × (0.85 + 0.15 sin(2.2 t)).
- `update`: weapons with `object.parent === null` are skipped; a weapon not in this call loses its shell and attached effects now; `dt` is capped at 0.1 s; a weapon's state is rebuilt when its `look.element` changes.

- [ ] **Step 1: Write the failing tests** (a weapon = `Group` with `userData.forces = [[0.9, 0, 0], [0.1, 0, 0]]` and a `Mesh(BoxGeometry, MeshBasicMaterial)` child, added to a `Scene`; camera a `PerspectiveCamera`)

```ts
it.each([1, 2, 3, 4, 5])('element %i at the top step: effects within the caps, one sheen', (element) => {
  // 3 s of 1/60 s updates
  expect(glows.glowing).toBe(1); expect(glows.sheens).toBe(1);
  expect(glows.pointsOf(weapon)).toBeGreaterThan(0);
  expect(glows.pointsOf(weapon)).toBeLessThanOrEqual(MAX_POINTS_PER_WEAPON);
  expect(glows.ribbonsOf(weapon)).toBeLessThanOrEqual(MAX_RIBBONS_PER_WEAPON);
});
it('electricity and wind draw ribbons, the others none');           // ribbonsOf > 0 at some frame of 3 s for 3 and 4; always 0 for 1, 2, 5
it('a higher step shows more: fire step 4 keeps more points than step 1');
it('no glow line: a sheen, no effects, no error');                  // Review Focus 1
it('put away: the sheen goes at once, flames in the world fade within 2 s');   // Review Focus 2: update([]) -> sheens 0; after 2 s pointsOf 0
it('a new element on the same object: nothing of the old attached effects');   // Review Focus 3: wind -> fire, ribbonsOf 0 next update
it('a 5 s frame makes no burst');                                   // Review Focus 4: one update(dt = 5) -> pointsOf <= cap
it('leaves the weapon\'s own material and geometry alone');         // Review Focus 5: same references, material.needsUpdate untouched, scene children of the weapon unchanged
it('dispose takes everything out of the scene');
```

- [ ] **Step 2: Run** `npx vitest run apps/client/test/elementGlow.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement** `ElementGlows` as described above.
- [ ] **Step 4: Run** the test file — PASS. `npx tsc --noEmit -p apps/client` — clean.
- [ ] **Step 5: Commit** `feat(element-glow): sheen and element effects`.

### Task 3: Wiring into the world screen

**Files:**
- Modify: `apps/client/src/world/WorldScreen.ts` — `tickGlows` (~4802), the drawn-frame block that calls `tickSmoke` (~5453), the stage setup that makes `WeaponSmoke` (~2321), its dispose (~9351), the test hook (~1492).

**Interfaces:**
- Consumes: `handElementLook` (Task 1), `ElementGlows`, `ElementWeapon` (Task 2).

- [ ] **Step 1:** In `tickGlows`, per held weapon: `handElementLook(prop, option, fashionIn(...))` first; non-null → the mover's element list, else `handGlow` as now. A mover counts once against `GLOW_LIMITS` whichever kind it holds. Keep the element weapons of the movers within the limit in `this.elementWeapons`; with both Item effect checks off set it to `[]`.
- [ ] **Step 2:** Make `ElementGlows` where `WeaponSmoke` is made; call `this.elementGlows?.update(this.elementWeapons, dt, stage.camera)` right after `tickSmoke`; dispose with the smoke.
- [ ] **Step 3:** The test hook's `glows` = `weaponGlows.glowing + (elementGlows?.glowing ?? 0)`.
- [ ] **Step 4: Run** `npx tsc --noEmit -p apps/client` and `npx vitest run apps/client/test/weaponGlow.test.ts apps/client/test/elementGlow.test.ts apps/client/test/elementGlowRules.test.ts apps/client/test/weaponFashion.test.ts` — clean, PASS.
- [ ] **Step 5: Commit** `feat(element-glow): held element weapons show the new glow`.

### Task 4: Preview page and pictures for the owner

**Files:**
- Create: `apps/client/glow-preview/index.html`, `apps/client/src/dev/glowPreview.ts` (dev server only; not added to the build's `input`)
- Create: `docs/element-glow-2026-12-26/real-*.jpg`

- [ ] **Step 1:** The page loads the Angel sword, axe, bow, staff, knuckle and yoyo models through the client's own model loader, holds each still on a dark ground, and runs the real `ElementGlows` on them. Controls: element (icons), element level 1-10, upgrade 0-10, Ultimate. Query `?element=&level=&upgrade=` presets them.
- [ ] **Step 2:** With the dev server pointed at the main checkout's `dist` (temporary edit of `vite.config.ts`, reverted after, as the memory note says), take a picture per element at steps 1-4 with Playwright Chromium; save as jpg.
- [ ] **Step 3:** Look at every picture; fix what does not match the approved look (sheen strength, sizes, counts stay within the caps).
- [ ] **Step 4: Commit** `feat(element-glow): preview page and pictures`, then send the pictures to the owner.
