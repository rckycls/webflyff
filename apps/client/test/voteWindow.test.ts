// @vitest-environment jsdom
// custom (owner 2026-11-28, "make the item box responsive so it gets bigger if more items are displayed"): the Vote
// window's reward box has a row for every two items the website names, and the window grows or shrinks with it,
// everything under the box moving as much (world/vote/voteWindow.ts `rewardGrowth`).

import { afterEach, expect, it, vi } from 'vitest';
import type { Answer, VoteStatusView } from '../src/site/vipApi';
import type { UiArt } from '../src/world/hud/art';
import type { VoteApiLike } from '../src/world/vote/voteFlow';
import { VOTE_LAYOUT, VoteWindow, rewardGrowth } from '../src/world/vote/voteWindow';
import type { VoteWindowHost } from '../src/world/vote/voteWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => document.body.replaceChildren());

const items = (count: number) => Array.from({ length: count }, (_, i) => ({ itemId: 10200 + i, count: 1 }));

async function opened(rewardCount: number) {
  const status = {
    state: 'vote', token: 'ABCDEFGHJK234567', nextAt: null, waitSec: 0, openedAgoSec: null, verified: false, reason: null,
    reward: items(rewardCount), cooldownHours: 24, pendingSec: 900,
  } as unknown as VoteStatusView;
  const api: VoteApiLike = {
    session: vi.fn(async () => 'tester1'),
    login: vi.fn(async () => ({ ok: true, value: 'tester1' }) as Answer<string>),
    voteStatus: vi.fn(async () => ({ ok: true, value: status }) as Answer<VoteStatusView>),
    voteClaim: vi.fn(async () => ({ ok: false, error: 'off' }) as unknown as Answer<never>),
  } as unknown as VoteApiLike;
  const host = {
    api, account: () => 'tester1', playerId: () => 1, freeSlots: () => 10, expectMails: () => {}, newRequestId: () => 'press-1',
    now: () => 0, openPage: () => 'opened', say: () => {},
    item: (id: number) => ({ name: `Gift ${id}`, iconUrl: `/assets/icon-${id}.png` }),
  } as unknown as VoteWindowHost;
  const window = new VoteWindow(host, art);
  document.body.append(window.element);
  window.open();
  await flush();
  await flush();
  const box = (id: string) => window.window.frame.body.querySelector<HTMLElement>(`:scope > [data-control="${id}"]`)!;
  const px = (value: string) => Number.parseFloat(value);
  return {
    window,
    gifts: () => window.element.querySelectorAll('.vote-gift').length,
    rewardHeight: () => px(box('WIDC_REWARD').style.height),
    top: (id: string) => px(box(id).style.top),
    tileRows: () => new Set([...box('WIDC_REWARD').querySelectorAll<HTMLElement>('.hud-edit-tiles > div')].map((d) => d.style.top)).size,
    size: () => window.window.frame.size,
  };
}

it('a row for every two items: three rows as drawn, one row at least', () => {
  expect(rewardGrowth(6)).toBe(0);
  expect(rewardGrowth(5)).toBe(0);
  expect(rewardGrowth(4)).toBe(-26);
  expect(rewardGrowth(7)).toBe(26);
  expect(rewardGrowth(8)).toBe(26);
  expect(rewardGrowth(10)).toBe(52);
  expect(rewardGrowth(1)).toBe(-52);
  expect(rewardGrowth(0)).toBe(-52);
});

it('six items: the window as VOTE_LAYOUT draws it', async () => {
  const w = await opened(6);
  expect(w.gifts()).toBe(6);
  expect(w.rewardHeight()).toBe(86);
  expect(w.top('WIDC_BOUND')).toBe(143);
  expect(w.size().width).toBe(VOTE_LAYOUT.width);
  expect(w.size().height).toBe(VOTE_LAYOUT.height);
});

it('eight items: the box a row taller, everything under it and the window 26 px lower', async () => {
  const w = await opened(8);
  expect(w.gifts()).toBe(8);
  expect(w.rewardHeight()).toBe(86 + 26);
  // the edit tiles laid again at the new height: a first row, the middle, a last row
  expect(w.tileRows()).toBe(3);
  for (const [id, top] of [['WIDC_BOUND', 143], ['WIDC_STATE', 160], ['WIDC_MESSAGE', 208], ['WIDC_BUTTONS', 241], ['WIDC_FOOT', 269]] as const) {
    expect(w.top(id)).toBe(top + 26);
  }
  // what is above the box stays
  expect(w.top('WIDC_INTRO')).toBe(23);
  expect(w.size().height).toBe(VOTE_LAYOUT.height + 26);
});

it('four items: the box a row shorter, the window 26 px shorter', async () => {
  const w = await opened(4);
  expect(w.gifts()).toBe(4);
  expect(w.rewardHeight()).toBe(86 - 26);
  expect(w.top('WIDC_FOOT')).toBe(269 - 26);
  expect(w.size().height).toBe(VOTE_LAYOUT.height - 26);
});
