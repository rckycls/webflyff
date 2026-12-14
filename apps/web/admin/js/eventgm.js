// The Event GM tab (2026-12-10, custom): one Event GM's commands and the items they gave by trade, between two days,
// newest first. Reading only: the World writes both.

import { api, dayLabel, el, fill, messageLine, numberText, table, timeText, todayText } from './ui.js';

const ELEMENTS = ['', 'Fire', 'Water', 'Electricity', 'Wind', 'Earth'];

/** One item as the game would say it: name, upgrade, element, how many. */
function itemText(item) {
  const element = item.element > 0 && item.elementLevel > 0 ? `, ${ELEMENTS[item.element] ?? `element ${item.element}`} +${item.elementLevel}` : '';
  return `${item.name}${item.upgrade > 0 ? ` +${item.upgrade}` : ''}${element}${item.randomOpt !== '0' ? ', awakened' : ''} x${numberText(item.count)}`;
}

function detail(row) {
  if (row.kind === 'command') return row.text;
  const lines = row.items.map((item) => el('li', { text: itemText(item) }));
  if (row.penya > 0) lines.push(el('li', { text: `${numberText(row.penya)} penya` }));
  return el('div', {}, `Gave ${row.to}:`, lines.length === 0 ? ' nothing' : el('ul', {}, lines));
}

/** `yyyy-mm-dd`'s midnight in this browser's time, `days` later, as an ISO time; '' when no day is picked. */
function midnight(value, days = 0) {
  const [year, month, day] = value.split('-').map(Number);
  return value === '' ? '' : new Date(year, month - 1, day + days).toISOString();
}

export function eventGmTab() {
  const who = el('select');
  const from = el('input', { type: 'date', value: dayLabel(todayText(-6)) });
  const to = el('input', { type: 'date', value: dayLabel(todayText()) });
  const load = el('button', { type: 'submit', text: 'Show' });
  const message = messageLine();
  const note = el('p', { class: 'small', hidden: true, text: 'Only the newest 500 commands and 500 trades are shown. Pick fewer days for the rest.' });
  const list = el('div');
  const filters = el('form', { class: 'row' }, el('label', {}, 'Event GM', who), el('label', {}, 'From', from), el('label', {}, 'To', to), load);
  const node = el('section', { 'aria-label': 'Event GM' }, el('h2', { text: 'Event GM' }),
    el('div', { class: 'card' },
      el('p', { class: 'sub', text: 'What each Event GM (K) did: their commands, what the server refused them, and every item they gave by trade.' }),
      filters, message.node),
    list, note);

  async function show() {
    message.clear();
    try {
      const answer = await api('eventgm.log', { idPlayer: who.value, from: midnight(from.value), to: midnight(to.value, 1) });
      fill(list, table(['When', 'Kind', 'Detail'], answer.rows.map((r) => [timeText(r.at), r.kind === 'trade' ? 'Trade' : 'Command', detail(r)])));
      note.hidden = !answer.full;
    } catch (error) {
      message.problem(error.message);
    }
  }

  /** The Event GMs now; the one picked before stays picked. */
  async function refresh() {
    message.clear();
    try {
      const { characters } = await api('eventgm.list');
      const before = who.value;
      fill(who, characters.map((c) => el('option', { value: c.idPlayer, text: `${c.name} (${c.account})`, selected: c.idPlayer === before })));
      load.disabled = characters.length === 0;
      if (characters.length > 0) await show();
      else fill(list, el('p', { class: 'small', text: 'No character is an Event GM. Give an account the level Event GM (K) on the Accounts tab.' }));
    } catch (error) {
      message.problem(error.message);
    }
  }

  filters.addEventListener('submit', (event) => { event.preventDefault(); void show(); });
  return { node, show() { void refresh(); } };
}
