// custom (owner 2026-12-30, "night time in the game base on PH Time"): the hours of the day and night. Pure rules; the
// light is lighting.ts (`hourLight`), the sky is sky.ts.
//
// The hours are Neuz's own, from CSkyBox::Render (Source/_Common/SkyBox.cpp):
//   :388-455  the sky's three pictures: night before 6, night into day through hour 6, day until 17, day into sunset
//             through hours 17 and 18, sunset into night through hour 19, night after. A fade's share is the minute
//             over 59 (over 119 for the two-hour one).
//   :615      the moon in hours 20 to 23 and 1 to 6; :668 the sun in hours 7 to 17.
//   :625-633, :678-684  where they are: turned about x by seconds * 0.00015 - 90 (radians), the hours 1 to 6 counted
//             as 25 to 30 for the moon.
//
// Two things differ from Neuz, both on purpose:
//   - the clock is the real one of the Philippines (UTC+8 all year), not the game's fast clock (`g_GameTimer`);
//   - the moon is there in hour 0 too, counted as hour 24. Neuz leaves that hour out (:615), which on a real clock is
//     a whole hour of night without a moon, at the top of its path.

/** A time of day: `hour` 0 to 23, whole; `minute` 0 to under 60, with the seconds as its fraction. */
export interface DayTime {
  hour: number;
  minute: number;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** UTC+8, no daylight saving. */
const MANILA_OFFSET_MS = 8 * HOUR_MS;

/**
 * The time of day in the Philippines at `epochMs` (`Date.now()`), whatever the device's time zone. A time that is not
 * a number gives noon, so a broken clock shows the day as it always was.
 */
export function manilaClock(epochMs: number): DayTime {
  if (!Number.isFinite(epochMs)) return { hour: 12, minute: 0 };
  const ofDay = (((epochMs + MANILA_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS;
  const hour = Math.floor(ofDay / HOUR_MS);
  return { hour, minute: (ofDay - hour * HOUR_MS) / 60_000 };
}

export type SkyPicture = 'day' | 'sunset' | 'night';

/** The sky's pictures at `time`: `share` of `to` over `from` (0 to 1). Nothing fading: the same picture twice, share 0. */
export function skyFade(time: DayTime): { from: SkyPicture; to: SkyPicture; share: number } {
  const { hour, minute } = time;
  const still = (picture: SkyPicture) => ({ from: picture, to: picture, share: 0 });
  if (hour < 6) return still('night');
  if (hour === 6) return { from: 'night', to: 'day', share: Math.min(minute / 59, 1) };
  if (hour < 17) return still('day');
  if (hour <= 18) return { from: 'day', to: 'sunset', share: Math.min((minute + (hour === 18 ? 60 : 0)) / 119, 1) };
  if (hour === 19) return { from: 'sunset', to: 'night', share: Math.min(minute / 59, 1) };
  return still('night');
}

export const sunShown = (hour: number): boolean => hour >= 7 && hour <= 17;
/** Neuz's hours 20 to 23 and 1 to 6, and hour 0 (see the top). */
export const moonShown = (hour: number): boolean => hour >= 20 || hour <= 6;

/** The turn about x (radians, as `D3DXMatrixRotationX` takes it) of the sun's or the moon's square at `time`. */
export function bodyAngle(body: 'sun' | 'moon', time: DayTime): number {
  const hour = body === 'moon' && time.hour <= 6 ? time.hour + 24 : time.hour;
  return (hour * 3600 + time.minute * 60) * 0.00015 - 90;
}
