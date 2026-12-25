# Photo Mode (owner 2026-12-25)

Approved by the owner 2026-12-25 ("Yes, build it"; then "include a small water mark on the edge").

## What it is for

Players take clean pictures of their character to share. A shared picture also advertises the game, so it carries a small
watermark at its edge.

## What the player sees

- A camera button in the top-right shortcuts, beside Full Screen, on PC and phone.
- Pressed, everything on the screen hides: windows, chat, bars, buttons, joystick, notices, damage numbers, target marks.
  Only the world and the own character stay.
- A small toolbar along the bottom: Capture, Front, Back, Left, Right, Drone, Default, zoom in, zoom out, Reset, Exit, and
  three switches (other players, name tags, watermark). Icons with a small bold name under each.
- A view button swings the camera round the character in about half a second. Drag and wheel (PC), swipe and pinch (phone)
  turn and zoom as in normal play.
- Capture: a short white flash, then "Picture saved". PC: a PNG download. Phone: the share menu where the browser has one
  for pictures, else a save. The button is locked until the save is over, so repeated taps save one picture.
- Exit: the Exit button, Esc, the phone's Back button. Also by itself on damage, death, a disconnect, a change of world, a
  box that needs an answer, or any window the server opens.
- On exit the camera goes back to where it was, and every window and bar shows again exactly as it was (they were hidden,
  never closed).

## Rules

- The camera is the game's own chase camera: the same zoom and tilt limits, the same wall and terrain check. Photo Mode
  can see nothing normal play cannot.
- Movement, skills, attacks, hotkeys and taps on the world do nothing while it is open. No invulnerability.
- It does not open while flying, dead, or with Auto Play running; a line says why.
- Default: the game's start view from behind (zoom 6, tilt -12). Reset: the camera the player had when Photo Mode opened.
- Front, Back, Left, Right: round the character at a 10 degree tilt, the zoom kept. Drone: 70 degrees up, zoom 7.
- The saved picture is the game view alone at the canvas' own pixel size. The toolbar is never in it.
- Watermark: the game's name ("OldSkool"), small, bottom right. On by default; its switch turns it off. The other two
  switches start on (players shown, name tags shown).
- A phone held upright shows the game turned on its side (owner rule 2026-11-24), so its picture is still wide.
- Web client only. No server change.

## Approaches

1. **Drive the game's own camera, hide the screen by a style rule, copy the canvas right after a draw** (picked). The
   camera's limits and wall check come for free; hidden windows keep their state; no change to how the world is drawn.
2. A second free camera for Photo Mode. More freedom, but it needs its own wall check and its own limits, and could show
   places the game camera cannot.
3. Close the windows and open them again on exit. Loses scroll places, tabs and half-typed text.

## Non-goals

Poses and emotes, filters, a tall (portrait) picture, a picture gallery, flying pictures.
