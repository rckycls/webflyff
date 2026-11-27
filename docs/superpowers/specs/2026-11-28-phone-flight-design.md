# Phone flight remake (2026-11-28)

The owner: "Remake icons and way flying works on mobile. It's hard right now."

## Why

Flying on a phone is hard today (Piece 7 M5, Decision 4):

- The right thumb must hold **Go** for the whole flight, so nothing else can be pressed while moving, Attack included.
- The stick is a plane's: up dives, down climbs, and its turn is all or nothing (a slight push turns at the full rate).
- The quick slots (pots, skills) hide in the air.
- Go, Turbo and Land are words in circles.

## Approaches

1. **Stick flies (picked by the owner).** Pushing the stick flies, and letting go glides to a hover. Sideways turns, and the
   turn is sharper the further the push. Held Climb and Dive buttons go up and down, and the nose levels again on their
   let-go. Attack and the quick slots stay in the air. The cost is two more buttons on the right.
2. Look where you go: the stick flies where the camera looks, and a screen drag aims up or down. It has fewer buttons, but
   flying level is fiddly, and both thumbs work at once.
3. Fix today's layout: Go becomes a tap on/off, up climbs and the turn is smooth. It is the smallest change, but pitch and
   turn still share one stick.

Icons: the flight buttons only (owner's pick); Attack, Jump and Action Slot keep theirs.

## Goals

- **The stick (in the air, on a touch screen):**
  - A push that is not pulled back turns the thrust on, the way Go held did (ACC_START).
  - Letting go, or pulling back, turns it off (ACC_STOP), and the flier glides to a hover as FlyFF's rules do.
  - The sideways part of the push turns: LTURN/RTURN, with the rate at 1/3, 2/3 or all of the ride's turn by how far
    sideways the push goes, with some slack between the steps.
  - LTURN's parameter already carries the rate (`turnAngle = p1 / 100`), so the server runs the same turn. A change of
    step is one PLAYERMOVED2, as a key press is today.
- **Climb and Dive buttons (held):**
  - They send LOOKUP and LOOKDOWN, as W and S do on the PC. Dive stops above the ground, as it does today.
  - While either is held, the thrust is on even with the stick at rest, so a button alone flies up or down.
  - On their let-go the nose levels: LOOKUP or LOOKDOWN toward 0, then STOP_LOOK and the last part of a step snapped to
    0, with a PLAYERANGLE queued.
- **Turbo (a tap toggle, enabled with turbo fuel) and Land (a tap)** stay as they are.
- **Go is removed.**
- **Drawn icons:** Climb (up), Dive (down), Turbo (a flame) and Land (an arrow down onto the ground). They are SVGs in the
  Attack/Jump style: browns `#9a5c36`→`#5a3320` with `#c27a3a` accents, on the same beige discs. Each button keeps its
  `aria-label`.
- **The quick slots show in the air**, so pots work. The server answers a skill it refuses in the air, as on the PC.
- **No button covers the stick, Attack or the quick slots**, on a 750×342 phone and on a touch screen wider than a phone.

## Non-goals

- The PC's keys and mouse do not change. On the PC the nose does not level by itself.
- No new packets, no server change, no convert.
- No change to the camera's touch drag.

## The builder's calls

- Thresholds:
  - thrust from a push of 0.25 of the stick's radius, kept down to 0.15;
  - pulled back means a forward share at or below -0.4, as the walk's sectors;
  - turn steps on at 0.25, 0.55 and 0.85 sideways, each kept down to 0.07 below.
- Auto-level only where the flight buttons show: the touch rule (`watchTouch`).
- Placement on a phone:
  - Climb in the Action Slot button's place and Dive in Jump's place (both hide in the air);
  - Turbo and Land placed where a picture of the HUD in flight shows room, clear of the quick slots, the stick and the
    top-right shortcuts.
