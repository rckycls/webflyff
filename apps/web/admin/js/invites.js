// The Invites tab (2026-12-25, Invite Friends): the top 50 inviters. Reading only: the website writes the links as
// accounts are made, and pays the rewards by in-game mail.

import { icon } from './icons.js';
import { api, busy, el, fill, hint, messageLine, numberText, table } from './ui.js';

export function invitesTab(nav) {
  const list = el('div');
  const message = messageLine();
  const refresh = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Refresh');
  const node = el('section', { 'aria-label': 'Invites' }, el('h2', { text: 'Invites' }),
    el('div', { class: 'card' },
      el('div', { class: 'row spread' }, el('h3', { text: 'Top inviters' }), refresh),
      el('p', { class: 'sub', text: 'Same origin means the friend signed up from the inviter\'s own connection or browser. Those never pay.' }),
      hint('Friends: accounts made through this account\'s invite link, same-origin ones left out. Reached 100: friends with a character of level 100 or more. Rewards paid: the APT Capsules (2h) this account claimed for them, 5 a week at most. An account with many same-origin sign-ups is trying to invite itself.'),
      message.node, list));

  async function load() {
    const { rows } = await api('invites.top', {});
    fill(list, rows.length === 0 ? el('p', { class: 'small', text: 'Nobody has invited a friend yet.' })
      : table(['Inviter', 'Friends', 'Same origin', 'Reached 100', 'Rewards paid'],
        rows.map((r) => [r.inviter, numberText(r.friends), r.sameOrigin > 0 ? el('strong', { text: numberText(r.sameOrigin) }) : '0', numberText(r.reached), numberText(r.paid)]),
        (i) => nav.openAccount?.(rows[i].inviter)));
  }

  refresh.addEventListener('click', busy(refresh, message, async () => { await load(); return undefined; }));
  return { node, show() { load().catch((error) => message.problem(error.message)); } };
}
