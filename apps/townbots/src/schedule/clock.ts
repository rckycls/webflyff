// 2026-12-09 (bot service): the day in Philippine time (UTC+8 all year, whatever the machine's own time zone), the online
// target of the hour from the schedule's curve, and the climb to it after a start or a resume.
import { PH_OFFSET_MS } from '../log';

/** The Philippine hour, 0..23. */
export function phHour(ms: number): number {
  return new Date(ms + PH_OFFSET_MS).getUTCHours();
}

/** The Philippine date, 'YYYY-MM-DD'. */
export function phDay(ms: number): string {
  return new Date(ms + PH_OFFSET_MS).toISOString().slice(0, 10);
}

/** The online target of the hour: the night target at curve 0, the peak at 1, rounded. */
export function targetAt(ms: number, targets: { peak: number; night: number }, curve: readonly number[]): number {
  const c = curve[phHour(ms)] ?? 0;
  return Math.round(targets.night + (targets.peak - targets.night) * c);
}

/** The target `sinceStartMs` after a start or a resume: it climbs evenly to its value over `rampMinutes`. */
export function ramped(target: number, sinceStartMs: number, rampMinutes: number): number {
  if (rampMinutes <= 0) return target;
  return Math.ceil(target * Math.min(1, Math.max(0, sinceStartMs) / (rampMinutes * 60_000)));
}
