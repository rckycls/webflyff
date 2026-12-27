// The Economy tab (2026-12-25): the penya in the game, the 20 richest characters, the 20 who gained the most since
// the day before (a dupe or a mistake shows here first), and "Who has an item": every bag, bank, pocket bag, guild
// bank and mail that holds an item. It only reads; a click on a character opens it.
// 2026-12-28 (owner: "include the Perins and Redchip in Watch log and Economy"): the Perins and Red Chips in the
// game, Perins as 100,000,000 penya each in "richest" and in the gains, and who has and who gained Red Chips.

import { itemPick } from './itemPick.js';
import { icon } from './icons.js';
import { api, busy, dayLabel, el, fill, hint, messageLine, numberText, rankTag, table, timeText } from './ui.js';

/** 1,234,567,890 as "1.23 B": the big numbers at a glance; the exact number is the title. */
function short(n) {
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [size, letter] of units) if (n >= size) return `${(n / size).toFixed(n >= size * 100 ? 0 : 2)} ${letter}`;
  return String(n);
}

const PERIN_PENYA = 100_000_000;

function stat(label, value, unit = 'penya') {
  return el('div', { class: 'stat' }, el('strong', { text: short(value), title: `${numberText(value)} ${unit}` }), el('span', { text: label }));
}

export function economyTab(nav) {
  const totals = el('div', { class: 'stats' });
  const read = el('p', { class: 'small' });
  const richest = el('div');
  const gains = el('div');
  const gainsSub = el('p', { class: 'sub' });
  const chipGains = el('div');
  const chipGainsSub = el('p', { class: 'sub' });
  const chipHolders = el('div');
  const message = messageLine();
  const refresh = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Refresh');

  const holders = el('div');
  const holdersMessage = messageLine();
  const find = el('button', { type: 'button', text: 'Find who has it', disabled: true });
  const picker = itemPick(() => { find.disabled = false; fill(holders); }, 'Find item', 'Name or id of an item');

  const node = el('section', { 'aria-label': 'Economy' }, el('h2', { text: 'Economy' }),
    el('div', { class: 'card' }, el('div', { class: 'row spread' }, el('h3', { text: 'Penya, Perins and Red Chips in the game' }), refresh), totals, read, message.node),
    el('div', { class: 'card' }, el('h3', { text: 'Gained the most' }), gainsSub, gains),
    el('div', { class: 'card' }, el('h3', { text: 'Richest characters' }),
      el('p', { class: 'sub', text: 'Penya in bag and bank, and Perins in bag, bank and pocket bags at 100,000,000 penya each' }), richest),
    el('div', { class: 'card' }, el('h3', { text: 'Red Chips' }),
      el('h4', { text: 'Gained the most' }), chipGainsSub, chipGains, el('h4', { text: 'Have the most' }), chipHolders),
    el('div', { class: 'card' }, el('h3', { text: 'Who has an item' }),
      hint('Looks in every bag (worn items too), bank, pocket bag, guild bank and mail. While the servers run, a bag is as the game last saved it, so the last minutes can be missing. Deliveries from the Send tab that were not picked up yet are not counted.'),
      picker.node, el('div', { class: 'row' }, find), holdersMessage.node, holders));

  const who = (r) => [r.name, r.account, String(r.level), rankTag(r.authority)];

  async function load() {
    const e = await api('economy.read', {});
    const penya = e.bagGold + e.bankGold + e.guildGold;
    fill(totals, stat('All penya', penya), stat('In bags', e.bagGold), stat('In banks', e.bankGold), stat('In guild banks', e.guildGold),
      stat('Perins', e.perins, `Perins, worth ${numberText(e.perins * PERIN_PENYA)} penya`), stat('Red Chips', e.chips, 'Red Chips'),
      stat('Penya and Perins', penya + e.perins * PERIN_PENYA));
    read.textContent = `${numberText(e.characters)} characters · read ${timeText(e.readAt)} · Perins and Red Chips are counted in bags, banks, pocket bags, guild banks and mail`;
    const worth = (r) => r.gold + r.bank + r.perins * PERIN_PENYA;
    fill(richest, table(['Name', 'Account', 'Lv', 'Rank', 'Penya', 'Perins', 'Together', 'Red Chips'],
      e.richest.map((r) => [...who(r), el('span', { title: `bag ${numberText(r.gold)}, bank ${numberText(r.bank)}`, text: numberText(r.gold + r.bank) }),
        numberText(r.perins), el('strong', { text: numberText(worth(r)) }), numberText(r.chips)]),
      (i) => nav.openCharacter(e.richest[i].idPlayer)));
    const since = e.comparedDay === null ? '' : `Since ${dayLabel(e.comparedDay)}`;
    const firstDay = 'Starts tomorrow: today is the first day the panel wrote the numbers down.';
    gainsSub.textContent = e.comparedDay === null ? firstDay
      : `${since} (characters with 1,000,000 penya or more)${e.currenciesCompared ? ', Perins counted as 100,000,000 penya each' : ', penya only: Perins are counted from tomorrow'}`;
    fill(gains, e.gains.length === 0 ? el('p', { class: 'small', text: e.comparedDay === null ? '' : 'Nobody gained since then.' })
      : table(['Name', 'Account', 'Lv', 'Rank', 'Gained', 'Now'], e.gains.map((r) => [...who(r), el('strong', { text: `+${numberText(r.now - r.before)}` }),
        el('span', { title: r.perins > 0 || r.perinsBefore > 0 ? `Perins: ${numberText(r.perinsBefore)} then, ${numberText(r.perins)} now` : '', text: numberText(r.now) })]),
        (i) => nav.openCharacter(e.gains[i].idPlayer)));
    chipGainsSub.textContent = e.comparedDay === null ? firstDay : e.currenciesCompared ? since : 'Starts tomorrow: today is the first day the panel wrote the Red Chips down.';
    fill(chipGains, e.chipGains.length === 0 ? el('p', { class: 'small', text: e.currenciesCompared ? 'Nobody gained since then.' : '' })
      : table(['Name', 'Account', 'Lv', 'Rank', 'Gained', 'Now'], e.chipGains.map((r) => [...who(r), el('strong', { text: `+${numberText(r.now - r.before)}` }), numberText(r.now)]),
        (i) => nav.openCharacter(e.chipGains[i].idPlayer)));
    fill(chipHolders, e.chipHolders.length === 0 ? el('p', { class: 'small', text: 'Nobody has a Red Chip.' })
      : table(['Name', 'Account', 'Lv', 'Rank', 'Red Chips'], e.chipHolders.map((r) => [...who(r), numberText(r.now)]),
        (i) => nav.openCharacter(e.chipHolders[i].idPlayer)));
  }

  refresh.addEventListener('click', busy(refresh, message, async () => { await load(); return undefined; }));
  find.addEventListener('click', busy(find, holdersMessage, async () => {
    const item = picker.item;
    if (item === null) return undefined;
    const found = await api('economy.holders', { itemId: item.id });
    fill(holders,
      el('p', { class: 'chosen', text: `${numberText(found.total)} × ${item.name} in the game, with ${found.rows.length} holder${found.rows.length === 1 ? '' : 's'}${found.cutShort ? ' (more than 300 have it in one place: the total is too low)' : found.rows.length >= 300 ? ' (the first 300)' : ''}.` }),
      found.rows.length === 0 ? null : table(['Holder', 'Account', 'Where', 'Count', 'Stacks'],
        found.rows.map((r) => [r.name, r.account ?? '(guild)', r.place, numberText(r.count), String(r.stacks)]),
        (i) => { if (found.rows[i].place !== 'guild bank') nav.openCharacter(found.rows[i].owner); }));
    return undefined;
  }));

  return { node, show() { load().catch((error) => message.problem(error.message)); } };
}
