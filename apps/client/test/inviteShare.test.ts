// Invite Friends (2026-12-25): the invite link and each network's own share page (invite/inviteShare.ts).

import { expect, it } from 'vitest';
import { copyText, inviteLink, SHARE_CAPTION, SHARE_NETWORKS, shareUrl } from '../src/invite/inviteShare';

const link = inviteLink('https://osflyff.online', 'K7M2QX');
const ENCODED = 'https%3A%2F%2Fosflyff.online%2F%3Fref%3DK7M2QX';

it('makes the link from the site and the code', () => {
  expect(link).toBe('https://osflyff.online/?ref=K7M2QX');
  expect(inviteLink('https://osflyff.online/', 'K7M2QX')).toBe('https://osflyff.online/?ref=K7M2QX');
});

it('lists the four networks in the window\'s order', () => {
  expect(SHARE_NETWORKS.map((n) => [n.id, n.name])).toEqual([['facebook', 'Facebook'], ['x', 'X'], ['threads', 'Threads'], ['tiktok', 'TikTok']]);
});

it('opens each network\'s own share page with the link encoded', () => {
  expect(shareUrl('facebook', link)).toBe(`https://www.facebook.com/sharer/sharer.php?u=${ENCODED}`);
  expect(shareUrl('x', link)).toBe(`https://x.com/intent/post?text=${encodeURIComponent(SHARE_CAPTION)}&url=${ENCODED}`);
  expect(shareUrl('threads', link)).toBe(`https://www.threads.net/intent/post?text=${encodeURIComponent(`${SHARE_CAPTION} ${link}`)}`);
});

it('has no share page for TikTok: its button copies', () => {
  expect(shareUrl('tiktok', link)).toBeNull();
  expect(copyText(link, true)).toBe(`${SHARE_CAPTION} ${link}`);
  expect(copyText(link, false)).toBe(link);
});

// A tab opened with `noopener` in window.open's features always answers null, opened or not: the tab is opened empty,
// its opener cut, and only then sent to the network (as the Vote window's tab, world/vote/votePage.ts).
it('opens a share page in a new tab with its opener cut, and says whether the browser opened it', async () => {
  const { openSharePage } = await import('../src/invite/inviteShare');
  const steps: string[] = [];
  const tab = {
    set opener(value: unknown) { steps.push(`opener=${String(value)}`); },
    location: { replace: (url: string) => { steps.push(`go ${url}`); } },
  };
  const win = { open: (url?: string | URL, target?: string, features?: string) => { steps.push(`open ${String(url)} ${target} ${features}`); return tab as unknown as Window; } };
  expect(openSharePage(win, 'https://x.com/intent/post?url=a')).toBe(true);
  expect(steps).toEqual(['open  _blank undefined', 'opener=null', 'go https://x.com/intent/post?url=a']);
  expect(openSharePage({ open: () => null }, 'https://x.com/')).toBe(false);
  expect(openSharePage({ open: () => { throw new Error('denied'); } }, 'https://x.com/')).toBe(false);
  // a link that is not a web address is never opened
  const opened: string[] = [];
  expect(openSharePage({ open: (url) => { opened.push(String(url)); return tab as unknown as Window; } }, 'javascript:alert(1)')).toBe(false);
  expect(opened).toEqual([]);
});
