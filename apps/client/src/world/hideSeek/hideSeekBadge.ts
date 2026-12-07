// custom (owner 2026-12-07): Hide and Seek's side badge words, from the World's HIDESEEK_STATE (world/hideSeek.ts in the
// protocol). The World sends the state on a change and at log-in only; the badge counts down on the client from when it
// came. In a notice or a break the state's round is the next one.

import type { HideSeekState } from '@flyffweb/protocol';

/** m:ss. */
function clock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/**
 * The badge's words, or null for no badge (idle, or no state yet): the seconds left are the state's less the whole seconds
 * since it came (`receivedAtMs`, `nowMs`: `performance.now()`), never below 0.
 */
export function hideSeekBadgeText(s: HideSeekState | null | undefined, receivedAtMs: number, nowMs: number): string | null {
  if (s === null || s === undefined || s.phase === 0) return null;
  const left = clock(Math.max(0, s.secLeft - Math.floor(Math.max(0, nowMs - receivedAtMs) / 1000)));
  if (s.phase === 1) return `Hide and Seek ${left}`;
  if (s.phase === 3) return `Round ${s.round} in ${left}`;
  return `Round ${s.round}/${s.rounds} · ${s.points} ${s.points === 1 ? 'pt' : 'pts'} · ${left}`;
}

/** The rules, the badge's title and what a press writes in the chat. */
export function hideSeekRulesTitle(minPoints: number): string {
  return `Find Openg and click Found You! ${minPoints}+ points = prize box`;
}
