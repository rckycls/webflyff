// Invite Friends (2026-12-25): the memory store (test/support/memoryInviteStore.ts) does what invite.sql's procedures do;
// the route tests trust it, so its rules are pinned here.

import { expect, it } from 'vitest';
import { MemoryInviteStore } from './support/memoryInviteStore';

const WEEK = '2026-12-21';
const NEXT = '2026-12-28';

function setup() {
  let now = Date.UTC(2026, 11, 25, 12, 0, 0);
  const store = new MemoryInviteStore(() => now);
  const open = (account: string, newCode: string, address = '1.1.1.1', browser = '') =>
    store.state({ account, newCode, address, browser, week: WEEK, perWeek: 5 });
  let press = 0;
  const claim = (account: string, kind: 'S' | 'W' | 'F', week = WEEK, requestId = `r${++press}`) =>
    store.claim({ account, kind, requestId, idPlayer: null, address: '1.1.1.1', week, perWeek: 5 });
  return { store, open, claim, tick: (ms: number) => { now += ms; } };
}

it('makes an account one code and keeps it', async () => {
  const { open } = setup();
  const first = await open('hero', 'AAAAAA');
  expect(first).toMatchObject({ code: 'AAAAAA', shareClaimed: false, welcome: 'none', invited: 0, reached: 0, paidThisWeek: 0, claimable: 0 });
  expect(await open('hero', 'BBBBBB')).toMatchObject({ code: 'AAAAAA' });
});

it('refuses a code another account has', async () => {
  const { open } = setup();
  await open('hero', 'AAAAAA');
  expect(await open('other', 'AAAAAA')).toBe('code_taken');
  expect(await open('other', 'BBBBBB')).toMatchObject({ code: 'BBBBBB' });
});

it('ignores an unknown code, the own code and a second inviter', async () => {
  const { store, open } = setup();
  await open('hero', 'AAAAAA');
  await open('other', 'BBBBBB');
  expect(await store.join({ newAccount: 'friend', code: 'ZZZZZZ', address: '2.2.2.2', browser: '' })).toBe(0);
  expect(await store.join({ newAccount: 'hero', code: 'AAAAAA', address: '2.2.2.2', browser: '' })).toBe(0);
  expect(await store.join({ newAccount: 'friend', code: 'AAAAAA', address: '2.2.2.2', browser: '' })).toBe(1);
  expect(await store.join({ newAccount: 'friend', code: 'BBBBBB', address: '2.2.2.2', browser: '' })).toBe(0);
});

it('marks a join from the inviter\'s address or browser as same origin, and never two empty browsers', async () => {
  const { store, open } = setup();
  await open('hero', 'AAAAAA', '1.1.1.1', 'browser-one');
  expect(await store.join({ newAccount: 'alt1', code: 'AAAAAA', address: '1.1.1.1', browser: 'x' })).toBe(2);
  expect(await store.join({ newAccount: 'alt2', code: 'AAAAAA', address: '9.9.9.9', browser: 'browser-one' })).toBe(2);
  expect(await store.join({ newAccount: 'real', code: 'AAAAAA', address: '9.9.9.9', browser: 'other' })).toBe(1);
  await open('plain', 'CCCCCC', '3.3.3.3', '');
  expect(await store.join({ newAccount: 'guest', code: 'CCCCCC', address: '4.4.4.4', browser: '' })).toBe(1);
  // same-origin friends are not counted and never wait for a level check
  expect(await open('hero', 'XXXXXX', '1.1.1.1', 'browser-one')).toMatchObject({ invited: 1 });
  expect(await store.waiting('hero', 50)).toEqual(['real']);
});

it('keeps the last browser when a later visit has none', async () => {
  const { store, open } = setup();
  await open('hero', 'AAAAAA', '1.1.1.1', 'browser-one');
  await open('hero', 'AAAAAA', '5.5.5.5', '');
  expect(await store.join({ newAccount: 'alt', code: 'AAAAAA', address: '9.9.9.9', browser: 'browser-one' })).toBe(2);
});

it('pays the weekly share once a week', async () => {
  const { open, claim } = setup();
  await open('hero', 'AAAAAA');
  expect(await claim('hero', 'S')).toMatchObject({ ok: true, repeat: false });
  expect(await claim('hero', 'S')).toEqual({ ok: false, refused: 'nothing' });
  expect(await open('hero', 'AAAAAA')).toMatchObject({ shareClaimed: true });
  expect(await claim('hero', 'S', NEXT)).toMatchObject({ ok: true, repeat: false });
});

