// custom (owner 2026-12-17): Arena 6v6 on the screen. The World's ARENA_* snapshots (the protocol's world/arena.ts) come
// in through `handle`; this keeps the match's state and draws:
//
//   the scoreboard   top centre: TEAM A n · the clock · n TEAM B, the target line under it, the own side marked, a +1
//                    on a kill; the padlock LOCKED badge beside it from Accept to the end (ARENA_LOCK)
//   the window       Start > Events > Arena 6v6 (arenaWindow.ts)
//   the popups       accept, the forfeit vote, Return / Leave, the Leave question (arenaPrompt.ts)
//   the result       a line in the middle of the screen for a few seconds, and in the chat
//
// and hands the rest to the host (WorldScreen): the answers to send, the match chat lines, the channel move, the
// preload of the arena map when a search starts. It also answers the name colours (`nameColor`) and the speed cap
// (`speedCapPct`) the world asks for.

import type { ArenaMessage, ArenaQueue, ArenaState } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { ArenaPrompt } from './arenaPrompt';
import type { ArenaPromptKind } from './arenaPrompt';
import { ArenaWindow } from './arenaWindow';
import { ARENA_GREEN, ARENA_RED, ARENA_SPEED_CAP_PCT, arenaNameColor, resultText, scoreboardModel } from './arenaModel';

export interface ArenaHost {
  join(): void;
  leave(): void;
  accept(ok: boolean): void;
  vote(forfeit: boolean): void;
  /** A match chat line: `sender` with its [All] / [Team] tag; `color` green for a teammate, red for an enemy. */
  chat(sender: string, text: string, color: number): void;
  /** A line in the chat's system colour. */
  system(text: string): void;
  /** Go to the arena's channel, or back to the player's own. */
  move(kind: 'arena' | 'home', channel: number): void;
  /** Start loading the arena map (a search started). */
  preload(): void;
}

const ARENA_6V6_TYPES: ReadonlySet<string> = new Set<ArenaMessage['type']>([
  'arenaState', 'arenaVote', 'arenaLock', 'arenaPrompt', 'arenaQueue', 'arenaResult', 'arenaMoving', 'arenaChat', 'arenaTeams',
]);

/** One of Arena 6v6's snapshots (not the Guild Siege's own arenaEnter / arenaExit). */
export function isArena6v6Message<T extends { type: string }>(m: T): m is T & ArenaMessage {
  return ARENA_6V6_TYPES.has(m.type);
}

/** The arena's world (WI_WORLD_ARENA6V6) and a place in its battle zone's middle (Resource/ArenaMap1.txt) to preload. */
export const ARENA_6V6_WORLD = 249;
export const ARENA_6V6_MIDDLE: [number, number, number] = [814, 0, 536];

const RESULT_MS = 6_000;
const POP_MS = 900;

const PADLOCK = '<svg viewBox="0 0 12 14" width="12" height="14" aria-hidden="true"><path d="M3 6V4a3 3 0 0 1 6 0v2" '
  + 'fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="1" y="6" width="10" height="8" rx="1.5" fill="currentColor"/></svg>';

export class Arena6v6Hud {
  readonly board: HTMLElement;
  readonly result: HTMLElement;
  readonly window: ArenaWindow;
  readonly prompt: ArenaPrompt;
  private readonly score: HTMLElement;
  private readonly sides: [HTMLElement, HTMLElement];
  private readonly clock: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly lock: HTMLElement;
  private readonly pop: HTMLElement;
  private state: ArenaState | null = null;
  private stateAt = 0;
  private myTeam: 0 | 1 = 0;
  private teams = new Map<number, 0 | 1>();
  private locked_ = false;
  private searching = false;
  private leaving = false;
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
    this.score = el('div', 'hud-arena-score');
    const a = el('span', 'hud-arena-side');
    a.dataset.side = '0';
    const b = el('span', 'hud-arena-side');
    b.dataset.side = '1';
    this.sides = [a, b];
    this.clock = el('span', 'hud-arena-clock');
    this.score.append(a, this.clock, b);
    this.sub = el('div', 'hud-arena-sub');
    this.lock = el('div', 'hud-arena-lock');
    this.lock.innerHTML = `${PADLOCK}<span>LOCKED</span>`;
    this.lock.title = 'Equipment and skills are locked during an Arena match.';
    this.lock.hidden = true;
    this.pop = el('span', 'hud-arena-pop');
    this.pop.hidden = true;
    this.board.append(this.score, this.sub, this.lock, this.pop);
    this.result = el('div', 'hud-arena-result');
    this.result.hidden = true;
    this.result.setAttribute('role', 'status');

