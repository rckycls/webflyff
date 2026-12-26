// custom (owner 2026-12-17): Arena 6v6's words and rules in the client (the protocol's world/arena.ts; the outer repo's
// docs/superpowers/specs/2026-12-17-arena-5v5-design.md, "Window and screens"). The World decides everything; these
// only turn its state into what the screen shows. The clocks count from when the state came (`elapsedMs`), so every
// player's clock follows the server's to within the network delay.

import type { ArenaLadder, ArenaPings, ArenaQueue, ArenaResult, ArenaState, Vec3 } from '@flyffweb/protocol';
import type { NavigatorPing } from '../hud/minimap';

/** Arena.lua's defaults (the preparation, the target, the limit, the vote): the client is not sent them. */
export const ARENA_PREP_MS = 30_000;
export const ARENA_KILLS = 30;
export const ARENA_LIMIT_MS = 15 * 60_000;
export const ARENA_VOTE_EVERY_MS = 120_000;
export const ARENA_WARN_MS = 90_000;
/** The speed cap, in percent of the walk with no bonuses (Arena.lua nSpeedCapPct). */
export const ARENA_SPEED_CAP_PCT = 100;

/** Back in the own base this long after a death (Arena.lua dwRespawnMs). */
export const ARENA_RESPAWN_SEC = 5;

/** The arena's world (WI_WORLD_ARENA6V6, Resource/defineWorld.h). */
export const ARENA_6V6_WORLD = 249;

/** Own team and enemy name colours (0xAARRGGBB, as the name tags take them). */
export const ARENA_GREEN = 0xff40e040;
export const ARENA_RED = 0xffff4848;

const NO_SPOTS: NavigatorPing[] = [];
/** What `arenaPingSpots` reads of a mover the page sees. */
interface SeenPlayer { added: { player?: { playerId: number } | null }; act: { body: { pos: Vec3 } } }

/**
 * custom (owner 2026-12-23): Scout's enemies on the Navigator: one the page sees where it is this moment, with its dot (the
 * World's places come once a second); the others where the World said.
 */
export function arenaPingSpots(enemies: ArenaPings['enemies'], movers: Iterable<SeenPlayer>): NavigatorPing[] {
  if (enemies.length === 0) return NO_SPOTS; // asked every frame
  const spots = enemies.map(({ playerId, x, z }): NavigatorPing => ({ id: playerId, pos: [x, 0, z] }));
  for (const mover of movers) {
    const spot = mover.added.player == null ? undefined : spots.find((s) => s.id === mover.added.player!.playerId);
    if (spot !== undefined) spot.pos = mover.act.body.pos;
  }
  return spots;
}

export interface ScoreboardSide {
  name: string;
  /** The own team: green, the other red, as the names over the heads (nameColor). */
  own: boolean;
  kills: number;
  /** The way to the target, 0 to 1. */
  part: number;
}

