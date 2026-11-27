# Phone Flight Remake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a touch screen, pushing the stick flies (the thrust follows the push) and turns at a rate set by how far
sideways it is pushed. Held Climb and Dive buttons pitch the nose, which levels again on their let-go. Turbo and Land
get drawn icons, the Go button is removed, and the quick slots stay in the air.

**Architecture:** The rules step stays `FlightControl.control`. `FlightInput` gains two optional fields:

- `turnShare`, which scales LTURN/RTURN's rate parameter;
- `level`, the touch rule's auto-level.

`flightStick` returns the thrust and the turn step instead of the dive and climb. `FlightButtons` swaps Accelerate for
Climb and Dive (both held) and draws SVG icons in place of text. `WorldScreen.stepFlight` joins them up. CSS places the
buttons around the phone's quick-slot ring.

**Tech Stack:** TypeScript, Vitest (jsdom), Playwright (Chromium `phone` project), CSS.

**Spec:** `docs/superpowers/specs/2026-11-28-phone-flight-design.md`

## Global Constraints

- PC keys and mouse behave exactly as before. `level` and `turnShare` are never set from the keyboard path.
- No new packet, no server change, no convert.
- The turn rate never exceeds the ride's (`Math.trunc(f32(ride.turn * 100))`) and is at least 1.
- Thresholds:
  - thrust from a push of 0.25, kept down to 0.15;
  - pulled back means a forward share at or below -0.4;
  - turn steps on at 0.25, 0.55 and 0.85 of the sideways push, each kept down to 0.07 below.

## Review Focus

1. A PC player pressing Space must keep the toggle. `accelerateHeld` stays undefined unless the stick or Climb/Dive is
   in use now or was the step before. Test: `flightControl` with `accelerateHeld` undefined keeps the toggle.
2. A thumb resting on a turn-step edge must not send a PLAYERMOVED2 every frame (hysteresis). Test: `flightStick` keeps
   its step at 0.50 after 0.55 was reached.
3. Dive near the ground must not dig in. The auto-level from a nose-down pitch sends LOOKUP, never LOOKDOWN. Test in
   `flightControl`.
4. A landing while Climb is held must not leave the thrust or the button state stuck. `flightAccelerate`, the climb and
   the dive are reset where `flightAccelerate` is reset today (WorldScreen :3868, :6833).
5. Buttons must not overlap the stick, Attack, the quick slots or each other, at 750×342 and 844×390. e2e boxes check.

---

### Task 1: The stick and the rules (`controls.ts`, `flightControl.ts`)

**Files:** Modify `apps/client/src/world/controls.ts` (`FlightStick`, `NO_FLIGHT_STICK`, `flightKeys`, `flightStick`) and
`apps/client/src/world/flightControl.ts` (`FlightInput`, `control`). Test `apps/client/test/controls.test.ts` and
`apps/client/test/flightControl.test.ts`.

**Produces:**
- `interface FlightStick { thrust: boolean; left: boolean; right: boolean; turnStep: 0 | 1 | 2 | 3 }`
- `flightStick(stick: MoveIntent, previous?: FlightStick): FlightStick`
- `flightKeys(held, stick?)` returns `{ dive, climb, left, right }` from W/S/A/D plus the stick's `left`/`right`. The stick
  no longer pitches.
- `FlightInput.turnShare?: number` (0..1, a share of the ride's turn) and `FlightInput.level?: boolean`.

- [ ] Tests (`flightStick`):
  - `push(1,0)` gives thrust, no turn;
  - `push(-1,0)` gives no thrust;
  - `push(0,1)` gives thrust, right, step 3;
  - `push(0.9,0.3)` gives thrust, right, step 1;
  - `push(0.8,0.6)` gives step 2;
  - `push(0,0)` gives all off;
  - a thrust at length 0.2 is kept only when the previous step had thrust;
  - step 2 is kept at a sideways 0.50.
- [ ] Tests (`FlightControl`):
  - `turnShare: 1/3` sends LTURN with `trunc(full / 3)`;
  - `level: true` with angleX 10 sends LOOKUP, and with angleX within one pitch step sends STOP_LOOK, snaps it to 0 and
    later sends a PLAYERANGLE;
  - with `level` undefined the pitch stays.
- [ ] Implement, run `npx vitest run apps/client/test/controls.test.ts apps/client/test/flightControl.test.ts` and check
  that they pass.

### Task 2: Buttons, icons, wiring and layout

**Files:**
- Modify `apps/client/src/world/hud/flightButtons.ts`, `apps/client/src/world/WorldScreen.ts` (the `FlightButtons`
  construction at about :2359, `stepFlight` at about :4411, the resets at :3868 and :6833) and `apps/client/src/style.css`
  (:2897-2951, :2991-3000, :3035).
- Create `apps/client/src/icons/flight_climb.svg`, `flight_dive.svg`, `flight_turbo.svg` and `flight_land.svg`.
- Test `apps/client/test/flightButtons.test.ts` and `apps/client/e2e/flight.spec.ts` (the phone describe).

**Interfaces:** `FlightButtonActions { climb(held: boolean): void; dive(held: boolean): void; turbo(): void; land(): void }`.
`FlightButtons.touch: boolean` is true while the touch rule shows the buttons.

- [ ] Unit tests:
  - Climb and Dive report held on press and false on let-go;
  - there is no `[data-flight="accelerate"]`;
  - the aria-labels are Climb, Dive, Turbo and Land.
- [ ] WorldScreen, phone input:
  - `accelerateHeld` is `stick.thrust || climb || dive`, sent while it is true or was true the step before;
  - `turnShare` is `stick.turnStep / 3` when the stick turns;
  - `level` is `flightButtons.touch && !climb && !dive`.
- [ ] CSS on a phone:
  - Dive in Jump's place and Climb in the Action Slot button's place;
  - Turbo one Jump-width plus 10 px left of Dive;
  - Land above Turbo by the same step;
  - the quick slots visible in flight.
- [ ] CSS on wider touch screens: Dive in Accelerate's old place and Climb in the Action Slot's; Turbo and Land stay where
  they are.
- [ ] e2e phone test, "the stick flies":
  - a push sends ACC and a sideways push turns;
  - the let-go stops ACC;
  - Climb held sends ACC with angleX below 0, and its let-go levels to 0 and stops ACC;
  - Turbo with fuel;
  - no box overlaps the joystick, Attack, a quick slot or another flight button, each on screen.
- [ ] Run `npm test`, `npm run typecheck`, and the phone project of `flight.spec.ts` once. Commit.
