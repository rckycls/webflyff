# Gear Rarity Light Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the inventory window, weapons, armour and jewellery get a soft coloured light rising from the bottom of their slot: blue for Rare, green for Unique, purple for Ultimate, nothing for Common.

**Architecture:** The converter's `directory` stage, which already knows every item's sources, also writes `data/shopSold.json` (the ids of every item an NPC shop sells). The client loads it as optional game data; one pure function turns an item prop plus that set into a tier; the inventory window puts a `rarity-*` class on bag and worn-gear cells; CSS draws the light.

**Tech Stack:** TypeScript, vitest (+ jsdom for the window test), Playwright Chromium for the look check. FlyffWeb repo, branch `gear-rarity`.

**Spec:** `docs/superpowers/specs/2026-12-10-gear-rarity-glow-design.md`

## Global Constraints

- Tiers (spec "The rule"): `referStat1 === 2` → Ultimate; `referStat1 === 1` → Unique; else in `shopSold` → Common; else → Rare. Unique/Ultimate win over the list.
- Gear in scope: `part >= 0` and `kind2` in {2, 3, 7, 8, 13} (weapons, armour incl. shields, helmets/gauntlets/boots, jewellery). Everything else (cloaks and fashion `kind2` 9/10/32, rides, tools, charms, bullets, the hand `kind2` 1) gets no mark.
- Without `data/shopSold.json`: Unique and Ultimate still marked, nothing marked Rare.
- The light, verbatim from the mockup: `radial-gradient(ellipse 70% 55% at 50% 100%, rgba(c, .6), rgba(c, 0) 100%)`; Rare `40, 130, 235`, Unique `30, 170, 70`, Ultimate `150, 70, 255`. Behind the icon; the count, lock and tick stay on top.
- Worn-gear slots: the light sits under the 32 px icon box, centred, not at the 44 px slot's bottom edge.
- Only the inventory window (bag + worn slots). No server, Resource or SQL change. Comments in the code say `custom (owner 2026-12-10)`, as the repo's other custom features do.

## Review Focus

- Unknown item id in the bag (no prop): no class, no crash. Test in Task 3.
- An item in use (`.is-in-use`, icon at 0.235): its light dims with it. CSS rule in Task 3, checked in the Task 4 screenshot.
- A cell selected or ticked for bulk sell keeps its gold/blue look readable with the light under it. Checked in the Task 4 screenshot.
- The bag redraws (move, sort, item count change) keep the right class on the right cell, never a stale one: classes are set while the cell is built, never toggled later. Test in Task 3 (move an item, redraw, class follows).
- A phone's scaled bag: the same CSS, percent-based gradient. Checked on the Playwright `phone` project in Task 4.

---

### Task 1: The `directory` stage writes `data/shopSold.json`

**Files:**
- Modify: `packages/formats/src/web/itemDirectory.ts` (add the key beside `ITEM_DIRECTORY_KEY`, line 14)
- Modify: `packages/formats/src/index.ts:89` (export it)
- Modify: `tools/convert/src/directory/directoryStage.ts` (new exported function; second write in `directoryStage.run`, after the `ITEM_DIRECTORY_KEY` write at line 758)
- Test: `tools/convert/test/directoryStage.test.ts`

**Interfaces:**
- Produces: `export const SHOP_SOLD_KEY = 'data/shopSold.json';` from `@flyffweb/formats`. File content: a JSON `number[]`, ascending.
- Produces: `export function shopSoldIds(items: Readonly<Record<string, readonly WebDirSource[]>>): number[]` in `directoryStage.ts`.

- [ ] **Step 1: Write the failing test** `it('shopSoldIds: every item a shop sells (a chip shop too), ascending, nothing else')`: given
  `{ '61': [{ t: 'shop', npc: 'A', tab: 'Weapon' }], '136': [{ t: 'drop', m: 1, raw: 1, p: [0.1, 0.1], count: 1 }], '7': [{ t: 'drop', ... }, { t: 'shop', npc: 'B', tab: 'Armor', chip: true }], '9': [] }`
  (fill each source with the fields `WebDirSource` requires), `expect(shopSoldIds(items)).toEqual([7, 61])`.
