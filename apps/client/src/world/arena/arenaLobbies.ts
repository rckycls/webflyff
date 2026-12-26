// custom (owner 2026-12-26): the Lobbies tab of the Arena 6v6 window: the unranked lobbies. Two views:
//
//   the browser   in no lobby: every lobby the World lists (ARENA_LOBBIES), a line each: a padlock on a private one, its name,
//                 host, players, Public or Private, Waiting or Playing. A press picks a line; Join joins it (a private one
//                 asks for its PIN first), Create opens the form for a new one, Refresh asks for the list now. The list is
//                 asked for when the tab opens and every 5 s while it is the one shown (arenaWindow.ts calls `frame`).
//   my lobby      in a lobby (ARENA_LOBBY): its name and status, Team A and Team B with six places each (class, level, name;
//                 the host and the own line marked), Switch team and Leave; for the host Kick by each other member, Invite by
//                 character name, and Start.
//
// A line under both says what the World last answered (ARENA_LOBBY_RESULT) and why a lobby went away. The World checks
// everything (the PIN, the 12 places, 6 a team, the host's rights); a grey button here only saves a press it would refuse.
// The parts typed in are made once and kept: a list or a lobby that comes while the player types takes nothing away.

import type { ArenaLobby, ArenaLobbyAction, ArenaLobbyResult, ArenaLobbyRow } from '@flyffweb/protocol';
import { jobFrames, playerDataFrame } from '../friends/friendRules';
import { themeUrl } from '../hud/art';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { stretchedEditTiles } from '../hud/tiles';
import {
  LOBBY_NAME_MAX, LOBBY_REFRESH_MS, PIN_MAX, PIN_MIN, TEAM_PLACES, canJoin, createProblem, lobbyGoneText, lobbyNameOf, lobbyRowModel, lobbyView,
  pinDigits, pinOk,
} from './arenaLobbyModel';
import type { LobbyPlace } from './arenaLobbyModel';

export interface ArenaLobbiesHost {
  /** An action for the World. */
  send(action: ArenaLobbyAction): void;
  /** The own player's id. */
  me(): number;
  jobName(job: number): string;
}

/** A private lobby's padlock. */
export const LOBBY_PADLOCK = '<svg viewBox="0 0 12 14" width="10" height="12" aria-hidden="true"><path d="M3 6V4a3 3 0 0 1 6 0v2" '
  + 'fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="1" y="6" width="10" height="8" rx="1.5" fill="currentColor"/></svg>';

/** The longest character name the Invite field takes. */
const NAME_MAX = 32;

/** V15's job icons as the Messenger draws them: a master's or hero's mark, then the job's (the Dungeons window's ranks too). */
export function arenaJobIcons(doc: Document, art: UiArt, job: number, level: number, jobName: string): HTMLElement {
  const icons = doc.createElement('span');
  icons.className = 'arena-job';
  icons.setAttribute('role', 'img');
  icons.setAttribute('aria-label', jobName);
  icons.title = jobName;
  const frames = jobFrames(job, level);
  for (const frame of [frames.type, frames.job]) {
    const at = frame === null ? null : playerDataFrame(frame);
    if (at === null) continue;
    const icon = doc.createElement('i');
    icon.dataset.frame = String(frame);
    icon.style.backgroundImage = themeUrl(art, 'icon_PlayerData.dds');
    icon.style.width = `${at.size}px`;
    icon.style.height = `${at.size}px`;
    icon.style.backgroundPosition = `-${at.x}px -${at.y}px`;
    icons.append(icon);
  }
  return icons;
}

