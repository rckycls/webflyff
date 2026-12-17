// custom (owner 2026-12-17): Arena 6v6's words and rules in the client (the protocol's world/arena.ts; the outer repo's
// docs/superpowers/specs/2026-12-17-arena-5v5-design.md, "Window and screens"). The World decides everything; these
// only turn its state into what the screen shows. The clocks count from when the state came (`elapsedMs`), so every
// player's clock follows the server's to within the network delay.

import type { ArenaQueue, ArenaResult, ArenaState } from '@flyffweb/protocol';

/** Arena.lua's defaults (the preparation, the target, the limit, the vote): the client is not sent them. */
export const ARENA_PREP_MS = 30_000;
export const ARENA_KILLS = 30;
export const ARENA_LIMIT_MS = 15 * 60_000;
export const ARENA_VOTE_EVERY_MS = 120_000;
export const ARENA_WARN_MS = 90_000;
/** The speed cap, in percent of the walk with no bonuses (Arena.lua nSpeedCapPct). */
export const ARENA_SPEED_CAP_PCT = 100;

/** Own team and enemy name colours (0xAARRGGBB, as the name tags take them). */
export const ARENA_GREEN = 0xff40e040;
export const ARENA_RED = 0xffff4848;

export interface ScoreboardModel {
  left: string;
  right: string;
  clock: string;
  sub: string;
  /** The clock is red: no kill at 1:30 and later, or the last minute before the limit. */
  warn: boolean;
}

/** mm:ss. */
function mmss(ms: number): string {
  const sec = Math.floor(Math.max(0, ms) / 1000);
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/** m:ss. */
function mss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The banner at the top centre, or null out of a match. `elapsedMs`: since the state came. */
export function scoreboardModel(s: ArenaState, elapsedMs: number): ScoreboardModel | null {
  if (s.phase === 'none') return null;
  const left = `TEAM A  ${s.score[0]}`;
  const right = `${s.score[1]}  TEAM B`;
  const target = `first to ${ARENA_KILLS} kills · limit ${mmss(ARENA_LIMIT_MS)}`;
  const elapsed = Math.max(0, elapsedMs);
  if (s.phase === 'loading') return { left, right, clock: 'WAITING', sub: 'Waiting for players…', warn: false };
  if (s.phase === 'prep') {
    const left0 = Math.max(0, Math.ceil((ARENA_PREP_MS - s.sincePhaseMs - elapsed) / 1000));
    return { left, right, clock: `PREPARING ${left0}`, sub: target, warn: false };
  }
  if (s.phase === 'ended') return { left, right, clock: 'FINAL', sub: target, warn: false };
  const live = s.sinceLiveMs + elapsed;
  if (s.score[0] === 0 && s.score[1] === 0 && live >= ARENA_WARN_MS) {
    const next = (Math.floor(live / ARENA_VOTE_EVERY_MS) + 1) * ARENA_VOTE_EVERY_MS;
    return { left, right, clock: mmss(live), sub: `No kills yet: forfeit vote at ${mss(next / 1000)}`, warn: true };
  }
  return { left, right, clock: mmss(live), sub: target, warn: live >= ARENA_LIMIT_MS - 60_000 };
}

/** From each player's own side: the own team green, the other red. */
export function nameColor(myTeam: 0 | 1, theirTeam: 0 | 1): 'green' | 'red' {
  return myTeam === theirTeam ? 'green' : 'red';
}

/** A player's name colour in a match, or null for someone who is not in it. */
export function arenaNameColor(myTeam: 0 | 1, teams: ReadonlyMap<number, 0 | 1>, playerId: number): number | null {
  const team = teams.get(playerId);
  if (team === undefined) return null;
  return nameColor(myTeam, team) === 'green' ? ARENA_GREEN : ARENA_RED;
}

/** At most `capPct` percent of `base` (1: `speed` is a ratio); slower stays as it is. */
export function clampSpeed(speed: number, capPct: number, base = 1): number {
  return Math.min(speed, (base * capPct) / 100);
}

/** The Arena window's queue line. `elapsedMs`: since the queue state came. */
export function queueText(q: ArenaQueue, elapsedMs: number): string {
  const sec = Math.floor(Math.max(0, elapsedMs) / 1000);
  if (q.state === 'searching') return `Queue: searching... ${mss(q.seconds + sec)}`;
  if (q.state === 'barred') return `Queue: barred for ${mss(q.seconds - sec)} (you left a match)`;
  return 'Queue: not in the queue';
}

/** The result box's line. `left`: this player left the match (charged the loss). */
export function resultText(r: ArenaResult, myTeam: 0 | 1, left = false): string {
  const rank = `Rank ${r.delta >= 0 ? '+' : ''}${r.delta} (now ${r.newRank})`;
  if (left) return `You left the match: ${rank}`;
  if (r.end === 'draw') return 'Draw: no rank change.';
  if (r.end === 'forfeit') return 'The match was forfeited: no rank change.';
  if (r.end === 'cancel') return 'The match was cancelled: no rank change.';
  if (r.end === 'none') return '';
  return r.winner === myTeam ? `Victory! ${rank}` : `Defeat. ${rank}`;
}
