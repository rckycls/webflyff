// custom (owner 2026-12-30, "a lot of fire works up on the sky on 12/31/2026 11:55PM to 01/01/2027 00:05AM"): when
// the New Year's fireworks go up, and where. The fireworks themselves are the scene package's (world/fireworks.ts,
// `WorldStage.setFireworks`).
//
// The time is the real clock of the Philippines (UTC+8), from the device's `Date.now()`, as the day and night's is:
// the ten minutes around midnight between December 31 and January 1, every year. Nothing comes from the server, so a
// player whose device clock is wrong sees them at the wrong moment, and only they do.
//
// They are heard from 11:58 PM (the owner's second request, the same day): the client's own cartoon pops and sparkles
// (fireworkSounds.ts), one every third of a second to a second and a third, closer together while every shell goes up
// (`newYearSound`, `bangGapMs`).
//
// The worlds are the day and night's: the two open maps players live on. The fireworks do not ask the Video page's
// Day and night: with it off they go up over the noon sky.

import { DAY_NIGHT_WORLDS } from './dayNightRules';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** UTC+8, no daylight saving. */
const MANILA_OFFSET_MS = 8 * HOUR_MS;

/**
 * Which minute of the fireworks it is in `worldId` at `nowMs` (`Date.now()`): 0 from 11:55 PM on December 31 in the
 * Philippines, 5 from midnight, 9 until 12:05 AM; null outside those ten minutes and in a world without them.
 */
function showMinute(worldId: number, nowMs: number): number | null {
  if (!Number.isFinite(nowMs) || !DAY_NIGHT_WORLDS.has(worldId)) return null;
  // five minutes later it is the first ten minutes of January 1
  const later = new Date(nowMs + MANILA_OFFSET_MS + 5 * MINUTE_MS);
  if (later.getUTCMonth() !== 0 || later.getUTCDate() !== 1 || later.getUTCHours() !== 0) return null;
  const minute = later.getUTCMinutes();
  return minute < 10 ? minute : null;
}

/**
 * How many of the fireworks go up in `worldId` at `nowMs` (`Date.now()`), as a share: 0 for none. From 11:55 PM on
 * December 31 until 12:05 AM on January 1 in the Philippines: six in ten of them, and all of them in the two minutes
 * from midnight.
 */
export function newYearFireworks(worldId: number, nowMs: number): number {
  const minute = showMinute(worldId, nowMs);
  if (minute === null) return 0;
  return minute >= 5 && minute < 7 ? 1 : 0.6;
}

/**
 * Owner 2026-12-30 ("add fireworks sound effects on 11:58 to 00:05"): whether the fireworks are heard in `worldId` at
 * `nowMs`: from 11:58 PM until they end at 12:05 AM. Their first three minutes are silent.
 */
export function newYearSound(worldId: number, nowMs: number): boolean {
  const minute = showMinute(worldId, nowMs);
  return minute !== null && minute >= 3;
}

/**
 * The wait until the next bang, in milliseconds, from a `random` of 0 to 1: 350 to 1300, and 200 to 800 while every
 * shell goes up (`share` 1, the two minutes from midnight).
 */
export function bangGapMs(share: number, random: number): number {
  return share >= 1 ? 200 + random * 600 : 350 + random * 950;
}
