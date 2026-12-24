// @vitest-environment jsdom
// Invite Friends (2026-12-25): the game's Invite Friends window (world/invite/inviteWindow.ts): the link, the four share
// buttons (an icon with its name small below), the counts and the Claim buttons.

import { afterEach, expect, it, vi } from 'vitest';
import { INVITE_TEXTS } from '../src/invite/inviteFlow';
import type { InviteApiLike, InviteFlowHost } from '../src/invite/inviteFlow';
import { shareUrl } from '../src/invite/inviteShare';
import type { Answer, InviteClaimView, InviteStatusView } from '../src/site/vipApi';
import type { UiArt } from '../src/world/hud/art';
import { InviteWindow } from '../src/world/invite/inviteWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const LINK = 'https://osflyff.online/?ref=K7M2QX';
const STATUS: InviteStatusView = {
  on: true, code: 'K7M2QX', shareClaimed: false, welcome: 'open', invited: 4, reached: 2, paidThisWeek: 2, claimable: 1,
  perWeek: 5, level: 100, hasCharacter: true,
};

afterEach(() => document.body.replaceChildren());

async function opened(status: Partial<InviteStatusView> = {}, session: string | null = 'tester1') {
  const api: InviteApiLike = {
    session: vi.fn(async () => session ?? undefined),
    inviteStatus: vi.fn(async () => ({ ok: true, value: { ...STATUS, ...status } }) as Answer<InviteStatusView>),
    inviteClaim: vi.fn(async () => ({ ok: true, value: { claimId: 9, repeat: false } }) as Answer<InviteClaimView>),
  };
  const openPage = vi.fn((_url: string) => true);
  const copy = vi.fn(async (_text: string) => true);
  const expectMails = vi.fn();
  const host: InviteFlowHost = {
    api, playerId: () => 42, account: () => 'Tester1', origin: () => 'https://osflyff.online', newRequestId: () => 'press-1',
    openPage, copy, expectMails,
  };
  const window = new InviteWindow(host, art);
  document.body.append(window.element);
  window.open();
  await flush();
  await flush();
  const q = <T extends HTMLElement>(selector: string) => window.element.querySelector<T>(selector);
  return { window, api, openPage, copy, expectMails, q, text: () => window.element.textContent ?? '' };
}

it('shows the link, the four share buttons with their names, and the counts', async () => {
  const w = await opened();
  expect(w.q<HTMLInputElement>('[data-control="WIDC_LINK"] input')!.value).toBe(LINK);
  expect(w.q<HTMLInputElement>('[data-control="WIDC_LINK"] input')!.readOnly).toBe(true);
  const shares = [...w.window.element.querySelectorAll<HTMLButtonElement>('[data-share]')];
  expect(shares.map((b) => b.dataset.share)).toEqual(['facebook', 'x', 'threads', 'tiktok']);
  expect(shares.map((b) => b.querySelector('.invite-share-name')!.textContent)).toEqual(['Facebook', 'X', 'Threads', 'TikTok']);
  expect(shares.every((b) => b.querySelector('svg') !== null && !b.disabled)).toBe(true);
  expect(w.text()).toContain('Friends invited: 4');
  expect(w.text()).toContain('Reached level 100: 2');
  expect(w.text()).toContain('Rewards this week: 2 of 5');
  expect(w.text()).toContain(INVITE_TEXTS.shareOpen);
});

it('shows the welcome gift only while it is open', async () => {
  const open = await opened();
  expect(open.q('[data-control="WIDC_WELCOME"]')!.hidden).toBe(false);
  expect(open.q<HTMLButtonElement>('[data-invite="claim-welcome"]')!.disabled).toBe(false);
  for (const welcome of ['none', 'claimed'] as const) {
    const w = await opened({ welcome });
    expect(w.q('[data-control="WIDC_WELCOME"]')!.hidden, welcome).toBe(true);
    document.body.replaceChildren();
  }
});

it('disables the friend Claim button with nothing to claim, and says the week\'s share is claimed', async () => {
  const w = await opened({ claimable: 0, shareClaimed: true });
  expect(w.q<HTMLButtonElement>('[data-invite="claim-friend"]')!.disabled).toBe(true);
  expect(w.text()).toContain(INVITE_TEXTS.shareDone);
  const able = await opened();
  expect(able.q<HTMLButtonElement>('[data-invite="claim-friend"]')!.disabled).toBe(false);
});

it('opens the share page on a share button, claims, and shows the thanks', async () => {
  const w = await opened();
  w.q<HTMLButtonElement>('[data-share="facebook"]')!.click();
  await flush();
  await flush();
  expect(w.openPage).toHaveBeenCalledWith(shareUrl('facebook', LINK));
  expect(w.api.inviteClaim).toHaveBeenCalledWith('share', 42, 'press-1');
  expect(w.expectMails).toHaveBeenCalledWith(9);
  expect(w.q('[data-control="WIDC_NOTE"]')!.textContent).toBe(INVITE_TEXTS.sharePaid);
});

it('copies the link with Copy, and claims a friend reward with Claim', async () => {
  const w = await opened();
  w.q<HTMLButtonElement>('[data-invite="copy"]')!.click();
  await flush();
  expect(w.copy).toHaveBeenCalledWith(LINK);
  expect(w.q('[data-control="WIDC_NOTE"]')!.textContent).toBe(INVITE_TEXTS.copied);
  w.q<HTMLButtonElement>('[data-invite="claim-friend"]')!.click();
  await flush();
  await flush();
  expect(w.api.inviteClaim).toHaveBeenCalledWith('friend', 42, 'press-1');
});

it('shows one line and no working button while off or without a session', async () => {
  const off = await opened({ on: false, code: '' });
  expect(off.q('[data-control="WIDC_NOTE"]')!.textContent).toBe(INVITE_TEXTS.off);
  expect([...off.window.element.querySelectorAll<HTMLButtonElement>('[data-share], [data-invite]')].every((b) => b.disabled || b.dataset.invite === 'close')).toBe(true);
  expect(off.q<HTMLInputElement>('[data-control="WIDC_LINK"] input')!.value).toBe('');
  document.body.replaceChildren();
  const lost = await opened({}, null);
  expect(lost.q('[data-control="WIDC_NOTE"]')!.textContent).toBe(INVITE_TEXTS.sessionGame);
  expect(lost.q<HTMLButtonElement>('[data-share="x"]')!.disabled).toBe(true);
  expect(lost.api.inviteStatus).not.toHaveBeenCalled();
});

it('opens and closes with the Start menu line, and reads the state again on each open', async () => {
  const w = await opened();
  expect(w.window.isOpen).toBe(true);
  w.window.toggle();
  expect(w.window.isOpen).toBe(false);
  w.window.toggle();
  await flush();
  expect(w.api.inviteStatus).toHaveBeenCalledTimes(2);
  w.window.dispose();
});
