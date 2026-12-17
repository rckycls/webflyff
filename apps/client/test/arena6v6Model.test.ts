// custom (owner 2026-12-17): Arena 6v6's words and rules in the client (world/arena/arenaModel.ts).
import { describe, expect, it } from 'vitest';
import type { ArenaQueue, ArenaResult, ArenaState } from '@flyffweb/protocol';
import {
  ARENA_GREEN, ARENA_RED, arenaNameColor, clampSpeed, nameColor, queueText, resultText, scoreboardModel,
} from '../src/world/arena/arenaModel';

const LIVE: ArenaState = { phase: 'live', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 };

describe('scoreboardModel', () => {
  it('shows PREPARING 12 at 18 s into the preparation', () => {
    const m = scoreboardModel({ ...LIVE, phase: 'prep', sincePhaseMs: 15_000 }, 3_000)!;
    expect(m.clock).toBe('PREPARING 12');
    expect(m.warn).toBe(false);
  });

  it('shows 04:32 272 s after the live start, Team A left and Team B right, the target line under', () => {
    const m = scoreboardModel({ ...LIVE, score: [12, 9], sinceLiveMs: 270_000 }, 2_000)!;
    expect(m).toEqual({ left: 'TEAM A  12', right: '9  TEAM B', clock: '04:32', sub: 'first to 30 kills · limit 15:00', warn: false });
  });

  it('turns red at 1:30 with 0-0 and says when the forfeit vote opens', () => {
    expect(scoreboardModel({ ...LIVE, sinceLiveMs: 89_000 }, 0)!.warn).toBe(false);
    const m = scoreboardModel({ ...LIVE, sinceLiveMs: 90_000 }, 0)!;
    expect(m.warn).toBe(true);
    expect(m.sub).toBe('No kills yet: forfeit vote at 2:00');
    expect(scoreboardModel({ ...LIVE, sinceLiveMs: 130_000 }, 0)!.sub).toBe('No kills yet: forfeit vote at 4:00');
    expect(scoreboardModel({ ...LIVE, score: [1, 0], sinceLiveMs: 90_000 }, 0)!.warn).toBe(false);
  });

  it('flashes in the last minute before 15:00', () => {
    expect(scoreboardModel({ ...LIVE, score: [3, 2], sinceLiveMs: 839_000 }, 0)!.warn).toBe(false);
    expect(scoreboardModel({ ...LIVE, score: [3, 2], sinceLiveMs: 840_000 }, 0)!.warn).toBe(true);
  });

  it('waits for the players while loading, says FINAL once ended, and shows nothing out of a match', () => {
    expect(scoreboardModel({ ...LIVE, phase: 'loading' }, 0)!.clock).toBe('WAITING');
    expect(scoreboardModel({ ...LIVE, phase: 'loading' }, 0)!.sub).toBe('Waiting for players…');
    expect(scoreboardModel({ ...LIVE, phase: 'ended', score: [30, 21] }, 0)!.clock).toBe('FINAL');
    expect(scoreboardModel({ ...LIVE, phase: 'none' }, 0)).toBeNull();
  });

  it('never counts the preparation below 0', () => {
    expect(scoreboardModel({ ...LIVE, phase: 'prep', sincePhaseMs: 40_000 }, 0)!.clock).toBe('PREPARING 0');
  });
});

describe('name colours', () => {
  it('own team green, the other team red', () => {
    expect(nameColor(0, 0)).toBe('green');
    expect(nameColor(0, 1)).toBe('red');
    expect(nameColor(1, 1)).toBe('green');
    expect(nameColor(1, 0)).toBe('red');
  });

  it('as a tag colour: green or red for a member, none for someone outside the match', () => {
    const teams = new Map([[7, 0 as const], [8, 1 as const]]);
    expect(arenaNameColor(0, teams, 7)).toBe(ARENA_GREEN);
    expect(arenaNameColor(0, teams, 8)).toBe(ARENA_RED);
    expect(arenaNameColor(0, teams, 9)).toBeNull();
  });
});

describe('clampSpeed', () => {
  it('caps at the percentage of the base, keeps slows', () => {
    expect(clampSpeed(1.4, 100)).toBe(1.0);
    expect(clampSpeed(0.6, 100)).toBe(0.6);
    expect(clampSpeed(0.15, 100, 0.1)).toBeCloseTo(0.1);
    expect(clampSpeed(0.15, 120, 0.1)).toBeCloseTo(0.12);
  });
});

describe('the window lines', () => {
  it('the queue: out, searching with its time, barred with its time', () => {
    const q: ArenaQueue = { state: 'searching', seconds: 30, rank: 120, wins: 14, losses: 9 };
    expect(queueText(q, 4_000)).toBe('Queue: searching... 0:34');
    expect(queueText({ ...q, state: 'out' }, 4_000)).toBe('Queue: not in the queue');
    expect(queueText({ ...q, state: 'barred', seconds: 300 }, 61_000)).toBe('Queue: barred for 3:59 (you left a match)');
    expect(queueText({ ...q, state: 'barred', seconds: 3 }, 9_000)).toBe('Queue: barred for 0:00 (you left a match)');
  });

  it('the result line, from my side', () => {
    const win: ArenaResult = { end: 'win', winner: 0, delta: 18, newRank: 138 };
    expect(resultText(win, 0)).toBe('Victory! Rank +18 (now 138)');
    expect(resultText({ end: 'win', winner: 1, delta: -18, newRank: 102 }, 0)).toBe('Defeat. Rank -18 (now 102)');
    expect(resultText({ end: 'draw', winner: -1, delta: 0, newRank: 120 }, 0)).toBe('Draw: no rank change.');
    expect(resultText({ end: 'forfeit', winner: -1, delta: 0, newRank: 120 }, 1)).toBe('The match was forfeited: no rank change.');
    expect(resultText({ end: 'cancel', winner: -1, delta: 0, newRank: 120 }, 1)).toBe('The match was cancelled: no rank change.');
    expect(resultText({ end: 'win', winner: 1, delta: -20, newRank: 0 }, 0, true)).toBe('You left the match: Rank -20 (now 0)');
  });
});
