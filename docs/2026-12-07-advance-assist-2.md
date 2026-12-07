# Advance Assist, round 2 (2026-12-07)

custom (owner 2026-12-07): Advance Assist 2. Built on round 1 (`docs/2026-12-02-advance-assist.md`, merged 12-03, admins
only). Admins only stays: `TaskMenu.setShown` / `isGameMaster` on the page, `AssistAdminOnly` in the World.

## Branches and commits

FlyffWeb, branch `advance-assist-2` (from main 1c52e08):

| Commit | What |
|---|---|
| 322628a | The Assist core: settings v2 (buffs on me / on the Assist, heals, item rules, rebuff, presets), the brain's order, the driver (presses, Holy Cross, items), Remember password |
| 24089c5 | Task bar: the eight Assist entries (applets 9015-9022) |
| f7f2e8a | The window (2 columns, V15 log-in, card, five tabs), the HUD icon, the WorldScreen wiring, CSS |
| 487242f | The e2e spec: Remember, the HUD icon, "Log in as", Forget |
| (next) | This hand-over |

Server repo (outer), branch `advance-assist-2` (from 18cbace), worktree `Blouflash-worktrees\advance-assist-2`:

| Commit | What |
|---|---|
| b2acf6b | `patches/2026-12-07-advance-assist-2.patch` (World only) and the rules test (`tools/assist-rules-test`, PASS 82) |
| 30a1a43 | `Program\7. World.exe` **BD4EABE1** (SHA256 `BD4EABE116566A76E80B8B5315862C299C2560C1167B288E69ED460DAC6AC686`), first line of `deploy\townbots\world.sha256` |

The World was built from main Source (World 5ACEF469) plus the patch. No Core, Database or SQL change.

## Holy Cross: the server check (main Source, line numbers before the patch)

- **(a) Damage / fight state.** Holy Cross (SI 145, EXT_ANOTHER, nEvildoing -1) deals no damage itself: it puts the
  "takes double damage" debuff (DST 64) on the target. But `CMover::DoUseSkill` (`_Common/MoverSkill.cpp:883-886`) runs
  `pTarget->SetJJim( this )` and `m_nAtkCnt = 1` for every hostile skill: the caster entered a fight state.
- **(b) Attacker, owner, hit share.** Yes, a problem. `CCtrl::DoApplySkill` (`_Common/Ctrl.cpp:1473-1474`) calls
  `pTarget->OnAttacked( caster, 0, TRUE, 0 )` (attacker, hit list, the EXP share), and `SetJJim` above made the Assist the
  monster's claimer (`m_idTargeter`): the main could lose the drop priority or EXP to its own Assist. Also, the steal check
  (`MoverSkill.cpp:429`, `IsSteal`) refused Holy Cross on a monster the main claimed when the Assist is in no party or
  another one.
- **(c) Aggro.** Through `OnAttacked` the monster turned on the Assist. With the patch, the cast itself no longer does
  that (a monster already after the Assist still is).
- **(d) Round 1's rules.** `CAssistMng` / `AssistRules.h` only paired and summoned; nothing stopped a paired support's
  hostile skills on the server (the client alone refused them).

**The patch** (all marked `// custom (owner 2026-12-07): Advance Assist 2`):

- `MoverSkill.cpp` `DoUseSkill`, right after the target check: `CAssistMng::RefusedHostileSkill` refuses every hostile
  skill (nEvildoing < 0) from a paired support except Holy Cross on a monster; the support is told why and the World logs it.
- The steal check: `CAssistMng::IsHolyCrossSteal` = `IsSteal`, but a monster claimed by the main or the main's party is free.
- No `SetJJim`, no `m_nAtkCnt` (`MoverSkill.cpp`) and no `OnAttacked` (`Ctrl.cpp`) for a paired support's hostile skill.
- Pure rules in `AssistRules.h`; `tools/assist-rules-test` checks them: PASS 82.

The client also sends Holy Cross only by a slot press, only on the main's current target (`targetId`), only a monster;
anything else is refused with the reason in the Log.

## Task bar entries