export class ArenaLobbiesView {
  readonly element: HTMLElement;
  /** The World's list; null until the first one comes. */
  private list: ArenaLobbyRow[] | null = null;
  private lobby: ArenaLobby | null = null;
  /** The line under the views. */
  private note = '';
  private form: 'none' | 'create' | 'pin' = 'none';
  /** The line picked in the browser (a lobby's id), 0 for none. */
  private picked = 0;
  /** The private lobby the PIN form joins. */
  private pinFor: ArenaLobbyRow | null = null;
  /** Searching the ranked queue ('queue') or in a match ('match'): no creating and no joining. */
  private busy: 'no' | 'queue' | 'match' = 'no';
  /** When the list was last asked for. */
  private askedAt = -Infinity;

  private readonly browser: HTMLElement;
  private readonly listBox: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly createForm: HTMLElement;
  private readonly pinForm: HTMLElement;
  private readonly pinWords: HTMLElement;
  private readonly createProblem: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly pinInput: HTMLInputElement;
  private readonly joinPinInput: HTMLInputElement;
  private readonly refreshButton: HTMLButtonElement;
  private readonly createButton: HTMLButtonElement;
  private readonly joinButton: HTMLButtonElement;
  private readonly pinJoinButton: HTMLButtonElement;

  private readonly mine: HTMLElement;
  private readonly title: HTMLElement;
  private readonly teams: HTMLElement;
  private readonly inviteRow: HTMLElement;
  private readonly inviteInput: HTMLInputElement;
  private readonly inviteButton: HTMLButtonElement;
  private readonly switchButton: HTMLButtonElement;
  private readonly leaveButton: HTMLButtonElement;
  private readonly startButton: HTMLButtonElement;
  private readonly noteLine: HTMLElement;

  constructor(private readonly art: UiArt, private readonly host: ArenaLobbiesHost, private readonly now: () => number,
    private readonly doc: Document = document) {
    // ---- the browser
    const head = this.el('div', 'arena-lobby-head arena-lobby-columns',
      this.el('span', ''), this.el('span', '', 'Lobby'), this.el('span', '', 'Host'), this.el('span', '', 'Players'), this.el('span', '', 'Access'),
      this.el('span', '', 'Status'));
    this.rows = this.el('div', 'arena-lobby-rows');
    this.rows.setAttribute('role', 'listbox');
    this.rows.setAttribute('aria-label', 'Lobbies');
    this.listBox = this.el('div', 'arena-lobby-list', head, this.boxed(this.rows));

    this.nameInput = this.field('lobby-name', 'Lobby name', LOBBY_NAME_MAX, () => this.draw(), () => this.create());
    this.pinInput = this.pinField('lobby-pin', 'PIN (optional)', () => this.draw(), () => this.create());
    this.createProblem = this.el('p', 'arena-lobby-problem');
    this.createForm = this.el('div', 'arena-lobby-form',
      this.el('b', 'arena-lobby-form-title', 'Create a lobby'),
      this.el('label', '', this.el('span', '', 'Lobby name'), this.framed(this.nameInput, 'is-name')),
      this.el('label', '', this.el('span', '', 'PIN'), this.framed(this.pinInput, 'is-pin'),
        this.el('small', '', `${PIN_MIN} to ${PIN_MAX} digits; leave empty for a public lobby`)),
      this.createProblem,
      this.el('div', 'arena-lobby-form-buttons', this.button('Create', 'lobby-create-ok', 72, () => this.create()),
        this.button('Cancel', 'lobby-create-cancel', 72, () => this.closeForm())),
    );
    this.createForm.dataset.form = 'create';

    this.joinPinInput = this.pinField('lobby-join-pin', 'PIN', () => this.draw(), () => this.joinWithPin());
    this.pinWords = this.el('p', 'arena-lobby-pin-words');
    this.pinJoinButton = this.button('Join', 'lobby-pin-ok', 72, () => this.joinWithPin());
    this.pinForm = this.el('div', 'arena-lobby-form',
      this.el('b', 'arena-lobby-form-title', 'Private lobby'), this.pinWords,
      this.el('label', '', this.el('span', '', 'PIN'), this.framed(this.joinPinInput, 'is-pin'), this.el('small', '', `${PIN_MIN} to ${PIN_MAX} digits`)),
      this.el('div', 'arena-lobby-form-buttons', this.pinJoinButton, this.button('Cancel', 'lobby-pin-cancel', 72, () => this.closeForm())),
    );
    this.pinForm.dataset.form = 'pin';

    this.refreshButton = this.button('Refresh', 'lobby-refresh', 76, () => this.refresh());
    this.createButton = this.button('Create', 'lobby-create', 76, () => this.openCreate());
    this.joinButton = this.button('Join', 'lobby-join', 76, () => this.join());
    this.browser = this.el('div', 'arena-lobby-browser', this.listBox, this.createForm, this.pinForm,
      this.el('div', 'arena-lobby-bar', this.refreshButton, this.el('span', 'arena-lobby-gap'), this.createButton, this.joinButton));

    // ---- my lobby
    this.title = this.el('div', 'arena-lobby-title');
    this.teams = this.el('div', 'arena-lobby-teams');
    this.inviteInput = this.field('lobby-invite-name', 'Character name', NAME_MAX, () => this.draw(), () => this.invite());
    this.inviteButton = this.button('Invite', 'lobby-invite', 72, () => this.invite());
    this.inviteRow = this.el('label', 'arena-lobby-invite', this.el('span', '', 'Invite a player'), this.framed(this.inviteInput, 'is-name'), this.inviteButton);
    this.switchButton = this.button('Switch team', 'lobby-switch', 104, () => this.switchTeam());
    this.leaveButton = this.button('Leave', 'lobby-leave', 72, () => this.host.send({ op: 'leave' }));
    this.startButton = this.button('Start', 'lobby-start', 88, () => this.host.send({ op: 'start' }));
    this.mine = this.el('div', 'arena-lobby-mine', this.title, this.teams, this.inviteRow,
      this.el('div', 'arena-lobby-bar', this.switchButton, this.leaveButton, this.el('span', 'arena-lobby-gap'), this.startButton));

    this.noteLine = this.el('p', 'arena-lobby-note');
    this.noteLine.setAttribute('role', 'status');
    this.element = this.el('div', 'arena-lobbies', this.browser, this.mine, this.noteLine);
    this.drawRows();
    this.draw();
  }

