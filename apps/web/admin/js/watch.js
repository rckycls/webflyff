// The Watch tab (2026-12-25): what the panel found by itself (it looks every 10 minutes), newest first, each until
// you mark it looked at; and the rules: the limits that raise a finding (0 turns one off) and the items it counts.
// 2026-12-28: Perins count as penya (100,000,000 each) in the gain and in a trade; Red Chips have their own limits.

import { icon } from './icons.js';
import { itemPick } from './itemPick.js';
import { api, busy, el, fill, hint, messageLine, numberText, setBadge, tag, timeText } from './ui.js';

const KINDS = { gain: ['Penya', 'partial'], chips: ['Red Chips', 'partial'], address: ['Address', 'plain'], trade: ['Trade', 'partial'], item: ['Item', 'down'] };

export function watchTab(nav) {
  const list = el('div');
  const message = messageLine();
  const lookNow = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Look now');
  const allSeen = el('button', { type: 'button', class: 'quiet', text: 'Mark all looked at' });

  const gain = el('input', { type: 'number', min: '0', step: '1000000' });
  const perAddress = el('input', { type: 'number', min: '0' });
  const trade = el('input', { type: 'number', min: '0', step: '1000000' });
  const gainChips = el('input', { type: 'number', min: '0' });
  const tradeChips = el('input', { type: 'number', min: '0' });
  /** @type {{ id: number, name: string | null, jump: number }[]} */
  let items = [];
  const itemRows = el('div');
  const jump = el('input', { type: 'number', min: '1', value: '50' });
  const add = el('button', { type: 'button', class: 'quiet', text: 'Watch this item', disabled: true });
  const picker = itemPick(() => { add.disabled = false; }, 'Add an item to count', 'Name or id to watch');
  const save = el('button', { type: 'button', text: 'Save rules' });
  const rulesMessage = messageLine();

  const node = el('section', { 'aria-label': 'Watch' }, el('h2', { text: 'Watch' }),
    el('div', { class: 'card' }, el('h3', { text: 'Found' }),
      el('p', { class: 'sub', text: 'The panel looks every 10 minutes. A finding is a reason to look, not proof.' }),
      el('div', { class: 'row' }, lookNow, allSeen), message.node, list),
    el('div', { class: 'card' }, el('h3', { text: 'Rules' }),
      hint('A limit of 0 turns that rule off. Gains compare a character with the day before: the penya in his bag and bank, with each Perin (bag, bank, pocket bags) counted as 100,000,000 penya; his Red Chips by themselves. Addresses and trades look at the last day. In a trade a Perin also counts as 100,000,000 penya, and what came back in the same currency is taken off first, so Perins sold for penya raise nothing. Watched items are counted once an hour in every bag, bank, pocket bag, guild bank and mail.'),
      el('div', { class: 'row' },
        el('label', {}, 'A character gains this much penya in a day (Perins count)', gain),
        el('label', {}, 'Penya given in one trade (Perins count)', trade),
        el('label', {}, 'Accounts on one address in a day', perAddress)),
      el('div', { class: 'row' },
        el('label', {}, 'A character gains this many Red Chips in a day', gainChips),
        el('label', {}, 'Red Chips given in one trade', tradeChips)),
      el('h4', { text: 'Watched items' }), itemRows,
      picker.node, el('div', { class: 'row' }, el('label', {}, 'Raise when the count grows by', jump), add),
      el('div', { class: 'row' }, save), rulesMessage.node));

  function showItems() {
    fill(itemRows, items.length === 0 ? el('p', { class: 'small', text: 'No item is watched.' })
      : el('table', { class: 'plain' }, el('tbody', {}, items.map((i) => el('tr', {},
        el('td', { text: `${i.name ?? 'item'} (id ${i.id})` }), el('td', { text: `+${numberText(i.jump)} in an hour` }),
        el('td', {}, el('button', { type: 'button', class: 'quiet', text: 'Remove', onclick: () => { items = items.filter((x) => x.id !== i.id); showItems(); } })))))));
  }

  function open(f) {
    if (f.kind === 'item' && f.itemId) nav.openTrail({ itemId: f.itemId });
    else if (f.idPlayer) nav.openTrail({ idPlayer: f.idPlayer });
    else if (f.account) nav.openAccount(f.account);
  }

  function showFindings(findings) {
    const fresh = findings.filter((f) => !f.seen).length;
    setBadge('Watch', fresh);
    allSeen.disabled = fresh === 0;
    fill(list, findings.length === 0 ? el('p', { class: 'small', text: 'Nothing found so far.' })
      : findings.map((f) => {
        const [label, kind] = KINDS[f.kind] ?? ['Other', 'plain'];
        const seen = el('button', { type: 'button', class: 'quiet', text: 'Looked at' });
        seen.addEventListener('click', busy(seen, message, async () => { await api('watch.seen', { key: f.key }, { write: true }); await load(false); return undefined; }));
        return el('div', { class: `finding${f.seen ? ' seen' : ''}` },
          el('div', { class: 'finding-head' }, tag(label, kind), el('span', { class: 'small', text: timeText(f.at) })),
          el('p', { class: 'finding-text', text: f.text }),
          el('div', { class: 'row' }, el('button', { type: 'button', class: 'quiet', text: f.kind === 'address' ? 'Open account' : 'Open trail', onclick: () => open(f) }), f.seen ? null : seen));
      }));
  }

  async function load(withRules = true) {
    const w = await api('watch.read', {});
    if (!w.on) { fill(list, el('p', { class: 'small', text: 'The watch is off.' })); return; }
    showFindings(w.findings);
    if (!withRules) return;
    gain.value = String(w.rules.gainPenya);
    perAddress.value = String(w.rules.accountsPerAddress);
    trade.value = String(w.rules.tradePenya);
    gainChips.value = String(w.rules.gainChips);
    tradeChips.value = String(w.rules.tradeChips);
    items = w.rules.items;
    showItems();
  }

  add.addEventListener('click', () => {
    const item = picker.item;
    const by = Number(jump.value);
    if (item === null || !Number.isInteger(by) || by < 1) { rulesMessage.problem('Pick an item and a jump of 1 or more.'); return; }
    if (items.length >= 20 && !items.some((i) => i.id === item.id)) { rulesMessage.problem('20 items at most.'); return; }
    items = [...items.filter((i) => i.id !== item.id), { id: item.id, name: item.name, jump: by }];
    rulesMessage.clear();
    showItems();
  });
  save.addEventListener('click', busy(save, rulesMessage, async () => {
    await api('watch.save', { rules: { gainPenya: Number(gain.value), accountsPerAddress: Number(perAddress.value), tradePenya: Number(trade.value), gainChips: Number(gainChips.value), tradeChips: Number(tradeChips.value), items: items.map((i) => ({ id: i.id, jump: i.jump })) } }, { write: true });
    return 'Saved.';
  }));
  lookNow.addEventListener('click', busy(lookNow, message, async () => {
    const { found } = await api('watch.now', {}, { write: true });
    await load(false);
    return found === 0 ? 'Looked: nothing new.' : `Looked: ${found} new.`;
  }));
  allSeen.addEventListener('click', busy(allSeen, message, async () => { await api('watch.seen', {}, { write: true }); await load(false); return undefined; }));

  return { node, show() { load().catch((error) => message.problem(error.message)); } };
}
