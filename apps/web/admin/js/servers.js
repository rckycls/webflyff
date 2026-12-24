// The Status tab's server buttons and error view (2026-12-25). The buttons run the server's own scripts: start, safe
// stop (everyone's play saved first), restart, a database backup now, maintenance on and off. Each asks once more in
// place and for a new code from the authenticator app (the code that logged in does not work again). While a job
// runs its last lines show, read again every 3 seconds. The error view shows the game servers' newest error files.

import { api, busy, el, fill, messageLine, tag, timeText } from './ui.js';

const POLL_MS = 3000;

/** Each job: its button, what the question says, and its words while it runs. */
const JOBS = {
  start: { label: 'Start', doing: 'Starting the servers', ask: 'Start the game servers? Servers already running are left alone.' },
  stop: { label: 'Safe stop', doing: 'Stopping the servers', danger: true, ask: 'Stop the game servers? Every player is logged out and saved first; nobody can play until you start them again.' },
  restart: { label: 'Restart', doing: 'Restarting the servers', danger: true, ask: 'Restart the game servers? Every player is logged out and saved, then the servers start again (a few minutes).' },
  backup: { label: 'Back up now', doing: 'Backing up the databases', ask: 'Back up the four game databases now? The game keeps running.' },
  maintenanceOn: { label: 'Maintenance on', doing: 'Turning maintenance on', danger: true, ask: 'Close the game for maintenance? Only the allowed accounts can log in; players already in the game stay until the servers stop.' },
  maintenanceOff: { label: 'Maintenance off', doing: 'Turning maintenance off', ask: 'Open the game to everyone again?' },
};

/** `onDone` runs when a job ends, so the Status tab reads the servers again. */
export function serverControls(onDone) {
  const buttons = el('div', { class: 'row control-buttons' });
  const ask = el('div', { class: 'control-ask', hidden: true });
  const progress = el('div');
  const message = messageLine();
  const node = el('div', { class: 'controls' }, buttons, ask, message.node, progress);
  let timer = 0;
  let wasRunning = false;

  function jobLine(record, running) {
    const job = JOBS[record.job] ?? { label: record.job, doing: record.job };
    const head = running
      ? el('p', { class: 'control-head' }, tag('running', 'partial'), ` ${job.doing}… started ${timeText(record.startedAt)} by ${record.by}`)
      : el('p', { class: 'control-head' }, record.code === 0 ? tag('done', 'up') : tag('failed', 'down'),
        ` ${job.label}: ended ${timeText(record.endedAt)}${record.code === 0 ? '' : ` (exit code ${record.code ?? 'none'})`}`);
    const lines = el('pre', { class: 'control-lines', text: record.lines.slice(running ? -14 : -8).join('\n') });
    return running ? [head, lines] : el('details', { class: 'control-last', open: record.code !== 0 }, el('summary', {}, head), lines);
  }

  function showAsk(name) {
    const job = JOBS[name];
    const code = el('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', size: 8, placeholder: '6 digits', 'aria-label': 'Code from your authenticator app' });
    const yes = el('button', { type: 'submit', class: job.danger ? 'danger' : undefined, text: `Yes, ${job.label.toLowerCase()}` });
    const no = el('button', { type: 'button', class: 'quiet', text: 'Cancel', onclick: () => { ask.hidden = true; } });
    const form = el('form', { class: 'row' }, el('label', {}, 'New code from your authenticator app', code), yes, no);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void busy(yes, message, async () => {
        await api('servers.run', { job: name, code: code.value.trim() }, { write: true });
        ask.hidden = true;
        await load();
        return undefined;
      })();
    });
    fill(ask, el('p', { class: 'control-question', text: job.ask }), form);
    ask.hidden = false;
    message.clear();
    code.focus();
  }

  function render(s) {
    if (!s.on) {
      fill(buttons, el('p', { class: 'small', text: 'The server buttons are off: add "gameDir" (the game\'s folder, like C:\\\\FlyFF) to the admin section of web.config.json, then restart the web service.' }));
      fill(progress);
      return;
    }
    const busyNow = s.running !== null;
    const names = ['start', 'stop', 'restart', 'backup', s.maintenance === true ? 'maintenanceOff' : 'maintenanceOn'];
    fill(buttons, names.map((name) => el('button', {
      type: 'button', class: JOBS[name].danger ? 'danger' : 'quiet', text: JOBS[name].label, disabled: busyNow, onclick: () => showAsk(name),
    })), s.maintenance === true ? tag('Maintenance is on', 'partial') : null);
    if (busyNow) ask.hidden = true;
    fill(progress, busyNow ? jobLine(s.running, true) : s.last ? jobLine(s.last, false) : null);
  }

  async function load(background = false) {
    try {
      const s = await api('servers.state', {}, { background });
      render(s);
      window.clearTimeout(timer);
      if (s.running !== null) timer = window.setTimeout(() => { void load(true); }, POLL_MS);
      if (wasRunning && s.running === null) onDone();
      wasRunning = s.running !== null;
    } catch (error) {
      message.problem(error.message);
    }
  }

  return { node, load, stop() { window.clearTimeout(timer); } };
}

