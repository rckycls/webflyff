// @vitest-environment jsdom
// VIP Drops (owner 2026-12-23): the window's logic (world/vipDrops/vipDropsFlow.ts), what it draws, and the gift icon.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Answer, DropClaimView, DropsStateView } from '../src/site/vipApi';
import { DROP_MAILS } from '../src/world/codes/codeMailTaker';
import { APPLETS, AppId } from '../src/world/hud/applets';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { VipDropsIcon } from '../src/world/vipDrops/vipDropsIcon';
import { DROP_TEXTS, POLL_FIRST_MS, POLL_PLAYER_MS, POLL_VIP_MS, leftText } from '../src/world/vipDrops/vipDropsFlow';
import { VipDropsWindow } from '../src/world/vipDrops/vipDropsWindow';

const art = { url: (key: string) => `/assets/${key}`, sheets: null };
const HOUR = 3600;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

const vipState = (over: Partial<DropsStateView> = {}): DropsStateView => ({
  vip: 1, perDay: 3, random: true, nextSec: 2 * HOUR, pool: [],
  drops: [
    { id: 7, itemId: 101, count: 5, rarity: 3, claimed: false, leftSec: 23 * HOUR + 600 },
    { id: 5, itemId: 9, count: 1, rarity: 0, claimed: false, leftSec: 6.5 * 24 * HOUR },
    { id: 3, itemId: 102, count: 1, rarity: 1, claimed: true, leftSec: 100 },
  ],
  ...over,
});
const playerState: DropsStateView = {
  vip: 0, perDay: 3, random: true, nextSec: null, drops: [], pool: [{ itemId: 101, count: 5, rarity: 3 }, { itemId: 102, count: 1, rarity: 1 }],
};

function rig(first: DropsStateView = vipState()) {
  let now = 0;
  const game = {
    state: { ok: true, value: first } as Answer<DropsStateView>, claim: { ok: true, value: { repeat: false } } as Answer<DropClaimView>,
    account: 'Tester1' as string | undefined, free: 10,
  };
  const calls: string[] = [], expected: number[] = [], said: string[] = [], waiting: number[] = [];
  let ids = 0;
  const api = {
    session: async () => game.account,
    login: async (_: string, password: string): Promise<Answer<string>> => {
      if (password !== 'right') return { ok: false, error: 'wrong' };
      game.account = 'tester1';
      return { ok: true, value: 'tester1' };
    },
    dropsState: async () => { calls.push('state'); return structuredClone(game.state); },
    dropClaim: async (drop: number, character: number, requestId: string) => { calls.push(`claim ${drop} ${character} ${requestId}`); return game.claim; },
  };
  const window = new VipDropsWindow({
    api, account: () => 'tester1', playerId: () => 42, freeSlots: () => game.free, expectMails: (id) => void expected.push(id), newRequestId: () => `press-${++ids}`,
    now: () => now, say: (text) => void said.push(text), item: (id) => ({ name: `Item ${id}`, iconUrl: `/icon-${id}.png` }), seeVip: () => void calls.push('see vip'),
    onWaiting: (count) => void waiting.push(count),
  }, art);
  document.body.append(window.element);
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const at = (name: string) => window.element.querySelector<HTMLButtonElement>(`[data-drops="${name}"]`);
  const text = (selector: string) => window.element.querySelector<HTMLElement>(selector)?.textContent ?? null;
  return {
    window, game, calls, expected, said, waiting, at, text, settle,
    open: async () => { window.toggle(); await settle(); },
    pass: async (ms: number) => { now += ms; await vi.advanceTimersByTimeAsync(ms); },
    cards: () => [...window.element.querySelectorAll<HTMLElement>('.drops-card')].map((card) => [card.dataset.state, ...[...card.children].map((part) => part.textContent)].join('|')),
  };
}

test('the time left, short', () => {
  expect([10, 60, 59 * 60, HOUR, 23 * HOUR + 600, 47 * HOUR, 48 * HOUR, 6.5 * 24 * HOUR].map(leftText)).toEqual(['1m', '1m', '59m', '1h 0m', '23h 10m', '47h 0m', '2d 0h', '6d 12h']);
});