  /** In a lobby: the ranked queue is not to be joined (arenaWindow.ts). */
  get inLobby(): boolean {
    return this.lobby !== null;
  }

  /** The World's list: a lobby that is not in it is gone from the screen now, the picked one and the PIN form's too. */
  setList(list: ArenaLobbyRow[]): void {
    this.list = list;
    if (!list.some((row) => row.lobbyId === this.picked)) this.picked = 0;
    if (this.form === 'pin') {
      const still = list.find((row) => row.lobbyId === this.pinFor?.lobbyId);
      if (still === undefined || !canJoin(still)) {
        this.form = 'none';
        this.pinFor = null;
        this.note = 'That lobby can no longer be joined.';
      } else this.pinFor = still;
    }
    this.drawRows();
    this.draw();
  }

  /** The own lobby, or none (id 0) with why the last one went. */
  setLobby(lobby: ArenaLobby): void {
    if (lobby.lobbyId === 0) {
      const had = this.lobby !== null;
      this.lobby = null;
      if (lobby.reason !== 'none') this.note = lobbyGoneText(lobby.reason);
      if (had) {
        this.inviteInput.value = '';
        this.askedAt = -Infinity; // back in the browser: its list anew at the next frame
      }
    } else {
      if (this.lobby === null) {
        // in: the forms are done with, and what was said about getting in is old
        this.note = '';
        this.form = 'none';
        this.pinFor = null;
        this.nameInput.value = this.pinInput.value = this.joinPinInput.value = '';
      }
      this.lobby = lobby;
    }
    this.drawTeams();
    this.draw();
  }

