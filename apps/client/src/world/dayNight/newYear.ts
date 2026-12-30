// custom (owner 2026-12-30, "a lot of fire works up on the sky on 12/31/2026 11:55PM to 01/01/2027 00:05AM"): when
// the New Year's fireworks go up, and where. The fireworks themselves are the scene package's (world/fireworks.ts,
// `WorldStage.setFireworks`).
//
// The time is the real clock of the Philippines (UTC+8), from the device's `Date.now()`, as the day and night's is:
// the ten minutes around midnight between December 31 and January 1, every year. Nothing comes from the server, so a
// player whose device clock is wrong sees them at the wrong moment, and only they do.
//
// The worlds are the day and night's: the two open maps players live on. The fireworks do not ask the Video page's
// Day and night: with it off they go up over the noon sky.

import { DAY_NIGHT_WORLDS } from './dayNightRules';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** UTC+8, no daylight saving. */
const MANILA_OFFSET_MS = 8 * HOUR_MS;

/** SND_ITEM_FIRESHOWER (defineSound.h), the sound of Neuz's own firework items (`ItemFireshower.wav`). */
export const FIREWORKS_SOUND = 37;

/**
 * How many of the fireworks go up in `worldId` at `nowMs` (`Date.now()`), as a share: 0 for none. From 11:55 PM on
 * December 31 until 12:05 AM on January 1 in the Philippines: six in ten of them, and all of them in the two minutes
 * from midnight.
 */
export function newYearFireworks(worldId: number, nowMs: number): number {
  if (!Number.isFinite(nowMs) || !DAY_NIGHT_WORLDS.has(worldId)) return 0;
  // five minutes later it is the first ten minutes of January 1
  const later = new Date(nowMs + MANILA_OFFSET_MS + 5 * MINUTE_MS);
  if (later.getUTCMonth() !== 0 || later.getUTCDate() !== 1 || later.getUTCHours() !== 0) return 0;
  const minute = later.getUTCMinutes();
  if (minute >= 10) return 0;
  return minute >= 5 && minute < 7 ? 1 : 0.6;
}

/** The wait until the next bang, in milliseconds, from a `random` of 0 to 1: a second and a half to three and a half. */
export function bangGapMs(random: number): number {
  return 1500 + random * 2000;
}
