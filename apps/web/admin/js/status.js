// The Status tab: a greeting card with the quick numbers, the 7 game servers, the gateway, SQL Server, who is online,
// the online peak (2026-12-03), the character-edit lock line, and the recent panel logins. Refreshes every 30 seconds while shown; those timed
// refreshes are "background", so they do not keep an idle session alive.

import { icon } from './icons.js';
import { recentLogins } from './log.js';
import { backupsView, errorView, serverControls } from './servers.js';
import { api, el, fill, jobName, messageLine, setBadge, table } from './ui.js';

const REFRESH_MS = 30_000;

const state = (up) => el('span', {
  class: up === true ? 'up' : up === false ? 'down' : up === 'unknown' ? 'partial' : up,
  text: up === true ? 'up' : up === false ? 'down' : up === 'unknown' ? 'no answer' : up,
});

/** The lock line, shared with the Characters tab. */
export function lockLine(open, seen) {
  return el('p', { class: open ? 'lock open' : 'lock' }, icon(open ? 'unlock' : 'lock'),
    el('span', { text: open ? 'Database and World stopped: character edits open.' : `Character edits locked: ${seen ?? 'the servers are running'}. Stop the servers first.` }));
}

function greeting() {
  const hour = new Date().getHours();
  const user = document.querySelector('.who')?.textContent || 'admin';
  return `Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${user}`;
}

