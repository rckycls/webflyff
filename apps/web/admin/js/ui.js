// The panel page's shared pieces: building elements (text only, never HTML), calling the panel's API with the session's
// token, the login box, and plain-language messages for the API's error codes.

/**
 * An element with its properties and children. `text` sets textContent; `class` the class; `on<event>` a listener;
 * known properties (value, type, disabled, hidden...) are set as properties, the rest as attributes. Strings become
 * text nodes, so nothing given here is ever read as HTML.
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...any} children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key in node && typeof value !== 'string') /** @type {any} */ (node)[key] = value;
    else if (key === 'value' || key === 'type' || key === 'placeholder' || key === 'name') /** @type {any} */ (node)[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

/** Empties `node` and puts `children` in it. */
export function fill(node, ...children) {
  node.replaceChildren();
  for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : String(child));
}

/** A table with a header row; `rows` are arrays of cells (text or elements). `onRow(i)` makes rows clickable. */
export function table(headers, rows, onRow) {
  return el('div', { class: 'table-box' }, el('table', {},
    el('thead', {}, el('tr', {}, headers.map((h) => el('th', { text: h })))),
    el('tbody', {}, rows.length === 0
      ? el('tr', {}, el('td', { class: 'empty', colspan: String(headers.length), text: 'Nothing found.' }))
      : rows.map((cells, i) => el('tr', onRow ? { class: 'clickable', tabindex: '0', onclick: () => onRow(i), onkeydown: (e) => { if (e.key === 'Enter') onRow(i); } } : {},
        cells.map((c) => el('td', {}, c)))))));
}

/** A small coloured tag: 'up' (green), 'down' (red), 'partial' (amber), 'info' (blue), 'staff' (purple) or 'plain' (grey). */
export function tag(text, kind = 'plain') {
  return el('span', { class: `tag ${kind}`, text });
}

/** Help text behind a small "?" (2026-12-25): closed until it is pressed, so the buttons come first. */
export function hint(text) {
  return el('details', { class: 'hint' }, el('summary', { title: 'What is this?', 'aria-label': 'Help' }, '?'), el('p', { class: 'small', text }));
}

/**
 * A panel that slides in from the right, beside the list (2026-12-25): an account or a character opens in it instead
 * of below the list. Esc and the X close it; `onClose` runs when the admin closes it.
 */
export function drawer(label, onClose) {
  const body = el('div', { class: 'drawer-body' });
  const close = el('button', { type: 'button', class: 'quiet drawer-close', title: 'Close', 'aria-label': 'Close' }, '✕');
  const node = el('aside', { class: 'drawer', 'aria-label': label, hidden: true }, close, body);
  const shut = (told = true) => {
    if (node.hidden) return;
    node.hidden = true;
    if (told) onClose?.();
  };
  close.addEventListener('click', () => shut());
  node.addEventListener('keydown', (event) => { if (event.key === 'Escape') shut(); });
  return {
    node,
    open(...children) {
      const top = node.hidden ? 0 : node.scrollTop;
      fill(body, ...children);
      node.hidden = false;
      node.scrollTop = top;
    },
    /** Closes it without telling `onClose` (the address already changed). */
    close() { shut(false); },
    get isOpen() { return !node.hidden; },
  };
}

/**
 * The lists' quick filters (2026-12-25): a row of buttons, one pressed. `choices` is [value, label] pairs, '' for all;
 * `onPick(value)` runs when another is picked.
 */
export function chips(choices, onPick) {
  let picked = '';
  const buttons = choices.map(([value, label]) => el('button', {
    type: 'button', class: 'quiet chip-button', text: label, 'aria-pressed': String(value === picked),
    onclick: () => {
      if (value === picked) return;
      picked = value;
      for (const [i, b] of buttons.entries()) b.setAttribute('aria-pressed', String(choices[i][0] === picked));
      onPick(value);
    },
  }));
  return { node: el('div', { class: 'row chips', role: 'group', 'aria-label': 'Show' }, buttons), get value() { return picked; } };
}

