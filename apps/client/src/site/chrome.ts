// custom (owner 2026-12-22, "complete rehaul of our homepage ... public facing pages", "rename everything to oldskool"): what
// every public page shares around its own content: the top bar (the OldSkool wordmark, the pages' links, on a phone behind
// a menu button), the footer, and on a phone a Play bar that stays at the bottom once the page's own Play button has
// scrolled away. Phone first; no game code (`npm run check:public-build`).

import { el } from './page';
import { refStorage, rememberRef } from './inviteRef';

export const BRAND = 'OldSkool';

export type PageKey = 'home' | 'features' | 'rates' | 'vip' | 'start' | 'news' | 'codes' | 'sign-up' | 'none';

export const NAV: ReadonlyArray<{ key: PageKey; href: string; label: string }> = [
  { key: 'features', href: '/features/', label: 'Features' },
  { key: 'rates', href: '/rates/', label: 'Rates & Drops' },
  { key: 'vip', href: '/vip/', label: 'Free & VIP' },
  { key: 'start', href: '/start/', label: 'Getting Started' },
  { key: 'news', href: '/news/', label: 'News' },
  { key: 'codes', href: '/codes/', label: 'Codes' },
];

function brand(): HTMLElement {
  return el('a', { class: 'brand', href: '/' },
    el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, '★'),
    el('span', {}, BRAND));
}

function links(current: PageKey): HTMLElement[] {
  return NAV.map((item) => el('a',
    { href: item.href, ...(item.key === current ? { 'aria-current': 'page' } : {}) }, item.label));
}

export function topBar(current: PageKey): HTMLElement {
  // 2026-12-25 (Invite Friends): every site page keeps the invite code it was opened with (inviteRef.ts)
  rememberRef(location.search, refStorage(), Date.now());
  const nav = el('nav', { class: 'top-nav', id: 'top-nav', 'aria-label': 'Pages' },
    ...links(current),
    el('a', { class: 'top-signup', href: '/sign-up/' }, 'Create account'));
  const toggle = el('button', {
    type: 'button', class: 'top-toggle', 'aria-controls': 'top-nav', 'aria-expanded': 'false', 'aria-label': 'Menu',
  }, el('span', { 'aria-hidden': 'true' }), el('span', { 'aria-hidden': 'true' }), el('span', { 'aria-hidden': 'true' }));
  const bar = el('header', { class: 'top-bar' }, brand(), toggle, nav);
  const set = (open: boolean): void => {
    toggle.setAttribute('aria-expanded', String(open));
    bar.classList.toggle('is-open', open);
  };
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') set(false); });
  return bar;
}

export function footer(): HTMLElement {
  return el('footer', { class: 'site-footer' },
    brand(),
    el('p', {}, 'Free to play in your browser on PC, Mac, Android, iPhone and iPad. Nothing to install.'),
    el('nav', { 'aria-label': 'Footer' }, ...links('none'), el('a', { href: '/sign-up/' }, 'Create account'),
      el('a', { href: '/play/' }, 'Play now')));
}

/**
 * The phone's Play bar, hidden while `hero` (the page's own Play buttons) is on screen; without a hero it shows from the
 * start. CSS hides it on a wide screen, where the top bar stays in view.
 */
export function playBar(hero?: HTMLElement): HTMLElement {
  const bar = el('div', { class: 'play-bar' },
    el('a', { class: 'site-button', href: '/play/' }, 'Play free'),
    el('a', { class: 'ghost-button', href: '/sign-up/' }, 'Create account'));
  if (hero !== undefined && typeof IntersectionObserver === 'function') {
    bar.classList.add('is-hidden');
    new IntersectionObserver(([entry]) => bar.classList.toggle('is-hidden', entry!.isIntersecting)).observe(hero);
  }
  return bar;
}

/** A section: a small gold label, a heading, an optional line under it, then the content. */
export function section(id: string, label: string, title: string, lead: string | null, ...content: Node[]): HTMLElement {
  return el('section', { class: 'block', id, 'aria-labelledby': `${id}-title` },
    el('p', { class: 'eyebrow' }, label),
    el('h2', { id: `${id}-title` }, title),
    ...(lead === null ? [] : [el('p', { class: 'lead' }, lead)]),
    ...content);
}

/** The closing call at the foot of a page. */
export function closingCall(): HTMLElement {
  return el('section', { class: 'closing', 'aria-labelledby': 'closing-title' },
    el('h2', { id: 'closing-title' }, 'Your adventure is one tap away'),
    el('p', {}, 'Free to play. No download. Pick it up on your phone, carry on at your PC.'),
    el('div', { class: 'cta-row' },
      el('a', { class: 'play-button', href: '/play/' }, 'Play now'),
      el('a', { class: 'ghost-button', href: '/sign-up/' }, 'Create account')));
}

/** A page's heading over the art. */
export function pageHead(title: string, lead: string): HTMLElement {
  document.documentElement.classList.add('subpage');
  return el('div', { class: 'page-head' }, el('h1', {}, title), el('p', {}, lead));
}

/** Each news post's anchor on /news/, newest first: its date, `-2`, `-3` for more posts of the same day. */
export function postIds(posts: ReadonlyArray<{ date: string }>): string[] {
  const seen = new Map<string, number>();
  return posts.map(({ date }) => {
    const n = (seen.get(date) ?? 0) + 1;
    seen.set(date, n);
    return n === 1 ? date : `${date}-${n}`;
  });
}
