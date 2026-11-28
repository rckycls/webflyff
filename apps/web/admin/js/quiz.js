// The Quiz tab (2026-11-28, Quiz Event): the game's Quiz Event runs three times a day (the slots). Settings: the slots,
// the timing, the reward and the bots that join to fill the room. Questions: add, edit, hide and delete (a question
// that was ever asked is hidden, not deleted, so the history keeps it). Categories: the groups of questions.
// History: one row per event, with the reward mails and a button to mail the ones still waiting. Every change goes
// in the Log tab. Without the quiz on the server the tab only says so.

import { itemRow } from './codes.js';
import { api, busy, confirmBox, el, fill, messageLine, numberText, table, timeText } from './ui.js';

const PER_PAGE = 25;
const LETTERS = ['A', 'B', 'C', 'D'];
const STATUS_NAMES = { scheduled: 'Scheduled', open: 'Open', running: 'Running', done: 'Done', cancelled: 'Cancelled', missed: 'Missed' };

/** A number input, with a label. */
function numberInput(label, value, { min, max, step } = {}) {
  const input = el('input', { type: 'number', value: String(value), min: min === undefined ? undefined : String(min), max: max === undefined ? undefined : String(max), step: step === undefined ? undefined : String(step), 'aria-label': label });
  return { input, row: el('label', {}, label, input), value: () => (input.value.trim() === '' ? NaN : Number(input.value)) };
}

function checkbox(label, checked) {
  const input = el('input', { type: 'checkbox', checked: Boolean(checked), 'aria-label': label });
  return { input, row: el('label', { class: 'inline' }, input, ` ${label}`) };
}

/** Prev / Next buttons and "page X of Y" for a list. */
function pager(onPage) {
  const prev = el('button', { type: 'button', class: 'quiet', text: 'Previous' });
  const next = el('button', { type: 'button', class: 'quiet', text: 'Next' });
  const text = el('span', { class: 'small' });
  let page = 1;
  prev.addEventListener('click', () => onPage(page - 1));
  next.addEventListener('click', () => onPage(page + 1));
  return {
    node: el('div', { class: 'row' }, prev, text, next),
    update(current, total) {
      page = current;
      const pages = Math.max(1, Math.ceil(total / PER_PAGE));
      text.textContent = `Page ${current} of ${pages} (${numberText(total)})`;
      prev.disabled = current <= 1;
      next.disabled = current >= pages;
    },
  };
}

