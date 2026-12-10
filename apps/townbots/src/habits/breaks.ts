// 2026-12-09 (bot service part 2): when a bot takes its next break (a stand break in town, a rest in a field). The gaps
// are drawn at random round 60 / perHour minutes (exponentially: a player stops when they stop, not on a timer), at
// least 3 minutes apart; a bot with 0 breaks an hour never takes one.

/** Two breaks are never closer than this (ms). */
export const MIN_GAP_MS = 3 * 60_000;

export class BreakClock {
  private at: number;

  constructor(private readonly perHour: number, private readonly random: () => number, now: number) {
    this.at = this.draw(now);
  }

  /** Whether a break is due. */
  due(now: number): boolean {
    return now >= this.at;
  }

  /** A break was taken (or let go): the next one from `now`. */
  next(now: number): void {
    this.at = this.draw(now);
  }

  private draw(now: number): number {
    if (!(this.perHour > 0)) return Infinity;
    const mean = (60 / this.perHour) * 60_000;
    return now + Math.max(MIN_GAP_MS, -Math.log(1 - this.random()) * mean);
  }
}
