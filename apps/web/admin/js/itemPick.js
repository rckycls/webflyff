// An item picker (2026-12-25): type a name or an id, pick from the game's item list. Used by "Who has an item" and
// "Send to many"; the Send tab has its own, older one.

import { api, el, fill, numberText } from './ui.js';

const SEARCH_DELAY_MS = 250;

/** `onPick(item)` gets `{ id, name, packMax, upgradable }`. */
export function itemPick(onPick, label = 'Find item', placeholder = 'Item name or id') {
  const query = el('input', { placeholder, size: 24, autocomplete: 'off' });
  const picks = el('div', { class: 'picks' });
  const chosen = el('p', { class: 'small', text: 'No item picked yet.' });
  let timer = 0;
  let item = null;
  query.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const text = query.value.trim();
      if (text === '') { fill(picks); return; }
      api('items.search', { query: text }).then(({ rows }) => {
        fill(picks, rows.length === 0 ? el('p', { class: 'small', text: 'No item found.' })
          : rows.map((i) => el('button', { type: 'button', text: `${i.name} (id ${i.id})`, onclick: () => {
            item = i;
            chosen.textContent = `${i.name}, id ${i.id}: up to ${numberText(i.packMax)} in one stack${i.upgradable ? ', can be upgraded' : ''}.`;
            fill(picks);
            onPick(i);
          } })));
      }).catch((error) => { fill(picks, el('p', { class: 'message problem', text: error.message })); });
    }, SEARCH_DELAY_MS);
  });
  return { node: el('div', {}, el('div', { class: 'row' }, el('label', {}, label, query)), picks, chosen), get item() { return item; } };
}