/** The count badges on the menu's buttons (2026-12-25): panel.js gives the place, the tabs the numbers. */
/** @type {Map<string, HTMLElement>} */
const badges = new Map();
export function badgePlace(name, node) { badges.set(name, node); }
export function setBadge(name, count) {
  const node = badges.get(name);
  if (node === undefined) return;
  node.textContent = count > 99 ? '99+' : String(count);
  node.hidden = !(count > 0);
}

/** The game's job numbers (V15) as names. */
const JOBS = [
  'Vagrant', 'Mercenary', 'Acrobat', 'Assist', 'Magician', 'Puppeteer', 'Knight', 'Blade', 'Jester', 'Ranger', 'Ringmaster', 'Billposter',
  'Psykeeper', 'Elementor', 'Gatekeeper', 'Doppler',
];
const SECOND_JOBS = JOBS.slice(6, 14);
export function jobName(job) {
  if (job >= 16 && job <= 23) return `${SECOND_JOBS[job - 16]} Master`;
  if (job >= 24 && job <= 31) return `${SECOND_JOBS[job - 24]} Hero`;
  return JOBS[job] ?? `Job ${job}`;
}

let csrf = '';
/** @type {() => void} */
let showLogin = () => {};
/** @type {((stale: any) => void)[]} */
const staleListeners = [];

export function setSession(token) { csrf = token; }
export function onSessionLost(fn) { showLogin = fn; }
/** `fn(stale)` after each write whose answer names list pages it made old (2026-11-17, pages.js). */
export function onStale(fn) { staleListeners.push(fn); }

export class ApiError extends Error {
  constructor(status, body) {
    super(problemText(status, body));
    this.status = status;
    this.body = body;
  }
}

/** The plain message for an API answer that is not ok. */
export function problemText(status, body) {
  const error = body?.error;
  if (error === 'invalid') return body.message ?? `Check the ${body.field ?? 'form'}.`;
  if (error === 'locked') return `The servers are running, so character edits are locked (${body.message}). Stop the servers first.`;
  if (error === 'taken') return 'That name is taken.';
  if (error === 'refused') return body.message ?? 'The change was refused.';
  if (error === 'repeat') return 'That was already sent.';
  if (error === 'not_found') return 'Not found. It may have been changed or removed.';
  if (error === 'too_many') return 'Too many tries. Wait and try again.';
  if (error === 'session') return 'Your session ended. Log in again.';
  if (error === 'forbidden') return 'The request was refused. Reload the page.';
  if (error === 'server') return body.message ?? 'The server could not do it. Check the Log tab.';
  if (error === 'unclear') return 'No clear answer from the panel: the change may have been made. Check it (the list here, or the Log tab) before trying again.';
  if (error === 'network') return 'The panel cannot be reached. Check your connection.';
  // 2026-12-09 (bot service): the Bots tab's off / down / wrong secret, in the panel's own words
  if (typeof error === 'string' && error.startsWith('bots-') && typeof body.message === 'string') return body.message;
  return `Something went wrong (${status}).`;
}

/**
 * Calls `POST /api/<name>`. A write carries a new request id, so a second click cannot act twice. A lost session
 * shows the login box (the page keeps what was typed) and throws. `background` marks a timed refresh, which does not
 * count as use for the 30-minute idle logout.
 */
