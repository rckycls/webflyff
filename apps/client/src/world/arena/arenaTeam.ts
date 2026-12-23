// custom (owner 2026-12-23): Arena 6v6's team window, at the left under the status window for the whole match: the own team
// (ARENA_ROSTER, every second), a row each: the name, the HP bar, the kills and the deaths. A press on its title folds the
// list away (kept on the device); the title and the open mic's button stay. A teammate's speaker lights while they talk;
// a press on it mutes them here. Only the buttons take a press: the world behind the rows stays in reach.

import type { ArenaMember } from '@flyffweb/protocol';
import type { MicState } from './arenaVoice';

export interface ArenaTeamHost {
  /** The own player's id. */
  me(): number;
  mic(): MicState;
  toggleMic(): void;
  /** Talks now (the own player too). */
  talking(playerId: number): boolean;
  muted(playerId: number): boolean;
  setMuted(playerId: number, on: boolean): void;
}

const FOLD_KEY = 'flyffweb.arenaTeam.folded';
const MIC_TEXT: Record<MicState, string> = { off: 'Open mic', asking: 'Allow mic…', on: 'Mic on' };
const MIC = '<svg viewBox="0 0 12 14" width="10" height="12" aria-hidden="true"><rect x="4" y="0.5" width="4" height="8" rx="2" fill="currentColor"/>'
  + '<path d="M2 6.5a4 4 0 0 0 8 0M6 10.5v3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path class="arena-team-off" d="M1 1l10 12" stroke="currentColor" stroke-width="1.5"/></svg>';
const SPEAKER = '<svg viewBox="0 0 14 12" width="12" height="10" aria-hidden="true"><path d="M1 4h2.5L7 1v10L3.5 8H1z" fill="currentColor"/>'
  + '<path class="arena-team-waves" d="M9 4a3 3 0 0 1 0 4M10.8 2.2a5.5 5.5 0 0 1 0 7.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'
  + '<path class="arena-team-off" d="M9 4l4 4M13 4l-4 4" stroke="currentColor" stroke-width="1.3"/></svg>';
const FOLD = '<svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true"><path d="M0 1.5h8L4 7z" fill="currentColor"/></svg>';

interface Row {
  element: HTMLElement;
  /** A teammate's speaker; the own row has none. */
  speaker: HTMLButtonElement | null;
  name: HTMLElement;
  kills: HTMLElement;
  deaths: HTMLElement;
  hp: HTMLElement;
  bar: HTMLElement;
  word: HTMLElement;
}

export class ArenaTeam {
  readonly element: HTMLElement;
  private readonly foldButton: HTMLButtonElement;
  private readonly title: HTMLElement;
  private readonly micButton: HTMLButtonElement;
  private readonly micText: HTMLElement;
  private readonly list: HTMLElement;
  private readonly rows = new Map<number, Row>();
  private top: number | null = null;

  constructor(private readonly host: ArenaTeamHost, private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null,
    private readonly doc: Document = document) {
    this.element = this.make('div', 'hud-arena-team');
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Your Arena team');
    this.element.hidden = true;
    const head = this.make('div', 'arena-team-head');
    this.foldButton = this.button('arena-team-fold', FOLD, () => this.fold(!this.list.hidden));
    this.title = this.make('span', '');
    this.foldButton.append(this.title);
    this.micButton = this.button('arena-team-mic', MIC, () => {
      this.host.toggleMic();
      this.frame();
    });
    this.micText = this.make('span', '');
    this.micButton.append(this.micText);
    head.append(this.foldButton, this.micButton);
    this.list = this.make('div', 'arena-team-list');
    const columns = this.make('div', 'arena-team-columns');
    for (const [text, title] of [['K', 'Kills'], ['D', 'Deaths']] as const) {
      const column = this.make('span', '');
      column.textContent = text;
      column.title = title;
      columns.append(column);
    }
    this.list.append(columns);
    this.element.append(head, this.list);
    let folded = false;
    try { folded = storage?.getItem(FOLD_KEY) === '1'; } catch { /* storage shut off */ }
    this.setFolded(folded);
    this.frame();
  }