function settingsView() {
  const message = messageLine();
  const box = el('div');
  /** @type {any} */
  let loaded = null;

  function slotRow(slot, slots, redraw) {
    const time = el('input', { type: 'time', value: slot.time, 'aria-label': 'Slot time (Manila)' });
    const label = el('input', { maxlength: '40', value: slot.label, 'aria-label': 'Slot name' });
    const text = el('textarea', { rows: '2', maxlength: '300', 'aria-label': 'Announcement text' });
    text.value = slot.announceText;
    const on = el('input', { type: 'checkbox', checked: slot.enabled, 'aria-label': 'Slot on' });
    const remove = el('button', { type: 'button', class: 'danger', text: 'Remove', onclick: () => { slots.splice(slots.indexOf(entry), 1); redraw(); } });
    const entry = { id: slot.id, read: () => ({ id: slot.id, time: time.value, label: label.value.trim(), announceText: text.value.trim(), enabled: on.checked }) };
    entry.node = el('tr', {}, el('td', {}, time), el('td', {}, label), el('td', {}, text), el('td', {}, on), el('td', {}, remove));
    return entry;
  }

  function draw({ settings: s, itemNames }) {
    const enabled = checkbox('The Quiz Event is on', s.enabled);
    const slots = [];
    const slotBody = el('tbody');
    const redraw = () => fill(slotBody, slots.map((x) => x.node));
    for (const slot of s.slots) slots.push(slotRow(slot, slots, redraw));
    const addSlot = el('button', { type: 'button', class: 'quiet', text: 'Add a slot', onclick: () => {
      if (slots.length >= 6) { message.problem('Up to 6 slots.'); return; }
      const id = Math.max(0, ...slots.map((x) => x.id)) + 1;
      slots.push(slotRow({ id, time: '12:00', label: 'New slot', announceText: 'The Quiz Event starts soon.', enabled: true }, slots, redraw));
      redraw();
    } });
    redraw();

    const lead = numberInput('Announce this many minutes before (1-60)', s.announceLeadMin, { min: 1, max: 60 });
    const pre = numberInput('Countdown before the first question, seconds (3-60)', s.preCountdownSec, { min: 3, max: 60 });
    const qsec = numberInput('Seconds per question (5-30)', s.questionSec, { min: 5, max: 30 });
    const per = numberInput('Questions per event (1-20)', s.questionsPerEvent, { min: 1, max: 20 });
    const recent = numberInput('Do not repeat a question from the last N events (0-20)', s.recentEvents, { min: 0, max: 20 });

    const rewardRows = [1, 2, 3, 4, 5, 6].map((n) => itemRow(n, message));
    s.reward.forEach((r, i) => rewardRows[i]?.set(r.itemId, itemNames?.[r.itemId] ?? null, r.count));
    const bound = checkbox("Bound (can't trade)", s.rewardBound);

    const botsOn = checkbox('Bots join the event', s.botsEnabled);
    const botsMin = numberInput('Fewest bots (0-50)', s.botsMin, { min: 0, max: 50 });
    const botsMax = numberInput('Most bots (0-50)', s.botsMax, { min: 0, max: 50 });
    const chance = numberInput('Chance bots join an event, % (0-100)', s.botChance, { min: 0, max: 100 });
    const join = el('select', { 'aria-label': 'When bots join' },
      el('option', { value: 'spread', text: 'Spread over the waiting time', selected: s.botJoin === 'spread' }),
      el('option', { value: 'start', text: 'All at the start', selected: s.botJoin === 'start' }));
    const dMin = numberInput('Bot answer delay, fastest (ms, at least 300)', s.botDelayMinMs, { min: 300 });
    const dMax = numberInput('Bot answer delay, slowest (ms, at most the question time minus 1.5 s)', s.botDelayMaxMs, { min: 300 });
    const botRewards = checkbox('Bots can win the reward', s.botRewards);

    const save = el('button', { type: 'button', text: 'Save settings' });
    save.addEventListener('click', busy(save, message, async () => {
      const reward = rewardRows.map((r) => r.value());
      if (reward.includes('unpicked')) throw new Error('Pick each reward item from the search (or empty its box).');
      const body = {
        enabled: enabled.input.checked, slots: slots.map((x) => x.read()),
        announceLeadMin: lead.value(), preCountdownSec: pre.value(), questionSec: qsec.value(), questionsPerEvent: per.value(), recentEvents: recent.value(),
        reward: reward.filter((r) => r !== null), rewardBound: bound.input.checked,
        botsEnabled: botsOn.input.checked, botsMin: botsMin.value(), botsMax: botsMax.value(), botChance: chance.value(), botJoin: join.value,
        botDelayMinMs: dMin.value(), botDelayMaxMs: dMax.value(), botRewards: botRewards.input.checked,
      };
      await api('quiz.save', { settings: body }, { write: true });
      return 'Saved. The next event uses these settings.';
    }));

    fill(box,
      el('div', { class: 'card' }, enabled.row,
        el('p', { class: 'small', text: 'Slot times are Manila time. A change counts from the next event; an event already open keeps what it started with.' }),
        el('div', { class: 'table-box' }, el('table', {},
          el('thead', {}, el('tr', {}, ['Time (Manila)', 'Name', 'Announcement', 'On', ''].map((h) => el('th', { text: h })))), slotBody)),
        addSlot),
      el('div', { class: 'card' }, el('h3', { text: 'Timing' }), el('div', { class: 'row' }, lead.row, pre.row, qsec.row, per.row, recent.row)),
      el('div', { class: 'card' }, el('h3', { text: 'Reward' }),
        el('p', { class: 'small', text: 'The winners each get these items by in-game mail (up to 6 stacks).' }),
        el('div', { class: 'table-box' }, el('table', {}, el('thead', {}, el('tr', {}, ['', 'Item', 'Count'].map((h) => el('th', { text: h })))), el('tbody', {}, rewardRows.map((r) => r.node)))),
        bound.row),
      el('div', { class: 'card' }, el('h3', { text: 'Bots' }),
        el('p', { class: 'small', text: 'Bots fill the room so a quiz with few players still feels alive. Bots have no character, so a bot reward is only counted, never mailed.' }),
        el('div', { class: 'row' }, botsOn.row, botsMin.row, botsMax.row, chance.row, el('label', {}, 'When they join ', join)),
        el('div', { class: 'row' }, dMin.row, dMax.row, botRewards.row)),
      save, message.node);
  }

  async function load() {
    message.clear();
    try {
      loaded = await api('quiz.get', {});
      draw(loaded);
    } catch (error) {
      message.problem(error.message);
    }
  }
  return { node: el('div', { class: 'quiz-view' }, box), show: load };
}

