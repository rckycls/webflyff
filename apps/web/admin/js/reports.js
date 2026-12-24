// The Reports tab (2026-12-25): the last 30 days as bar charts: the most players online each day, the accounts that
// played each day, new accounts each day, when players log in (by hour, last 7 days), and the approved Support / VIP
// requests by month. Bars are SVG rectangles (no styles in the page: the panel's content rule forbids them).

import { icon } from './icons.js';
import { api, busy, el, fill, messageLine, numberText } from './ui.js';

const SVG = 'http://www.w3.org/2000/svg';
const W = 600, H = 150, PAD = 4;

function svgEl(name, attrs) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** `rows`: [{ label, value, note? }]; the first, middle and last labels show under the bars, each bar has a tooltip. */
function bars(rows, unit) {
  if (rows.length === 0) return el('p', { class: 'small', text: 'Nothing to show yet.' });
  const max = Math.max(1, ...rows.map((r) => r.value));
  const step = W / rows.length;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bars', role: 'img', 'aria-label': `${unit}: highest ${numberText(max)}` });
  svg.append(svgEl('line', { x1: 0, y1: H - 0.5, x2: W, y2: H - 0.5, class: 'bars-axis' }));
  rows.forEach((r, i) => {
    const h = Math.max(r.value > 0 ? 2 : 0, Math.round((r.value / max) * (H - 8)));
    const bar = svgEl('rect', { x: i * step + PAD / 2, y: H - h, width: Math.max(1, step - PAD), height: h, rx: 2, class: 'bars-bar' });
    const title = document.createElementNS(SVG, 'title');
    title.textContent = `${r.label}: ${numberText(r.value)} ${unit}${r.note ? ` · ${r.note}` : ''}`;
    bar.append(title);
    svg.append(bar);
  });
  const ends = rows.length > 2 ? [rows[0], rows[Math.floor(rows.length / 2)], rows[rows.length - 1]] : rows;
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  return el('div', { class: 'chart' }, el('p', { class: 'chart-top', text: `Highest ${numberText(max)} · total ${numberText(total)}` }), svg,
    el('div', { class: 'chart-labels' }, ends.map((r) => el('span', { text: r.label }))));
}

/** "20261225" or "2026-12-25" as "Dec 25". */
function dayShort(text) {
  const t = String(text).replace(/-/g, '');
  const d = new Date(Number(t.slice(0, 4)), Number(t.slice(4, 6)) - 1, Number(t.slice(6, 8)));
  return Number.isNaN(d.getTime()) ? String(text) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function card(title, sub, body) {
  return el('div', { class: 'card' }, el('h3', { text: title }), el('p', { class: 'sub', text: sub }), body);
}

const off = (text) => el('p', { class: 'small', text });

export function reportsTab() {
  const body = el('div', { class: 'grid-two' });
  const message = messageLine();
  const refresh = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Refresh');
  const node = el('section', { 'aria-label': 'Reports' },
    el('h2', { text: 'Reports' }), el('div', { class: 'row' }, refresh), message.node, body);

  async function load() {
    const r = await api('reports.read', {});
    const money = (cents) => (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    fill(body,
      card('Most players online', 'Each day\'s highest count of real players (no bots), last 30 days',
        r.peaks === null ? off('Not counted yet.') : bars([...r.peaks].reverse().map((d) => ({ label: dayShort(d.date), value: d.players?.count ?? 0 })), 'players')),
      card('Accounts that played', 'Different accounts that entered the game each day, last 30 days',
        r.activeByDay === null ? off('Needs the newer admin-login.sql on the server.') : bars(r.activeByDay.map((d) => ({ label: dayShort(d.day), value: d.accounts })), 'accounts')),
      card('New accounts', 'Accounts made each day, last 30 days',
        r.newAccounts === null ? off('Needs the newer admin-login.sql on the server.') : bars(r.newAccounts.map((d) => ({ label: dayShort(d.day), value: d.made })), 'accounts')),
      card('When players log in', 'Game logins by hour of the day (the server\'s clock), last 7 days',
        r.sessionsByHour === null ? off('Needs the newer admin-login.sql on the server.')
          : bars(Array.from({ length: 24 }, (_, hour) => ({ label: `${String(hour).padStart(2, '0')}:00`, value: r.sessionsByHour.find((h) => h.hour === hour)?.sessions ?? 0 })), 'logins')),
      card('Support / VIP by month', 'Approved requests, and what the players were asked to pay',
        r.income === null ? off('Support / VIP is off.') : el('div', {},
          bars(r.income.map((m) => ({ label: m.month, value: m.requests, note: `$${money(m.usdCents)} + ₱${money(m.phpCents)}` })), 'requests'),
          el('table', { class: 'plain' }, el('tbody', {}, [...r.income].reverse().slice(0, 6).map((m) => el('tr', {},
            el('td', { text: m.month }), el('td', { text: `${m.requests} approved` }), el('td', { text: `$${money(m.usdCents)}` }), el('td', { text: `₱${money(m.phpCents)}` }))))))));
  }

  refresh.addEventListener('click', busy(refresh, message, async () => { await load(); return undefined; }));
  return { node, show() { load().catch((error) => message.problem(error.message)); } };
}
