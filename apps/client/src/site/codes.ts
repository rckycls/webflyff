// The Codes page (owner 2026-12-22, "Put page for codes that is still active to use for everyone"): the codes for everyone
// that can still be redeemed, from GET /api/codes/public (the web service's codes/publicCodes.ts), each with what it gives,
// when it ends and a Copy button. No game code.
import { closingCall, footer, pageHead, playBar, section, topBar } from './chrome';
import { el, showLobbyArt, siteRoot } from './page';
import './site.css';

interface CodeCard {
  key: string; label: string; vipLevel: number; vipDays: number; expiresAt: string; usesLeft: number | null; bound: boolean;
  items: Array<{ name: string; count: number }>;
}

const root = siteRoot('codes-page');
const head = pageHead('Codes', 'Free gifts you can redeem right now. One per account for each code.');
const list = el('div', { class: 'codes', 'aria-live': 'polite' }, el('p', { class: 'site-quiet' }, 'Loading codes…'));

const when = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function copyButton(key: string, shown: HTMLElement): HTMLElement {
  const button = el('button', { type: 'button', class: 'ghost-button code-copy' }, 'Copy');
  button.addEventListener('click', () => {
    // without the clipboard (an old phone, a plain http address) the code is left selected to copy by hand
    const select = (): void => {
      getSelection()?.selectAllChildren(shown);
      button.textContent = 'Selected';
    };
    if (navigator.clipboard === undefined) return select();
    navigator.clipboard.writeText(key).then(() => {
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = 'Copy'; }, 2000);
    }, select);
  });
  return button;
}

function card(code: CodeCard): HTMLElement {
  const key = el('code', { class: 'code-key' }, code.key);
  const gives = [
    ...(code.vipLevel > 0 ? [`VIP ${code.vipLevel} for ${code.vipDays} ${code.vipDays === 1 ? 'day' : 'days'}`] : []),
    ...code.items.map((item) => (item.count > 1 ? `${item.count.toLocaleString('en-US')} × ${item.name}` : item.name)),
  ];
  const notes = [
    `Ends ${when.format(new Date(code.expiresAt))}`,
    ...(code.usesLeft === null ? [] : [`${code.usesLeft.toLocaleString('en-US')} left`]),
    ...(code.bound ? ['Items can’t be traded'] : []),
  ];
  return el('article', { class: 'card code-card' },
    el('h2', {}, code.label),
    el('div', { class: 'code-line' }, key, copyButton(code.key, key)),
    el('ul', { class: 'ticks' }, ...gives.map((text) => el('li', {}, text))),
    el('p', { class: 'code-notes' }, notes.join(' · ')));
}

async function load(): Promise<void> {
  try {
    const response = await fetch('/api/codes/public');
    if (!response.ok) throw new Error(String(response.status));
    const { codes } = await response.json() as { codes: CodeCard[] };
    list.replaceChildren(...(codes.length === 0
      ? [el('p', { class: 'site-quiet' }, 'No codes are open right now. New ones are posted here and on Discord.')]
      : codes.map(card)));
  } catch {
    list.replaceChildren(el('p', { class: 'site-quiet' }, 'The codes can’t be loaded right now. Try again in a moment.'));
  }
}

const step = (title: string, text: string): HTMLElement => el('li', {}, el('h3', {}, title), el('p', {}, text));
const how = section('how', 'How to redeem', 'Three taps in game', null,
  el('ol', { class: 'steps' },
    step('Copy a code', 'Tap Copy on the code you want.'),
    step('Open Redeem Code', 'In game: Start menu, Extras, Redeem Code.'),
    step('Paste and redeem', 'Pick your character. The items arrive by mail.')));

root.replaceChildren(topBar('codes'), head, el('div', { class: 'wrap' }, list, how, closingCall()), footer(), playBar(head));
showLobbyArt();
void load();
