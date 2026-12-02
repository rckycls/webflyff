# Advance Assist (2026-12-02, branch advance-assist)

Owner's request: in one tab, a player logs a **support account** into an "Advance Assist System" window. Only an Assist
or Ringmaster character can be the Assist. Summon brings it to the main. It then follows, heals, buffs, resurrects and
uses potions by itself. The World decides everything that touches the economy and EXP.

- Design: `docs/superpowers/specs/2026-12-02-advance-assist-design.md`.
- Plan: `docs/superpowers/plans/2026-12-02-advance-assist.md`.
- Server side: the outer repo's `advance-assist` branch (`patches/2026-12-02-advance-assist.patch`, World only), with
  its deploy doc `docs/2026-12-02-advance-assist-deploy.md`.

**Owner's decisions:**

- the brain runs in the game tab;
- the Assist comes along free on teleports;
- the cooldown is 10 minutes;
- EXP uses the fair level gap, with no free x2;
- party boss and instance dungeons are kept out;
- the Assist's time counts on the main's weekly Auto Play hours.

## Where it is

| Part | Files |
|------|-------|
| Packets | `packages/protocol/src/world/assist.ts`: ASSIST_BIND `0x8FFF0170` (other player id, role 0 main / 1 support), ASSIST_SUMMON `0x8FFF0171`, ASSIST_UNBIND `0x8FFF0172`, the ASSIST_STATE snapshot `0x9A0A` |
| Testkit | `packages/testkit/src/assist.ts` (`writeAssistState`) |
| Lobby rules | `world/assist/assistLogin.ts`: the main's own channel, then Assist/Ringmaster characters only (jobs 3, 10, 20, 28). None: refused. One: entered by itself. Two or more: a picker. |
| Second session | `world/assist/assistSession.ts`: the support account's own `LoginFlow` on the page's connection opener, with no screen. `assistBody.ts` holds its world. |
| Brain | `world/assist/assistBrain.ts` (pure), driven by `assistDriver.ts`. Its order: its own death (60 s for a resurrection, then town), its potions, resurrect the main then the party, heal the main then itself then the party (lowest first), the skill list by priority, follow the main, stand. |
| Settings | `world/assist/assistSettings.ts`, per support character: thresholds, skill order and on/off, setups per role. |
| Controller | `world/assist/advanceAssist.ts`: one per page, so it outlives a reconnect of the main's screen. |
| Window | `world/hud/advanceAssist/advanceAssistWindow.ts`: Start → Extras → Advance Assist (applet 9014, `Icon_Troupe.dds`). Log-in page, picker, then four tabs: Status, Heal, Skills, Potions. |
| Wiring | `world/WorldScreen.ts` (`assist()`, `assistHost()`, `advanceAssistDeps()`), `hud/applets.ts`, `hud/taskBar.ts`, `style.css` (`.hud-advance-assist`) |

**The Assist never attacks.** Attack skills (`exeTarget` 3, 4, 11, 14-18) and Blinkpool are left out of its list,
and the driver refuses them again (`assistUses`).

## The support password

The password goes from the window's field straight to the support session's `LoginFlow`. That is the same login path as
the lobby: `hashPassword`, then CERTIFY. The field is emptied at once.

Only the hash is kept, in memory, so the Assist can log in again after the main reconnects. It is never in
`localStorage` or `sessionStorage`. The support session's log function does nothing.

The page stores two things:

- the support account's **name** per main, as `flyffweb.assist.account.<mainPlayerId>`;
- the settings per support character, as `flyffweb.assist.<supportPlayerId>`.

The e2e checks that neither storage holds the password. The gateway sees an ordinary login.

## Known limits (said plainly)

- **No fly follow.** While the main flies, the Assist walks on the ground below it.
- **A dropped main keeps its Assist's login in the page.** If the main's connection drops, the Assist leaves the game
  and waits. The page keeps its account name and password hash in memory until one of these happens:
  - the main comes back;
  - another main attaches on that page;
  - the page closes.
- Neuz has no window. Its patch only skips the 0x9A0A snapshot.
- The client brain is trusted only for following, healing, buffing, potions and skill order. A tampered client can do
  no more than a second window could already do. The World enforces pairing, class, Summon (places, cooldown, dead or
  busy), coming along, no items, and EXP. The outer deploy doc's "Who enforces what" has the details.

## Tests

The builder ran:

- (186 tests pass) `npx vitest run apps/client/test/advanceAssist.test.ts apps/client/test/advanceAssistWindow.test.ts apps/client/test/assistBrain.test.ts apps/client/test/assistLogin.test.ts apps/client/test/assistSession.test.ts apps/client/test/assistSettings.test.ts apps/client/test/hud.test.ts packages/protocol/test/assist.test.ts`
- `npx tsc --noEmit -p apps/client` and `npx tsc --noEmit -p apps/client/tsconfig.node.json`
- `cd apps/client; npx playwright test e2e/advanceAssist.spec.ts --project chromium --project phone`, which passed on
  both projects. It runs on one page with two sessions:
  1. open the window from Extras and log the support account in (its one Ringmaster is entered by itself);
  2. both sides send their bind;
  3. the paired snapshot arrives and Summon is enabled;
  4. Summon is pressed: a 10:00 countdown shows and the button is disabled;
  5. the password is in no storage;
  6. Log out unbinds both sides and closes the Assist's connection.

The picker (two or more eligible characters) and Join My Party are covered by vitest only, not by the e2e.

For the owner, the full suites:

    npm run typecheck
    npm test
    npm run test:e2e:client

Main 15d74bf (resurrection-confirm) is merged into this branch without conflicts, so merging the branch into main is a
fast-forward. After that merge, the builder ran:

- `tsc --noEmit` for protocol (both tsconfigs), testkit, client (both) and townbots: clean;
- vitest on the assist files, the files both sides changed (hud, resurrectionConfirm, worldState, ownState,
  autoPlayController) and all of `packages/protocol/test`: 1125 pass, 7 skipped.

The e2e above ran before that merge.
