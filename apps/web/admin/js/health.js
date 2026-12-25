// The Health tab (2026-12-25, diagnostics): what the game itself reported from the players' devices: how the last run
// of each page ended, why players dropped and how fast they came back, the frame rate by graphics step, and the errors.
// Reading only. The gateway's own log answers the network side: `npm run gateway:log-report -- <gateway.log>`.

import { icon } from './icons.js';
import { api, busy, el, fill, hint, messageLine, numberText, table } from './ui.js';

const RANGES = [[24, 'Last 24 hours'], [72, 'Last 3 days'], [168, 'Last 7 days']];

function card(title, sub, ...body) {
  return el('div', { class: 'card' }, el('h3', { text: title }), el('p', { class: 'sub', text: sub }), body);
}
const none = (text) => el('p', { class: 'small', text });
const strongIf = (n) => (n > 0 ? el('strong', { text: numberText(n) }) : '0');

export function healthTab() {
  const body = el('div', { class: 'grid-two' });
  const top = el('p', { class: 'small' });
  const message = messageLine();
  const range = el('select', { 'aria-label': 'Time range' }, RANGES.map(([hours, text]) => el('option', { value: String(hours), text })));
  const refresh = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Refresh');
  const node = el('section', { 'aria-label': 'Health' },
    el('h2', { text: 'Health' }), el('div', { class: 'row' }, range, refresh), message.node, top, body);

  async function load() {
    const r = await api('health.read', { hours: Number(range.value) });
    if (r.off) {
      top.textContent = '';
      fill(body, card('Not kept', 'The website service runs without a sign-ups file, so it has nowhere to keep the reports.'));
      return;
    }
    top.textContent = `${numberText(r.reports)} reports from ${numberText(r.pages)} game pages, ${numberText(r.accounts)} accounts, `
      + `${numberText(r.playHours)} hours in the world.`;
    const runs = r.lastRuns;
    fill(body,
      card('Why players dropped', r.dropsPerPlayHour === null ? 'What the game showed when the world ended by itself'
        : `What the game showed when the world ended by itself: ${r.dropsPerPlayHour} drops per hour played`,
      r.drops.length === 0 ? none('No drops reported.')
        : table(['Message', 'Drops', 'Page hidden', 'No network'], r.drops.map((d) => [d.text, numberText(d.count), numberText(d.hidden), numberText(d.offline)])),
      el('p', { class: 'small', text: r.back.count === 0 ? 'None came back by itself yet.'
        : `${numberText(r.back.count)} came back by themselves, in about ${r.back.medianSeconds} s.` }),
      r.failedEntries.length === 0 ? null : el('div', {}, el('h4', { text: 'Could not enter the world' }),
        table(['Message', 'Times'], r.failedEntries.map((d) => [d.text, numberText(d.count)]))),
      hint('Page hidden: the game was in the background when it dropped or less than 30 seconds before (screen locked, another app). No network: the device itself said it had no connection. Both point at the phone or the network, not at the game.')),
      card('How the run before ended', 'Each new game page says how the one before it ended',
        table(['Ended', 'Pages'], [
          ['Closed or left normally', numberText(runs.clean)],
          ['On screen, with no goodbye (crash, freeze, out of memory)', strongIf(runs.shown)],
          ['In the background (the phone took it back, or swiped away)', numberText(runs.hidden)],
          ['The browser closed the hidden tab to save memory', strongIf(runs.discarded)],
          ['First visit', numberText(runs.first)],
        ])),
      card('Frame rate by graphics step', 'Frames per second while in the world; the minutes a world loads in are left out',
        r.fps.length === 0 ? none('No frame rate reported yet. The game sends one every five minutes.')
          : table(['Graphics', 'On', 'Pages', 'Minutes', 'FPS', 'Slow frames', 'Freezes / hour'],
            r.fps.map((f) => [f.step, f.kind, numberText(f.pages), numberText(f.minutes), f.fps, `${f.slowPercent}%`, f.freezesPerHour])),
        hint('Slow frames: took over 50 ms (under 20 a second). Freezes: the picture stopped for a second or more.')),
      card('By device', 'Browser and system, as the website saw them',
        r.devices.length === 0 ? none('Nothing reported yet.')
          : table(['Device', 'Pages', 'Drops', 'Bad endings'], r.devices.map((d) => [d.dev, numberText(d.pages), numberText(d.drops), strongIf(d.badEnds)]))),
      card('By graphics chip', 'Bad endings first: a run in the world that ended with no goodbye',
        r.gpus.length === 0 ? none('Nothing reported yet.')
          : table(['Graphics chip', 'Pages', 'Bad endings', 'Drops', 'FPS', 'Minutes'],
            r.gpus.map((g) => [g.gpu, numberText(g.pages), strongIf(g.badEnds), numberText(g.drops), g.fps === null ? '-' : g.fps, numberText(g.minutes)]))),
      card('Errors', 'What the game caught on the players\' devices, most pages first',
        r.errors.length === 0 ? none('No errors reported.')
          : table(['Message', 'Times', 'Pages'], r.errors.map((e) => [e.text, numberText(e.count), numberText(e.pages)]))));
  }

  const reload = busy(refresh, message, async () => { await load(); return undefined; });
  refresh.addEventListener('click', reload);
  range.addEventListener('change', reload);
  return { node, show() { load().catch((error) => message.problem(error.message)); } };
}
