// custom (owner 2026-12-17): Arena 6v6's words and rules in the client (world/arena/arenaModel.ts).
import { describe, expect, it } from 'vitest';
import type { ArenaLadder, ArenaQueue, ArenaResult, ArenaState } from '@flyffweb/protocol';
import {
  ARENA_GREEN, ARENA_RED, arenaNameColor, arenaTier, clampSpeed, ladderLine, nameColor, queueStateNow, queueText, rankText, resultText, scoreboardModel, shopLines,
} from '../src/world/arena/arenaModel';

const LIVE: ArenaState = { phase: 'live', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 };

describe('scoreboardModel', () => {
  it('counts 12 down at 18 s into the preparation, with the own team and the target under it', () => {
    const m = scoreboardModel({ ...LIVE, phase: 'prep', sincePhaseMs: 15_000 }, 3_000)!;
    expect([m.clock, m.sub]).toEqual(['00:12', 'Preparing · you are Team A\nFirst to 30 kills · limit 15:00']);
    expect(m.warn).toBe(false);
    expect(scoreboardModel({ ...LIVE, phase: 'prep', myTeam: 1 }, 0)!.sub).toContain('you are Team B');
  });

  it('shows 04:32 272 s after the live start, Team A left and Team B right, no line under it', () => {
    const m = scoreboardModel({ ...LIVE, score: [12, 9], sinceLiveMs: 270_000 }, 2_000)!;
    expect(m).toEqual({
      sides: [{ name: 'TEAM A', own: true, kills: 12, part: 0.4 }, { name: 'TEAM B', own: false, kills: 9, part: 0.3 }],
      clock: '04:32', sub: '', warn: false,
    });
  });

  it('marks the own side wherever it stands, and fills a side no further than the target', () => {
    const m = scoreboardModel({ ...LIVE, myTeam: 1, score: [31, 15] }, 0)!;
    expect(m.sides.map((s) => s.own)).toEqual([false, true]);
    expect(m.sides.map((s) => s.part)).toEqual([1, 0.5]);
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
    expect(scoreboardModel({ ...LIVE, phase: 'loading' }, 0)!.clock).toBe('00:00');
    expect(scoreboardModel({ ...LIVE, phase: 'loading' }, 0)!.sub).toBe('Waiting for players…');
    expect(scoreboardModel({ ...LIVE, phase: 'ended', score: [30, 21] }, 0)!.clock).toBe('FINAL');
    expect(scoreboardModel({ ...LIVE, phase: 'none' }, 0)).toBeNull();
  });

  it('never counts the preparation below 0', () => {
    expect(scoreboardModel({ ...LIVE, phase: 'prep', sincePhaseMs: 40_000 }, 0)!.clock).toBe('00:00');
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
  });

  it('the bar is over once its seconds are: out of the queue again, with no word from the World', () => {
    const q: ArenaQueue = { state: 'barred', seconds: 3, rank: 120, wins: 14, losses: 9 };
    expect(queueStateNow(q, 2_999)).toBe('barred');
    expect(queueStateNow(q, 3_000)).toBe('out');
    expect(queueText(q, 9_000)).toBe('Queue: not in the queue');
    expect(queueStateNow({ ...q, state: 'searching' }, 9_000)).toBe('searching');
  });

  it('the result line, from my side', () => {
    const win: ArenaResult = { end: 'win', winner: 0, delta: 18, newRank: 138, kind: 'ranked' };
    expect(resultText(win, 0)).toBe('Victory! Rank +18 (now 138, Bronze)');
    expect(resultText({ ...win, winner: 1, delta: -18, newRank: 102 }, 0)).toBe('Defeat. Rank -18 (now 102, Bronze)');
    expect(resultText({ ...win, end: 'draw', winner: -1, delta: 0, newRank: 120 }, 0)).toBe('Draw: no rank change.');
    expect(resultText({ ...win, end: 'forfeit', winner: -1, delta: 0, newRank: 120 }, 1)).toBe('The match was forfeited: no rank change.');
    expect(resultText({ ...win, end: 'cancel', winner: -1, delta: 0, newRank: 120 }, 1)).toBe('The match was cancelled: no rank change.');
    // the World's result with no end yet: this player left, the match goes on
    expect(resultText({ ...win, end: 'none', winner: -1, delta: -20, newRank: 0 }, 0)).toBe('You left the match: Rank -20 (now 0)');
    expect(resultText({ ...win, end: 'none', winner: -1, delta: 0, newRank: 0 }, 0)).toBe('You left the match.');
  });

  it.each(['test', 'unranked'] as const)('owner 2026-12-26: a %s match changes no rank, and its result line never speaks of one', (kind) => {
    const none: ArenaResult = { end: 'win', winner: 0, delta: 0, newRank: 0, kind };
    expect(resultText(none, 0)).toBe('Victory!');
    expect(resultText(none, 1)).toBe('Defeat.');
    expect(resultText({ ...none, end: 'draw', winner: -1 }, 0)).toBe('Draw.');
    expect(resultText({ ...none, end: 'forfeit', winner: -1 }, 0)).toBe('The match was forfeited.');
    expect(resultText({ ...none, end: 'cancel', winner: -1 }, 0)).toBe('The match was cancelled.');
    expect(resultText({ ...none, end: 'none', winner: -1 }, 0)).toBe('You left the match.');
    // whatever numbers came with it
    for (const end of ['none', 'win', 'draw', 'forfeit', 'cancel'] as const)
      expect(resultText({ ...none, end, delta: -20, newRank: 480 }, 0)).not.toMatch(/rank/i);
  });
});