- [ ] **Step 2: Run it, see it fail.** `npx vitest run tools/convert/test/directoryStage.test.ts` → FAIL, `shopSoldIds` not exported.
- [ ] **Step 3: Implement** `SHOP_SOLD_KEY`, its export, and `shopSoldIds`. In `run`, after the catalog write: encode `JSON.stringify(shopSoldIds(catalog.items))`, `ctx.writer.write(SHOP_SOLD_KEY, bytes, 'Resource/character.inc')`, `ctx.report.ok(KIND, 'Resource/character.inc', 0, bytes.length)`. Add a `// custom (owner 2026-12-10)` line to the file's header comment naming the new file and why (the inventory's rarity light).
- [ ] **Step 4: Run it, see it pass.** Same command → PASS. Then `npx tsc --noEmit -p packages/formats && npx tsc --noEmit -p tools/convert` → no errors.
- [ ] **Step 5: Commit** `feat(convert): directory stage writes data/shopSold.json for the rarity light`.

### Task 2: Load the list and the tier rule

**Files:**
- Modify: `apps/client/src/world/gameData.ts` (field on `GameData` beside `ultimate?` ~line 108; load beside `ULTIMATE_KEY` ~line 182; spread into the result beside `ultimate`)
- Create: `apps/client/src/world/items/gearRarity.ts`
- Test: `apps/client/test/gearRarity.test.ts`, `apps/client/test/gameData.test.ts`

**Interfaces:**
- Consumes: `SHOP_SOLD_KEY` (Task 1).
- Produces: `GameData.shopSold?: ReadonlySet<number>` (absent when the asset index has no `data/shopSold.json`).
- Produces: `export type GearRarity = 'common' | 'rare' | 'unique' | 'ultimate';` and
  `export function gearRarity(prop: Pick<WebItemProp, 'id' | 'kind2' | 'part' | 'referStat1'>, shopSold: ReadonlySet<number> | undefined): GearRarity | null` (null = not gear in scope). Use the prop type `GameData.itemProps` already holds.

- [ ] **Step 1: Write the failing tests** in `gearRarity.test.ts`, one `it` each, props built with only the four fields:
  - Ultimate `{ id: 20148, kind2: 2, part: 10, referStat1: 2 }` → `'ultimate'`, also when `shopSold` has 20148, also when `shopSold` is undefined.
  - Unique `{ id: 22029, kind2: 2, part: 10, referStat1: 1 }` → `'unique'`.
  - Sold `{ id: 61, kind2: 2, part: 10, referStat1: 0 }` with `new Set([61])` → `'common'`.
  - Unsold sword `{ id: 136, kind2: 2, part: 10 }`, helmet `{ id: 767, kind2: 8, part: 6 }`, suit `kind2: 7`, ring `kind2: 13` with `new Set([61])` → `'rare'`.
  - No list: unsold sword with `undefined` → `'common'`.
  - Not gear: cloak `{ kind2: 9, part: 8 }`, fashion `kind2: 10`, wig `kind2: 32`, hand `kind2: 1`, a potion `{ kind2: 14, part: -1 }`, and a sword with `part: -1` → `null`.
  In `gameData.test.ts`, following the `WORLD_NO_FLY_KEY` test (lines ~60-63): with `[SHOP_SOLD_KEY]: [502, 21]` in the store's files, `[...(await loadGameData(store)).shopSold!].sort()` equals `[21, 502]`; without it, `shopSold` is `undefined` and the store was never asked for the key.
- [ ] **Step 2: Run them, see them fail.** `npx vitest run apps/client/test/gearRarity.test.ts apps/client/test/gameData.test.ts` → FAIL.
- [ ] **Step 3: Implement** the `GameData` field and load (`store.url(SHOP_SOLD_KEY) === null ? undefined : new Set(await store.json<number[]>(SHOP_SOLD_KEY))`), and `gearRarity` with the Global Constraints' order: scope check, then `referStat1`, then the list. A file header comment: custom (owner 2026-12-10), the spec path, the four tiers in one line each.
- [ ] **Step 4: Run them, see them pass.** Same command → PASS. `npx tsc --noEmit -p apps/client` → no errors.
- [ ] **Step 5: Commit** `feat(client): gear rarity tiers from data/shopSold.json`.

### Task 3: The inventory window draws the light

**Files:**
- Modify: `apps/client/src/world/hud/inventoryWindow.ts` (bag cell loop ~lines 419-440; worn-slot loop ~lines 487-500)
- Modify: `apps/client/src/style.css` (beside `.inventory-cell` / `.inventory-equipped-cell`, lines 2185-2204; the in-use rule near line 3111)
- Test: `apps/client/test/inventoryWindow.test.ts`