/** The game servers' newest error files, newest first. */
export function errorView() {
  const node = el('div', { class: 'errors' });
  /** The newest file's time, for the "Needs you" card. */
  let newest = null;
  async function load(background = false) {
    try {
      const { on, logs } = await api('servers.errors', {}, { background });
      newest = logs[0]?.modifiedAt ?? null;
      if (!on) { fill(node, el('p', { class: 'small', text: 'Off: add "gameDir" to the admin section of web.config.json.' })); return; }
      fill(node, logs.length === 0 ? el('p', { class: 'small', text: 'No error files.' })
        : logs.map((log, i) => el('details', { class: 'error-file', open: i === 0 },
          el('summary', {}, el('strong', { text: log.file }), el('span', { class: 'small', text: ` · last written ${timeText(log.modifiedAt)}` })),
          el('pre', { class: 'control-lines', text: log.lines.join('\n') }))));
    } catch (error) {
      fill(node, el('p', { class: 'message problem', text: error.message }));
    }
  }
  return { node, load, get newest() { return newest; } };
}

const BACKUP_OLD_MS = 26 * 3_600_000;

function sizeText(bytes) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** The database backups' folders (2026-12-25). `warning` is the "Needs you" line: none, or the newest is over 26 hours old. */
export function backupsView() {
  const node = el('div', { class: 'backups' });
  let warning = null;
  async function load(background = false) {
    try {
      const { on, rows } = await api('servers.backups', {}, { background });
      warning = null;
      if (!on) { fill(node, el('p', { class: 'small', text: 'Off: add "backupDir" (like C:\\\\flyff-backups) to the admin section of web.config.json.' })); return; }
      if (rows.length === 0) { warning = 'There is no database backup yet.'; fill(node, el('p', { class: 'small', text: 'No backups found.' })); return; }
      const age = Date.now() - Date.parse(rows[0].at);
      if (age > BACKUP_OLD_MS) warning = `The newest database backup is ${Math.floor(age / 3_600_000)} hours old: the daily backup may have stopped.`;
      fill(node, el('table', { class: 'plain' }, el('tbody', {}, rows.slice(0, 8).map((r, i) => el('tr', {},
        el('td', {}, el('strong', { text: r.name }), i === 0 ? tag(age > BACKUP_OLD_MS ? 'old' : 'newest', age > BACKUP_OLD_MS ? 'down' : 'up') : null),
        el('td', { text: timeText(r.at) }), el('td', { text: `${r.files} file${r.files === 1 ? '' : 's'}` }), el('td', { text: sizeText(r.bytes) }))))),
        rows.length > 8 ? el('p', { class: 'small', text: `and ${rows.length - 8} older` }) : null);
    } catch (error) {
      fill(node, el('p', { class: 'message problem', text: error.message }));
    }
  }
  return { node, load, get warning() { return warning; } };
}
