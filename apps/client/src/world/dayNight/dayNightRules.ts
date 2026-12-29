// custom (owner 2026-12-30, "night time in the game base on PH Time"): which worlds have a day and night, and what time
// it is there. The light and the sky themselves are the scene package's (`WorldStage.setDayNight`, world/dayNight.ts,
// lighting.ts `hourLight`, sky.ts); the Video page's Day and night check is the option (options/gameOptions.ts).
//
// The worlds are the owner's list, in the plan of 2026-12-30: the two open maps players live on. Every other world keeps
// the light it had: the dungeons and rooms are indoors, and the outdoor ones left off are event, arena and instance
// maps with a look of their own (Frozen Kebaras, Dark Ivillis, the Coral Isle dungeon, the arenas, the guild houses).
// To give another world a day and night, add its id here; nothing else knows the list.
//
// The time is the real clock of the Philippines, from the device's `Date.now()`: no server message, so nothing is sent
// or kept. A player whose device clock is wrong sees the wrong hour, and only they do.

import { manilaClock } from '@flyffweb/scene';
import type { DayTime } from '@flyffweb/scene';

/** WI_WORLD_MADRIGAL and WI_WORLD_KEBARAS (Azria), defineWorld.h. */
export const DAY_NIGHT_WORLDS: ReadonlySet<number> = new Set([1, 2]);

/**
 * The time of day to draw `worldId` at, or null for the light it always had: the option off, or a world off the list.
 * `nowMs` is `Date.now()`.
 */
export function dayNightTime(option: boolean, worldId: number, nowMs: number): DayTime | null {
  return option && DAY_NIGHT_WORLDS.has(worldId) ? manilaClock(nowMs) : null;
}

/**
 * The wall clock's minute: the game screen sets the time again when this changes. It is the clock's own, not a count of
 * frames, so a tab that slept for hours is seen as changed at its first frame back.
 */
export function minuteOf(nowMs: number): number {
  return Math.floor(nowMs / 60_000);
}
