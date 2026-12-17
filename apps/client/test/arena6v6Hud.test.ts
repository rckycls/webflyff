// @vitest-environment jsdom
// custom (owner 2026-12-17): Arena 6v6's HUD (world/arena/arena6v6Hud.ts): the World's ARENA_* snapshots to the
// scoreboard, the lock badge, the Arena window, the popups, the match chat and the result; the player's answers to the host.

import { afterEach, describe, expect, it } from 'vitest';
import type { ArenaMessage, ArenaState } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { Arena6v6Hud, isArena6v6Message } from '../src/world/arena/arena6v6Hud';
import type { ArenaHost } from '../src/world/arena/arena6v6Hud';
import { ARENA_GREEN, ARENA_RED } from '../src/world/arena/arenaModel';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const LIVE: ArenaState = { phase: 'live', myTeam: 0, score: [3, 2], swapped: false, sincePhaseMs: 0, sinceLiveMs: 272_000 };

function make() {
  const calls: string[] = [];
  let now = 1_000;
  const host: ArenaHost = {
    join: () => calls.push('join'),
    leave: () => calls.push('leave'),
    accept: (ok) => calls.push(`accept ${ok}`),
    vote: (forfeit) => calls.push(`vote ${forfeit}`),
    chat: (sender, text) => calls.push(`chat ${sender}: ${text}`),
    system: (text) => calls.push(`system ${text}`),
    move: (kind, channel) => calls.push(`move ${kind} ${channel}`),
    preload: () => calls.push('preload'),
  };
  const hud = new Arena6v6Hud(art, host, () => now);
  document.body.append(hud.board, hud.window.window.element, hud.prompt.window.element, hud.result);
  const send = (m: ArenaMessage) => hud.handle(m);
  return { hud, calls, send, tick: (ms: number) => { now += ms; hud.frame(); } };
}
const text = (e: Element) => e.textContent ?? '';
const press = (root: Element, selector: string) => root.querySelector<HTMLButtonElement>(selector)!.click();

afterEach(() => document.body.replaceChildren());