test('a VIP sees each item, what it is, its time and a Claim, and the next drop', async () => {
  const r = rig();
  await r.open();
  expect(r.cards()).toEqual(['open|5|Item 101|Rare|23h 10m left|Claim', 'open||Item 9|From GM|6d 12h left|Claim', 'claimed||Item 102|Common|Claimed']);
  expect([r.text('.drops-head'), r.text('.drops-next')]).toEqual([DROP_TEXTS.vip, 'Next drop in 2h 0m']);
  expect(r.at('see-vip')!.hidden).toBe(true);
  expect(r.waiting.at(-1)).toBe(2);
});

test('a player without VIP sees what can drop, locked, and the way to VIP', async () => {
  const r = rig(playerState);
  await r.open();
  expect(r.cards()).toEqual(['locked|5|Item 101|Rare', 'locked||Item 102|Common']);
  expect([r.text('.drops-head'), r.text('.drops-next')]).toEqual([DROP_TEXTS.locked, 'About 3 random items a day, each open for 24 hours.']);
  r.at('see-vip')!.click();
  expect(r.calls).toContain('see vip');
  expect(r.waiting.at(-1)).toBe(0);
});

test('a VIP that ended keeps its items in sight, with no Claim', async () => {
  const r = rig(vipState({ vip: 0, nextSec: null }));
  await r.open();
  expect(r.text('.drops-head')).toBe(DROP_TEXTS.ended);
  expect(r.at('claim-7')).toBeNull();
  expect(r.at('see-vip')!.hidden).toBe(false);
  expect(r.waiting.at(-1)).toBe(0);
});

test('nothing to claim, and random drops off', async () => {
  const r = rig(vipState({ drops: [], random: false, nextSec: null }));
  await r.open();
  expect([r.text('.drops-empty'), r.text('.drops-next')]).toEqual([DROP_TEXTS.empty, '']);
});

test('a claim goes to the playing character, once, and its mail is waited for', async () => {
  const r = rig();
  await r.open();
  r.at('claim-7')!.click();
  expect(r.at('claim-5')!.disabled).toBe(true); // one at a time
  r.at('claim-5')!.click();
  await r.settle();
  expect(r.calls.filter((call) => call.startsWith('claim'))).toEqual(['claim 7 42 press-1']);
  expect([r.expected, r.said, r.waiting.at(-1)]).toEqual([[7], [DROP_TEXTS.claimed], 1]);
  expect(r.cards()[0]).toBe('claimed|5|Item 101|Rare|Claimed');
  expect(DROP_MAILS.title.exec('VIP drop #7')?.[1]).toBe('7');
});

test('a lost answer: the same press again, or the state that shows it claimed, gives the item once', async () => {
  const r = rig();
  await r.open();
  r.game.claim = { ok: false, error: 'unreachable' };
  r.at('claim-7')!.click();
  await r.settle();
  expect(r.text('.drops-message')).toBe(DROP_TEXTS.lost);
  r.at('claim-7')!.click();
  await r.settle();
  expect(r.calls.filter((call) => call.startsWith('claim'))).toEqual(['claim 7 42 press-1', 'claim 7 42 press-1']);
  // the website had taken it
  r.game.state = { ok: true, value: vipState({ drops: vipState().drops.map((drop) => ({ ...drop, claimed: true })) }) };
  await r.pass(60_000);
  expect([r.expected, r.said]).toEqual([[7], [DROP_TEXTS.claimed]]);
});

test('a full bag asks nothing; a drop that is gone, or VIP that ended, says so and looks again', async () => {
  const r = rig();
  await r.open();
  r.game.free = 0;
  r.at('claim-7')!.click();
  await r.settle();
  expect(r.text('.drops-message')).toBe(DROP_TEXTS.bag);
  expect(r.calls).toEqual(['state']);
  r.game.free = 1;
  for (const [error, words] of [['gone', DROP_TEXTS.gone], ['no_vip', DROP_TEXTS.noVip]] as const) {
    r.game.claim = { ok: false, error };
    r.at('claim-7')!.click();
    await r.settle();
    expect(r.text('.drops-message')).toBe(words);
    expect(r.calls.at(-1)).toBe('state');
  }
  expect(r.expected).toEqual([]);
});

