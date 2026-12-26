// custom (owner 2026-12-26): the History tab of the Arena 6v6 window: the player's own past matches, ranked and unranked,
// the newest first, as the World's Database keeps them (ARENA_HISTORY, a page at a time).
//
//   the list    All / Ranked / Unranked above it; a line a match: Ranked or Unranked, the result, K / D / A, the score
//               (the own team first), how long it took, when (the player's own clock), and a ranked match's rank change.
//               "More" at the end asks for the page before the rows shown, while the World says there are older ones.
//   a match     a press on a line asks for its players (ARENA_HISTORY_MATCH): both teams side by side, each player's class,
//               level, name and K / D / A, "Left" by one who left; Back returns to the list.
//
// Opening the tab and changing the filter ask for the first page anew. Which page is taken and which is dropped (another
// filter's, an older request's) is arenaLobbyModel.ts's `historyTake`.

import type { ArenaHistory, ArenaHistoryAsk, ArenaHistoryFilter, ArenaHistoryMatch, ArenaHistoryPlayer, ArenaHistoryRow } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { sixFrameButton } from '../hud/radio';
import type { RadioButton } from '../hud/radio';
import { stretchedEditTiles } from '../hud/tiles';
import { arenaJobIcons } from './arenaLobbies';
import {
  HISTORY_FILTERS, NO_HISTORY, historyEmptyText, historyFirst, historyNext, historyRowModel, historyTake, historyTeams, kdaText,
} from './arenaLobbyModel';
import type { HistoryPages } from './arenaLobbyModel';

export interface ArenaHistoryHost {
  /** A page, or one match, asked of the World. */
  ask(ask: ArenaHistoryAsk): void;
  jobName(job: number): string;
}

const COLUMNS = ['Match', 'Result', 'K / D / A', 'Score', 'Time', 'Played', 'Rank'];

export class ArenaHistoryView {
  readonly element: HTMLElement;
  private pages: HistoryPages = NO_HISTORY;
  /** The match opened: its line, and its players once they have come. */
  private opened: { row: ArenaHistoryRow; match: ArenaHistoryMatch | null } | null = null;
  private readonly filters: Array<{ filter: ArenaHistoryFilter; radio: RadioButton }>;
  private readonly list: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly detail: HTMLElement;

  constructor(private readonly art: UiArt, private readonly host: ArenaHistoryHost, private readonly doc: Document = document) {
    this.filters = HISTORY_FILTERS.map(({ filter, word }) => {
      const radio = sixFrameButton(doc, art, 'ButtRadio.bmp', 14, { left: 0, top: 0, width: word.length * 8 + 22, height: 20 },
        { role: 'radio', name: word, label: word }, () => this.first(filter));
      radio.element.dataset.arena = `history-${filter}`;
      return { filter, radio };
    });
    const pick = this.el('div', 'arena-history-filter', this.el('span', '', 'Show'), ...this.filters.map(({ radio }) => radio.element));
    pick.setAttribute('role', 'radiogroup');
    pick.setAttribute('aria-label', 'Matches shown');
    this.rows = this.el('div', 'arena-history-rows');
    this.list = this.el('div', 'arena-history-list', pick,
      this.el('div', 'arena-history-head arena-history-columns', ...COLUMNS.map((word) => this.el('span', '', word))),
      this.el('div', 'arena-box', stretchedEditTiles(doc, art), this.rows));
    this.detail = this.el('div', 'arena-history-detail');
    this.element = this.el('div', 'arena-history', this.list, this.detail);
    this.draw();
  }

  /** The tab is the one shown now (chosen, or the window opened on it): the list, its first page asked anew. */
  shown(): void {
    this.first(this.pages.filter);
  }

  /** A page from the World: taken when it answers the one asked last. */
  page(page: ArenaHistory): void {
    const pages = historyTake(this.pages, page);
    if (pages === this.pages) return;
    this.pages = pages;
    this.draw();
  }

  /** One match's players: shown when that match is the one opened. */
  match(match: ArenaHistoryMatch): void {
    if (this.opened === null || this.opened.row.matchId !== match.matchId) return;
    this.opened.match = match;
    this.draw();
  }

  /** A new session: what was listed is another login's. */
  forget(): void {
    this.pages = { ...NO_HISTORY, filter: this.pages.filter };
    this.opened = null;
    this.draw();
  }

  // ---- the presses

  private first(filter: ArenaHistoryFilter): void {
    const { pages, ask } = historyFirst(filter);
    this.pages = pages;
    this.opened = null;
    this.host.ask(ask);
    this.draw();
  }

