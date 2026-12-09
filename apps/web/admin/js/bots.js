// 2026-12-09 (bot service): the Bots tab. What the bot service says (its control API, through the panel): how many
// bots are in the world against the hour's target, the workers, the day by Philippine hour, every bot, and today's
// log; and the admin's commands: log in / log out / restart (a bot, a region, the hunters), pause and resume, and the
// day's targets. Refreshes every 15 seconds while shown; those refreshes are "background" (no keep-alive for the session).

import { icon } from './icons.js';
import { api, busy, confirmBox, el, fill, messageLine, numberText, table, timeText } from './ui.js';

const REFRESH_MS = 15_000;
const ACTIONS = [['login', 'Log in'], ['logout', 'Log out'], ['restart', 'Restart']];

/** Minutes as "1 h 15 min". */
function minutesText(m) {
  const n = Math.max(0, Math.round(Number(m) || 0));
  return n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 === 0 ? '' : ` ${n % 60} min`}`;
}

/** A bot's state as a coloured tag (the Status tab's). */
function stateTag(state, held) {
  const cls = state === 'online' ? 'up' : state === 'offline' ? 'down' : 'partial';
  return el('span', { class: cls, text: held && state !== 'online' ? `${state} (held)` : state });
}

function number(label, value, extra) {
  return el('div', { class: 'card stat' }, el('strong', extra ?? {}, value), el('span', { text: label }));
}

/** 24 bars, online against the target, by Philippine hour. Sizes through the style object: the panel's CSP refuses style attributes. */
function dayChart(day) {
  const top = Math.max(1, ...day.map((h) => Math.max(h.target, h.online ?? 0)));
  return el('div', { class: 'bots-day', role: 'img', 'aria-label': 'Bots online by hour against the target' },
    day.map((h) => {
      const bar = el('div', { class: 'bar' });
      bar.style.height = `${h.online === null ? 0 : Math.round((h.online / top) * 100)}%`;
      const target = el('div', { class: 'target' });
      target.style.bottom = `${Math.round((h.target / top) * 100)}%`;
      return el('div', { class: 'hour', title: `${h.hour}:00 — target ${h.target}, online ${h.online ?? '–'}` },
        el('div', { class: 'bar-box' }, bar, target),
        el('span', { class: 'hour-label', text: h.hour % 3 === 0 ? String(h.hour) : '' }));
    }));
}

export function botsTab() {
  const message = messageLine();
  const numbers = el('div', { class: 'stats bots-numbers' });
  const workers = el('div');
  const chart = el('div');
  const list = el('div', { class: 'bots-list' });
  const events = el('div', { class: 'bots-events' });
  const checked = el('p', { class: 'small' });
  const refresh = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Refresh');

  // targets
  const peak = el('input', { type: 'number', min: '0', max: '10000', step: '1', 'aria-label': 'Peak' });
  const night = el('input', { type: 'number', min: '0', max: '10000', step: '1', 'aria-label': 'Night' });
  const saveTargets = el('button', { type: 'button', text: 'Save targets' });
  let targetsTyped = false;
  for (const input of [peak, night]) input.addEventListener('input', () => { targetsTyped = true; });

  // pause
  const vendorsToo = el('input', { type: 'checkbox' });
  const pause = el('button', { type: 'button', class: 'quiet', text: 'Pause' });
  const resume = el('button', { type: 'button', class: 'quiet', text: 'Resume' });
  const pausedLine = el('p', { class: 'small' });

  // batches
  const region = el('select', { 'aria-label': 'Region' });
  const regionButtons = ACTIONS.map(([action, label]) => el('button', { type: 'button', class: 'quiet', text: label, 'data-action': action }));
  const hunterButtons = ACTIONS.map(([action, label]) => el('button', { type: 'button', class: 'quiet', text: label, 'data-action': action }));
  const filter = el('input', { type: 'search', placeholder: 'Filter by name' });

  const node = el('section', { 'aria-label': 'Bots' },
    el('h2', { text: 'Bots' }),
    message.node,
    numbers,
    el('div', { class: 'grid-2' },
      el('div', { class: 'card' },
        el('div', { class: 'card-head' }, el('div', {}, el('h3', { text: 'Today' }),
          el('p', { class: 'sub', text: 'Bots in the world each hour (Philippine time); the line is the target.' })), refresh),
        chart, checked),
      el('div', {},
        el('div', { class: 'card' }, el('h3', { text: 'Targets' }),
          el('p', { class: 'sub', text: 'How many bots at the busiest hour and at night. Vendors always stay on.' }),
          el('div', { class: 'row' }, el('label', {}, 'Peak', peak), el('label', {}, 'Night', night), saveTargets)),
        el('div', { class: 'card' }, el('h3', { text: 'Pause' }),
          el('p', { class: 'sub', text: 'Logs the bots out slowly and keeps them out until Resume.' }),
          el('div', { class: 'row' }, el('label', { class: 'inline' }, vendorsToo, 'Vendors too'), pause, resume), pausedLine),
        el('div', { class: 'card' }, el('h3', { text: 'Workers' }), workers))),
    el('div', { class: 'card' },
      el('h3', { text: 'Bots' }),
      el('div', { class: 'row' }, el('label', {}, 'Region', region), ...regionButtons),
      el('div', { class: 'row' }, el('span', { class: 'small bots-hunters', text: 'All hunters:' }), ...hunterButtons),
      el('div', { class: 'row' }, filter),
      list),
    el('div', { class: 'card' }, el('h3', { text: 'Today\'s log' }), el('p', { class: 'sub', text: 'Deaths, stuck bots, bots that left, and the admin\'s commands, newest first.' }), events));

  /** @type {any} */
  let last;
  let timer = 0;

  async function send(body) {
    await api('bots.command', body, { write: true });
    void load(true);
  }

  function showList() {
    if (!last) return;
    const words = filter.value.trim().toLowerCase();
    const bots = last.bots.filter((b) => words === '' || b.name.toLowerCase().includes(words));
    fill(list, table(['Name', 'Level', 'Job', 'Habit', 'State', 'Where', 'Deaths', 'Played', ''],
      bots.map((b) => [
        b.name, String(b.level), b.job, b.habit, stateTag(b.state, b.held),
        b.role ? `${b.region} · ${b.role}` : b.region,
        String(b.deathsToday), minutesText(b.playedMinutes),
        el('div', { class: 'row-actions' }, ACTIONS.map(([action, label]) => {
          const button = el('button', { type: 'button', class: 'quiet', text: label });
          button.addEventListener('click', busy(button, message, async () => {
            await send({ action, accounts: [b.account] });
            return `${label}: ${b.name}.`;
          }));
          return button;
        })),
      ])));
  }

  function show(s) {
    last = s;
    fill(numbers,
      number('Online / target now', `${numberText(s.online)} / ${numberText(s.targetNow)}`, { class: 'bots-online' }),
      number('Entering', numberText(s.entering)),
      number('Bots in all', numberText(s.total)),
      number('Load', `${s.load.cpuPercent}% · ${numberText(s.load.mb)} MB`));
    fill(workers, table(['Worker', 'Regions', 'Online', 'Busy'],
      s.workers.map((w) => [String(w.index), w.regions.join(', '), w.ready ? String(w.online) : el('span', { class: 'partial', text: 'starting' }), `${w.busyPercent}%`])));
    fill(chart, dayChart(s.day));
    pausedLine.textContent = s.paused ? `Paused${s.vendorsToo ? ', vendors too' : ''}.` : 'Running.';
    if (!targetsTyped) { peak.value = String(s.targets.peak); night.value = String(s.targets.night); }
    const regions = [...new Set(s.workers.flatMap((w) => w.regions))];
    if (region.options.length !== regions.length || regions.some((r, i) => region.options[i]?.value !== r)) {
      const picked = region.value;
      fill(region, regions.map((r) => el('option', { value: r, text: r, selected: r === picked })));
    }
    showList();
    fill(events, table(['Time', 'Name', 'Kind', 'Detail'],
      [...s.events].reverse().map((e) => [timeText(e.at), e.name, e.kind, e.detail])));
    checked.textContent = `Checked ${new Date().toLocaleTimeString()}.`;
  }

  /** `background`: a timed refresh, which does not keep an idle session alive. */
  async function load(background = false) {
    try {
      show(await api('bots.status', {}, { background }));
      // the service answers again: its problem line goes (a command's own result line stays)
      if (message.node.classList.contains('problem')) message.clear();
    } catch (error) {
      message.problem(error.message);
    }
  }

  refresh.addEventListener('click', () => { message.clear(); void load(); });
  filter.addEventListener('input', showList);
  saveTargets.addEventListener('click', busy(saveTargets, message, async () => {
    await send({ action: 'targets', peak: Number(peak.value), night: Number(night.value) });
    targetsTyped = false;
    return `Targets saved: peak ${peak.value}, night ${night.value}.`;
  }));
  pause.addEventListener('click', busy(pause, message, async () => {
    if (!confirmBox(vendorsToo.checked ? 'Log every bot out, vendors too, until Resume?' : 'Log the bots out (vendors stay) until Resume?')) return undefined;
    await send({ action: 'pause', vendorsToo: vendorsToo.checked });
    return 'Paused: the bots leave over the next minutes.';
  }));
  resume.addEventListener('click', busy(resume, message, async () => {
    await send({ action: 'resume' });
    return 'Resumed: the bots come back over the next minutes.';
  }));
  const batch = (buttons, what, selector) => {
    for (const button of buttons) {
      const action = button.getAttribute('data-action');
      const label = button.textContent;
      button.addEventListener('click', busy(button, message, async () => {
        const target = what();
        if (target === '') return undefined;
        if (!confirmBox(`${label}: every bot of ${target}?`)) return undefined;
        await send({ action, ...selector() });
        return `${label}: ${target}.`;
      }));
    }
  };
  batch(regionButtons, () => (region.value === '' ? '' : `the region ${region.value}`), () => ({ region: region.value }));
  batch(hunterButtons, () => 'the hunters', () => ({ hunters: true }));

  return {
    node,
    show() {
      void load();
      timer = window.setInterval(() => { void load(true); }, REFRESH_MS);
    },
    hide() { window.clearInterval(timer); },
  };
}
