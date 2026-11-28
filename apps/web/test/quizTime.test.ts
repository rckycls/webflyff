import { describe, expect, it } from 'vitest';
import { addDays, manilaDate, manilaInstant } from '../src/quiz/quizTime';

describe('quiz Manila time', () => {
  it('names the Manila date of an instant', () => {
    expect(manilaDate(Date.UTC(2026, 10, 28, 16, 30))).toBe('2026-11-29');
    expect(manilaDate(Date.UTC(2026, 10, 28, 15, 59))).toBe('2026-11-28');
  });

  it('turns a Manila wall time into a UTC instant', () => {
    expect(manilaInstant('2026-11-29', '07:00')).toBe(Date.UTC(2026, 10, 28, 23, 0));
    expect(manilaInstant('2026-12-31', '23:00')).toBe(Date.UTC(2026, 11, 31, 15, 0));
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('does not depend on the machine time zone', () => {
    const before = process.env.TZ;
    try {
      for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Manila']) {
        process.env.TZ = tz;
        expect(manilaDate(Date.UTC(2026, 10, 28, 16, 30))).toBe('2026-11-29');
        expect(manilaInstant('2026-11-29', '07:00')).toBe(Date.UTC(2026, 10, 28, 23, 0));
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});
