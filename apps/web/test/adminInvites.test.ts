// Invite Friends (2026-12-25): the panel's Invites tab: the top inviters, with how many of their friends came from the
// inviter's own connection or browser (those never pay). It only reads (admin/actions/invites.ts).

import { expect, it } from 'vitest';
import { INVITE_ACTIONS, INVITES_SHOWN } from '../src/admin/actions/invites';
import { ADMIN_ACTIONS } from '../src/admin/actions';
import { isReadAction } from '../src/admin/adminServer';
import type { InviteTopRow } from '../src/invite/inviteStore';
import { testContext, testDeps } from './support/adminDeps';
import { MemoryInviteStore } from './support/memoryInviteStore';

const top = INVITE_ACTIONS['invites.top'];
const ROWS: InviteTopRow[] = [
  { inviter: 'hero', friends: 6, sameOrigin: 1, reached: 3, paid: 2 },
  { inviter: 'farmer', friends: 4, sameOrigin: 4, reached: 0, paid: 0 },
];

it('gives the top inviters in the store\'s order, 50 at most', async () => {
  const asked: number[] = [];
  const deps = { ...testDeps(), invites: { top: async (max: number) => { asked.push(max); return ROWS; } } };
  expect(await top({}, testContext(deps), deps)).toEqual({ status: 200, body: { rows: ROWS } });
  expect(asked).toEqual([INVITES_SHOWN]);
  expect(INVITES_SHOWN).toBe(50);
});

it('counts same-origin friends apart, from the real store\'s rows', async () => {
  const store = new MemoryInviteStore(() => 1_800_000_000_000);
  const week = '2026-12-21';
  await store.state({ account: 'hero', newCode: 'AAAAAA', address: '1.1.1.1', browser: 'b1', week, perWeek: 5 });
  await store.join({ newAccount: 'friend1', code: 'AAAAAA', address: '2.2.2.2', browser: 'b2' });
  await store.join({ newAccount: 'alt1', code: 'AAAAAA', address: '1.1.1.1', browser: 'b9' });
  await store.reached('hero', 'friend1');
  const deps = { ...testDeps(), invites: store };
  const answer = await top({}, testContext(deps), deps);
  expect(answer.body).toEqual({ rows: [{ inviter: 'hero', friends: 1, sameOrigin: 1, reached: 1, paid: 0 }] });
});

it('says the tab is off while Invite Friends cannot run', async () => {
  const deps = testDeps();
  const answer = await top({}, testContext(deps), deps);
  expect(answer.status).toBe(503);
  expect(answer.body).toMatchObject({ error: 'invites-off' });
});

it('is one of the panel\'s actions, and a read (no request id, nothing in the audit log)', () => {
  expect(ADMIN_ACTIONS['invites.top']).toBe(top);
  expect(isReadAction('invites.top')).toBe(true);
});