    this.prompt = new ArenaPrompt(art, (kind, yes) => this.answer(kind, yes), doc);
    this.window = new ArenaWindow(art, () => this.host.join(), (inMatch) => {
      if (inMatch) this.prompt.open('leave', 0);
      else this.host.leave();
    }, now, doc);
  }

  /** The scoreboard and the result line, for the HUD's layer under the windows. */
  get boardElements(): HTMLElement[] {
    return [this.board, this.result];
  }

  /** The window and the popups. */
  get windowElements(): HTMLElement[] {
    return [this.window.window.element, this.prompt.window.element];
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

  /** The walk's cap in percent while in a match, null otherwise. */
  get speedCapPct(): number | null {
    return this.inMatch ? ARENA_SPEED_CAP_PCT : null;
  }

  /** A player's name colour: green for the own team, red for the other, null out of a match or for a stranger. */
  nameColor(playerId: number): number | null {
    return this.inMatch ? arenaNameColor(this.myTeam, this.teams, playerId) : null;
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
      case 'arenaLock':
        this.locked_ = m.locked;
        this.draw();
        return;
      case 'arenaVote':
        this.prompt.open('vote', m.seconds);
        return;
      case 'arenaPrompt':
        if (m.kind === 'close') this.prompt.close();
        else {
          if (m.kind === 'accept') this.window.close();
          this.prompt.open(m.kind, m.seconds);
        }
        return;
      case 'arenaQueue': {
        const { type: _type, ...queue } = m;
        this.setQueue(queue);
        return;
      }
      case 'arenaResult': {
        const line = resultText(m, this.myTeam, this.leaving);
        this.leaving = false;
        if (line === '') return;
        this.host.system(line);
        this.showResult(line);
        return;
      }
      case 'arenaMoving':
        this.host.move(m.kind, m.channel);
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
  }

  dispose(): void {
    const view = this.doc.defaultView ?? window;
    if (this.resultTimer !== undefined) view.clearTimeout(this.resultTimer);
    if (this.popTimer !== undefined) view.clearTimeout(this.popTimer);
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
    } else {
      this.state = state;
      this.myTeam = state.myTeam;
    }
    this.stateAt = this.now();
    if (before !== null && this.state !== null) {
      for (const side of [0, 1] as const) {
        if (this.state.score[side] > before.score[side]) this.popOn(side);
      }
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

  private answer(kind: ArenaPromptKind, yes: boolean): void {
    if (kind === 'accept') this.host.accept(yes);
    else if (kind === 'vote') this.host.vote(yes);
    else if (kind === 'return' && !yes) this.leaveMatch();
    else if (kind === 'leave' && yes) this.leaveMatch();
  }

  private leaveMatch(): void {
    this.leaving = true;
    this.host.leave();
  }

  private draw(): void {
    const model = this.state === null ? null : scoreboardModel(this.state, this.now() - this.stateAt);
    this.board.hidden = model === null && !this.locked_;
    this.lock.hidden = !this.locked_;
    this.score.hidden = model === null;
    this.sub.hidden = model === null;
    if (model === null) return;
    this.sides[0].textContent = model.left;
    this.sides[1].textContent = model.right;
    this.sides[0].classList.toggle('is-own', this.myTeam === 0);
    this.sides[1].classList.toggle('is-own', this.myTeam === 1);
    this.clock.textContent = model.clock;
    this.clock.classList.toggle('is-warn', model.warn);
    this.sub.textContent = model.sub;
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

  private showResult(line: string): void {
    const view = this.doc.defaultView ?? window;
    this.result.textContent = line;
    this.result.hidden = false;
    if (this.resultTimer !== undefined) view.clearTimeout(this.resultTimer);
    this.resultTimer = view.setTimeout(() => {
      this.resultTimer = undefined;
      this.result.hidden = true;
    }, RESULT_MS);
  }
}
