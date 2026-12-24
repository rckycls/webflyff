// "Send to many" on the Send tab (2026-12-25): one item or an amount of penya to a list of characters, to everyone
// in the game now, or to every VIP account's highest character. First "See who gets it" shows the list and sends
// nothing; then one more yes sends it. The Log has one row for the whole send.

import { itemPick } from './itemPick.js';
import { api, busy, el, fill, hint, messageLine, numberText } from './ui.js';

export function sendManyCard() {
  let item = null;
  /** The body of the last preview, and its count: the send repeats exactly that. */
  let seen = null;

  const target = el('select', {},
    el('option', { value: 'names', text: 'These characters' }),
    el('option', { value: 'online', text: 'Everyone in the game now' }),
    el('option', { value: 'vip', text: 'VIP accounts' }));
  const names = el('textarea', { rows: '4', cols: '32', placeholder: 'One name a line' });
  const namesField = el('label', {}, 'Names', names);
  const vipLevel = el('select', {}, el('option', { value: '0', text: 'Every VIP' }), [1, 2, 3, 4].map((n) => el('option', { value: String(n), text: `VIP ${n} only` })));
  const vipField = el('label', { hidden: true }, 'Tier', vipLevel);
  const kind = el('select', {}, el('option', { value: 'item', text: 'An item' }), el('option', { value: 'penya', text: 'Penya' }));
  const count = el('input', { type: 'number', min: '1', value: '1' });
  const upgrade = el('select', {}, Array.from({ length: 11 }, (_, n) => el('option', { value: String(n), text: `+${n}` })));
  const upgradeField = el('label', { hidden: true }, 'Upgrade', upgrade);
  const amount = el('input', { type: 'number', min: '1', placeholder: 'amount each' });
  const picker = itemPick((i) => {
    item = i;
    count.max = String(i.packMax);
    count.value = '1';
    upgrade.value = '0';
    upgradeField.hidden = !i.upgradable;
    stale();
  }, 'Item for each', 'Name or id of the item');
  const itemPart = el('div', {}, picker.node, el('div', { class: 'row' }, el('label', {}, 'Count each', count), upgradeField));
  const penyaPart = el('div', { class: 'row', hidden: true }, el('label', {}, 'Penya each', amount));
  const preview = el('button', { type: 'button', class: 'quiet', text: 'See who gets it' });
  const send = el('button', { type: 'button', text: 'Send to all of them', disabled: true });
  // the question once more, in place (the panel never opens a browser dialog)
  const yes = el('button', { type: 'button', class: 'danger', text: 'Yes, send' });
  const no = el('button', { type: 'button', class: 'quiet', text: 'Cancel' });
  const question = el('p', { class: 'control-question' });
  const ask = el('div', { class: 'control-ask', hidden: true }, question, el('div', { class: 'row' }, yes, no));
  const list = el('div');
  const message = messageLine();

  /** A changed choice: the list seen is no longer what would be sent. */
  function stale() { seen = null; send.disabled = true; ask.hidden = true; fill(list); }
  for (const input of [target, names, vipLevel, kind, count, upgrade, amount]) input.addEventListener('input', stale);
  target.addEventListener('change', () => { namesField.hidden = target.value !== 'names'; vipField.hidden = target.value !== 'vip'; });
  kind.addEventListener('change', () => { itemPart.hidden = kind.value !== 'item'; penyaPart.hidden = kind.value !== 'penya'; });

  function who() {
    return { target: target.value, ...(target.value === 'names' ? { names: names.value } : {}), ...(target.value === 'vip' ? { vipLevel: Number(vipLevel.value) } : {}) };
  }
  function what() {
    if (kind.value === 'penya') return { kind: 'penya', amount: Number(amount.value) };
    if (item === null) throw new Error('Pick an item first.');
    return { kind: 'item', itemId: item.id, count: Number(count.value), upgrade: item.upgradable ? Number(upgrade.value) : 0 };
  }
  const whatText = () => (kind.value === 'penya' ? `${numberText(Number(amount.value))} penya` : `${numberText(Number(count.value))} × ${item.name}${Number(upgrade.value) > 0 && item.upgradable ? ` +${upgrade.value}` : ''}`);

  preview.addEventListener('click', busy(preview, message, async () => {
    const gift = what();
    const body = who();
    const found = await api('sends.manyPreview', body);
    seen = found.count > 0 && !found.tooMany ? { body: { ...body, ...gift }, count: found.count, text: whatText() } : null;
    send.disabled = seen === null;
    fill(list,
      el('p', { class: 'chosen', text: found.tooMany ? `${numberText(found.count)} characters: that is more than one send takes (500). Narrow it down.`
        : `${numberText(found.count)} character${found.count === 1 ? '' : 's'} would each get ${whatText()}.` }),
      found.missing.length === 0 ? null : el('p', { class: 'message problem', text: `Not found, left out: ${found.missing.slice(0, 30).join(', ')}${found.missing.length > 30 ? '…' : ''}` }),
      found.count === 0 ? null : el('p', { class: 'small many-names', text: found.rows.map((r) => r.name).join(', ') }));
    return undefined;
  }));

  send.addEventListener('click', () => {
    if (seen === null) return;
    question.textContent = `Send ${seen.text} to each of ${numberText(seen.count)} character${seen.count === 1 ? '' : 's'}?`;
    ask.hidden = false;
  });
  no.addEventListener('click', () => { ask.hidden = true; });
  yes.addEventListener('click', busy(yes, message, async () => {
    if (seen === null) return undefined;
    const picked = seen;
    const done = await api('sends.many', { ...picked.body, expect: picked.count }, { write: true });
    stale();
    return `Sent to ${numberText(done.sent)} character${done.sent === 1 ? '' : 's'}.${done.skipped.length > 0 ? ` Skipped (would pass the penya limit): ${done.skipped.join(', ')}.` : ''}`;
  }));

  return el('details', { class: 'card' }, el('summary', { text: 'Send to many' }),
    hint('Each character gets its own delivery, which arrives when it next enters the game. "VIP accounts" sends to the highest-level character of each VIP account. To take one back, open that character on this tab and cancel it in its list.'),
    el('div', { class: 'row' }, el('label', {}, 'Send to', target), vipField, el('label', {}, 'What', kind)),
    namesField, itemPart, penyaPart,
    el('div', { class: 'row' }, preview, send), ask, message.node, list);
}
