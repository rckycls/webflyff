// The Trail tab (2026-12-25): what the game's own logs say. For a character: its last 100 trades (who with, what it
// gave and got) and its last 200 item log lines. For an item: the trades that moved it, hand to hand, and its log
// lines. It only reads. Names in the item log are the names the characters had then.

import { itemPick } from './itemPick.js';
import { api, busy, el, fill, hint, messageLine, numberText, table, tag, timeText } from './ui.js';

/** The game's one-letter codes this server writes (WORLDSERVER/DPSrvr.cpp); any other shows as its letter. */
const STATES = {
  T: 'Trade', S: 'Sold to an NPC', P: 'Put in the bank', G: 'Took from the bank', A: 'Bank to bank', W: 'Put in the guild bank',
  Y: 'Took from the guild bank', X: 'Player shop: sold', Z: 'Player shop: bought', m: 'Moved to a pocket bag',
  H: 'Upgrade', L: 'Upgrade', N: 'Upgrade', O: 'Upgrade', J: 'Upgrade', F: 'Upgrade', $: 'Piercing', '#': 'Piercing', '!': 'Piercing',
};
const stateText = (s) => STATES[s] ?? `code ${s}`;
const gameTime = (t) => (/^\d{14}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)} ${t.slice(8, 10)}:${t.slice(10, 12)}` : t);
const itemText = (i) => `${numberText(i.count)} × ${i.name ?? `item ${i.itemId}`}${i.upgrade > 0 ? ` +${i.upgrade}` : ''}`;

function side(penya, items) {
  const parts = [...(penya > 0 ? [`${numberText(penya)} penya`] : []), ...items.map(itemText)];
  return parts.length === 0 ? el('span', { class: 'small', text: 'nothing' }) : el('span', { text: parts.join(', ') });
}

export function trailTab(nav) {
  const who = el('input', { placeholder: 'Character to follow', size: 24 });
  const findWho = el('button', { type: 'submit', text: 'Find' });
  const whoForm = el('form', { class: 'row' }, el('label', {}, 'A character', who), findWho);
  const whoPicks = el('div', { class: 'picks' });
  const followItem = el('button', { type: 'button', text: 'Follow this item', disabled: true });
  const picker = itemPick(() => { followItem.disabled = false; }, 'Or an item', 'Name or id to follow');
  const message = messageLine();
  const out = el('div');

  const node = el('section', { 'aria-label': 'Trail' }, el('h2', { text: 'Trail' }),
    el('div', { class: 'card' },
      hint('From the game\'s own logs: every finished trade, and the item log (trades, shops, banks, upgrades). One-sided trades are marked: penya or items went one way and nothing came back.'),
      whoForm, whoPicks, picker.node, el('div', { class: 'row' }, followItem), message.node),
    out);

  function logTable(lines, withItem) {
    return lines.length === 0 ? el('p', { class: 'small', text: 'No lines.' })
      : table(['When', 'What', 'Who', 'With', ...(withItem ? ['Item'] : []), 'Count', 'Penya before', 'After'],
        lines.map((l) => [gameTime(l.at), stateText(l.state), l.name, l.other, ...(withItem ? [`${l.itemName ?? l.item}${l.upgrade > 0 ? ` +${l.upgrade}` : ''}`] : []),
          numberText(l.count), numberText(l.gold), numberText(l.goldAfter)]));
  }

  async function showCharacter(idPlayer) {
    const t = await api('trail.character', { idPlayer });
    nav.detail('Trail', `c-${idPlayer}`);
    const oneSided = (r) => (r.gavePenya > 0 || r.gave.length > 0) !== (r.gotPenya > 0 || r.got.length > 0);
    fill(out,
      el('div', { class: 'card' }, el('h3', { text: `${t.name}: trades` }),
        el('p', { class: 'sub', text: `Account ${t.account} · the last ${t.trades.length} of at most 100. Click a row to follow the other player.` }),
        t.trades.length === 0 ? el('p', { class: 'small', text: 'No trade on record.' })
          : table(['When', 'With', 'Gave', 'Got', ''], t.trades.map((r) => [timeText(r.at), r.otherName ?? (r.otherId ? `character ${r.otherId}` : '?'),
            side(r.gavePenya, r.gave), side(r.gotPenya, r.got),
            el('span', {}, oneSided(r) ? tag('one-sided', 'partial') : null, r.ip !== '' && r.ip === r.otherIp ? tag('same address', 'down') : null)]),
          (i) => { if (t.trades[i].otherId) showCharacter(t.trades[i].otherId).catch((error) => message.problem(error.message)); })),
      el('div', { class: 'card' }, el('h3', { text: `${t.name}: item log` }),
        el('p', { class: 'sub', text: t.logFailed ? 'The item log could not be read just now (it is the game\'s biggest table). The trades above are complete; try again later.' : 'The last 200 lines with this name in the last 30 days (the server\'s clock).' }), logTable(t.log, true)));
  }

  async function showItem(itemId) {
    const t = await api('trail.item', { itemId });
    nav.detail('Trail', `i-${itemId}`);
    const title = t.name ?? `item ${itemId}`;
    fill(out,
      el('div', { class: 'card' }, el('h3', { text: `${title}: trades` }),
        el('p', { class: 'sub', text: `The last ${t.trades.length} of at most 100 trades that moved it. Click a row to follow who gave it.` }),
        t.trades.length === 0 ? el('p', { class: 'small', text: 'No trade on record.' })
          : table(['When', 'From', 'To', 'Count', 'For'], t.trades.map((r) => [timeText(r.at), r.giverName ?? `character ${r.giverId}`,
            r.otherName ?? (r.otherId ? `character ${r.otherId}` : '?'), `${numberText(r.count)}${r.upgrade > 0 ? ` (+${r.upgrade})` : ''}`,
            r.gotPenya > 0 ? `${numberText(r.gotPenya)} penya` : el('span', { class: 'small', text: 'no penya' })]),
          (i) => showCharacter(t.trades[i].giverId).catch((error) => message.problem(error.message)))),
      el('div', { class: 'card' }, el('h3', { text: `${title}: item log` }),
        el('p', { class: 'sub', text: t.logFailed ? 'The item log could not be read just now (it is the game\'s biggest table). The trades above are complete; try again later.' : 'The last 200 lines for this item in the last 30 days (the server\'s clock).' }), logTable(t.log, false)));
  }

  whoForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = who.value.trim();
    if (text === '') return;
    api('characters.search', { name: text }).then(({ rows }) => {
      fill(whoPicks, rows.length === 0 ? el('p', { class: 'small', text: 'No character with that name.' })
        : rows.map((c) => el('button', { type: 'button', text: `${c.name} — ${c.account}, level ${c.level}`, onclick: () => {
          fill(whoPicks);
          showCharacter(c.idPlayer).catch((error) => message.problem(error.message));
        } })));
    }).catch((error) => message.problem(error.message));
  });
  followItem.addEventListener('click', busy(followItem, message, async () => {
    if (picker.item !== null) await showItem(picker.item.id);
    return undefined;
  }));

  return {
    node,
    show() {},
    /** The address names what is followed: `c-<character id>` or `i-<item id>`. */
    openDetail(id) {
      const m = /^([ci])-(\d+)$/.exec(id);
      if (m) (m[1] === 'c' ? showCharacter(m[2]) : showItem(Number(m[2]))).catch((error) => message.problem(error.message));
    },
    closeDetail() { fill(out); },
    /** From another tab: `{ idPlayer }` or `{ itemId }`. */
    follow(what) {
      (what.idPlayer ? showCharacter(what.idPlayer) : showItem(what.itemId)).catch((error) => message.problem(error.message));
    },
  };
}