  /** The World's word on an action: shown under the views (the HUD says it in the chat). A wrong PIN is typed again. */
  result(result: ArenaLobbyResult): void {
    if (result.text !== '') this.note = result.text;
    else if (result.result === 0) this.note = '';
    if (result.result !== 0 && this.form === 'pin') this.joinPinInput.value = '';
    this.draw();
  }

  /** The ranked queue searching, or a match on: Create and Join are grey, and an open form is put away. */
  setBusy(busy: 'no' | 'queue' | 'match'): void {
    if (busy === this.busy) return;
    this.busy = busy;
    if (busy !== 'no') this.closeForm();
    else this.draw();
  }

  /** The tab is the one shown now (chosen, or the window opened on it): the list at once. */
  shown(): void {
    this.refresh();
  }

  /** Each frame while the tab is the one shown in the open window: the list again every 5 s. */
  frame(): void {
    if (this.now() - this.askedAt >= LOBBY_REFRESH_MS) this.refresh();
  }

  /** A new session (a disconnect, a login): the World has taken the player out of any lobby, and the list is old. */
  forget(): void {
    this.list = null;
    this.lobby = null;
    this.note = '';
    this.form = 'none';
    this.pinFor = null;
    this.picked = 0;
    this.askedAt = -Infinity;
    for (const input of [this.nameInput, this.pinInput, this.joinPinInput, this.inviteInput]) input.value = '';
    this.drawRows();
    this.drawTeams();
    this.draw();
  }

  // ---- the presses

  private refresh(): void {
    this.askedAt = this.now();
    this.host.send({ op: 'list' });
  }

  private pickedRow(): ArenaLobbyRow | undefined {
    return this.list?.find((row) => row.lobbyId === this.picked);
  }

  private pick(lobbyId: number): void {
    this.picked = lobbyId;
    for (const row of this.rows.querySelectorAll<HTMLElement>('[data-lobby]')) {
      row.setAttribute('aria-selected', String(row.dataset.lobby === String(lobbyId)));
    }
    this.draw();
  }

  private openCreate(): void {
    if (this.busy !== 'no') return;
    this.form = 'create';
    this.draw();
    this.nameInput.focus();
  }

  private closeForm(): void {
    this.form = 'none';
    this.pinFor = null;
    this.joinPinInput.value = '';
    this.draw();
  }

  private create(): void {
    const name = this.nameInput.value, pin = this.pinInput.value;
    if (this.busy !== 'no' || createProblem(name, pin) !== null) return;
    this.host.send({ op: 'create', name: lobbyNameOf(name), pin });
  }

  /** Join the picked lobby: a private one asks for its PIN first. */
  private join(): void {
    const row = this.pickedRow();
    if (row === undefined || !canJoin(row) || this.busy !== 'no') return;
    if (!row.locked) {
      this.host.send({ op: 'join', lobbyId: row.lobbyId, pin: '' });
      return;
    }
    this.form = 'pin';
    this.pinFor = row;
    this.joinPinInput.value = '';
    this.draw();
    this.joinPinInput.focus();
  }

  private joinWithPin(): void {
    const row = this.pinFor, pin = this.joinPinInput.value;
    if (row === null || !pinOk(pin) || this.busy !== 'no') return;
    this.host.send({ op: 'join', lobbyId: row.lobbyId, pin });
  }

  private switchTeam(): void {
    if (this.lobby === null) return;
    const view = lobbyView(this.lobby, this.host.me());
    if (view.canSwitch) this.host.send({ op: 'team', team: view.other });
  }

  private invite(): void {
    const name = this.inviteInput.value.trim();
    if (this.lobby === null || name === '' || !lobbyView(this.lobby, this.host.me()).host || this.lobby.status !== 'waiting') return;
    this.host.send({ op: 'invite', name });
    this.inviteInput.value = '';
    this.draw();
  }

  // ---- what it draws