  /** The own team as the World counts it, in its order. */
  show(members: readonly ArenaMember[], team: 0 | 1): void {
    this.title.textContent = team === 0 ? 'Team A' : 'Team B';
    const now = new Set(members.map((m) => m.playerId));
    for (const [id, row] of this.rows) {
      if (now.has(id)) continue;
      row.element.remove();
      this.rows.delete(id);
    }
    for (const m of members) {
      const row = this.rows.get(m.playerId) ?? this.addRow(m.playerId);
      row.element.dataset.status = m.status;
      row.name.textContent = m.name;
      row.name.title = m.name;
      row.kills.textContent = String(m.kills);
      row.deaths.textContent = String(m.deaths);
      const part = m.hpMax > 0 ? Math.min(1, Math.max(0, m.hp / m.hpMax)) : 0;
      row.bar.style.width = `${Math.round(part * 100)}%`;
      row.bar.dataset.low = part > 0.5 ? '' : part > 0.25 ? 'half' : 'low';
      row.word.textContent = m.status === 'here' ? '' : m.status;
      row.hp.title = m.hpMax > 0 ? `HP ${m.hp.toLocaleString('en-US')} / ${m.hpMax.toLocaleString('en-US')}` : '';
    }
    this.element.hidden = false;
    this.frame();
  }

  get shown(): boolean {
    return !this.element.hidden;
  }

  hide(): void {
    this.element.hidden = true;
  }

  /** Each frame: the mic and who talks. */
  frame(): void {
    const mic = this.host.mic();
    if (this.micButton.dataset.mic !== mic) {
      this.micButton.dataset.mic = mic;
      this.micButton.setAttribute('aria-pressed', String(mic === 'on'));
      this.micButton.title = mic === 'on' ? 'Your team hears you. Press to turn the mic off.' : 'Talk to your team';
      this.micText.textContent = MIC_TEXT[mic];
    }
    for (const [id, row] of this.rows) {
      row.element.toggleAttribute('data-talking', this.host.talking(id));
      if (row.speaker === null) continue;
      const muted = this.host.muted(id);
      const label = `${muted ? 'Unmute' : 'Mute'} ${row.name.textContent}`;
      if (row.speaker.title === label) continue;
      row.speaker.title = label;
      row.speaker.setAttribute('aria-label', label);
      row.speaker.setAttribute('aria-pressed', String(muted));
    }
  }

  /** The top: `bottom` px down the HUD layer, the bottom of the windows open at the left over it; null: the style's place. */
  placeUnder(bottom: number | null): void {
    if (bottom === this.top) return;
    this.top = bottom;
    if (bottom === null) this.element.style.removeProperty('--arena-team-top');
    else this.element.style.setProperty('--arena-team-top', `${bottom}px`);
  }

  private fold(folded: boolean): void {
    this.setFolded(folded);
    try { this.storage?.setItem(FOLD_KEY, folded ? '1' : '0'); } catch { /* storage shut off */ }
  }

  private setFolded(folded: boolean): void {
    this.list.hidden = folded;
    this.foldButton.setAttribute('aria-expanded', String(!folded));
    this.foldButton.title = folded ? 'Show the team' : 'Hide the team';
  }

  private addRow(id: number): Row {
    const element = this.make('div', 'arena-team-row');
    element.dataset.player = String(id);
    const own = id === this.host.me();
    const speaker = own ? null : this.button('arena-team-speaker', SPEAKER, () => {
      this.host.setMuted(id, !this.host.muted(id));
      this.frame();
    });
    const mark = speaker ?? this.make('span', 'arena-team-self');
    if (own) mark.innerHTML = MIC;
    const [name, kills, deaths] = ['name', 'kills', 'deaths'].map((c) => this.make('span', `arena-team-${c}`)) as [HTMLElement, HTMLElement, HTMLElement];
    const hp = this.make('div', 'arena-team-hp');
    const bar = this.make('i', ''), word = this.make('span', '');
    hp.append(bar, word);
    element.append(mark, name, kills, deaths, hp);
    this.list.append(element);
    const row: Row = { element, speaker, name, kills, deaths, hp, bar, word };
    this.rows.set(id, row);
    return row;
  }

  private make(tag: string, className: string): HTMLElement {
    const element = this.doc.createElement(tag);
    if (className !== '') element.className = className;
    return element;
  }

  /** A button that leaves the keyboard to the game. */
  private button(className: string, picture: string, press: () => void): HTMLButtonElement {
    const button = this.make('button', className) as HTMLButtonElement;
    button.type = 'button';
    button.innerHTML = picture;
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      press();
      button.blur();
    });
    return button;
  }
}
