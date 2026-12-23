// custom (owner 2026-12-22, "Put page for codes that is still active to use for everyone"): the public Codes page's list:
// only codes for everyone that can still be redeemed, never a one-use or a listed-accounts code.
import { expect, it } from 'vitest';
import type { NewCode } from '../src/codes/codeStore';
import { publicCodesView } from '../src/codes/publicCodes';
import { MemoryCodeStore } from './support/memoryCodeStore';
import { MemoryVipStore } from './support/memoryVipStore';

const NOW = Date.UTC(2026, 11, 22);
const DAY = 86_400_000;
const iso = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`;
const code = (over: Partial<NewCode> & { keys: string[] }): NewCode => ({
  label: 'Gift', kind: 'E', vipLevel: 0, vipDays: 0, maxUses: null, expiresAt: iso(NOW + DAY), items: [{ itemId: 20992, count: 2 }], accounts: [], admin: 'owner', ...over,
});

function setup() {
  let now = NOW;
  const clock = () => now;
  const store = new MemoryCodeStore(new MemoryVipStore([{ account: 'a', passwordHash: 'x' }], clock), [{ account: 'a', idPlayer: '0000001', name: 'A' }], clock);
  const view = publicCodesView(store, (id) => (id === 20992 ? 'APT Capsule (1h)' : undefined), clock);
  return { store, view, clock, pass: (ms: number) => { now += ms; } };
}

it('lists only the codes anyone can still redeem, the soonest to end first', async () => {
  const { store, view } = setup();
  await store.add(code({ keys: ['LATER'], expiresAt: iso(NOW + 3 * DAY), maxUses: 10, bound: true }));
  await store.add(code({ keys: ['SOON'] }));
  await store.add(code({ keys: ['ENDED'], expiresAt: iso(NOW - DAY) }));
  await store.add(code({ keys: ['LISTED'], kind: 'L', accounts: ['a'] }));
  await store.add(code({ keys: ['ONEUSE'], kind: 'K' }));
  const off = await store.add(code({ keys: ['OFF'] }));
  await store.save((off as { id: number }).id, 'Gift', iso(NOW + DAY), false);
  await store.add(code({ keys: ['FULL'], maxUses: 1 }));
  await store.redeem({ account: 'a', key: 'FULL', requestId: 'r', idPlayer: '0000001', characterName: 'A', address: '', confirm: false });
  const { codes } = await view();
  expect(codes.map((c) => c.key)).toEqual(['SOON', 'LATER']);
  expect(codes[1]).toEqual({ key: 'LATER', label: 'Gift', vipLevel: 0, vipDays: 0, expiresAt: iso(NOW + 3 * DAY), usesLeft: 10, bound: true, items: [{ name: 'APT Capsule (1h)', count: 2 }] });
});

it('keeps the list for 30 seconds, drops a code the moment it ends, and names an unknown item plainly', async () => {
  const { store, view, pass } = setup();
  await store.add(code({ keys: ['SHORT'], expiresAt: iso(NOW + 10_000), items: [{ itemId: 1, count: 1 }] }));
  expect((await view()).codes[0]!.items).toEqual([{ name: 'A special item', count: 1 }]);
  await store.add(code({ keys: ['NEW'] }));
  expect((await view()).codes).toHaveLength(1);
  pass(11_000);
  expect((await view()).codes).toEqual([]);
  pass(20_000);
  expect((await view()).codes.map((c) => c.key)).toEqual(['NEW']);
});