describe('the ladder (custom, owner 2026-12-23)', () => {
  const LADDER: ArenaLadder = {
    news: 'now', gain: { match: 0, firstWin: 0, tier: 0 }, item: 0, open: true, points: 470, weekPoints: 480, weekCap: 1500,
    weekMatches: 7, bonusMatches: 10, tierBonus: 60, firstWin: 80,
    offers: [{ item: 26970, num: 1, price: 150, limit: 1, bought: 0 }, { item: 2029, num: 3, price: 100, limit: 1, bought: 1 }],
  };
  const name = (id: number) => (id === 26970 ? 'Obsidian Stone' : 'Diamond');

  it('the tiers start where the server has them (ArenaRules.h ArenaTierOf)', () => {
    const at = (rank: number) => arenaTier(rank).name;
    expect([0, 99, 100, 399, 400, 699, 700, 999, 1000, 1299, 1300, 5000].map(at)).toEqual([
      'Unranked', 'Unranked', 'Bronze', 'Bronze', 'Silver', 'Silver', 'Gold', 'Gold', 'Platinum', 'Platinum', 'Diamond', 'Diamond',
    ]);
  });

  it('the rank line: the tier, the rank, and the way to the next', () => {
    expect(rankText(420)).toBe('Silver · rank 420 (280 to Gold)');
    expect(rankText(0)).toBe('Unranked · rank 0 (100 to Bronze)');
    expect(rankText(1350)).toBe('Diamond · rank 1350');
  });

  it('the shop\'s lines: the points, the week, the first win, the weekly bonus', () => {
    expect(shopLines(LADDER, 420)).toEqual(['This week: 480 of 1,500', 'First win today: +80', 'Silver bonus: +60 at 10 matches (7 so far)']);
    const had: ArenaLadder = { ...LADDER, firstWin: 0, tierBonus: 0, weekMatches: 12 };
    expect(shopLines(had, 420)).toEqual(['This week: 480 of 1,500', 'First win today: done', 'Silver bonus: done this week']);
    // unranked: no bonus to have, so say how to get one
    expect(shopLines({ ...LADDER, tierBonus: 0 }, 40)[2]).toBe('Weekly bonus: from Bronze (rank 100)');
  });

  it('what a match paid, and why nothing', () => {
    const paid = (match: number, firstWin: number, tier: number) => ladderLine({ ...LADDER, news: 'paid', gain: { match, firstWin, tier } }, name);
    expect(paid(20, 0, 0)).toBe('+20 Arena Points.');
    expect(paid(30, 80, 0)).toBe('+110 Arena Points: match 30, first win today 80.');
    expect(paid(30, 80, 60)).toBe('+170 Arena Points: match 30, first win today 80, weekly bonus 60.');
    expect(paid(0, 0, 0)).toBe('No Arena Points: you have this week\'s 1,500 already.');
  });

  it('what became of a purchase; the World\'s plain numbers say nothing', () => {
    const line = (news: ArenaLadder['news'], item: number) => ladderLine({ ...LADDER, news, item }, name);
    expect(line('now', 0)).toBeNull();
    expect(line('bought', 26970)).toBe('You bought Obsidian Stone.');
    expect(line('bought', 2029)).toBe('You bought Diamond x3.');
    expect(line('limit', 26970)).toBe('You have bought this week\'s Obsidian Stone. It is back on Monday.');
    expect(line('short', 26970)).toBe('You do not have enough Arena Points.');
    expect(line('failed', 26970)).toBe('The purchase did not go through. Try again later.');
  });
});