function questionsView(shared) {
  const message = messageLine();
  const list = el('div');
  const search = el('input', { placeholder: 'Search the question', maxlength: '100', 'aria-label': 'Search' });
  const category = el('select', { 'aria-label': 'Category' });
  const showDeleted = el('input', { type: 'checkbox', 'aria-label': 'Show deleted' });
  const form = el('div');
  let page = 1;
  const pg = pager((n) => { page = n; void load(); });
  /** @type {any[]} */
  let cats = [];

  const catName = (id) => cats.find((c) => c.id === id)?.name ?? `#${id}`;

  function editor(q) {
    const cat = el('select', { 'aria-label': 'Category of the question' }, cats.map((c) => el('option', { value: String(c.id), text: c.name, selected: c.id === (q?.categoryId ?? cats[0]?.id) })));
    const text = el('textarea', { rows: '2', maxlength: '200', 'aria-label': 'Question' });
    text.value = q?.text ?? '';
    const choices = [0, 1, 2, 3].map((i) => el('input', { maxlength: '60', value: q?.choices[i] ?? '', 'aria-label': `Choice ${LETTERS[i]}` }));
    const right = el('select', { 'aria-label': 'Right answer' }, LETTERS.map((l, i) => el('option', { value: String(i), text: l, selected: i === (q?.right ?? 0) })));
    const why = el('textarea', { rows: '2', maxlength: '300', 'aria-label': 'Explanation' });
    why.value = q?.explanation ?? '';
    const on = checkbox('On (can be asked)', q?.enabled ?? true);
    const msg = messageLine();
    const save = el('button', { type: 'button', text: q ? 'Save the question' : 'Add the question' });
    save.addEventListener('click', busy(save, msg, async () => {
      const body = {
        ...(q ? { id: q.id } : {}), categoryId: Number(cat.value), text: text.value.trim(), choices: choices.map((c) => c.value.trim()),
        right: Number(right.value), explanation: why.value.trim(), enabled: on.input.checked,
      };
      await api('quiz.saveQuestion', body, { write: true });
      fill(form);
      void load();
      return undefined;
    }));
    const cancel = el('button', { type: 'button', class: 'quiet', text: 'Cancel', onclick: () => fill(form) });
    return el('div', { class: 'card' }, el('h3', { text: q ? `Edit question ${q.id}` : 'New question' }),
      el('div', { class: 'row' }, el('label', {}, 'Category ', cat)),
      el('label', { class: 'block' }, 'Question ', text),
      choices.map((c, i) => el('div', { class: 'row' }, el('label', {}, `Choice ${LETTERS[i]} `, c))),
      el('div', { class: 'row' }, el('label', {}, 'Right answer ', right), on.row),
      el('label', { class: 'block' }, 'Explanation (shown after the answer) ', why),
      save, ' ', cancel, msg.node);
  }

  async function load() {
    message.clear();
    try {
      if (cats.length === 0 || shared.dirty) { cats = (await api('quiz.categories', {})).rows; shared.dirty = false; refreshCategories(); }
      const body = { page, ...(search.value.trim() === '' ? {} : { search: search.value.trim() }), ...(category.value === '' ? {} : { categoryId: Number(category.value) }), showDeleted: showDeleted.checked };
      const { rows, total } = await api('quiz.questions', body);
      pg.update(page, total);
      fill(list, table(['Question', 'Category', 'Right', 'Uses', 'Last used', 'State', ''], rows.map((q) => [
        q.text, catName(q.categoryId), `${LETTERS[q.right]}: ${q.choices[q.right]}`, String(q.uses), q.lastUsedAt === null ? 'never' : timeText(new Date(q.lastUsedAt).toISOString()),
        q.deleted ? 'Deleted (hidden)' : q.enabled ? 'On' : 'Off',
        q.deleted ? '' : el('span', { class: 'vip-actions' },
          el('button', { type: 'button', class: 'quiet', text: 'Edit', onclick: () => { fill(form, editor(q)); form.scrollIntoView(); } }),
          el('button', { type: 'button', class: 'danger', text: 'Delete', onclick: () => void remove(q) })),
      ])));
    } catch (error) {
      message.problem(error.message);
    }
  }

  async function remove(q) {
    if (!confirmBox(`Delete this question?\n\n${q.text}\n\nOne that was ever asked is only hidden (the history keeps it); a new one is deleted for good.`)) return;
    try {
      const done = await api('quiz.deleteQuestion', { id: q.id }, { write: true });
      await load();
      message.ok(done.result === 'hidden' ? 'Hidden: it was asked before, so it is kept for the history (tick "Show deleted" to see it).' : 'Deleted.');
    } catch (error) {
      message.problem(error.message);
    }
  }

  function refreshCategories() {
    const picked = category.value;
    fill(category, el('option', { value: '', text: 'All categories' }), cats.map((c) => el('option', { value: String(c.id), text: c.name, selected: String(c.id) === picked })));
  }

  const go = el('button', { type: 'button', text: 'Search', onclick: () => { page = 1; void load(); } });
  const add = el('button', { type: 'button', class: 'quiet', text: 'New question', onclick: () => fill(form, editor(null)) });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { page = 1; void load(); } });
  return {
    node: el('div', { class: 'quiz-view' }, el('div', { class: 'row' }, el('label', {}, 'Search ', search), el('label', {}, 'Category ', category),
      el('label', { class: 'inline' }, showDeleted, ' Show deleted'), go, add), form, message.node, list, pg.node),
    show: () => { page = 1; return load(); },
  };
}

