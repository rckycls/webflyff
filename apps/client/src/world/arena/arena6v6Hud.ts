// custom (owner 2026-12-17): Arena 6v6 on the screen. The World's ARENA_* snapshots (the protocol's world/arena.ts) come
// in through `handle`; this keeps the match's state and draws:
//
//   the scoreboard   top centre, one thin see-through line: TEAM A and its kills · the clock · the kills and TEAM B, the own
//                    side green and the other red as the names over the heads, a hairline each on the way to the target;
//                    a line under it only in the preparation and while there is no kill; a +1 on a kill. The padlock by the
//                    clock, from Accept to the end (ARENA_LOCK); before the match it stands alone, with the word LOCKED.
//                    Redesigned 2026-12-23 (owner), then "smaller and more discreet"
//   the window       Start > Events > Arena 6v6 (arenaWindow.ts), with the ladder shop (arenaShop.ts, owner 2026-12-23), the
//                    unranked lobbies and the match history (arenaLobbies.ts, arenaHistory.ts, owner 2026-12-26)
//   the popups       accept, the forfeit vote, Return / Leave, the Leave and the Buy question (arenaPrompt.ts); beside them
//                    the invitation to a lobby (arenaInvite.ts, owner 2026-12-26), which never takes their place
//   the team         custom (owner 2026-12-23): the own team at the left, names, HP, kills and deaths (arenaTeam.ts), with the
//                    open mic's button (arenaVoice.ts)
//   the skills       custom (owner 2026-12-23): the Arena's own skills, by the AUTO button (arenaSkills.ts): Scout, whose
//                    enemies (`pings`) WorldScreen puts on the Navigator
//   the result       a line in the middle of the screen for a few seconds, and in the chat
//
// and hands the rest to the host (WorldScreen): the answers to send, the match chat lines, the channel move, the
// preload of the arena map when a search starts. It also answers the name colours (`nameColor`) and the speed cap
// (`speedCapPct`) the world asks for.

import type {
  ArenaHistoryAsk, ArenaLobbyAction, ArenaMember, ArenaMessage, ArenaOffer, ArenaPings, ArenaQueue, ArenaState,
} from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { ArenaInvitePopup } from './arenaInvite';
import { UNRANKED_QUESTIONS, ArenaPrompt } from './arenaPrompt';
import type { ArenaPromptKind } from './arenaPrompt';
import { ArenaSkills } from './arenaSkills';
import { ArenaTeam } from './arenaTeam';
import { ArenaVoice } from './arenaVoice';
import type { VoiceDeps } from './arenaVoice';
import type { ArenaShopHost } from './arenaShop';
import { ArenaWindow } from './arenaWindow';
import {
  ARENA_GREEN, ARENA_RED, ARENA_RESPAWN_SEC, ARENA_SPEED_CAP_PCT, arenaNameColor, ladderLine, resultText, scoreboardModel,
} from './arenaModel';

export interface ArenaHost {
  join(): void;
  leave(): void;
  accept(ok: boolean): void;
  vote(forfeit: boolean): void;
  /** A match chat line: `sender` with its [All] / [Team] tag; `color` green for a teammate, red for an enemy. */
  chat(sender: string, text: string, color: number): void;
  /** A line in the chat's system colour. */
  system(text: string): void;
  /** Go to the arena's channel, or back to the player's own. `note`: a line to show on the way ('' for none). */
  move(kind: 'arena' | 'home', channel: number, note: string): void;
  /** The window opened: ask the World for the rank and record (it answers with an arenaQueue). */
  rank(): void;
  /** Start loading the arena map (a search started). */
  preload(): void;
  /** custom (owner 2026-12-23): the own player's id. */
  me(): number;
  /** 60 ms of the open mic, for the own team. */
  voice(sound: Uint8Array): void;
  /** custom (owner 2026-12-23): use an Arena skill (arenaSkills.ts). */
  skill(skill: number): void;
  /** custom (owner 2026-12-23): buys in the ladder shop, at the price shown. */
  buy(item: number, price: number): void;
  /** custom (owner 2026-12-26): an action with the unranked lobbies (create, join, team, kick, invite, start, list ...). */
  lobby(action: ArenaLobbyAction): void;
  /** custom (owner 2026-12-26): asks for a page of the own match history, or for one match. */
  history(ask: ArenaHistoryAsk): void;
  /** A job's name, by the class icons of a lobby and of a past match. */
  jobName(job: number): string;
  item: ArenaShopHost['item'];
  showItem: ArenaShopHost['showItem'];
  /** The task bar carries a shortcut. */
  carrying(): boolean;
  /** Where a teammate's voice is played; null before the page's first tap. */
  speaker: VoiceDeps['speaker'];
  /** The browser's microphone (micInput.ts). */
  openMic: VoiceDeps['openMic'];
}