  /** Which view shows, what each button may do now, and the line under them. */
  private draw(): void {
    const lobby = this.lobby;
    this.browser.hidden = lobby !== null;
    this.mine.hidden = lobby === null;
    const free = this.busy === 'no';
    if (lobby === null) {
      this.listBox.hidden = this.form !== 'none';
      this.createForm.hidden = this.form !== 'create';
      this.pinForm.hidden = this.form !== 'pin';
      const picked = this.pickedRow();
      this.refreshButton.disabled = this.form !== 'none';
      this.createButton.disabled = !free || this.form !== 'none';
      this.joinButton.disabled = !free || this.form !== 'none' || picked === undefined || !canJoin(picked);
      if (this.form === 'create') {
        const typed = this.nameInput.value !== '' || this.pinInput.value !== '';
        const problem = createProblem(this.nameInput.value, this.pinInput.value);
        this.put(this.createProblem, typed && problem !== null ? problem : '');
        this.button_('lobby-create-ok').disabled = problem !== null;
      }
      if (this.form === 'pin') {
        this.put(this.pinWords, `"${this.pinFor?.name ?? ''}" is a private lobby. Type its PIN to join.`);
        this.pinJoinButton.disabled = !pinOk(this.joinPinInput.value);
      }
    } else {
      const view = lobbyView(lobby, this.host.me());
      this.title.replaceChildren(...(view.locked ? [this.padlock()] : []), this.el('b', 'arena-lobby-name', view.name),
        this.el('span', 'arena-lobby-status', view.status));
      this.title.dataset.status = lobby.status;
      this.inviteRow.hidden = !view.host;
      this.inviteInput.disabled = !view.open;
      this.inviteButton.disabled = !view.open || this.inviteInput.value.trim() === '';
      this.switchButton.disabled = !view.canSwitch;
      this.leaveButton.disabled = !view.open;
      this.startButton.hidden = !view.host;
      this.startButton.disabled = !view.canStart;
    }
    const hint = lobby !== null || free ? '' : this.busy === 'queue' ? 'Leave the ranked queue to create or join a lobby.'
      : 'You cannot create or join a lobby during a match.';
    this.put(this.noteLine, this.note !== '' ? this.note : hint);
  }

  private drawRows(): void {
    const list = this.list;
    if (list === null || list.length === 0) {
      this.rows.replaceChildren(this.el('p', 'arena-lobby-empty', list === null ? 'Loading…' : 'No lobbies right now. Create one to start a match.'));
      return;
    }
    this.rows.replaceChildren(...list.map((raw) => {
      const row = lobbyRowModel(raw);
      const line = this.el('div', 'arena-lobby-row arena-lobby-columns',
        this.el('span', 'arena-lobby-lock', ...(row.locked ? [this.padlock()] : [])),
        this.el('span', 'arena-lobby-name', row.name), this.el('span', 'arena-lobby-host', row.host),
        this.el('span', 'arena-lobby-players', row.players), this.el('span', 'arena-lobby-access', row.access),
        this.el('span', 'arena-lobby-status', row.status));
      line.dataset.lobby = String(row.lobbyId);
      line.dataset.status = raw.status;
      line.toggleAttribute('data-locked', row.locked);
      line.toggleAttribute('data-joinable', row.joinable);
      line.setAttribute('role', 'option');
      line.setAttribute('aria-selected', String(row.lobbyId === this.picked));
      line.title = `${row.name} (host ${row.host})`;
      line.addEventListener('click', () => this.pick(row.lobbyId));
      line.addEventListener('dblclick', () => { this.pick(row.lobbyId); this.join(); });
      return line;
    }));
  }