test('an item whose time runs out leaves while the window is open', async () => {
  const r = rig(vipState({ drops: [{ id: 7, itemId: 101, count: 1, rarity: 1, claimed: false, leftSec: 20 }] }));
  await r.open();
  expect(r.cards()).toHaveLength(1);
  await r.pass(25_000);
  expect(r.cards()).toEqual([]);
  expect(r.waiting.at(-1)).toBe(0);
});

test('shut, it asks quietly: soon, then every 2 minutes with VIP and every 10 without; never for a password', async () => {
  const r = rig();
  r.window.flow.start();
  await r.pass(POLL_FIRST_MS);
  await r.pass(POLL_VIP_MS);
  expect(r.calls).toEqual(['state', 'state']);
  expect(r.waiting.at(-1)).toBe(2);
  r.game.state = { ok: true, value: playerState };
  await r.pass(POLL_VIP_MS);
  await r.pass(POLL_PLAYER_MS - 1_000);
  expect(r.calls).toHaveLength(3);
  r.game.account = undefined;
  r.game.state = { ok: false, error: 'session' };
  await r.pass(1_000);
  expect(r.window.flow.view.step).toBe('shown');
  r.window.dispose();
  const asked = r.calls.length;
  await r.pass(POLL_PLAYER_MS * 2);
  expect(r.calls).toHaveLength(asked);
});

test('a session that ran out: the password once, then the claim goes on', async () => {
  const r = rig();
  await r.open();
  r.game.account = 'someone-else';
  r.game.claim = { ok: false, error: 'session' };
  r.at('claim-7')!.click();
  await r.settle();
  const field = r.window.element.querySelector<HTMLInputElement>('input[type="password"]')!;
  expect(r.text('.drops-head')).toBe(DROP_TEXTS.password);
  r.game.claim = { ok: true, value: { repeat: false } };
  field.value = 'bad';
  r.at('ok')!.click();
  await r.settle();
  expect(r.text('.drops-message')).toBe(DROP_TEXTS.wrong);
  field.value = 'right';
  r.at('ok')!.click();
  await r.settle();
  expect([r.expected, field.value, field.closest<HTMLElement>('.drops-password')!.hidden]).toEqual([[7], '', true]);
});

test('no answer, and VIP Drops off, are said', async () => {
  const r = rig();
  r.game.state = { ok: false, error: 'unreachable' };
  await r.open();
  expect(r.text('.drops-message')).toBe(DROP_TEXTS.unreachable);
  r.window.close();
  r.game.state = { ok: false, error: 'off' };
  await r.open();
  expect(r.text('.drops-message')).toBe(DROP_TEXTS.off);
});

test('the gift shows only while something waits, with how many, and opens the window', () => {
  let pressed = 0;
  const icon = new VipDropsIcon(art, () => { pressed++; });
  expect(icon.element.hidden).toBe(true);
  icon.set(2);
  expect([icon.element.hidden, icon.element.textContent, icon.element.getAttribute('aria-label')]).toEqual([false, '2', 'VIP Drops: 2 to claim']);
  icon.element.click();
  icon.set(0);
  expect([pressed, icon.element.hidden]).toEqual([1, true]);
});

test('it has its own picture, framed and bare', () => {
  expect(APPLETS.get(AppId.VIP_DROPS)).toEqual({ name: 'APP_VIP_DROPS', icon: 'Icon_VipDrops.png', desc: { text: 'VIP Drops' }, hotkey: null });
  expect(OWN_ICONS.has('ui/icon_vipdrops.png') && OWN_ICONS.has('ui/bare/icon_vipdrops.png')).toBe(true);
});
