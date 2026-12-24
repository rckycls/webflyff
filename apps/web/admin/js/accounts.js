// The Accounts tab: the account list, 10 a page (2026-11-17), filtered by account name, email or character name; open
// one to see it and its characters; reset its password, change its email, set its level (the account's own, and its
// characters' too if wanted), ban or unban it; and make a new account.

import { pagedList } from './pages.js';
import {
  api, authorityName, banTag, banText, busy, chips, confirmBox, dayLabel, drawer, el, fill, hint, levelSelect, messageLine, onStale, rankTag, stateTag, table, timeText, todayText,
} from './ui.js';

function field(label, input) {
  return el('label', {}, label, input);
}

export function accountsTab(nav) {
  const query = el('input', { placeholder: 'Account, email or character name', size: 28 });
  const by = el('select', {}, el('option', { value: 'account', text: 'Account' }), el('option', { value: 'email', text: 'Email' }), el('option', { value: 'characterName', text: 'Character' }));
  const findButton = el('button', { type: 'submit', text: 'Find' });
  const allButton = el('button', { type: 'button', class: 'quiet', text: 'Show all' });
  const findMessage = messageLine();
  // 2026-12-25: quick filters
  const show = chips([['', 'All'], ['banned', 'Banned'], ['staff', 'Staff'], ['vip', 'VIP']], () => { find().catch((error) => findMessage.problem(error.message)); });
  // 2026-12-25: the account opens in a panel beside the list (it was below it, off the screen)
  const view = drawer('Account', () => nav.detail('Accounts', ''));
  const searchForm = el('form', { class: 'row' }, field('Find', query), field('By', by), findButton, allButton);

  const list = pagedList({
    kind: 'accounts',
    action: 'accounts.page',
    columns: ['Account', 'Email', 'Rank', 'Ban', 'Made'],
    cells: (a) => [a.account, a.email ?? '', rankTag(a.authority), banTag(a.blockTime), timeText(a.created)],
    onRow: (a) => { open(a.account).catch((error) => findMessage.problem(error.message)); },
    onError: (error) => findMessage.problem(error.message),
  });
  onStale((stale) => list.stale(stale));

  // a new account
  const newName = el('input', { placeholder: 'account name', autocomplete: 'off' });
  const newPassword = el('input', { type: 'password', placeholder: 'password', autocomplete: 'new-password' });
  const newEmail = el('input', { type: 'email', placeholder: 'email (optional)', autocomplete: 'off' });
  const createButton = el('button', { type: 'button', text: 'Create account' });
  const createMessage = messageLine();
  createButton.addEventListener('click', busy(createButton, createMessage, async () => {
    const answer = await api('accounts.create', { account: newName.value, password: newPassword.value, email: newEmail.value }, { write: true });
    newPassword.value = '';
    return `Made the account ${answer.account}.`;
  }));

  const node = el('section', { 'aria-label': 'Accounts' }, el('h2', { text: 'Accounts' }),
    el('div', { class: 'card' }, searchForm, show.node, findMessage.node, list.node),
    view.node,
    el('details', { class: 'card' }, el('summary', { text: 'New account' }),
      el('div', { class: 'row' }, field('Account', newName), field('Password', newPassword), field('Email', newEmail), createButton), createMessage.node));

  /** The filter typed: nothing typed shows every account. */
  async function find() {
    findMessage.clear();
    const text = query.value.trim();
    if (show.value !== '' && text !== '' && by.value === 'characterName') throw new Error('Search by account or email with Banned, Staff or VIP picked, or pick All.');
    await list.find({ ...(text === '' ? {} : { [by.value]: text }), ...(show.value === '' ? {} : { show: show.value }) });
  }

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    find().catch((error) => findMessage.problem(error.message));
  });
  allButton.addEventListener('click', () => {
    query.value = '';
    find().catch((error) => findMessage.problem(error.message));
  });

  async function open(account) {
    const { account: a, characters } = await api('accounts.get', { account });
    const message = messageLine();

    const password = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'new password' });
    const setPassword = el('button', { type: 'button', text: 'Set password' });
    setPassword.addEventListener('click', busy(setPassword, message, async () => {
      await api('accounts.password', { account: a.account, password: password.value }, { write: true });
      password.value = '';
      return 'Password changed.';
    }));

    const email = el('input', { type: 'email', value: a.email ?? '' });
    const setEmail = el('button', { type: 'button', text: 'Save email' });
    setEmail.addEventListener('click', busy(setEmail, message, async () => {
      await api('accounts.email', { account: a.account, email: email.value }, { write: true });
      return 'Email saved.';
    }));

    // the account's level, and its characters' too unless unticked. Event GM (K, 2026-12-10) always goes on and comes off
    // the whole account, and an account that stops being one is emptied (the servers must be stopped for that).
    const level = levelSelect(a.authority);
    const alsoCharacters = el('input', { type: 'checkbox', checked: characters.length > 0, disabled: characters.length === 0 });
    const wholeAccount = () => a.authority === 'K' || level.value === 'K';
    const showWhole = () => {
      alsoCharacters.disabled = characters.length === 0 || wholeAccount();
      if (wholeAccount()) alsoCharacters.checked = characters.length > 0;
    };
    level.addEventListener('change', showWhole);
    showWhole();
    const setLevel = el('button', { type: 'button', text: 'Set account rank' });
    setLevel.addEventListener('click', busy(setLevel, message, async () => {
      const also = alsoCharacters.checked && characters.length > 0;
      const what = also ? `${a.account} and its ${characters.length} character(s)` : `the account ${a.account} (not its characters)`;
      const wipe = a.authority === 'K' && level.value !== 'K'
        ? `\n\nThis empties every character of ${a.account}: bags, equipped items, pocket bags, banks, mailbox items and penya. It can't be undone.` : '';
      if (!confirmBox(`Make ${what} ${authorityName(level.value)}? It takes effect at the next login.${wipe}`)) return undefined;
      await api('accounts.authority', { account: a.account, authority: level.value, characters: also }, { write: true });
      await open(a.account);
      return undefined;
    }));

    const until = el('input', { type: 'date', min: dayLabel(todayText()) });
    const forever = el('input', { type: 'checkbox' });
    const reason = el('input', { placeholder: 'reason (kept in the log)', maxlength: '200', size: 30 });
    const banButton = el('button', { type: 'button', class: 'danger', text: 'Ban' });
    banButton.addEventListener('click', busy(banButton, message, async () => {
      if (forever.checked && !confirmBox(`Ban ${a.account} forever?`)) return undefined;
      await api('accounts.ban', { account: a.account, until: forever.checked ? 'forever' : until.value, reason: reason.value }, { write: true });
      await open(a.account);
      return undefined;
    }));
    const unbanButton = el('button', { type: 'button', class: 'quiet', text: 'Unban' });
    unbanButton.addEventListener('click', busy(unbanButton, message, async () => {
      await api('accounts.unban', { account: a.account }, { write: true });
      await open(a.account);
      return undefined;
    }));

    // 2026-12-25: the account's history, read when asked for
    const historyBox = el('div');
    const historyButton = el('button', { type: 'button', class: 'quiet', text: 'Show history' });
    historyButton.addEventListener('click', busy(historyButton, message, async () => {
      const h = await api('accounts.history', { account: a.account });
      const gameTime = (t) => (/^\d{14}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)} ${t.slice(8, 10)}:${t.slice(10, 12)}` : t);
      const minutes = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`);
      fill(historyBox,
        el('h4', { text: 'Other accounts on the same addresses' }),
        h.sameAddress.length === 0 ? el('p', { class: 'small', text: 'None seen.' })
          : table(['Account', 'Address', 'Logins', 'Last'], h.sameAddress.map((r) => [r.account, r.ip, String(r.times), gameTime(r.last)]), (i) => nav.openAccount(h.sameAddress[i].account)),
        el('h4', { text: 'Addresses it played from' }),
        h.addresses.length === 0 ? el('p', { class: 'small', text: 'No game login on record.' })
          : table(['Address', 'Logins', 'Last'], h.addresses.map((r) => [r.ip, String(r.times), gameTime(r.last)])),
        el('h4', { text: 'Last game sessions' }),
        h.sessions.length === 0 ? el('p', { class: 'small', text: 'None on record.' })
          : table(['Start', 'Character', 'Lv', 'Played', 'Address'], h.sessions.map((r) => [gameTime(r.startTime), characters.find((c) => c.idPlayer === r.idPlayer)?.name ?? r.idPlayer, String(r.level), minutes(r.seconds), r.ip])),
        el('h4', { text: 'What the panel did to it' }),
        h.panel.length === 0 ? el('p', { class: 'small', text: 'Nothing.' })
          : table(['When', 'Action', 'Character', 'Result'], h.panel.map((r) => [timeText(r.at), r.action, r.characterName ?? '', r.result])));
      historyButton.hidden = true;
      return undefined;
    }));

    nav.detail('Accounts', a.account);
    view.open(el('div', { class: 'card' },
      el('h3', { text: a.account }),
      el('dl', { class: 'facts' },
        el('dt', { text: 'Email' }), el('dd', { text: a.email ?? '(none)' }),
        el('dt', { text: 'Account rank' }), el('dd', { class: 'level', text: authorityName(a.authority) }),
        el('dt', { text: 'Ban' }), el('dd', { class: 'ban', text: banText(a.blockTime) }),
        el('dt', { text: 'Made' }), el('dd', { text: timeText(a.created) })),
      el('h3', { text: 'Characters' }),
      table(['Name', 'Lv', 'Rank', 'State'], characters.map((c) => [c.name, String(c.level), rankTag(c.authority), stateTag(c)]),
        (i) => nav.openCharacter(characters[i].idPlayer)),
      el('h3', { text: 'Change' }),
      el('div', { class: 'row' }, field('Password', password), setPassword),
      el('div', { class: 'row' }, field('Email', email), setEmail),
      el('div', { class: 'row' }, field('Account rank', level), el('label', { class: 'inline' }, alsoCharacters, 'Also its characters'), setLevel,
        hint('In the game the account\'s level counts for all its characters, unless it is Player or VIP: then each character\'s own level counts (set it on the character). VIP 1-4 are titles only: VIP players play exactly as players do. It takes effect at the next login. Event GM always goes on the whole account; taking it away empties every character, and needs the servers stopped.')),
      el('div', { class: 'row' }, field('Ban until', until), el('label', {}, 'Forever', forever), field('Reason', reason), banButton, unbanButton,
        hint('A ban stops the next login. A player who is online keeps playing until they log out.')),
      el('h3', { text: 'History' }),
      el('p', { class: 'sub', text: 'Game logins and addresses (the server\'s clock), accounts on the same address, and the panel\'s own actions.' }),
      historyButton, historyBox,
      message.node));
  }

  return {
    node,
    show() {
      list.opened().catch((error) => findMessage.problem(error.message));
    },
    hide() {
      list.closed();
    },
    openAccount(account) {
      open(account).catch((error) => findMessage.problem(error.message));
    },
    /** The address changed (Back, a link): the account it names, or none. */
    openDetail(account) { open(account).catch((error) => findMessage.problem(error.message)); },
    closeDetail() { view.close(); },
    open,
  };
}