  private more(): void {
    const next = historyNext(this.pages);
    if (next === null) return;
    this.pages = next.pages;
    this.host.ask(next.ask);
    this.draw();
  }

  private open(row: ArenaHistoryRow): void {
    this.opened = { row, match: null };
    this.host.ask({ what: 'match', matchId: row.matchId });
    this.draw();
  }

  private back(): void {
    this.opened = null;
    this.draw();
  }

  // ---- what it draws

  private draw(): void {
    const opened = this.opened;
    this.list.hidden = opened !== null;
    this.detail.hidden = opened === null;
    for (const { filter, radio } of this.filters) radio.checked = filter === this.pages.filter;
    if (opened !== null) {
      this.drawDetail(opened.row, opened.match);
      return;
    }
    const { rows, loaded, more, asked, filter } = this.pages;
    if (rows.length === 0) {
      this.rows.replaceChildren(this.el('p', 'arena-history-empty', loaded ? historyEmptyText(filter) : 'Loading…'));
      return;
    }
    const lines = rows.map((row) => this.drawRow(row));
    if (more) {
      const button = this.button(asked === null ? 'More' : 'Loading…', 'history-more', 96, () => this.more());
      button.disabled = asked !== null;
      lines.push(this.el('div', 'arena-history-more', button));
    }
    this.rows.replaceChildren(...lines);
  }

  private drawRow(row: ArenaHistoryRow): HTMLElement {
    const m = historyRowModel(row);
    const line = this.el('div', 'arena-history-row arena-history-columns',
      this.el('span', 'arena-history-kind', m.kind), this.el('b', 'arena-history-result', m.result), this.el('span', 'arena-history-kda', m.kda),
      this.el('span', 'arena-history-score', m.score), this.el('span', 'arena-history-time', m.duration), this.el('span', 'arena-history-when', m.when),
      this.el('span', 'arena-history-rank', m.rank));
    line.dataset.match = String(row.matchId);
    line.dataset.result = m.result.toLowerCase();
    line.dataset.rank = row.rankChange > 0 ? 'up' : row.rankChange < 0 ? 'down' : 'same';
    line.setAttribute('role', 'button');
    line.title = 'Show the players of this match';
    line.addEventListener('click', () => this.open(row));
    return line;
  }

  private drawDetail(row: ArenaHistoryRow, match: ArenaHistoryMatch | null): void {
    const m = historyRowModel(row);
    const words = [m.kind, m.result, m.score, m.duration, m.when, ...(m.rank === '' ? [] : [`Rank ${m.rank}`])].join(' · ');
    const top = this.el('div', 'arena-history-top', this.button('Back', 'history-back', 64, () => this.back()), this.el('span', 'arena-history-summary', words));
    if (match === null) {
      this.detail.replaceChildren(top, this.el('p', 'arena-history-empty', 'Loading…'));
      return;
    }
    const teams = this.el('div', 'arena-history-teams', ...historyTeams(match).map((players, team) => {
      const column = this.el('div', 'arena-history-team', stretchedEditTiles(this.doc, this.art),
        this.el('div', 'arena-history-team-title', this.el('b', '', team === 0 ? 'Team A' : 'Team B'), this.el('span', '', 'K / D / A')),
        ...players.map((player) => this.drawPlayer(player)));
      column.dataset.team = String(team);
      return column;
    }));
    this.detail.replaceChildren(top, teams);
  }

  /** A player on two lines: the class icons, the name and K / D / A; under them the level and the class, and "Left". */
  private drawPlayer(player: ArenaHistoryPlayer): HTMLElement {
    const jobName = this.host.jobName(player.job);
    const left = player.result === 'left';
    const line = this.el('div', 'arena-history-player',
      arenaJobIcons(this.doc, this.art, player.job, player.level, jobName),
      this.el('span', 'arena-history-name', player.name), this.el('span', 'arena-history-kda', kdaText(player)),
      this.el('span', 'arena-history-level', `Lv ${player.level}${jobName === '' ? '' : ` · ${jobName}`}`),
      this.el('em', 'arena-history-left', left ? 'Left' : ''));
    line.toggleAttribute('data-left', left);
    return line;
  }

  // ---- small parts

  private button(word: string, name: string, width: number, press: () => void): HTMLButtonElement {
    const button = wordButton(this.doc, this.art, 'ButtStart.bmp', word, { left: 0, top: 0, width, height: 20 }, 64, press);
    button.classList.add('arena-word');
    button.dataset.arena = name;
    return button;
  }

  private el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
    const element = this.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.append(...children);
    return element;
  }
}