describe('Arena6v6Hud (custom, owner 2026-12-17)', () => {
  it('the scoreboard: both sides, the clock counting from the state, my side marked', () => {
    const { hud, send, tick } = make();
    expect(hud.board.hidden).toBe(true);
    send({ type: 'arenaState', ...LIVE });
    tick(0);
    expect(hud.board.hidden).toBe(false);
    expect(text(hud.board)).toContain('TEAM A  3');
    expect(text(hud.board)).toContain('2  TEAM B');
    expect(text(hud.board)).toContain('04:32');
    expect(text(hud.board)).toContain('first to 30 kills · limit 15:00');
    expect(hud.board.querySelector('[data-side="0"]')!.classList.contains('is-own')).toBe(true);
    expect(hud.board.querySelector('[data-side="1"]')!.classList.contains('is-own')).toBe(false);
    tick(3_000);
    expect(text(hud.board)).toContain('04:35');
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    tick(0);
    expect(hud.board.hidden).toBe(true);
  });

  it('a kill pops +1 on the scoring side', () => {
    const { hud, send } = make();
    send({ type: 'arenaState', ...LIVE });
    send({ type: 'arenaState', ...LIVE, score: [3, 3] });
    const pop = hud.board.querySelector<HTMLElement>('.hud-arena-pop')!;
    expect(pop.textContent).toBe('+1');
    expect(pop.dataset.side).toBe('1');
  });

  it('the lock badge shows from Accept, with or without a match', () => {
    const { hud, send } = make();
    send({ type: 'arenaLock', locked: true });
    expect(hud.board.hidden).toBe(false);
    const lock = hud.board.querySelector<HTMLElement>('.hud-arena-lock')!;
    expect(lock.hidden).toBe(false);
    expect(text(lock)).toContain('LOCKED');
    expect(hud.locked).toBe(true);
    send({ type: 'arenaLock', locked: false });
    expect(hud.board.hidden).toBe(true);
    expect(hud.locked).toBe(false);
  });

  it('the accept popup answers the World; the World closes it with kind close', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect(hud.prompt.kind).toBe('accept');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    expect(calls).toEqual(['accept true']);
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    expect(hud.prompt.isOpen).toBe(false);
    expect(calls).toEqual(['accept true']);
  });

  it('the forfeit vote and the Return / Leave box', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaVote', seconds: 15 });
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    press(hud.prompt.window.element, '[data-arena="no"]');
    expect(calls).toEqual(['vote true', 'leave']);
  });

  it('the queue: the window line, the preload once per search', () => {
    const { hud, calls, send, tick } = make();
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 120, wins: 14, losses: 9 });
    hud.window.open();
    tick(4_000);
    expect(text(hud.window.window.element)).toContain('Your rank: 120');
    expect(text(hud.window.window.element)).toContain('Wins 14');
    expect(text(hud.window.window.element)).toContain('Queue: searching... 0:04');
    send({ type: 'arenaQueue', state: 'searching', seconds: 4, rank: 120, wins: 14, losses: 9 });
    expect(calls.filter((c) => c === 'preload')).toHaveLength(1);
    send({ type: 'arenaQueue', state: 'out', seconds: 0, rank: 120, wins: 14, losses: 9 });
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 120, wins: 14, losses: 9 });
    expect(calls.filter((c) => c === 'preload')).toHaveLength(2);
  });

  it('the window: Join Queue, Leave the queue, and Leave Match asks first', () => {
    const { hud, calls, send } = make();
    hud.window.open();
    press(hud.window.window.element, '[data-arena="join"]');
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 0, wins: 0, losses: 0 });
    press(hud.window.window.element, '[data-arena="leave"]');
    expect(calls).toEqual(['join', 'preload', 'leave']);
    send({ type: 'arenaState', ...LIVE });
    hud.window.open();
    press(hud.window.window.element, '[data-arena="leave"]');
    expect(hud.prompt.kind).toBe('leave');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    expect(calls).toEqual(['join', 'preload', 'leave', 'leave']);
  });

  it('name colours: my team green, the other red, nobody outside a match', () => {
    const { hud, send } = make();
    send({ type: 'arenaTeams', teams: [{ playerId: 7, team: 0 }, { playerId: 8, team: 1 }] });
    send({ type: 'arenaState', ...LIVE, myTeam: 1 });
    expect(hud.nameColor(7)).toBe(ARENA_RED);
    expect(hud.nameColor(8)).toBe(ARENA_GREEN);
    expect(hud.nameColor(9)).toBeNull();
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    expect(hud.nameColor(8)).toBeNull();
  });

  it('the speed cap holds from the loading to the end', () => {
    const { hud, send } = make();
    expect(hud.speedCapPct).toBeNull();
    for (const phase of ['loading', 'prep', 'live'] as const) {
      send({ type: 'arenaState', ...LIVE, phase });
      expect(hud.speedCapPct).toBe(100);
    }
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    expect(hud.speedCapPct).toBeNull();
  });

  it('the window gets out of the way: closed by a match found and by the match start, not while in it', () => {
    const { hud, send } = make();
    hud.window.open();
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect(hud.window.isOpen).toBe(false);
    hud.window.open();
    send({ type: 'arenaState', ...LIVE, phase: 'loading' });
    expect(hud.window.isOpen).toBe(false);
    hud.window.open();
    send({ type: 'arenaState', ...LIVE });
    expect(hud.window.isOpen).toBe(true);
  });

  it("takes Arena 6v6's snapshots, not the Guild Siege's arenaEnter / arenaExit", () => {
    expect(isArena6v6Message({ type: 'arenaState' })).toBe(true);
    expect(isArena6v6Message({ type: 'arenaTeams' })).toBe(true);
    expect(isArena6v6Message({ type: 'arenaEnter' })).toBe(false);
    expect(isArena6v6Message({ type: 'arenaExit' })).toBe(false);
  });

  it('a Leave Match answered Yes charges the result line as a leaver', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaState', ...LIVE });
    hud.window.open();
    press(hud.window.window.element, '[data-arena="leave"]');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaResult', end: 'win', winner: 1, delta: -20, newRank: 0 });
    expect(calls).toEqual(['leave', 'system You left the match: Rank -20 (now 0)']);
  });

  it('match chat, the result, and the channel move go to the host', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaState', ...LIVE });
    send({ type: 'arenaChat', all: true, sameTeam: false, name: 'Foe', text: 'gg' });
    send({ type: 'arenaChat', all: false, sameTeam: true, name: 'Ally', text: 'push' });
    send({ type: 'arenaResult', end: 'win', winner: 0, delta: 18, newRank: 138 });
    send({ type: 'arenaMoving', kind: 'home', channel: 1 });
    expect(calls).toEqual(['chat [All] Foe: gg', 'chat [Team] Ally: push', 'system Victory! Rank +18 (now 138)', 'move home 1']);
    expect(hud.result.hidden).toBe(false);
    expect(text(hud.result)).toContain('Victory!');
  });
});
