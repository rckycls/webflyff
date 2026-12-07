# Skill window tabs (2026-12-07)

Short design, approved by the owner on 2026-12-07 ("Yes, build it").

## Intent

The owner asked for the skill window as tabs instead of every section on one display. The tabs are Vagrant, First Job and
Second Job. The Master and/or Hero skills go in the Second Job tab. The skills are centred and use the space, but are not
spread so far that the tab looks empty. Arrows on both phone and desktop sit exactly where each skill tree needs them.

## Goals

- A V15 tab strip (`tabStrip`, as in the Options and Motion windows) under the header (Skill Point, + / -, Reset, Finish,
  and the phone's Task bar).
- **Tab titles:**
  - The Vagrant's name, the first job's name and the second job's name.
  - A job not reached yet shows as "First Job" or "Second Job", greyed out and not pressable.
  - The window opens on the newest job's tab.
- **Second Job tab:** the second job's tree. For a Master or a Hero, a row under it with the Master skill and the Hero
  skill, centred. The Hero's picture stays under the Hero skill.
- **One layout rule for phone and desktop:**
  - Each tree keeps its V15 shape (`GetSkillPoint` places), with columns and rows evenly spaced and V15's half-row offsets
    kept.
  - Icons are 27 px on desktop and 40 px on phone, with fixed neat gaps, centred in the tab.
  - The window's size fits the biggest tab the character has, so switching tabs does not resize it. The phone window gets
    narrower than today's 800 px.
- **Arrows:**
  - Drawn by code on both, from each skill's needed skills (`reqSkills`, dwReSkill1-2) shown in the same tab.
  - Computed from the icons' real places: straight within a column, an elbow across columns.
  - Master to Hero when both are shown.
  - The PC's painted panels (`Back_*.tga`) are no longer drawn, because their painted arrows only fit V15's fixed places.

## Non-goals

- No change to how skills are levelled, the plan, the tooltip, drag to the bar, or the Reset/Finish flow.

## Approaches

- **Picked: tabs with one code-drawn layout and code-drawn arrows for both phone and desktop.** Exact arrows anywhere,
  centred trees, one rule to test.
- **Not picked: tabs on the desktop with V15's painted panels kept.** V15's look stays, but the skills cannot be centred or
  re-spaced, and the arrows would differ between phone and desktop.

## Left to the builder

- The exact gaps and paddings.
- The header layout on the narrower phone window.
- The e2e changes for the existing skill specs (`skills`, `masterHeroSkills`, `heroSkillUp`, `skillStates`).