**Interfaces:**
- Consumes: `gearRarity`, `GameData.shopSold` (Task 2).
- Produces: classes `rarity-rare` / `rarity-unique` / `rarity-ultimate` on `.inventory-cell` and `.inventory-equipped-cell`; Common and non-gear get none.

- [ ] **Step 1: Write the failing test** `it('custom (owner 2026-12-10): rarity light classes on bag and worn cells')`: `ownGameData({ itemProps: <the four starter props plus itemProp(...) for Ultimate 20148, Unique 22029, sold 61, unsold 136, a cloak 4701 (kind2 9, part 8)>, shopSold: new Set([61, 21]) })`; put 20148, 22029, 61, 136, 4701 and an unknown id 999999 in bag slots 0-5 (as the "has 102 bag cells" test does); toggle the window. Expect slot 0 `rarity-ultimate`, 1 `rarity-unique`, 2 none, 3 `rarity-rare`, 4 none, 5 none (no `rarity-` class at all). Worn: `[data-equipment-part="2"]` (Cotton Suit 502, not in the list) has `rarity-rare`; `[data-equipment-part="10"]` (Wooden Sword 21, in the list) has none. Then move item 136 from slot 3 to slot 9 in `own` the way `inventoryState.test.ts` applies a server move, redraw with `ui.update(own, true)`, and expect slot 9 `rarity-rare` and slot 3 no `rarity-` class.
- [ ] **Step 2: Run it, see it fail.** `npx vitest run apps/client/test/inventoryWindow.test.ts` → FAIL on the first class.
- [ ] **Step 3: Implement.** In both loops, when the item and its prop exist: `const rarity = gearRarity(prop, this.data.shopSold); if (rarity !== null && rarity !== 'common') cell.classList.add(`rarity-${rarity}`);` while the cell is built. CSS: a `--rarity` RGB triple per class (Global Constraints' values); `::before` with `content: ''`, `position: absolute`, `pointer-events: none` and the gradient; on `.inventory-cell` it is `inset: 0`; on `.inventory-equipped-cell` it is a centred 32 px box capped at 95 % like its `img`; both cells' `img` get `position: relative` so the icon paints over the light (the count, lock and tick are already absolute and later in the DOM); `.is-in-use::before { opacity: .235; }`.
- [ ] **Step 4: Run it, see it pass.** Same command → PASS, and the whole file's other tests still pass.
- [ ] **Step 5: Commit** `feat(client): rarity light on inventory bag and worn slots`.

### Task 4: Real data and the look check

**Files:**
- Create: `apps/client/e2e/gearRarity.spec.ts`
- Generated (not committed): `dist/assets/data/shopSold.*.json` and the index entry

- [ ] **Step 1: Convert.** `npm run convert -- --only directory` (Resource folder: `--resource "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Resource"` if the default does not find it). Expect the report to show `data/shopSold.json` written, and `dist/assets/index.json` to list it. Count: `node -e "const i=require('./dist/assets/index.json').files['data/shopSold.json']; console.log(require('./dist/assets/'+i).length)"` prints 918 or close (shop changes since 2026-12-09 move it).
- [ ] **Step 2: Write the e2e spec** after `apps/client/e2e/awakenInfo.spec.ts`'s pattern (`createWorldScript`, `playGateway`, `enterFlaris`): own inventory Lusaka's Sword 20148, Legendary Golden Sword 22029, Clock Slayer 136, Crimson Sword 61, Revantu Helmet 767 in objects 3-7; open the bag; expect the five cells' classes (`rarity-ultimate`, `rarity-unique`, `rarity-rare`, none, `rarity-rare`); save a screenshot of `.hud-inventory` with `test.info().attach`. Tick one item for bulk sell and select another before the screenshot when the spec can reach those states cheaply; skip otherwise.
- [ ] **Step 3: Run it.** `npx playwright test -c apps/client/playwright.config.ts --project=chromium --project=phone gearRarity` → PASS on both. Look at both screenshots: the light matches the owner's pick (mockup style C), the count stays readable, the selected/ticked cells still read as such.
- [ ] **Step 4: Full checks.** `npm run typecheck` and `npm test` → no errors, all pass.
- [ ] **Step 5: Commit** `test(client): e2e look check for the rarity light`. Shipping is the usual bundle with the converted data; note in the commit body that `npm run convert -- --only directory` must run before the bundle.
