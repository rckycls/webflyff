// 2026-12-02 (owner: "Can you adjust the inventory window for mobile to be smaller? also can you scale all sizes for mobile
// to be uniformed in size and position?"): one size rule and one place rule for every window on a phone (and a tablet under
// 1600 px, which has the phone's HUD). Before, each window had its own: scales from 0.7 to 1 (`mobileScale`, `fitWhole`),
// style sheets' panels at 1 with their own left and top, the bag a panel as high as the screen, and tops from 8 to 118 px.
//
//   size   every window at the chosen scale (Window Size: Small 0.7, Medium 0.8, Large 0.9), smaller only when it would
//          not fit whole above the task bar
//   place  8 px from the top, across the middle of the room; the bag against the right edge, the others then in the middle
//          of the room left of it when they fit there (side by side), over it when they do not
//
// The HUD's own pieces (the status window, the Navigator, the chat, the party's quick view, the pet windows) keep their own
// scale and place (`FrameLayout.phone: 'hud'`). The desktop keeps Neuz's sizes and places.

/** The rule every phone layout of the HUD follows (tabletLayout.test.ts keeps it at 1600). */
export const PHONE_QUERY = '(max-width: 1600px) and (pointer: coarse)';

/**
 * Custom (owner 2026-12-02, "add these 3 as options and make B default"): the Option window's Window Size (options/
 * gameOptions.ts `windowSize`): the scale a phone draws its windows at, Small, Medium or Large.
 */
export const PHONE_WINDOW_SCALES: readonly [number, number, number] = [0.7, 0.8, 0.9];

/** The scale by default, Medium. */
export const PHONE_WINDOW_SCALE = PHONE_WINDOW_SCALES[1];

let chosenScale = PHONE_WINDOW_SCALE;

/** The Window Size chosen (0 Small, 1 Medium, 2 Large): the scale the windows opened or refitted from now are drawn at. */
export function setPhoneWindowSize(size: 0 | 1 | 2): void {
  chosenScale = PHONE_WINDOW_SCALES[size];
}

/** The scale the chosen Window Size draws a phone's windows at. */
export function chosenPhoneWindowScale(): number {
  return chosenScale;
}

/** The gap between a phone's window and the room's edges (the top, the sides, the task bar) and between windows side by side. */
export const PHONE_MARGIN = 8;

/** A size in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

/**
 * The scale a phone draws a `size` window at in `room` (its layer less the task bar): the chosen one, or less when
 * the window would not fit whole with `PHONE_MARGIN` round it. A room not laid out yet (0) leaves the scale as it is.
 */
export function phoneWindowScale(size: Size, room: Size, scale = chosenScale): number {
  let fitted = scale;
  if (size.width > 0 && room.width > 0) fitted = Math.min(fitted, (room.width - 2 * PHONE_MARGIN) / size.width);
  if (size.height > 0 && room.height > 0) fitted = Math.min(fitted, (room.height - 2 * PHONE_MARGIN) / size.height);
  return Math.max(0.1, fitted);
}

/**
 * Where a phone puts a window `shown` big (scaled) in `room`: 8 px down, across the middle. `bagLeft`, the open bag's left
 * edge: the window goes in the middle of the room left of it when it fits there, else in the middle of the whole room
 * (over the bag). `side` 'right': the bag's own place, against the right edge.
 */
export function phoneWindowSpot(shown: Size, room: Size, side: 'center' | 'right' = 'center', bagLeft?: number): { x: number; y: number } {
  if (side === 'right') return { x: Math.max(0, room.width - PHONE_MARGIN - shown.width), y: PHONE_MARGIN };
  const right = bagLeft !== undefined && bagLeft - PHONE_MARGIN >= shown.width + PHONE_MARGIN ? bagLeft : room.width;
  return { x: Math.max(0, Math.round((right - shown.width) / 2)), y: PHONE_MARGIN };
}