it('pays the welcome gift once, and only to a friend who is not the inviter', async () => {
  const { store, open, claim } = setup();
  await open('hero', 'AAAAAA', '1.1.1.1', 'b1');
  expect(await claim('hero', 'W')).toEqual({ ok: false, refused: 'nothing' }); // nobody invited hero
  await store.join({ newAccount: 'alt', code: 'AAAAAA', address: '1.1.1.1', browser: '' });
  expect(await claim('alt', 'W')).toEqual({ ok: false, refused: 'nothing' }); // same origin
  await store.join({ newAccount: 'friend', code: 'AAAAAA', address: '2.2.2.2', browser: 'b2' });
  expect(await open('friend', 'FFFFFF', '2.2.2.2', 'b2')).toMatchObject({ welcome: 'open' });
  expect(await claim('friend', 'W')).toMatchObject({ ok: true });
  expect(await claim('friend', 'W', NEXT)).toEqual({ ok: false, refused: 'nothing' });
  expect(await open('friend', 'FFFFFF', '2.2.2.2', 'b2')).toMatchObject({ welcome: 'claimed' });
});

it('pays five friend rewards a week and keeps the rest for later', async () => {
  const { store, open, claim } = setup();
  await open('hero', 'AAAAAA');
  for (let i = 1; i <= 7; i++) {
    await store.join({ newAccount: `friend${i}`, code: 'AAAAAA', address: `2.2.2.${i}`, browser: `b${i}` });
    await store.reached('hero', `friend${i}`);
  }
  expect(await open('hero', 'AAAAAA')).toMatchObject({ invited: 7, reached: 7, paidThisWeek: 0, claimable: 5 });
  for (let i = 0; i < 5; i++) expect(await claim('hero', 'F')).toMatchObject({ ok: true });
  expect(await claim('hero', 'F')).toEqual({ ok: false, refused: 'limit' });
  expect(await open('hero', 'AAAAAA')).toMatchObject({ paidThisWeek: 5, claimable: 0 });
  expect(await claim('hero', 'F', NEXT)).toMatchObject({ ok: true });
  expect(await claim('hero', 'F', NEXT)).toMatchObject({ ok: true });
  expect(await claim('hero', 'F', NEXT)).toEqual({ ok: false, refused: 'nothing' });
});

it('does not stamp another inviter\'s friend, and stamps once', async () => {
  const { store, open } = setup();
  await open('hero', 'AAAAAA');
  await open('thief', 'TTTTTT', '7.7.7.7');
  await store.join({ newAccount: 'friend', code: 'AAAAAA', address: '2.2.2.2', browser: '' });
  await store.reached('thief', 'friend');
  expect(await open('hero', 'AAAAAA')).toMatchObject({ reached: 0 });
  await store.reached('hero', 'friend');
  await store.reached('hero', 'friend');
  expect(await open('hero', 'AAAAAA')).toMatchObject({ reached: 1, claimable: 1 });
});

it('answers the same press again with the first claim', async () => {
  const { open, claim } = setup();
  await open('hero', 'AAAAAA');
  const first = await claim('hero', 'S', WEEK, 'press-1');
  const again = await claim('hero', 'S', WEEK, 'press-1');
  expect(first).toMatchObject({ ok: true, repeat: false });
  expect(again).toEqual({ ok: true, repeat: true, claimId: (first as { claimId: number }).claimId });
});

it('gives the highest level of the living characters, or null with none', async () => {
  const { store } = setup();
  expect(await store.level('hero')).toBeNull();
  store.addCharacter('hero', '0000001', 'Hero', 45);
  store.addCharacter('hero', '0000002', 'Hero2', 102);
  expect(await store.level('hero')).toBe(102);
  expect(await store.character('hero', '0000002')).toBe('Hero2');
  expect(await store.character('other', '0000002')).toBeUndefined();
});

// review 2026-12-25: an address the website could not read ('unknown', every IPv6 visitor) is nobody's address
it('never calls two unknown addresses the same connection', async () => {
  const { store, open } = setup();
  await open('hero', 'AAAAAA', 'unknown', 'browser-one');
  expect(await store.join({ newAccount: 'real', code: 'AAAAAA', address: 'unknown', browser: 'other' })).toBe(1);
  expect(await store.join({ newAccount: 'alt', code: 'AAAAAA', address: 'unknown', browser: 'browser-one' })).toBe(2);
  await open('blank', 'CCCCCC', '', 'b');
  expect(await store.join({ newAccount: 'guest', code: 'CCCCCC', address: '', browser: 'c' })).toBe(1);
});