function categoriesView(shared) {
  const message = messageLine();
  const list = el('div');

  function row(c) {
    const name = el('input', { maxlength: '60', value: c?.name ?? '', placeholder: 'New category', 'aria-label': 'Category name' });
    const on = el('input', { type: 'checkbox', checked: c?.enabled ?? true, 'aria-label': 'Category on' });
    const save = el('button', { type: 'button', class: 'quiet', text: c ? 'Save' : 'Add' });
    save.addEventListener('click', busy(save, message, async () => {
      await api('quiz.saveCategory', { ...(c ? { id: c.id } : {}), name: name.value.trim(), enabled: on.checked }, { write: true });
      shared.dirty = true;
      void load();
      return c ? 'Saved.' : 'Added.';
    }));
    return [name, c ? String(c.questions) : '', on, save];
  }

  async function load() {
    message.clear();
    try {
      const { rows } = await api('quiz.categories', {});
      fill(list, table(['Name', 'Questions', 'On', ''], [...rows.map(row), row(null)]));
    } catch (error) {
      message.problem(error.message);
    }
  }
  return {
    node: el('div', { class: 'quiz-view' }, el('p', { class: 'small', text: 'A category that is off is not asked at all.' }), message.node, list),
    show: load,
  };
}

function historyView() {
  const message = messageLine();
  const list = el('div');
  let page = 1;
  const pg = pager((n) => { page = n; void load(); });
  const retry = el('button', { type: 'button', text: 'Retry reward mails' });
  retry.addEventListener('click', busy(retry, message, async () => {
    const done = await api('quiz.retryRewards', {}, { write: true });
    void load();
    return done.busy ? 'The mails are already being sent. Try again in a minute.' : `Sent ${done.sent} reward mail${done.sent === 1 ? '' : 's'}.`;
  }));

  async function load() {
    try {
      const { rows, total } = await api('quiz.events', { page });
      pg.update(page, total);
      fill(list, table(['Event', 'Status', 'Started', 'Ended', 'Humans', 'Bots', 'Out', 'Human winners', 'Bot winners', 'Rewards sent', 'Waiting', 'Failed'], rows.map((e) => {
        const c = e.counts;
        return [
          `${e.date} ${e.label} (${e.time})`, `${STATUS_NAMES[e.status] ?? e.status}${e.reason ? ` (${e.reason})` : ''}`,
          e.startedAt === null ? '' : timeText(new Date(e.startedAt).toISOString()), e.endedAt === null ? '' : timeText(new Date(e.endedAt).toISOString()),
          c ? String(c.humans) : '', c ? String(c.bots) : '', c ? String(c.humansOut + c.botsOut) : '',
          c ? String(c.humanWinners) : '', c ? String(c.botWinners) : '', String(e.rewardsSent), String(e.rewardsWaiting), String(e.rewardsFailed),
        ];
      })));
    } catch (error) {
      message.problem(error.message);
    }
  }
  return {
    node: el('div', { class: 'quiz-view' }, el('div', { class: 'row' }, retry),
      el('p', { class: 'small', text: 'Newest first. Out = players and bots that answered wrong or ran out of time. A bot winner is counted but never mailed. A waiting or failed reward is retried with the button.' }),
      message.node, list, pg.node),
    show: () => { page = 1; message.clear(); return load(); },
  };
}

export function quizTab() {
  const shared = { dirty: false };
  const views = { Settings: settingsView(), Questions: questionsView(shared), Categories: categoriesView(shared), History: historyView() };
  let current = 'Settings';
  const buttons = Object.keys(views).map((name) => el('button', { type: 'button', class: 'quiet', text: name, 'aria-pressed': String(name === current), onclick: () => pick(name) }));
  const box = el('div');
  const note = el('p', { class: 'small', text: 'Quiz is off on this server.', hidden: true });
  const body = el('div');

  function pick(name) {
    current = name;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.textContent === name));
    for (const [n, v] of Object.entries(views)) v.node.hidden = n !== name;
    void views[name].show();
  }

  for (const v of Object.values(views)) box.append(v.node);
  body.append(el('div', { class: 'row vip-views' }, buttons), box);
  const node = el('section', { 'aria-label': 'Quiz' }, el('h2', { text: 'Quiz Event' }), note, body);
  return {
    node,
    async show() {
      try {
        await api('quiz.categories', {});
        note.hidden = true;
        body.hidden = false;
        pick(current);
      } catch (error) {
        const off = error.status === 503;
        note.hidden = !off;
        body.hidden = off;
        if (!off) { note.textContent = error.message; note.hidden = false; }
      }
    },
  };
}
