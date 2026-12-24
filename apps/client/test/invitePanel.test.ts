// @vitest-environment jsdom
// Invite Friends (2026-12-25): the panel on the site's Free & VIP page for a logged-in account (site/invitePanel.ts): the
// same link, share buttons and counts as the game's window, in the site's look; a reward claimed here goes to the
// account's online or most played character.

import { afterEach, expect, it, vi } from 'vitest';
import { INVITE_TEXTS } from '../src/invite/inviteFlow';
import type { InviteApiLike, InviteFlowHost } from '../src/invite/inviteFlow';
import { invitePanel } from '../src/site/invitePanel';
import type { Answer, InviteClaimView, InviteStatusView } from '../src/site/vipApi';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const LINK = 'https://osflyff.online/?ref=K7M2QX';
const STATUS: InviteStatusView = {
  on: true, code: 'K7M2QX', shareClaimed: false, welcome: 'open', invited: 4, reached: 2, paidThisWeek: 2, claimable: 1,
  perWeek: 5, level: 100, hasCharacter: true,
};

afterEach(() => document.body.replaceChildren());

async function made(status: Partial<InviteStatusView> = {}, claim?: Answer<InviteClaimView>) {
  const api: InviteApiLike = {
    session: vi.fn(async () => 'tester1'),
    inviteStatus: vi.fn(async () => ({ ok: true, value: { ...STATUS, ...status } }) as Answer<InviteStatusView>),
    inviteClaim: vi.fn(async () => claim ?? ({ ok: true, value: { claimId: 9, repeat: false } } as Answer<InviteClaimView>)),
  };
  const openPage = vi.fn((_url: string) => true);
  const copy = vi.fn(async (_text: string) => true);
  const host: InviteFlowHost = {
    api, playerId: () => null, account: () => null, origin: () => 'https://osflyff.online', newRequestId: () => 'press-1', openPage, copy,
  };
  const panel = invitePanel(host);
  document.body.append(panel);
  await flush();
  await flush();
  const q = <T extends HTMLElement>(selector: string) => panel.querySelector<T>(selector);
  return { panel, api, openPage, copy, q, note: () => q('.invite-note')!.textContent };
}

it('shows the link, the four share buttons with their names, and the counts', async () => {
  const p = await made();
  expect(p.panel.tagName).toBe('SECTION');
  expect(p.panel.classList.contains('invite-panel')).toBe(true);
  expect(p.panel.hidden).toBe(false);
  expect(p.q('h2')!.textContent).toBe('Invite Friends');
  expect(p.q<HTMLInputElement>('.invite-link')!.value).toBe(LINK);
  expect(p.q<HTMLInputElement>('.invite-link')!.readOnly).toBe(true);
  const shares = [...p.panel.querySelectorAll<HTMLButtonElement>('[data-share]')];
  expect(shares.map((b) => b.dataset.share)).toEqual(['facebook', 'x', 'threads', 'tiktok']);
  expect(shares.map((b) => b.querySelector('.invite-share-name')!.textContent)).toEqual(['Facebook', 'X', 'Threads', 'TikTok']);
  expect(shares.every((b) => b.querySelector('svg') !== null)).toBe(true);
  const text = p.panel.textContent ?? '';
  expect(text).toContain('Friends invited: 4');
  expect(text).toContain('Reached level 100: 2');
  expect(text).toContain('Rewards this week: 2 of 5');
  expect(text).toContain(INVITE_TEXTS.shareOpen);
});

it('claims the welcome gift with no character, and says where it goes', async () => {
  const p = await made();
  p.q<HTMLButtonElement>('[data-invite="claim-welcome"]')!.click();
  await flush();
  await flush();
  expect(p.api.inviteClaim).toHaveBeenCalledWith('welcome', null, 'press-1');
  expect(p.note()).toBe(`${INVITE_TEXTS.claimed} ${INVITE_TEXTS.siteWhere}`);
});

it('says to make a character first when the account has none', async () => {
  const p = await made({}, { ok: false, error: 'no_character' });
  p.q<HTMLButtonElement>('[data-invite="claim-friend"]')!.click();
  await flush();
  await flush();
  expect(p.note()).toBe(INVITE_TEXTS.noCharacter);
});

it('hides the welcome row unless it is open, and disables Claim with nothing to claim', async () => {
  const p = await made({ welcome: 'none', claimable: 0 });
  expect(p.q('.invite-welcome')!.hidden).toBe(true);
  expect(p.q<HTMLButtonElement>('[data-invite="claim-friend"]')!.disabled).toBe(true);
});

it('opens the share page and copies the link', async () => {
  const p = await made({ shareClaimed: true });
  p.q<HTMLButtonElement>('[data-share="threads"]')!.click();
  await flush();
  expect(p.openPage).toHaveBeenCalledTimes(1);
  expect(p.api.inviteClaim).not.toHaveBeenCalled();
  p.q<HTMLButtonElement>('[data-invite="copy"]')!.click();
  await flush();
  expect(p.copy).toHaveBeenCalledWith(LINK);
  expect(p.note()).toBe(INVITE_TEXTS.copied);
});

it('stays hidden and empty while the feature is off', async () => {
  const p = await made({ on: false, code: '' });
  expect(p.panel.hidden).toBe(true);
  expect(p.panel.childElementCount).toBe(0);
});

it('stays hidden when the state could not be read at all', async () => {
  const api: InviteApiLike = {
    session: vi.fn(async () => 'tester1'),
    inviteStatus: vi.fn(async () => ({ ok: false, error: 'unreachable' }) as Answer<InviteStatusView>),
    inviteClaim: vi.fn(),
  };
  const panel = invitePanel({ api, playerId: () => null, account: () => null, origin: () => 'https://osflyff.online', newRequestId: () => 'p', openPage: () => true, copy: async () => true });
  document.body.append(panel);
  await flush();
  await flush();
  expect(panel.hidden).toBe(true);
  expect(panel.childElementCount).toBe(0);
});