/** 'Today', 'Yesterday' or the day, of a Manila date ('YYYY-MM-DD') next to today's. */
function dayLabel(date, today) {
  if (date === today) return 'Today';
  const d = new Date(`${date}T00:00:00`);
  const t = new Date(`${today}T00:00:00`);
  if (t.getTime() - d.getTime() === 86_400_000) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** A peak's count and when: the time, or the day and time (`withDay`, the record). */
function peakCell(mark, withDay = false) {
  if (!mark) return '–';
  const at = new Date(mark.at);
  const when = withDay ? at.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return el('span', {}, el('strong', { text: String(mark.count) }), el('span', { class: 'peak-at', text: when }));
}

/**
 * The Online peak card's table: the record, then the last days, newest first. 2026-12-03 (owner: "admin panel peak players
 * only real players no bots"): the real players only (WEB_NOT_COUNTED's bots left out); the home page's number, which has
 * the bots and the shown offset, is not on the panel.
 */
function peakTable(peak) {
  if (!peak) return el('p', { class: 'small', text: 'The peak is not kept by this web service.' });
  if (!peak.record.players) return el('p', { class: 'small', text: 'Nothing counted yet: the count is taken every minute while the game is online.' });
  return table(['Day', 'Real players'], [
    [el('strong', { text: 'Record' }), peakCell(peak.record.players, true)],
    ...peak.days.map((d) => [dayLabel(d.date, peak.today.date), peakCell(d.players)]),
  ]);
}

function statCard(iconName, colour, value, label) {
  return el('div', { class: 'card stat' }, el('div', { class: `stat-icon ${colour}` }, icon(iconName)), el('strong', { text: value }), el('span', { text: label }));
}

/** One line of the "Needs you" card: what waits, and a button that goes there. */
function needRow(kind, text, label, go) {
  return el('div', { class: `need ${kind}` }, el('span', { class: 'need-text', text }), el('button', { type: 'button', class: 'quiet', text: label, onclick: go }));
}

export function statusTab(nav) {
  const hero = el('div');
  // 2026-12-25: what waits for the admin, first on the page
  const needs = el('div', { class: 'card needs' });
  const stats = el('div', { class: 'stats' });
  const servers = el('div');
  const lock = el('div');
  const online = el('div');
  const peaks = el('div');
  const logins = el('div');
  const checked = el('p', { class: 'small' });
  const message = messageLine();
  const refresh = el('button', { type: 'button', class: 'quiet' }, icon('refresh'), ' Refresh');
  // 2026-12-25: the server buttons (a job's end reads the servers again) and the game servers' error files
  const controls = serverControls(() => { void load(true); });
  const errorFiles = errorView();
  const backupFiles = backupsView();
  const backupCard = el('div', { class: 'card' }, el('h3', { text: 'Database backups' }),
    el('p', { class: 'sub', text: 'What the daily backup and "Back up now" made, newest first.' }), backupFiles.node);
  const errorCard = el('div', { class: 'card' }, el('h3', { text: 'Server error files' }),
    el('p', { class: 'sub', text: 'The last lines the game servers wrote to their newest error files.' }), errorFiles.node);
  const node = el('section', { 'aria-label': 'Status' },
    el('h2', { text: 'Status' }),
    hero,
    needs,
    stats,
    el('div', { class: 'grid-2' },
      el('div', { class: 'card' },
        el('div', { class: 'card-head' }, el('div', {}, el('h3', { text: 'Servers' }), el('p', { class: 'sub', text: 'Each port is knocked on; nothing is sent.' })), refresh),
        lock, servers, checked, message.node,
        el('h3', { class: 'control-title', text: 'Server controls' }), controls.node),
      el('div', {},
        el('div', { class: 'card' }, el('h3', { text: 'Online peak' }),
          el('p', { class: 'sub', text: 'Highest number of real players online (no bots), checked every minute.' }), peaks),
        el('div', { class: 'card' }, el('h3', { text: 'Online now' }), el('p', { class: 'sub', text: 'Characters in the game' }), online),
        el('div', { class: 'card' }, el('h3', { text: 'Recent panel logins' }), el('p', { class: 'sub', text: 'Spot a login that was not you' }), logins))),
    backupCard, errorCard);

  let timer = 0;

  /** `background`: a timed refresh, which does not keep an idle session alive. */
  async function load(background = false) {
    message.clear();
    try {
      const s = await api('status', {}, { background });
      const upCount = s.servers.filter((x) => x.up === 'up').length;
      fill(hero, el('div', { class: 'hero' },
        el('span', { class: 'chip', text: 'Server' }),
        el('h2', { text: greeting() }),
        el('p', { text: upCount === s.servers.length ? 'Every game server is up.' : upCount === 0 ? 'The game servers are stopped.' : 'Some game servers are not up.' }),
        el('div', { class: 'hero-stats' },
          el('div', { class: 'hero-stat' }, el('strong', { text: `${upCount}/${s.servers.length}` }), el('span', { text: 'servers up' })),
          el('div', { class: 'hero-stat' }, el('strong', { text: s.players === null ? '–' : String(s.players) }), el('span', { text: 'players online' })),
          el('div', { class: 'hero-stat' }, el('strong', { text: s.peak?.today?.players ? String(s.peak.today.players.count) : '–' }), el('span', { text: 'players peak today' })),
          el('div', { class: 'hero-stat' }, el('strong', { text: s.bots == null ? '–' : String(s.bots) }), el('span', { text: 'bots online' })),
          el('div', { class: 'hero-stat' }, el('strong', { text: s.charactersOpen ? 'Open' : 'Locked' }), el('span', { text: 'character edits' })))));
      fill(stats,
        statCard('server', 'purple', `${upCount}/${s.servers.length}`, 'Game servers up'),
        statCard('players', 'green', s.players === null ? '–' : String(s.players), 'Players online'),
        statCard('database', 'blue', s.sql ? 'Up' : 'Down', 'SQL Server'),
        statCard('gateway', 'amber', s.gateway ? 'Up' : 'Down', 'Gateway'));
      fill(peaks, peakTable(s.peak));
      fill(lock, lockLine(s.charactersOpen, s.lockSeen));
      fill(servers, table(['Server', 'Ports', 'State'], [
        ...s.servers.map((x) => [x.name, x.ports.join(', '), state(x.up)]),
        ['Gateway', '', state(s.gateway)],
        ['SQL Server', '', state(s.sql)],
      ]));
      if (s.online === null) {
        fill(online, el('p', { class: 'small', text: s.stale ? 'The World server is not up: the online flags are stale until it starts.' : 'SQL Server did not answer.' }));
      } else {
        // the players first, then the accounts left out of the counts (bots), marked (the list comes in that order)
        fill(online, table(['Name', 'Lv', 'Account'],
          s.online.map((c) => [c.counted === false ? `${c.name} (bot)` : c.name, c.job === undefined ? String(c.level) : `${c.level} ${jobName(c.job)}`, c.account]), (i) => nav.openCharacter(s.online[i].idPlayer)));
      }
      checked.textContent = `Checked ${new Date().toLocaleTimeString()}.`;
      const recent = await recentLogins(background);
      fill(logins, recent.node);
      // the VIP requests waiting (none when Support / VIP is off)
      const waiting = await api('vip.requests', { status: 'P' }, { background }).then((a) => a.rows.length, () => 0);
      setBadge('VIP', waiting);
      const dayAgo = Date.now() - 86_400_000;
      const failed = recent.rows.filter((r) => r.action !== 'login' && new Date(r.at).getTime() > dayAgo).length;
      const down = s.servers.filter((x) => x.up !== 'up').map((x) => x.name);
      await Promise.all([controls.load(background), errorFiles.load(background), backupFiles.load(background)]);
      const upOf = (name) => s.servers.find((x) => x.name === name)?.up === 'up';
      const rows = [];
      // the World down while the Database server still runs: nobody stopped the servers, so it likely crashed
      if (!upOf('World') && upOf('Database')) rows.push(needRow('problem', 'The World server is down while the others run: it may have crashed. Nobody can play.', 'See error files', () => errorCard.scrollIntoView({ behavior: 'smooth', block: 'start' })));
      setBadge('Watch', s.watchNew ?? 0);
      if (s.watchNew > 0) rows.push(needRow('problem', `${s.watchNew} thing${s.watchNew === 1 ? '' : 's'} the watch found, not looked at yet`, 'Open Watch', () => nav.openTab('Watch')));
      if (backupFiles.warning !== null) rows.push(needRow('problem', backupFiles.warning, 'See backups', () => backupCard.scrollIntoView({ behavior: 'smooth', block: 'start' })));
      if (s.pendingSends > 0) rows.push(needRow('info', `${s.pendingSends} send${s.pendingSends === 1 ? '' : 's'} not yet delivered (each arrives when its character next enters the game)`, 'Open Send', () => nav.openTab('Send')));
      if (waiting > 0) rows.push(needRow('warn', `${waiting} VIP request${waiting === 1 ? '' : 's'} waiting for you to check the payment`, 'Open VIP', () => nav.openTab('VIP')));
      if (failed > 0) rows.push(needRow('problem', `${failed} failed panel login${failed === 1 ? '' : 's'} in the last 24 hours`, 'Open Log', () => nav.openTab('Log')));
      if (down.length > 0 && down.length < s.servers.length) rows.push(needRow('problem', `Not up: ${down.join(', ')}`, 'See servers', () => servers.scrollIntoView({ behavior: 'smooth', block: 'center' })));
      if (upCount === s.servers.length && !s.gateway) rows.push(needRow('problem', 'The gateway is down: players cannot connect from the website', 'See servers', () => servers.scrollIntoView({ behavior: 'smooth', block: 'center' })));
      fill(needs, el('h3', { text: 'Needs you' }), rows.length === 0 ? el('p', { class: 'small', text: 'Nothing is waiting for you.' }) : rows);
    } catch (error) {
      message.problem(error.message);
    }
  }

  refresh.addEventListener('click', () => { void load(); });

  return {
    node,
    show() {
      void load();
      timer = window.setInterval(() => { void load(true); }, REFRESH_MS);
    },
    hide() { window.clearInterval(timer); controls.stop(); },
  };
}