  private drawTeams(): void {
    const lobby = this.lobby;
    if (lobby === null) {
      this.teams.replaceChildren();
      return;
    }
    const view = lobbyView(lobby, this.host.me());
    this.teams.replaceChildren(...view.teams.map((places, team) => {
      const column = this.el('div', 'arena-lobby-team', stretchedEditTiles(this.doc, this.art),
        this.el('div', 'arena-lobby-team-title', this.el('b', '', team === 0 ? 'Team A' : 'Team B'), this.el('span', '', `${places.length}/${TEAM_PLACES}`)),
        ...places.slice(0, TEAM_PLACES).map((place) => this.drawPlace(place)),
        ...Array.from({ length: Math.max(0, TEAM_PLACES - places.length) }, () => this.el('div', 'arena-lobby-place is-empty', this.el('span', '', 'Empty'))),
      );
      column.dataset.team = String(team);
      return column;
    }));
  }

  private drawPlace(place: LobbyPlace): HTMLElement {
    const { member } = place;
    const line = this.el('div', 'arena-lobby-place',
      arenaJobIcons(this.doc, this.art, member.job, member.level, this.host.jobName(member.job)),
      this.el('span', 'arena-lobby-level', `Lv ${member.level}`), this.el('span', 'arena-lobby-member', member.name));
    line.dataset.player = String(member.playerId);
    line.toggleAttribute('data-own', place.own);
    line.toggleAttribute('data-host', place.host);
    if (place.host) line.append(this.el('em', 'arena-lobby-mark', 'Host'));
    else if (place.kick) {
      const kick = this.button('Kick', 'lobby-kick', 44, () => this.host.send({ op: 'kick', playerId: member.playerId }));
      kick.dataset.player = String(member.playerId);
      kick.setAttribute('aria-label', `Kick ${member.name}`);
      line.append(kick);
    }
    return line;
  }

  // ---- small parts

  private padlock(): HTMLElement {
    const lock = this.el('span', 'arena-lobby-padlock');
    lock.innerHTML = LOBBY_PADLOCK;
    lock.title = 'Private: joining asks for the PIN';
    return lock;
  }

  private button_(name: string): HTMLButtonElement {
    return this.element.querySelector<HTMLButtonElement>(`[data-arena="${name}"]`)!;
  }

  private button(word: string, name: string, width: number, press: () => void): HTMLButtonElement {
    const button = wordButton(this.doc, this.art, 'ButtStart.bmp', word, { left: 0, top: 0, width, height: 20 }, 64, press);
    button.classList.add('arena-word');
    button.dataset.arena = name;
    return button;
  }

  /** A text field: `change` hears each key, `enter` the Enter key. The game hears none of its keys. */
  private field(name: string, label: string, maxLength: number, change: () => void, enter: () => void): HTMLInputElement {
    const input = this.doc.createElement('input');
    input.type = 'text';
    input.className = 'arena-field';
    input.dataset.arena = name;
    input.setAttribute('aria-label', label);
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = maxLength;
    input.addEventListener('input', change);
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') enter();
    });
    input.addEventListener('keyup', (event) => event.stopPropagation());
    return input;
  }

  /** A PIN's field: digits only, six at most, the phone's number keys. Shown as typed: a lobby's PIN is told to friends. */
  private pinField(name: string, label: string, change: () => void, enter: () => void): HTMLInputElement {
    const input = this.field(name, label, PIN_MAX, () => {
      const digits = pinDigits(input.value);
      if (digits !== input.value) input.value = digits;
      change();
    }, enter);
    input.inputMode = 'numeric';
    input.pattern = '[0-9]*';
    return input;
  }

  /** A field in V15's edit frame. */
  private framed(input: HTMLElement, className: string): HTMLElement {
    return this.el('span', `arena-frame ${className}`, stretchedEditTiles(this.doc, this.art), input);
  }

  /** What scrolls, on V15's edit frame. */
  private boxed(content: HTMLElement): HTMLElement {
    return this.el('div', 'arena-box', stretchedEditTiles(this.doc, this.art), content);
  }

  /** Writes a text only when it changed (the note is a live region: the same words are not said twice). */
  private put(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

  private el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
    const element = this.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.append(...children);
    return element;
  }
}
