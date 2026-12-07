# Advance Assist, round 3 (2026-12-08)

custom (owner 2026-12-08): Advance Assist 3. Built on round 2 (`docs/2026-12-07-advance-assist-2.md`, merged 12-08).
Admins only stays as it was.

The owner's list:

1. a new icon for Advance Assist;
2. a dedicated icon for Rebuff All;
3. Summon: 2 minute cooldown, costs 1,000,000 penya;
4. no To bar button on the desktop (drag works there);
5. no unusable items in the Items tab;
6. 100,000 penya a minute, with a disclaimer before the log in;
7. Follow and Stay icons, lit while active;
8. (added later) a safety net for an account that is already logged in, with no option to log it out.

## Branches and commits

FlyffWeb, branch `advance-assist-3` (from main 073b23b):

| Commit | What |
|---|---|
| f587e5b | `scripts/drawWindowIcons.ts`: the four new icons (framed, bare, and the HUD's big one), `--only` |
| 67e5f48 | Item 8: an account already logged in is refused, never kicked |
| 337ba80 | `assistItemUsable` / `pruneItemRows`: the items the Assist can use |
| 609751c | `assistDriver.ts`: the driver uses only those items (2 lines; kept apart for the coordinator's cast fix) |
| c3ffee2 | Prices, notes 9/16/32 and the logout for penya, the Follow/Stay mode state, item rules pruned |
| 444b0e6 | Own icons wired: applet 9014, Summon, Rebuff All, Follow/Stay, the HUD button; a task bar entry can be lit |
| 35c0a0c | The Yes/No price box, the cost line, To bar on phones only, usable items only; WorldScreen wiring, CSS |
| 1023ae0 | The e2e spec: the price box (Yes and No), the summoned line, 103 refused with no CLOSE_EXISTING_CONNECTION |
| (next) | This hand-over |

Server repo (outer), branch `advance-assist-3`, worktree `Blouflash-worktrees\advance-assist-3`:

| Commit | What |
|---|---|
| 7cff80a | `patches/2026-12-08-advance-assist-3.patch` (World only) and the rules test (`tools/assist-rules-test`, PASS 115) |
| bdad1fd | `deploy/BB_AssistCooldown.ps1`: default and help text 2 minutes |
| 6ffe451 | `Program\7. World.exe` **3B7A551A** (SHA256 `3B7A551A8FB2456079CB3DABB40B884F30A563B6610E3D09E8B0968072E3A521`), first line of `deploy\townbots\world.sha256` |

The World is main Source (World 4064F58C, every 12-07 patch) plus this patch. The patch touches `AssistRules.h`,
`AssistMng.h`, `AssistMng.cpp`, `ThreadMng.cpp` and `WorldServer.cpp` (a comment only), CRLF kept, `-text` in
`.gitattributes`. `git apply --check` passed on a fresh copy of main Source. No Core, Database or SQL change.

## 1. What the World charges and refuses

The constants are in `AssistRules.h`; the page has matching ones for its text (`assist/advanceAssist.ts`). No new ini
lines. The 0x9A0A snapshot's layout is unchanged: the new events use free numbers in the note's event byte.

| Event | Name | When | Penya |
|---|---|---|---|
| 9 | `ASSIST_EV_REFUSED_PENYA` | At pairing, after every other refusal, the main has less than 100,000 | none |
| 10 | (round 1) summoned | A summon worked | 1,000,000 from the main, taken only now |
| 16 | `ASSIST_EV_SUMMON_PENYA` | A summon, after the cooldown/place/death/busy checks, and the main has less than 1,000,000 | none |
| 32 | `ASSIST_EV_UNPAIRED_PENYA` | The next minute is due and the main has less than 100,000: the pair ends, both told | none |

- **Use:** 100,000 penya at the start of each minute of a pair. The first minute is paid at pairing, then one every 60 s
  (`CAssistMng::Process`, called from `CRunObject::Run` next to the quest processors). A 30-second session costs 100,000.
- **A reconnect is not charged twice:** a paid-until time is kept per main. The same main pairing again inside a minute
  it already paid for pays nothing until that minute ends.
- **A main who is leaving** is skipped by the minute charge; `OnLogout` ends the pair as before.
- **A refused summon** (cooldown 11, dead 12, busy 13, no Assist 14, place 15, penya 16) costs nothing.
- **Charging:** `AddGold( -cost )`, so the DST_GOLD update reaches the main's client at once. Each charge is logged:
  - `PutPenyaLog( main, "B", "ASSIST_MINUTE" | "ASSIST_SUMMON", cost )`, like other penya costs;
  - one `ASSIST penya <pair|minute|summon|stop> cost=... main=<account>/<name> support=<account>/<name>` error-log line.
- **The page:**
  - On 9 or 32 the Assist logs out and the line says why. Event 32 reads: "Your Assist logged out: you ran out of penya
    (100,000 a minute)."
  - Event 10 now reads "Your Assist was summoned (1,000,000 penya)."
  - Event 16 reads "Summon refused: it costs 1,000,000 penya."
  - No Log line for each minute.
- **Weekly Auto Play hours:** the Assist's time still counts, unchanged.
- **Rules test:** `tools/assist-rules-test` covers the minute timing, refuse versus charge, the paid-minute reuse and the
  summon cost's order. PASS 115.

## 2. Cooldown: ini and VPS

The code default is now **2 minutes** (`ASSIST_COOLDOWN_MIN_DEFAULT`, was 10). The WorldServer.ini line
`AssistSummonCooldownMin` and `/assistcooldown` still win over it.

**If the VPS WorldServer.ini has an `AssistSummonCooldownMin` line, set it to 2:** `run.bat BB_AssistCooldown -Minutes 2`.
The script's default and help text are now 2.

## 3. The disclaimer before every Log in

- **The Yes/No box:** every Log in first opens a V15 Yes/No box (`hud/advanceAssist/assistCostConfirm.ts`): the form's
  button and "Log in as <account>" alike. It is modal, has no close button, and Escape does not close it. Its text:

  > Advance Assist costs 100,000 penya a minute while your Assist is with you, taken from <main's name>. Summon costs
  > 1,000,000 penya (2 minute cooldown). If you run out of penya, your Assist logs out. Log in?

  - Yes logs in.
  - No, or a world change while it is open, logs in nothing.
  - The password field is emptied at the press, before the box.
  - An empty account or password field is reported at once, without the box.
- **The login view** shows a cost line under the buttons.
- **The Summon tooltip** (window and task bar) shows its price.

## 4. Icons

Drawn by `apps/client/scripts/drawWindowIcons.ts`; regenerate them with
`npx tsx apps/client/scripts/drawWindowIcons.ts --only icon_advanceassist,icon_assistrebuff,icon_assistfollow,icon_assiststay`.
`--only` redraws just those pictures. `hud/ownIcons.ts` finds them. No convert.

- **Advance Assist** (`icon_advanceassist.png`, plus a big one for the HUD button): a Ringmaster's staff with a glowing
  heart-plus and a smaller partner figure. It replaces Icon_Troupe in:
  - the Start menu's Extras line;
  - the window badge and the card badge;
  - the HUD button (its ring and bob animation are kept);
  - task bar applet 9014;
  - also Summon's task bar entry (9022), which used Icon_Troupe too.

  Party, Guild, Party Finder and Guild Finder keep Icon_Troupe.
- **Rebuff All** (`icon_assistrebuff.png`): circling arrows round a rising gold star.
- **Follow** (`icon_assistfollow.png`): footprints with a rising arrow.
- **Stay** (`icon_assiststay.png`): a planted flag.
- **The Follow/Stay button.** One button, in the window and on the task bar:
  - It shows the active mode's icon, lit while the Assist is in: a gold ring and glow, `data-on` in the window and
    `data-lit` on the task bar slot.
  - Its name is the mode.
  - Its tooltip names the mode and what a press does, e.g. "Follow: your Assist follows you. Press to make it stay here."
- **The owner's check picture:** `advance-assist-3-icons.png` in the notes folder. It shows all four at 1x and 2x, framed
  and bare, on dark, the HUD icon, and the old ones for comparison.

## 5. To bar

The To bar button and the Setup tab's "To bar, then the button, then a slot" hint show only where the phone HUD is on:
`PHONE_QUERY` (`(max-width: 1600px) and (pointer: coarse)`, `hud/phoneWindows.ts`), the same flag the phone layout uses.
On the desktop the hint says to drag a quick button to the task bar.

## 6. Items tab

- **What is listed:** only items the Assist can use from the main's page, `assistItemUsable`. That is kind2 11, 12 or 14
  (potions, refreshers, food) and not wearable. It is the rule the driver's "cannot use X" check now uses too.
- **An empty list** says "No usable items in your Assist's bag."
- **Auto-use rules** for other items are dropped when the Assist enters and when a preset loads, and saved.

## 7. Convert / SQL at merge

None. No convert (own PNGs), no SQL, no Core or Database.

## 8. Safety net: an account already logged in (owner, added)

Owner: "Also add safety net for logging in account that is already logged in and do not add an option to log it out. It
should be manually logout by the current user."

- **A hard refusal on every Assist path:**
  - the first login;
  - the remembered login ("Log in as", `startHash`);
  - the reconnect (`restart`).

  The certifier's ERROR_DUPLICATE_ACCOUNT (103), LoginFlow's `alreadyConnected`, or an `error` event with that text
  all end the login with:

  > This account is already logged in. Whoever is playing on it must log out first, then try again.

  The line shows in the login view's error line and in the Log tab (and the main's chat), never the lobby's "Do you
  want to disconnect it?".
- **Nobody is kicked:** `LoginFlow.closeExistingConnection()` is never called on any Assist path. There is no disconnect
  button and no Yes/No for it.
- **A remembered login is kept** on this refusal. Only a wrong password (FLYFF_PASSWORD) forgets it
  (`forgetsRememberedLogin`).
- **On a reconnect** the session keeps its retries (3, 3 s apart; never a kick). This covers the Assist's own old
  session still closing on the server. If it is still "already logged in" after them, the Assist stays out with that
  line.
- **FlyffWeb only.** The Certifier already answers ERROR_DUPLICATE_ACCOUNT for an account that is logged in, and only
  CLOSE_EXISTING_CONNECTION (which the Assist never sends) kicks it. So this is the page not offering the kick; nothing
  was needed on the World.

## Tests run

- `npx tsc --noEmit -p apps/client` and `-p apps/client/tsconfig.node.json`: clean.
- vitest, related files only:
  - `advanceAssist`, `advanceAssistWindow`, `assistLogin`, `assistSession`, `assistSettings`, `assistBrain` and
    `hud.test.ts` (the own-icons count and the task bar entry): **204 passed**;
  - `hud.test.ts` again after the Summon icon line: 147 passed.
- Playwright, `E2E_CLIENT_PORT=5191`, projects `chromium` and `phone`:
  - `e2e/advanceAssist.spec.ts`: **6 passed** (3 tests x 2 projects). The first run had 4 passed and 2 failed: a source
    edit in the middle of it made Vite reload the page under the new case. The rerun, with no edits, passed;
  - `e2e/taskBarFinger.spec.ts`: **6 passed, 2 skipped** (its two phone-only cases, skipped on the desktop project).

  The Assist spec now clicks Yes in the price box, checks the box's text and that nothing logs in before Yes, checks
  the summoned line with its price, and checks that "Log in as" asks too (No logs in nothing). A new case: the
  certifier answers 103, the window shows the refusal, and no CLOSE_EXISTING_CONNECTION reaches the gateway.
- Server: `tools/assist-rules-test` PASS 115; World Release|Win32 built from main Source plus the patch.

## What needs a live test (VM)

- **Pairing:**
  - the main's penya drops by 100,000 at once, then every minute;
  - the gold on screen follows;
  - a main under 100,000 is refused (9) and the Assist logs out with the line.
- **Running out:** at the next minute the pair ends (32), both sides are told, and the Assist logs out.
- **Summon:**
  - it takes 1,000,000 only when the Assist arrives;
  - under 1,000,000 it is refused (16) and costs nothing;
  - the cooldown is 2 minutes, with no ini line.
- **A dropped main** that reconnects inside a paid minute is not charged again.
- **The logs:** `PutPenyaLog` rows and the `ASSIST penya` error-log lines.
- **Item 8:**
  - with the support account logged in elsewhere (another browser), the Assist's Log in shows the refusal and the other
    session stays in;
  - a remembered login stays.
- **On a phone:**
  - the Yes/No box's size and place;
  - To bar is shown on a phone and gone on a desktop;
  - the lit Follow/Stay slot on the phone's quick slots.

## Merging with dark-ivillis-2

`dark-ivillis-2` also builds a World. To merge both:

1. Apply both patches (`2026-12-08-advance-assist-3.patch` and dark-ivillis-2's) to main Source.
2. Rebuild World Release|Win32 once.
3. Commit that World and put its SHA256 first in `deploy\townbots\world.sha256`.

Neither branch's World alone has both.

## Notes for the coordinator

- `assistDriver.ts` changes are only in 609751c (an import and two lines), apart from everything else, for your cast fix.
  `assistBody.ts` is untouched.
