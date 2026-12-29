// custom (owner 2026-12-30): day and night on the Philippine clock (world/dayNight.ts).
import { describe, expect, it } from 'vitest';
import { bodyAngle, manilaClock, moonShown, skyFade, sunShown } from '../src/world/dayNight';

const at = (iso: string): number => Date.parse(iso);

describe('manilaClock', () => {
  it('is UTC+8 whatever the device time zone', () => {
    expect(manilaClock(at('2027-01-01T04:00:00Z'))).toEqual({ hour: 12, minute: 0 });
    expect(manilaClock(at('2027-01-01T16:30:00Z'))).toEqual({ hour: 0, minute: 30 });
    expect(manilaClock(at('2027-01-01T15:59:30Z'))).toEqual({ hour: 23, minute: 59.5 });
  });

  it('stays in range for a clock before 1970, and gives noon for a time that is not a number', () => {
    const early = manilaClock(-3_600_000 * 5 - 60_000);
    expect(early).toEqual({ hour: 2, minute: 59 });
    for (const bad of [NaN, Infinity, -Infinity]) expect(manilaClock(bad)).toEqual({ hour: 12, minute: 0 });
  });
});

describe('skyFade (SkyBox.cpp:388-455)', () => {
  it('night before 6, day from 7 to 17, night from 20', () => {
    expect(skyFade({ hour: 3, minute: 10 })).toEqual({ from: 'night', to: 'night', share: 0 });
    expect(skyFade({ hour: 12, minute: 0 })).toEqual({ from: 'day', to: 'day', share: 0 });
    expect(skyFade({ hour: 16, minute: 59 })).toEqual({ from: 'day', to: 'day', share: 0 });
    expect(skyFade({ hour: 21, minute: 0 })).toEqual({ from: 'night', to: 'night', share: 0 });
  });

  it('fades night to day through hour 6, day to sunset through 17 and 18, sunset to night through 19', () => {
    expect(skyFade({ hour: 6, minute: 0 })).toEqual({ from: 'night', to: 'day', share: 0 });
    expect(skyFade({ hour: 6, minute: 59 }).share).toBe(1);
    expect(skyFade({ hour: 17, minute: 0 })).toEqual({ from: 'day', to: 'sunset', share: 0 });
    expect(skyFade({ hour: 18, minute: 0 }).share).toBeCloseTo(60 / 119, 6);
    expect(skyFade({ hour: 18, minute: 59 }).share).toBe(1);
    expect(skyFade({ hour: 19, minute: 30 })).toEqual({ from: 'sunset', to: 'night', share: 30 / 59 });
    expect(skyFade({ hour: 19, minute: 59.9 }).share).toBe(1); // never past 1
  });
});

describe('sun and moon', () => {
  it('the sun from 7 to 17', () => {
    expect([6, 7, 12, 17, 18].map(sunShown)).toEqual([false, true, true, true, false]);
  });

  it('the moon from 20 to 6 with no gap at midnight (hour 0 counts as 24)', () => {
    expect([19, 20, 23, 0, 1, 6, 7].map(moonShown)).toEqual([false, true, true, true, true, true, false]);
    expect(bodyAngle('moon', { hour: 0, minute: 30 })).toBeCloseTo((24 * 3600 + 30 * 60) * 0.00015 - 90, 6);
    expect(bodyAngle('moon', { hour: 23, minute: 0 })).toBeCloseTo(23 * 3600 * 0.00015 - 90, 6);
    expect(bodyAngle('moon', { hour: 2, minute: 0 })).toBeCloseTo(26 * 3600 * 0.00015 - 90, 6);
  });
});