export interface ScoreboardModel {
  /** Team A, at the left, and Team B. */
  sides: [ScoreboardSide, ScoreboardSide];
  /** The match's time, the preparation's time left, or FINAL. */
  clock: string;
  /** The line under them, '' for none: a running match has only the scores (owner 2026-12-23, "more discreet"). */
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
  const side = (team: 0 | 1): ScoreboardSide => ({
    name: team === 0 ? 'TEAM A' : 'TEAM B', own: s.myTeam === team, kills: s.score[team], part: Math.min(1, s.score[team] / ARENA_KILLS),
  });
  const sides: ScoreboardModel['sides'] = [side(0), side(1)];
  const elapsed = Math.max(0, elapsedMs);
  if (s.phase === 'loading') return { sides, clock: mmss(0), sub: 'Waiting for players…', warn: false };
  if (s.phase === 'prep') {
    const left = Math.max(0, Math.ceil((ARENA_PREP_MS - s.sincePhaseMs - elapsed) / 1000));
    const sub = `Preparing · you are Team ${s.myTeam === 0 ? 'A' : 'B'}\nFirst to ${ARENA_KILLS} kills · limit ${mmss(ARENA_LIMIT_MS)}`;
    return { sides, clock: mmss(left * 1000), sub, warn: false };
  }
  if (s.phase === 'ended') return { sides, clock: 'FINAL', sub: '', warn: false };
  const live = s.sinceLiveMs + elapsed;
  if (s.score[0] === 0 && s.score[1] === 0 && live >= ARENA_WARN_MS) {
    const next = (Math.floor(live / ARENA_VOTE_EVERY_MS) + 1) * ARENA_VOTE_EVERY_MS;
    return { sides, clock: mmss(live), sub: `No kills yet: forfeit vote at ${mss(next / 1000)}`, warn: true };
  }
  return { sides, clock: mmss(live), sub: '', warn: live >= ARENA_LIMIT_MS - 60_000 };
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

/**
 * The queue state `elapsedMs` after it came: the bar for leaving ends by itself, and the World says nothing then (owner
 * 2026-12-22: Join Queue stayed grey after it).
 */
export function queueStateNow(q: ArenaQueue, elapsedMs: number): ArenaQueue['state'] {
  return q.state === 'barred' && elapsedMs >= q.seconds * 1000 ? 'out' : q.state;
}

/** The Arena window's queue line. `elapsedMs`: since the queue state came. */
export function queueText(q: ArenaQueue, elapsedMs: number): string {
  const sec = Math.floor(Math.max(0, elapsedMs) / 1000);
  const state = queueStateNow(q, elapsedMs);
  if (state === 'searching') return `Queue: searching... ${mss(q.seconds + sec)}`;
  if (state === 'barred') return `Queue: barred for ${mss(q.seconds - sec)} (you left a match)`;
  return 'Queue: not in the queue';
}

/** custom (owner 2026-12-23): the rank's tiers, lowest first, as the server has them (_Common/ArenaRules.h ArenaTierOf). */
export const ARENA_TIERS = [
  { name: 'Unranked', from: 0 }, { name: 'Bronze', from: 100 }, { name: 'Silver', from: 400 }, { name: 'Gold', from: 700 },
  { name: 'Platinum', from: 1000 }, { name: 'Diamond', from: 1300 },
] as const;

function tierIndex(rank: number): number {
  let at = 0;
  while (at + 1 < ARENA_TIERS.length && rank >= ARENA_TIERS[at + 1]!.from) at++;
  return at;
}

export function arenaTier(rank: number): (typeof ARENA_TIERS)[number] {
  return ARENA_TIERS[tierIndex(rank)]!;
}

/** The Arena window's rank line. */
export function rankText(rank: number): string {
  const at = tierIndex(rank), next = ARENA_TIERS[at + 1];
  return `${ARENA_TIERS[at]!.name} · rank ${rank}${next === undefined ? '' : ` (${next.from - rank} to ${next.name})`}`;
}

const grouped = (n: number): string => n.toLocaleString('en-US');

/** The shop's lines under the points: the week's share, the day's first win, the week's bonus. */
export function shopLines(l: ArenaLadder, rank: number): string[] {
  const tier = tierIndex(rank);
  const bonus = tier === 0 ? `Weekly bonus: from ${ARENA_TIERS[1].name} (rank ${ARENA_TIERS[1].from})`
    : l.tierBonus === 0 ? `${ARENA_TIERS[tier]!.name} bonus: done this week`
      : `${ARENA_TIERS[tier]!.name} bonus: +${l.tierBonus} at ${l.bonusMatches} matches (${l.weekMatches} so far)`;
  return [
    `This week: ${grouped(l.weekPoints)} of ${grouped(l.weekCap)}`,
    l.firstWin === 0 ? 'First win today: done' : `First win today: +${l.firstWin}`,
    bonus,
  ];
}

/** What the World's numbers bring news of (a match paid, a purchase), or null. `name`: an item's. */
export function ladderLine(l: ArenaLadder, name: (id: number) => string): string | null {
  switch (l.news) {
    case 'paid': {
      const parts = ([['match', l.gain.match], ['first win today', l.gain.firstWin], ['weekly bonus', l.gain.tier]] as const).filter(([, n]) => n > 0);
      const sum = parts.reduce((all, [, n]) => all + n, 0);
      if (sum === 0) return `No Arena Points: you have this week's ${grouped(l.weekCap)} already.`;
      return `+${sum} Arena Points${parts.length < 2 ? '' : `: ${parts.map(([what, n]) => `${what} ${n}`).join(', ')}`}.`;
    }
    case 'bought': {
      const num = l.offers.find((offer) => offer.item === l.item)?.num ?? 1;
      return `You bought ${name(l.item)}${num > 1 ? ` x${num}` : ''}.`;
    }
    case 'limit': return `You have bought this week's ${name(l.item)}. It is back on Monday.`;
    case 'short': return 'You do not have enough Arena Points.';
    case 'failed': return 'The purchase did not go through. Try again later.';
    default: return null;
  }
}

/**
 * The result box's line. An `end` of 'none': this player left the match (charged the loss; none in a GM's test).
 * custom (owner 2026-12-26): only a ranked match speaks of the rank. A GM's test and an unranked lobby's match change none,
 * and the World sends 0 for both numbers there.
 */
export function resultText(r: ArenaResult, myTeam: 0 | 1): string {
  if (r.kind !== 'ranked') {
    if (r.end === 'none') return 'You left the match.';
    if (r.end === 'draw') return 'Draw.';
    if (r.end === 'forfeit') return 'The match was forfeited.';
    if (r.end === 'cancel') return 'The match was cancelled.';
    return r.winner === myTeam ? 'Victory!' : 'Defeat.';
  }
  const tier = arenaTier(r.newRank).name;
  const rank = `Rank ${r.delta >= 0 ? '+' : ''}${r.delta} (now ${r.newRank}${tier === 'Unranked' ? '' : `, ${tier}`})`;
  if (r.end === 'none') return r.delta === 0 ? 'You left the match.' : `You left the match: ${rank}`;
  if (r.end === 'draw') return 'Draw: no rank change.';
  if (r.end === 'forfeit') return 'The match was forfeited: no rank change.';
  if (r.end === 'cancel') return 'The match was cancelled: no rank change.';
  return r.winner === myTeam ? `Victory! ${rank}` : `Defeat. ${rank}`;
}