export async function api(name, body = {}, { write = false, background = false } = {}) {
  const payload = write ? { ...body, requestId: crypto.randomUUID() } : body;
  let res;
  try {
    res = await fetch(`/api/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': csrf, ...(background ? { 'X-Admin-Background': '1' } : {}) },
      body: JSON.stringify(payload),
      credentials: 'same-origin',
    });
  } catch {
    // no answer at all: a write may have reached the panel and been done
    throw new ApiError(0, { error: write ? 'unclear' : 'network' });
  }
  const answer = await res.json().catch(() => ({}));
  // a gateway error from Caddy says nothing about whether the panel did it (2026-12-09: the panel's own bots-* answers do)
  const panelSaid = typeof answer?.error === 'string' && answer.error.startsWith('bots-');
  if (write && !panelSaid && (res.status === 502 || res.status === 503 || res.status === 504)) throw new ApiError(res.status, { error: 'unclear' });
  // refused or done, the answer says which list pages the try made old
  if (write && answer && typeof answer.stale === 'object') for (const fn of staleListeners) fn(answer.stale);
  if (res.status === 401) showLogin();
  if (!res.ok) throw new ApiError(res.status, answer);
  return answer;
}

/** A message line under a form: ok (green) or problem (red); empty hides it. */
export function messageLine() {
  const node = el('p', { class: 'message', role: 'status', hidden: true });
  return {
    node,
    ok(text) { node.className = 'message ok'; node.textContent = text; node.hidden = false; },
    problem(text) { node.className = 'message problem'; node.textContent = text; node.hidden = false; },
    clear() { node.hidden = true; node.textContent = ''; },
  };
}

/**
 * Runs `work` once per click: the button is disabled at once (a double click does nothing more) until it ends.
 * Problems go to `message`.
 */
export function busy(button, message, work) {
  return async () => {
    if (button.disabled) return;
    button.disabled = true;
    message.clear();
    try {
      const text = await work();
      if (typeof text === 'string') message.ok(text);
    } catch (error) {
      message.problem(error instanceof Error ? error.message : String(error));
    } finally {
      button.disabled = false;
    }
  };
}

/** The browser's own confirm box: plain and keyboard-friendly. */
export function confirmBox(text) {
  return window.confirm(text);
}

/** `yyyymmdd` for today in this browser's time. */
export function todayText(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** `yyyymmdd` as `yyyy-mm-dd`. */
export function dayLabel(text) {
  return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
}

/** An account's ban state in words. */
export function banText(blockTime) {
  if (blockTime === '99991231') return 'Banned forever';
  if (blockTime && blockTime >= todayText()) return `Banned until ${dayLabel(blockTime)}`;
  return 'Not banned';
}

/**
 * The levels the panel gives, in its order: packages/protocol's SETTABLE_AUTHORITIES and AUTHORITY_TITLES (a test
 * keeps the two the same). 2026-11-19 (VIP perks): no VIP letters here: the website gives and takes them from the VIP
 * list (VIP tab, Give VIP).
 */
export const AUTHORITY_NAMES = {
  F: 'Player', J: 'Helper', K: 'Event GM', L: 'GM 1', M: 'GM 2', N: 'GM 3', O: 'Operator', P: 'Admin',
};

/** VIP 1-4 (A, B, C, E): titles only, a Player in the game; shown, never picked. */
export const VIP_NAMES = { A: 'VIP 1', B: 'VIP 2', C: 'VIP 3', E: 'VIP 4' };

export function authorityName(letter) {
  const name = AUTHORITY_NAMES[letter] ?? VIP_NAMES[letter];
  return name ? `${name} (${letter})` : `Other (${letter})`;
}

/** A rank as a tag: staff purple, VIP gold, a player plain. */
export function rankTag(letter) {
  return tag(authorityName(letter), VIP_NAMES[letter] ? 'partial' : letter === 'F' ? 'plain' : 'staff');
}

/** A ban as a tag: red while it runs, plain otherwise. */
export function banTag(blockTime) {
  const text = banText(blockTime);
  return tag(text, text === 'Not banned' ? 'plain' : 'down');
}

/** A character's state as a tag. */
export function stateTag(c) {
  return c.deleted ? tag('deleted', 'down') : c.online ? tag('online', 'up') : tag('offline', 'plain');
}

/** A Player or VIP letter: an account with one lets each character's own level count. */
export function isPlayerLevel(letter) {
  return letter === 'F' || letter === 'A' || letter === 'B' || letter === 'C' || letter === 'E';
}

/**
 * A select of the levels, `current` picked. A VIP letter shows as Player: VIP comes from the VIP tab, so saving the
 * level gives the account (or character) the player letter and the next VIP check puts the VIP letter back if it is live.
 */
export function levelSelect(current) {
  const picked = VIP_NAMES[current] ? 'F' : current;
  return el('select', {}, Object.entries(AUTHORITY_NAMES).map(([letter, name]) => el('option', { value: letter, text: letter === 'F' && VIP_NAMES[current] ? `${name} (${letter}), now ${VIP_NAMES[current]} from the VIP tab` : `${name} (${letter})`, selected: letter === picked })));
}

/** An ISO time as the browser's local date and time. */
export function timeText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

export function numberText(n) {
  return Number(n).toLocaleString('en-US');
}
