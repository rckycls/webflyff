// The top bar's search box (2026-12-25): type part of an account name, an email or a character name and jump to it
// from any tab. It asks the same list pages the Accounts and Characters tabs use (names by their start, an email
// whole), so nothing new is read from the database. "/" puts the cursor in it; Enter opens the first result.

import { api, el, fill, jobName, rankTag, stateTag } from './ui.js';

const DELAY_MS = 250;
const MOST = 6;

export function finder(nav) {
  const input = /** @type {HTMLInputElement} */ (document.querySelector('.finder-input'));
  const box = /** @type {HTMLElement} */ (document.querySelector('.finder-results'));
  /** @type {(() => void)[]} */
  let picks = [];
  let latest = 0;
  let timer = 0;

  function close() {
    box.hidden = true;
    picks = [];
  }

  function row(title, detail, tags, go) {
    const pick = () => { close(); input.value = ''; input.blur(); go(); };
    picks.push(pick);
    return el('button', { type: 'button', class: 'finder-row', onclick: pick },
      el('span', { class: 'finder-main' }, el('strong', { text: title }), el('span', { class: 'small', text: detail })), tags);
  }

  async function search(text) {
    const mine = ++latest;
    const quiet = (promise) => promise.catch(() => ({ rows: [], total: 0 }));
    const [accounts, byEmail, characters] = await Promise.all([
      quiet(api('accounts.page', { account: text })),
      text.includes('@') ? quiet(api('accounts.page', { email: text })) : { rows: [], total: 0 },
      quiet(api('characters.page', { name: text })),
    ]);
    if (mine !== latest || input.value.trim() !== text) return;
    picks = [];
    const seen = new Set();
    const accountRows = [...byEmail.rows, ...accounts.rows].filter((a) => !seen.has(a.account) && seen.add(a.account));
    const parts = [];
    if (accountRows.length > 0) {
      parts.push(el('p', { class: 'finder-title', text: 'Accounts' }), accountRows.slice(0, MOST).map((a) =>
        row(a.account, a.email ?? '', rankTag(a.authority), () => nav.openAccount(a.account))));
    }
    if (characters.rows.length > 0) {
      parts.push(el('p', { class: 'finder-title', text: 'Characters' }), characters.rows.slice(0, MOST).map((c) =>
        row(c.name, `${c.account} · level ${c.level} ${jobName(c.job)}`, stateTag(c), () => nav.openCharacter(c.idPlayer))));
    }
    const more = Math.max(0, accounts.total - MOST) + Math.max(0, characters.total - MOST);
    if (parts.length === 0) parts.push(el('p', { class: 'small finder-none', text: 'Nothing starts with that. Names are matched from their start; an email must be whole.' }));
    else if (more > 0) parts.push(el('p', { class: 'small finder-none', text: 'More match: type more of the name.' }));
    fill(box, parts);
    box.hidden = false;
  }

  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    const text = input.value.trim();
    if (text === '') { latest++; close(); return; }
    timer = window.setTimeout(() => { void search(text); }, DELAY_MS);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { close(); input.blur(); }
    if (event.key === 'Enter') { event.preventDefault(); picks[0]?.(); }
  });
  input.addEventListener('focus', () => { if (input.value.trim() !== '' && box.childElementCount > 0) box.hidden = false; });
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Node) || !input.parentElement?.contains(event.target)) box.hidden = true;
  });
  document.addEventListener('keydown', (event) => {
    const at = event.target;
    const typing = at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement;
    if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      input.focus();
    }
  });
}
