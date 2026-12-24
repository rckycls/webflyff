// Invite Friends (2026-12-25): the invite code of a link (`/?ref=<code>`) is kept in the browser for 30 days, so it is
// still there when the visitor opens the sign-up page later (site/inviteRef.ts).

import { expect, it } from 'vitest';
import { REF_DAYS, REF_KEY, rememberRef, storedRef } from '../src/site/inviteRef';

const DAY = 24 * 3600_000;
const T = 1_800_000_000_000;

function memory(): Pick<Storage, 'getItem' | 'setItem'> & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value); } };
}

it('keeps a code in any case, from anywhere in the query', () => {
  const s = memory();
  rememberRef('?ref=k7m2qx', s, T);
  expect(storedRef(s, T)).toBe('K7M2QX');
  const t = memory();
  rememberRef('?x=1&ref=K7M2QX&y=2', t, T);
  expect(storedRef(t, T)).toBe('K7M2QX');
  expect(t.map.has(REF_KEY)).toBe(true);
});

it('keeps nothing that is not a code', () => {
  for (const search of ['', '?', '?ref=', '?ref=bad', '?ref=K7M2QX7', '?ref=K7M2Q0', '?reff=K7M2QX', '?ref=%3Cscript%3E']) {
    const s = memory();
    rememberRef(search, s, T);
    expect(storedRef(s, T), search).toBe('');
    expect(s.map.size, search).toBe(0);
  }
});

it('lets the newest link win, and a page without one change nothing', () => {
  const s = memory();
  rememberRef('?ref=K7M2QX', s, T);
  rememberRef('?ref=ABCDEF', s, T + 1000);
  expect(storedRef(s, T + 2000)).toBe('ABCDEF');
  rememberRef('', s, T + 3000);
  rememberRef('?ref=bad', s, T + 3000);
  expect(storedRef(s, T + 4000)).toBe('ABCDEF');
});

it('forgets a code after 30 days', () => {
  const s = memory();
  rememberRef('?ref=K7M2QX', s, T);
  expect(REF_DAYS).toBe(30);
  expect(storedRef(s, T + 29 * DAY)).toBe('K7M2QX');
  expect(storedRef(s, T + 31 * DAY)).toBe('');
});

it('reads nothing from a broken or missing storage, and never throws', () => {
  expect(storedRef(null, T)).toBe('');
  expect(() => rememberRef('?ref=K7M2QX', null, T)).not.toThrow();
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  expect(() => rememberRef('?ref=K7M2QX', throwing, T)).not.toThrow();
  expect(storedRef(throwing, T)).toBe('');
  for (const junk of ['not json', '{"code":7,"at":1}', '{"code":"K7M2Q0","at":1}', '{"code":"K7M2QX"}', 'null', '[]']) {
    const s = memory();
    s.map.set(REF_KEY, junk);
    expect(storedRef(s, T), junk).toBe('');
  }
});