const ARENA_6V6_TYPES: ReadonlySet<string> = new Set<ArenaMessage['type']>([
  'arenaState', 'arenaVote', 'arenaLock', 'arenaPrompt', 'arenaQueue', 'arenaResult', 'arenaMoving', 'arenaChat', 'arenaTeams',
  'arenaRoster', 'arenaVoice', 'arenaSkill', 'arenaPings', 'arenaLadder',
  'arenaLobby', 'arenaLobbies', 'arenaInvite', 'arenaLobbyResult', 'arenaHistory', 'arenaHistoryMatch', // custom (owner 2026-12-26)
]);

/** One of Arena 6v6's snapshots (not the Guild Siege's own arenaEnter / arenaExit). */
export function isArena6v6Message<T extends { type: string }>(m: T): m is T & ArenaMessage {
  return ARENA_6V6_TYPES.has(m.type);
}

/** A place in the middle of the arena's battle zone (Resource/ArenaMap1.txt) to preload. */
export const ARENA_6V6_MIDDLE: [number, number, number] = [814, 0, 536];

export const NO_PINGS: ArenaPings['enemies'] = [];
const RESULT_MS = 6_000;
const POP_MS = 900;

const PADLOCK = '<svg viewBox="0 0 12 14" width="8" height="9" aria-hidden="true"><path d="M3 6V4a3 3 0 0 1 6 0v2" '
  + 'fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="1" y="6" width="10" height="8" rx="1.5" fill="currentColor"/></svg>';

