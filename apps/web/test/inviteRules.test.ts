// Invite Friends (2026-12-25): the rules in one place (invite/inviteRules.ts): the values, the invite codes and the week.

import { expect, it } from 'vitest';
import { CODE_PATTERN, INVITE_FRIENDS_PER_WEEK, INVITE_LEVEL, INVITE_REWARD, newCode, readCode, weekOf } from '../src/invite/inviteRules';

it('makes codes of six characters with no look-alikes', () => {
  for (let i = 0; i < 200; i++) {
    const code = newCode();
    expect(code).toMatch(CODE_PATTERN);
    expect(code).not.toMatch(/[01OIL]/);
  }
});

it('reads a typed code in any case and with spaces around it', () => {
  expect(readCode(' k7m2qx ')).toBe('K7M2QX');
  expect(readCode('K7M2QX')).toBe('K7M2QX');
});

it('reads nothing from what is not a code', () => {
  for (const value of ['K7M2Q0', 'K7M2Q', 'K7M2QX7', '', 'x'.repeat(500), 7, undefined, null, { code: 'K7M2QX' }]) {
    expect(readCode(value)).toBeUndefined();
  }
});

it('starts the week on Monday 00:00 of the local clock', () => {
  expect(weekOf(new Date(2026, 11, 27, 23, 59).getTime())).toBe('2026-12-21'); // a Sunday night
  expect(weekOf(new Date(2026, 11, 28, 0, 1).getTime())).toBe('2026-12-28'); // the Monday after
  expect(weekOf(new Date(2027, 0, 1, 12, 0).getTime())).toBe('2026-12-28'); // across the new year
});

it('keeps the owner-approved values', () => {
  expect(INVITE_LEVEL).toBe(100);
  expect(INVITE_FRIENDS_PER_WEEK).toBe(5);
  expect(INVITE_REWARD).toEqual({ S: { itemId: 20992, count: 1 }, W: { itemId: 20992, count: 1 }, F: { itemId: 20993, count: 1 } });
});
