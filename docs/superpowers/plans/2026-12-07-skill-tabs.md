# Skill window tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The skill window shows Vagrant / First Job / Second Job tabs, each tree centred with code-drawn arrows, on PC and phone.

**Architecture:** A pure layout module (`skillTree.ts`) turns `GetSkillPoint` places into a grid (columns, rows, half rows),
spaces it evenly and routes the arrows (lanes in the gaps between columns, a detour round a column when a lane would cross
another). `SkillWindow` builds one tab strip, one panel and, per tab, the skills and an SVG of arrows, sized to the
biggest tab the character has.

**Tech Stack:** TypeScript, DOM + SVG, vitest (jsdom), Playwright (Chromium desktop + phone).

**Spec:** `docs/superpowers/specs/2026-12-07-skill-tabs-design.md`

## Global Constraints

- Icons 27 px on PC, 40 px on phone. PC window stays 256 wide (V15). Phone window narrower than 800 px.
- Tab titles: job names; an unreached job shows "First Job" / "Second Job", greyed, not pressable.
- The window opens on the newest job's tab; a job change moves it there.
- No change to levelling, plan, tooltip text, drag to the bar, Reset/Finish.

## Review Focus

- A tree whose arrows would cross (Elementor: Earthquake to Avalanche): no arrow may pass through an icon or touch an
  arrow of another source and target. Pinned by the all-jobs test in `skillTree.test.ts`.
- A Master with the Master skill only (no Hero skill): the row shows one skill, no arrow.
- A Vagrant: First/Second Job tabs greyed, window small.
- Points placed then a tab switch: the plan and chosen skill stay.
- A job change while open: tabs, size and place follow.

---

### Task 1: `skillTree.ts` layout and routing

**Files:** Create `apps/client/src/world/hud/skillTree.ts`, test `apps/client/test/skillTree.test.ts`.

**Interfaces (produces):**
- `TreeMetrics { icon; minStep; maxStep; rowStep }`, `PC_TREE`, `PHONE_TREE`.
- `cellsOf(ids, placeOf?) => Map<id, { col; row }>` (rows in halves of V15's 26 px).
- `layoutTree(ids, needs, metrics, room?, placeOf?) => { width; height; step; places; links: { from; to; points }[] }`.

- [x] Test: every first and second job's tree (real `reqSkills`), PC and phone: an arrow for each need in the tree, no
      segment through another icon, no two arrows of different source and target touching.
- [x] Implement; run `npx vitest run apps/client/test/skillTree.test.ts`.

### Task 2: tabs, panel and window size in `SkillWindow`

**Files:** Modify `apps/client/src/world/hud/skillWindow.ts`, `apps/client/src/style.css`; tests
`apps/client/test/skillWindow.test.ts`, `apps/client/test/hud.test.ts`.

- [x] Replace the four sections, the Vagrant picture and the `Back_*` panels by `tabStrip` + one panel + per-tab SVG.
- [x] Every skill's icon drawn on PC too (dim when closed or level 0), as the phone does.
- [x] Phone: controls in a left column, strip and panel on the right.
- [x] Update the unit tests; run tsc and the two test files.

### Task 3: e2e and screenshots

- [x] Update the specs that read the old sections (`jobs.spec.ts` job panel).
- [x] Run one spec on desktop + phone for screenshots; commit on `skill-tabs`.