/** Writes a text only when it changed: the board is drawn every frame. */
function put(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** A team's half of the scoreboard. */
interface BoardSide {
  element: HTMLElement;
  name: HTMLElement;
  kills: HTMLElement;
  bar: HTMLElement;
}

export class Arena6v6Hud {
  readonly board: HTMLElement;
  readonly result: HTMLElement;
  readonly window: ArenaWindow;
  readonly prompt: ArenaPrompt;
  /** custom (owner 2026-12-26): the invitation to a lobby, its own popup beside `prompt`. */
  readonly invite: ArenaInvitePopup;
  readonly team: ArenaTeam;
  readonly voice: ArenaVoice;
  readonly skills: ArenaSkills;
  private readonly sides: [BoardSide, BoardSide];
  private readonly clock: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly lock: HTMLElement;
  private readonly lockWord: HTMLElement;
  private readonly pop: HTMLElement;
  private state: ArenaState | null = null;
  private stateAt = 0;
  private myTeam: 0 | 1 = 0;
  private teams = new Map<number, 0 | 1>();
  private locked_ = false;
  private searching = false;
  /** The own line in the team window: alive or not, for the skills. */
  private ownStatus: ArenaMember['status'] = 'here';
  private enemies = NO_PINGS;
  private enemiesUntil = 0;
  /** What the Buy question asks about. */
  private asked: ArenaOffer | null = null;
  /** The loss line of a match just left, for the way home. */
  private leftLine = '';
  private resultTimer: number | undefined;
  private popTimer: number | undefined;

  constructor(art: UiArt, private readonly host: ArenaHost, private readonly now: () => number = () => performance.now(),
    private readonly doc: Document = document) {
    const el = (tag: string, className: string) => {
      const e = doc.createElement(tag);
      e.className = className;
      return e;
    };
    this.board = el('div', 'hud-arena-board');
    this.board.hidden = true;
    const side = (n: 0 | 1): BoardSide => {
      const element = el('div', 'hud-arena-side');
      element.dataset.side = String(n);
      const race = el('div', 'arena-side-race');
      const parts = { name: el('span', 'arena-side-name'), kills: el('span', 'arena-side-kills'), bar: el('i', '') };
      race.append(parts.bar);
      element.append(parts.name, parts.kills, race);
      return { element, ...parts };
    };
    this.sides = [side(0), side(1)];
    this.clock = el('span', 'hud-arena-clock');
    this.sub = el('div', 'hud-arena-sub');
    this.lock = el('span', 'hud-arena-lock');
    this.lock.innerHTML = PADLOCK;
    this.lockWord = el('span', '');
    this.lockWord.textContent = 'LOCKED';
    this.lock.append(this.lockWord);
    this.lock.title = 'Equipment and skills are locked during an Arena match.';
    this.lock.hidden = true;
    this.pop = el('span', 'hud-arena-pop');
    this.pop.hidden = true;
    const plate = el('div', 'hud-arena-plate'), score = el('div', 'hud-arena-score'), middle = el('div', 'hud-arena-middle');
    middle.append(this.lock, this.clock);
    score.append(this.sides[0].element, middle, this.sides[1].element);
    plate.append(score, this.sub);
    this.board.append(plate, this.pop);
    this.result = el('div', 'hud-arena-result');
    this.result.hidden = true;
    this.result.setAttribute('role', 'status');

    this.prompt = new ArenaPrompt(art, (kind, yes) => this.answer(kind, yes), doc);
    this.window = new ArenaWindow(art, () => this.host.join(), (inMatch) => {
      if (inMatch) this.openPrompt('leave', 0);
      else this.host.leave();
    }, {
      ask: (offer) => this.askBuy(offer), item: (id) => this.host.item(id), showItem: (item, anchor) => this.host.showItem(item, anchor),
    }, { send: (action) => this.host.lobby(action), me: () => this.host.me(), jobName: (job) => this.host.jobName(job) },
    { ask: (ask) => this.host.history(ask), jobName: (job) => this.host.jobName(job) }, now, doc);
    this.window.onOpen = () => this.host.rank();
    this.invite = new ArenaInvitePopup(art, (lobbyId, accept) => this.host.lobby({ op: 'inviteAnswer', lobbyId, accept }), doc);
    // a phone puts every popup at the same spot: the invitation goes under an open accept popup there, not over it
    this.invite.window.frame.phoneAt = () => this.inviteSpot();

    const voice = this.voice = new ArenaVoice({
      openMic: (frame, ended) => this.host.openMic(frame, ended), speaker: () => this.host.speaker(),
      send: (sound) => this.host.voice(sound), say: (line) => this.host.system(line),
    });
    let storage: Storage | null = null;
    try { storage = doc.defaultView?.localStorage ?? null; } catch { /* storage shut off */ }
    this.team = new ArenaTeam({
      me: () => this.host.me(), mic: () => voice.mic, toggleMic: () => void voice.toggleMic(),
      talking: (id) => (id === this.host.me() ? voice.speaking : voice.talking(id)),
      muted: (id) => voice.muted(id), setMuted: (id, on) => voice.setMuted(id, on),
    }, storage, doc);
    this.skills = new ArenaSkills(art, { use: (skill) => this.host.skill(skill), carrying: () => this.host.carrying() }, doc);
  }

  /** The scoreboard, the team, the skills and the result line, for the HUD's layer under the windows. */
  get boardElements(): HTMLElement[] {
    return [this.board, this.team.element, this.skills.element, this.result];
  }

  /** The window and the popups; the invitation before the match's own popup, which so lies over it where they meet. */
  get windowElements(): HTMLElement[] {
    return [this.window.window.element, this.invite.window.element, this.prompt.window.element];
  }

  /** The match's phase, 'none' out of one. */
  get phase(): ArenaState['phase'] {
    return this.state?.phase ?? 'none';
  }

  /** In a match (from the loading to the move home). */
  get inMatch(): boolean {
    return this.state !== null && this.state.phase !== 'none';
  }

  /** Equipment, skills and pets are locked (from Accept to the end). */
  get locked(): boolean {
    return this.locked_;
  }

  /** custom (owner 2026-12-23): the enemies Scout shows now ([]: none, always the same list). */
  get pings(): ArenaPings['enemies'] {
    return this.phase === 'live' && this.now() < this.enemiesUntil ? this.enemies : NO_PINGS;
  }

  /** The walk's cap in percent while in a match, null otherwise. */
  get speedCapPct(): number | null {
    return this.inMatch ? ARENA_SPEED_CAP_PCT : null;
  }

  /** A player's name colour: green for the own team, red for the other, null out of a match or for a stranger. */
  nameColor(playerId: number): number | null {
    return this.inMatch ? arenaNameColor(this.myTeam, this.teams, playerId) : null;
  }

  /**
   * A player to attack: on the other team while the match is live (owner 2026-12-22). The World has the last word: it
   * also spares a player still in the own base.
   */
  isEnemy(playerId: number): boolean {
    const team = this.teams.get(playerId);
    return this.phase === 'live' && team !== undefined && team !== this.myTeam;
  }

  /** The own death: in a match no Revive window comes (the match respawns its players), so say when. */
  ownDeath(): void {
    if (!this.inMatch) return;
    this.ownStatus = 'dead';
    const line = `You died: back in your base in ${ARENA_RESPAWN_SEC} seconds.`;
    this.host.system(line);
    this.showResult(line, ARENA_RESPAWN_SEC * 1000);
  }

  handle(m: ArenaMessage): void {
    switch (m.type) {
      case 'arenaState': {
        const { type: _type, ...state } = m;
        this.setState(state);
        return;
      }
      case 'arenaTeams':
        this.teams = new Map(m.teams.map((t) => [t.playerId, t.team]));
        return;
      case 'arenaRoster':
        if (!this.inMatch) return;
        this.team.show(m.members, this.myTeam);
        this.ownStatus = m.members.find((member) => member.playerId === this.host.me())?.status ?? 'here';
        return;
      case 'arenaSkill': {
        this.skills.set(m.skill, m.leftMs, m.coolMs, this.now());
        const said = this.skills.line(m.skill);
        if (m.by !== '' && said !== null) this.host.system(`${m.by} ${said}`);
        return;
      }
      case 'arenaPings':
        this.enemies = m.enemies;
        this.enemiesUntil = this.now() + m.leftMs;
        return;
      case 'arenaLadder': {
        this.window.setLadder(m);
        const line = ladderLine(m, (id) => this.itemName(id));
        if (line !== null) this.host.system(line);
        return;
      }
      case 'arenaVoice':
        if (this.inMatch) this.voice.hear(m.playerId, m.sound);
        return;
      case 'arenaLock':
        this.locked_ = m.locked;
        this.draw();
        return;
      case 'arenaVote':
        this.openPrompt('vote', m.seconds);
        return;
      case 'arenaPrompt':
        if (m.kind === 'close') {
          this.prompt.close();
          if (this.invite.isOpen) this.invite.window.frame.refit(); // back to the phone's usual spot
        }
        else {
          // custom (owner 2026-12-26): a lobby's ready check leaves the window open: when someone declines, the lobby is
          // still there to look at. A ranked match found closes it as before.
          if (m.kind === 'accept' && !this.window.lobbies.inLobby) this.window.close();
          this.openPrompt(m.kind, m.seconds);
          if (this.invite.isOpen) this.invite.window.frame.refit(); // a phone: the invitation makes room (`inviteSpot`)
        }
        return;
      // custom (owner 2026-12-26): the unranked lobbies and the match history
      case 'arenaLobby': {
        const { type: _type, ...lobby } = m;
        this.window.lobbies.setLobby(lobby);
        this.window.draw(); // Join Queue is grey in a lobby
        return;
      }
      case 'arenaLobbies':
        this.window.lobbies.setList(m.lobbies);
        return;
      case 'arenaLobbyResult':
        this.window.lobbies.result(m);
        if (m.text !== '') this.host.system(m.text);
        return;
      case 'arenaInvite':
        if (m.lobbyId === 0) this.invite.close();
        else {
          const { type: _type, ...invite } = m;
          this.invite.open(invite);
          this.prompt.window.frame.raise(); // an open accept popup stays on top (nothing when it is closed)
        }
        return;
      case 'arenaHistory': {
        const { type: _type, ...page } = m;
        this.window.history.page(page);
        return;
      }
      case 'arenaHistoryMatch': {
        const { type: _type, ...match } = m;
        this.window.history.match(match);
        return;
      }
      case 'arenaQueue': {
        const { type: _type, ...queue } = m;
        this.setQueue(queue);
        return;
      }
      case 'arenaResult': {
        const line = resultText(m, this.myTeam);
        this.leftLine = m.end === 'none' ? line : '';
        this.host.system(line);
        this.showResult(line);
        return;
      }
      case 'arenaMoving':
        this.voice.stop();
        this.host.move(m.kind, m.channel, m.kind === 'home' ? this.leftLine : '');
        return;
      case 'arenaChat': {
        const color = m.sameTeam ? ARENA_GREEN : ARENA_RED;
        this.host.chat(`${m.all ? '[All]' : '[Team]'} ${m.name}`, m.text, color);
        return;
      }
    }
  }

  /** Each frame: the clocks. */
  frame(): void {
    if (!this.board.hidden) this.draw();
    if (this.window.isOpen) this.window.draw();
    this.prompt.frame(); // custom (owner 2026-12-25): a popup opened before the HUD had a size is centred now
    if (this.team.shown) this.team.frame();
    this.skills.frame(this.now(), this.inMatch, this.phase === 'live' && this.ownStatus === 'here');
  }

  /**
   * custom (owner 2026-12-26): the connection is gone (a drop, a channel move). The World takes a player who logs out of a
   * waiting lobby, so the lobby, the list, the history shown and an open invitation are forgotten: the next login starts
   * with no lobby until an ARENA_LOBBY says otherwise.
   */
  sessionEnded(): void {
    this.invite.close();
    this.window.lobbies.forget();
    this.window.history.forget();
    this.window.draw();
  }

  dispose(): void {
    const view = this.doc.defaultView ?? window;
    if (this.resultTimer !== undefined) view.clearTimeout(this.resultTimer);
    if (this.popTimer !== undefined) view.clearTimeout(this.popTimer);
    this.voice.stop();
    this.invite.dispose();
    this.team.element.remove();
    this.skills.dispose();
    this.prompt.dispose();
    this.window.dispose();
    this.board.remove();
    this.result.remove();
  }

  private setState(state: ArenaState): void {
    const before = this.state;
    const wasIn = this.inMatch;
    if (state.phase === 'none') {
      this.state = null;
      this.teams.clear();
      this.team.hide();
      this.voice.stop();
      this.skills.reset();
      this.enemies = NO_PINGS;
      this.ownStatus = 'here';
    } else {
      if (!wasIn) this.leftLine = ''; // a new match
      this.state = state;
      this.myTeam = state.myTeam;
    }
    this.stateAt = this.now();
    if (before !== null && this.state !== null) {
      for (const side of [0, 1] as const) {
        if (this.state.score[side] > before.score[side]) this.popOn(side);
      }
      // custom (owner 2026-12-25): the bases swapped in this match: said once (a first state that has them swapped
      // already, as a reconnect's, says nothing)
      if (!before.swapped && this.state.swapped) this.host.system('The bases have swapped. You now respawn in the other base.');
    }
    // custom (owner 2026-12-25): the match is over: its own popups (the forfeit vote, Return / Leave, the Leave question) go
    // with it. Left open, a late press on one sent a Leave that took the player out of the next queue. The accept popup
    // and the shop's Buy question are not the match's, and stay.
    if (state.phase === 'ended' || state.phase === 'none') {
      const kind = this.prompt.kind;
      if (kind === 'vote' || kind === 'return' || kind === 'leave') this.prompt.close();
    }
    this.window.setInMatch(this.inMatch);
    if (!wasIn && this.inMatch) this.window.close();
    this.draw();
  }

  private setQueue(queue: ArenaQueue): void {
    const searching = queue.state === 'searching';
    if (searching && !this.searching) this.host.preload();
    this.searching = searching;
    this.window.setQueue(queue);
  }

  /** Buy: asked first, never over the match's own popup. */
  private askBuy(offer: ArenaOffer): void {
    if (this.prompt.isOpen && this.prompt.kind !== 'buy') return;
    this.asked = offer;
    const what = `${this.itemName(offer.item)}${offer.num > 1 ? ` x${offer.num}` : ''}`;
    this.prompt.open('buy', 0, `Buy ${what} for ${offer.price} Arena Points? It is soul-linked.`);
  }

  /**
   * Where a phone puts the invitation while the accept popup is open: under it when the screen is high enough, else
   * beside it (a phone on its side), on the side with more room. Undefined (the phone's usual spot) when the accept
   * popup is closed.
   */
  private inviteSpot(): { x: number; y: number } | undefined {
    if (!this.prompt.isOpen) return undefined;
    const element = this.invite.window.frame.element, layer = element.parentElement;
    if (layer === null) return undefined;
    const own = element.getBoundingClientRect(), room = layer.getBoundingClientRect();
    const over = this.prompt.window.frame.element.getBoundingClientRect();
    const gap = 8;
    if (over.bottom + gap + own.height <= room.bottom) {
      return { x: Math.max(0, Math.round((room.width - own.width) / 2)), y: Math.round(over.bottom - room.top + gap) };
    }
    const right = room.right - over.right, left = over.left - room.left;
    const x = right >= left ? Math.min(over.right - room.left + gap, room.width - own.width) : Math.max(0, over.left - room.left - gap - own.width);
    return { x: Math.round(x), y: Math.round(over.top - room.top) };
  }

  private itemName(id: number): string {
    return this.host.item(id)?.name ?? `Item ${id}`;
  }

  /**
   * custom (owner 2026-12-26): a popup with the words of the match it is about. In a lobby (the World says so again after
   * every channel move, until the match ends or the player leaves it) the match is unranked: no loss, no queue bar.
   */
  private openPrompt(kind: ArenaPromptKind, seconds: number): void {
    const unranked = this.window.lobbies.inLobby ? UNRANKED_QUESTIONS[kind] : undefined;
    if (unranked !== undefined) this.prompt.open(kind, seconds, unranked);
    else this.prompt.open(kind, seconds);
  }

  private answer(kind: ArenaPromptKind, yes: boolean): void {
    if (kind === 'accept') this.host.accept(yes);
    else if (kind === 'vote') this.host.vote(yes);
    else if (kind === 'buy') {
      if (yes && this.asked !== null) this.host.buy(this.asked.item, this.asked.price);
    }
    else if (yes === (kind === 'leave')) this.host.leave(); // Return / Leave: No leaves; the Leave question: Yes does
  }

  private draw(): void {
    const model = this.state === null ? null : scoreboardModel(this.state, this.now() - this.stateAt);
    this.board.hidden = model === null && !this.locked_;
    this.lock.hidden = !this.locked_;
    this.lockWord.hidden = model !== null;
    this.clock.hidden = model === null;
    for (const side of this.sides) side.element.hidden = model === null;
    this.sub.hidden = model === null || model.sub === '';
    if (model === null) return;
    model.sides.forEach((side, i) => {
      const drawn = this.sides[i]!;
      drawn.element.classList.toggle('is-own', side.own);
      put(drawn.name, side.name);
      put(drawn.kills, String(side.kills));
      drawn.bar.style.width = `${Math.round(side.part * 100)}%`;
    });
    put(this.clock, model.clock);
    this.clock.classList.toggle('is-warn', model.warn);
    put(this.sub, model.sub);
  }

  private popOn(side: 0 | 1): void {
    const view = this.doc.defaultView ?? window;
    this.pop.textContent = '+1';
    this.pop.dataset.side = String(side);
    this.pop.hidden = false;
    // restart the animation
    this.pop.classList.remove('is-on');
    void this.pop.offsetWidth;
    this.pop.classList.add('is-on');
    if (this.popTimer !== undefined) view.clearTimeout(this.popTimer);
    this.popTimer = view.setTimeout(() => {
      this.popTimer = undefined;
      this.pop.hidden = true;
      this.pop.classList.remove('is-on');
    }, POP_MS);
  }

  private showResult(line: string, ms = RESULT_MS): void {
    const view = this.doc.defaultView ?? window;
    this.result.textContent = line;
    this.result.hidden = false;
    if (this.resultTimer !== undefined) view.clearTimeout(this.resultTimer);
    this.resultTimer = view.setTimeout(() => {
      this.resultTimer = undefined;
      this.result.hidden = true;
    }, ms);
  }
}
