// 2026-12-09 (bot service): the day's clock in Philippine time, the target curve and ramp, and each bot's play habit.
import { describe, expect, it } from 'vitest';
import { phDay, phHour, ramped, targetAt } from '../src/schedule/clock';
import { dailyMinutes, dayOff, habitOf, inWindow, sessionMinutes } from '../src/schedule/habits';
import type { Schedule } from '../src/settings';
import { SCHEDULE as RAW } from './fakeSchedule';

const SCHEDULE = RAW as unknown as Schedule;

describe('the clock', () => {
  it('uses UTC+8 whatever the time zone', () => {
    const ms = Date.UTC(2026, 11, 9, 16, 30); // 00:30 on the 10th in Manila
    expect(phHour(ms)).toBe(0);
    expect(phDay(ms)).toBe('2026-12-10');
    expect(phHour(Date.UTC(2026, 11, 9, 15, 59))).toBe(23);
    expect(phDay(Date.UTC(2026, 11, 9, 15, 59))).toBe('2026-12-09');
  });

  it('gives the night target at curve 0 and the peak at 1', () => {
    const curve = Array.from({ length: 24 }, (_, h) => (h === 20 ? 1 : h === 21 ? 0.5 : 0));
    expect(targetAt(Date.UTC(2026, 11, 9, 12), { peak: 50, night: 25 }, curve)).toBe(50); // 20:00 PH
    expect(targetAt(Date.UTC(2026, 11, 9, 13), { peak: 50, night: 25 }, curve)).toBe(38); // 21:00 PH: 37.5 rounded
    expect(targetAt(Date.UTC(2026, 11, 9, 0), { peak: 50, night: 25 }, curve)).toBe(25); // 08:00 PH
  });

  it('ramps the target over the ramp minutes', () => {
    expect(ramped(50, 0, 60)).toBe(0);
    expect(ramped(50, 30 * 60_000, 60)).toBe(25);
    expect(ramped(50, 31 * 60_000, 60)).toBe(26); // 25.8 up
    expect(ramped(50, 90 * 60_000, 60)).toBe(50);
    expect(ramped(50, 0, 0)).toBe(50);
  });
});

describe('play habits', () => {
  it('gives an account the same habit every time', () => {
    expect(habitOf('acc1', SCHEDULE)).toEqual(habitOf('acc1', SCHEDULE));
    expect(dailyMinutes(habitOf('acc1', SCHEDULE), SCHEDULE, '2026-12-09')).toBe(dailyMinutes(habitOf('acc1', SCHEDULE), SCHEDULE, '2026-12-09'));
  });

  it('spreads the habits and windows by their shares', () => {
    const habits = Array.from({ length: 4000 }, (_, i) => habitOf(`townbot${i}`, SCHEDULE));
    const share = (pick: (h: ReturnType<typeof habitOf>) => boolean): number => habits.filter(pick).length / habits.length;
    expect(share((h) => h.habit === 'casual')).toBeCloseTo(0.4, 1);
    expect(share((h) => h.habit === 'regular')).toBeCloseTo(0.4, 1);
    expect(share((h) => h.habit === 'heavy')).toBeCloseTo(0.2, 1);
    expect(share((h) => h.window.from === 19)).toBeCloseTo(0.55, 1);
    expect(share((h) => h.window.from === 9)).toBeCloseTo(0.3, 1);
  });

  it('draws a day\'s minutes inside the habit\'s range, and not the same every day', () => {
    const h = habitOf('acc7', SCHEDULE);
    const [min, max] = SCHEDULE.habits[h.habit].dailyMinutes;
    const days = Array.from({ length: 30 }, (_, d) => dailyMinutes(h, SCHEDULE, `2026-12-${String(d + 1).padStart(2, '0')}`));
    for (const m of days) {
      expect(m).toBeGreaterThanOrEqual(min);
      expect(m).toBeLessThanOrEqual(max);
    }
    expect(new Set(days).size).toBeGreaterThan(5);
  });

  it('gives days off at about the habit\'s rate, the same answer for the same day', () => {
    const h = { ...habitOf('acc3', SCHEDULE), daysOffPerWeek: 2 };
    const days = Array.from({ length: 700 }, (_, d) => new Date(Date.UTC(2026, 0, 1) + d * 86_400_000).toISOString().slice(0, 10));
    const off = days.filter((d) => dayOff(h, d)).length / 100; // per week
    expect(off).toBeGreaterThan(1.7);
    expect(off).toBeLessThan(2.3);
    expect(dayOff(h, '2026-12-09')).toBe(dayOff(h, '2026-12-09'));
    expect(days.some((d) => dayOff({ ...h, daysOffPerWeek: 0 }, d))).toBe(false);
  });

  it('wraps a window past midnight', () => {
    expect(inWindow({ from: 23, to: 5 }, 23)).toBe(true);
    expect(inWindow({ from: 23, to: 5 }, 3)).toBe(true);
    expect(inWindow({ from: 23, to: 5 }, 5)).toBe(false);
    expect(inWindow({ from: 23, to: 5 }, 12)).toBe(false);
    expect(inWindow({ from: 9, to: 15 }, 9)).toBe(true);
    expect(inWindow({ from: 9, to: 15 }, 15)).toBe(false);
  });

  it('draws a session inside the habit\'s session range', () => {
    const h = { ...habitOf('acc1', SCHEDULE), habit: 'heavy' as const };
    expect(sessionMinutes(h, SCHEDULE, () => 0)).toBe(150);
    expect(sessionMinutes(h, SCHEDULE, () => 0.999999)).toBe(400);
  });
});