The World and the database store any applet id as is, so the eight entries are client applets 9015-9022
(`AppId.ASSIST_*`, `hud/applets.ts`, `hud/advanceAssist/assistApplets.ts`): Assist Skill 1-3, Rebuff All, Heal Now,
Resurrect, Follow/Stay, Summon. No server change for them.

- Dragged from the window's quick buttons with the mouse; on a phone, **To bar**, then the button, then a slot.
- Greyed and faded while the Assist is not logged in; greyed, with the reason as the tooltip, when it is dead, left behind,
  short of MP/FP, or the slot has no skill. The cool-down sweep comes from the skill data at the learned level (Summon's
  from the World).
- A skill slot shows its skill's icon.

## Decisions taken where the brief left room or the code forced a choice

- **Face:** no player portrait picture exists in the client; the card shows the party icon (Icon_Troupe).
- **Log-in look:** the edits are the lobby's WndEditTile00-08 and the button ButtLogin.bmp (four frames, as the lobby).
  ButtLogin has "Login" painted in, so "Log in as <account>" and Forget are the windows' silver word buttons.
- **Remember password:** only the hash CERTIFY sends, under `flyffweb.assist.login.<main playerId>` with the account; the
  tick is off by default and nothing is stored with it off; Forget and a refused password remove it. A 32-character
  password is never remembered (`hashPassword` sends such a one as it is). Neither is ever logged.
- **Items:** Use and auto-use go through the Assist's own item use, which has no travel window on the main's page: it can
  use potions, refreshers and food (kind2 11, 12, 14). Anything else says "Your Assist cannot use X from here." Wearables
  are refused. After a use the Assist waits for the result or 3 s.
- **Heal order:** Gvur Tialla, Heal on the main, Circle Healing, Heal Rain, then Heal on the Assist. Circle Healing and Heal
  Rain are off by default; their tooltip says they also heal party members near the Assist.
- **Presses** work while the Assist stands by (weekly hours used up); party skills from a press target the main.
- **Round 1 settings** are read into v2 (`fromVersion1`): the buff rows of the chosen setup and the two potion picks.
- **The HUD icon:** desktop, left of Auto Play's; phone, above it (left of it are the quick slots). Hidden under a phone
  window as the AUTO button is.
- **The window** re-draws a tab when its settings change, not on every notice, so typing a preset name is never lost.

## Convert or SQL at merge

None. Every picture the window and the bar use is already in the converted assets (icon_troupe, icon_skill, icon_motion,
skill_asshaste, skill_assheahealin, skill_asshearesurr, buttlogin, wndedittile00-08). No SQL.

At merge, the World must be built from main Source with `patches/2026-12-07-advance-assist-2.patch` applied (or take the
committed BD4EABE1 if main Source has not moved past 5ACEF469).

## Tests

Logs in `FlyffWeb-worktrees\advance-assist-2-*.log`.

- vitest (related files): `npx vitest run test/hud.test.ts test/advanceAssistWindow.test.ts test/assistSettings.test.ts
  test/assistBrain.test.ts test/assistSession.test.ts test/advanceAssist.test.ts test/assistLogin.test.ts`: 7 files,
  **195 passed**.
- `npm run typecheck`: **pass**.
- e2e `E2E_CLIENT_PORT=5191 npx playwright test e2e/advanceAssist.spec.ts --project chromium --project phone`: **4 passed** (2 tests x 2 projects, 1.3 min).
- Server: `tools/assist-rules-test`: PASS 82.

## Needs a live test

- Log-in with Remember against the real certifier, then "Log in as" after a reload; a wrong password forgets it.
- Holy Cross from the Assist on the main's monster: the debuff lands, no claim, the main keeps the drop and the EXP; refused
  on a player and on no target; any other hostile skill refused by the World (its log line).
- The brain on a real Ringmaster: rebuff every 15/30/60 min and after a Resurrection, a buff recast when it ends early,
  Gvur Tialla at its own %, presses walking into range.
- Item auto-use rules and the 3 s wait; Use on a non-potion item ("cannot use from here").
- Task bar entries kept after a relog (the World stores the applet ids).
- Phones: the window fitted on landscape phones, the HUD icon above AUTO clear of the quick slots, To bar on a finger.
  iPhone and iPad by hand.
