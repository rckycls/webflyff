// 2026-12-09 (bot service): each bot's play habit (casual, regular, heavy), its usual hours and its days off, drawn from
// the schedule's shares with a generator seeded by its account, so a bot keeps its habit across restarts with nothing
// saved. A day's minutes and whether it is a day off are seeded by the account and the date: the same all that day.
import type { PlayHabit, Schedule } from '../settings';
import { PLAY_HABITS } from '../settings';

export interface BotHabit {
  habit: PlayHabit;
  /** Its usual hours, Philippine time; wraps past midnight when to <= from. */
  window: { from: number; to: number };
  daysOffPerWeek: number;
  /** The account's seed, for its days. */
  seed: number;
}

/** FNV-1a, 32 bits. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: numbers from 0 to below 1. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function byShare<T extends { share: number }>(list: readonly T[], r: number): T {
  const total = list.reduce((sum, x) => sum + x.share, 0);
  let left = r * total;
  for (const x of list) {
    left -= x.share;
    if (left < 0) return x;
  }
  return list[list.length - 1]!;
}

/** A whole number in [min, max] from r in [0, 1). */
function within([min, max]: readonly [number, number], r: number): number {
  return min + Math.min(max - min, Math.floor(r * (max - min + 1)));
}

export function habitOf(account: string, schedule: Schedule): BotHabit {
  const seed = hash(account);
  const random = seeded(seed);
  const habit = byShare(PLAY_HABITS.map((name) => ({ name, share: schedule.habits[name].share })), random()).name;
  const w = byShare(schedule.windows, random());
  return { habit, window: { from: w.from, to: w.to }, daysOffPerWeek: within(schedule.habits[habit].daysOffPerWeek, random()), seed };
}

/** Whether the bot takes `day` off (about `daysOffPerWeek` days in 7). */
export function dayOff(h: BotHabit, day: string): boolean {
  return seeded(hash(`${h.seed}:off:${day}`))() < h.daysOffPerWeek / 7;
}

/** How long the bot plays on `day`, in minutes. */
export function dailyMinutes(h: BotHabit, schedule: Schedule, day: string): number {
  return within(schedule.habits[h.habit].dailyMinutes, seeded(hash(`${h.seed}:minutes:${day}`))());
}

/** Whether Philippine `hour` is in the window (from inclusive, to exclusive). */
export function inWindow(window: { from: number; to: number }, hour: number): boolean {
  return window.from < window.to ? hour >= window.from && hour < window.to : hour >= window.from || hour < window.to;
}

/** A session's length, in minutes. */
export function sessionMinutes(h: BotHabit, schedule: Schedule, random: () => number): number {
  return within(schedule.habits[h.habit].sessionMinutes, random());
}
