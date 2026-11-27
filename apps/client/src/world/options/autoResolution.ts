// 2026-11-28 (graphics-presets, custom; docs/superpowers/specs/2026-11-28-graphics-presets-design.md): the Video page's
// Resolution Auto. The 3D view starts at High's sharpness and is lowered a step only while frames are slow, then raised
// again when there is room:
//  - frames are looked at in windows of about 2 s, by their median (a lone slow frame changes nothing);
//  - a window slower than the frame budget by 20% or more: one step down;
//  - the window after a step down is its check: frames at least 10% faster mean the graphics chip is the limit, and the
//    step stays. Frames no faster mean the processor is (the picture is never softened for nothing): the steps of this
//    run down are taken back, and no step down is tried for 30 s, then 60, then 120;
//  - once a step of a run down has helped, one that did not is kept and the next is tried: the screen's refresh rounds
//    frames to whole refreshes (a frame of 20 ms and one of 30 ms are both 33.3 ms at 60 Hz), so a step can help unseen.
//    At the lowest scale with no more help, the run goes back to its last step that helped;
//  - windows on budget (at most 5% over it) for about 5 s: one step up, on trial. The window after it is its check:
//    frames slow again (20% over) take it back, and no step up is tried for 30 s, then 60, then 120. A capped page
//    never shows a frame under its budget, so "on budget" is the only room it can see.
// 2026-11-28 (final review): the first Auto looked for room at 70% of the budget, which frames under a Frame Rate cap
// never show (a 60 Hz screen at cap 60 shows 16.7 ms however light the frame): it never stepped back up.

/** The shares of High's pixel ratio Auto draws at, sharpest first (High's 100% to Low's 50%). */
export const AUTO_SCALES = [1, 0.85, 0.7, 0.5] as const;

const WINDOW_MS = 2000;
const SLOW = 1.2;
/** A window at most this share of the budget is on budget: room to try a step up. */
const ON_BUDGET = 1.05;
const UP_AFTER_MS = 5000;
/** A step down helped when the frames after it took at most this share of those before it. */
const HELPED = 0.9;
/** The waits after a step that did not help (ms): the first, then the next each time running, the last kept after. */
const HOLDS_MS = [30_000, 60_000, 120_000] as const;
/** A frame this long or longer is a gap (a hidden tab, a freeze), not a frame. */
const GAP_MS = 1000;

/** The check the next window makes of the last step. */
type Check = { kind: 'down'; before: number } | { kind: 'up' };

/** A wait before a kind of step is tried again, after it did not help: until when, longer each time running. */
class Hold {
  private until = -Infinity;
  private misses = 0;

  /** Whether the step may be tried at `now`. */
  open(now: number): boolean {
    return now >= this.until;
  }

  /** The step did not help at `now`: wait. */
  miss(now: number): void {
    this.until = now + HOLDS_MS[Math.min(this.misses, HOLDS_MS.length - 1)]!;
    this.misses++;
  }

  /** The step helped: the next miss waits the first hold again. */
  hit(): void {
    this.misses = 0;
  }
}

export class AutoResolution {
  private index = 0;
  private windowStart: number | null = null;
  private readonly samples: number[] = [];
  /** The check the next window makes of the last step; null when none is due. */
  private check: Check | null = null;
  /** The run of steps down: the scale it started from and the last one of it that helped; null outside one. */
  private run: { from: number; best: number } | null = null;
  private readonly downHold = new Hold();
  private readonly upHold = new Hold();
  /** When the run of windows on budget began; null when the last window was not on budget. */
  private onBudgetSince: number | null = null;

  /** @param budgetMs  The frame time the Frame Rate allows (`1000 / cap`, 1000 / 60 with no cap). */
  constructor(private readonly budgetMs: () => number) {}

  /** The share of High's pixel ratio to draw at now. */
  get scale(): number {
    return AUTO_SCALES[this.index]!;
  }

  /** A frame of `frameMs` drawn at time `now` (ms): the new scale when this frame ends a window that changes it, else null. */
  sample(frameMs: number, now: number): number | null {
    if (frameMs >= GAP_MS) {
      // a hidden tab or a freeze, not the drawing's speed: the window starts again after it
      this.samples.length = 0;
      this.windowStart = now;
      return null;
    }
    if (this.windowStart === null) this.windowStart = now - frameMs;
    this.samples.push(frameMs);
    if (now - this.windowStart < WINDOW_MS) return null;
    const started = this.windowStart;
    const median = medianOf(this.samples);
    this.samples.length = 0;
    this.windowStart = now;
    const budget = this.budgetMs();
    const slow = median >= budget * SLOW;

    const check = this.check;
    this.check = null;
    if (check?.kind === 'up') {
      if (slow) {
        // the step up made frames slow again: back down, and wait before the next try
        this.upHold.miss(now);
        return this.setIndex(this.index + 1);
      }
      this.upHold.hit();
    } else if (check?.kind === 'down' && this.run !== null) {
      const run = this.run;
      if (median <= check.before * HELPED) {
        run.best = this.index;
        this.downHold.hit();
      } else if (run.best === run.from || this.index === AUTO_SCALES.length - 1) {
        // no step of this run helped (the processor is the limit), or the lowest helped no more: back to the last that did
        this.downHold.miss(now);
        this.run = null;
        return this.setIndex(run.best);
      }
      // else an earlier step of the run helped: this one may have too, under the refresh's rounding; go on below
    }

    if (slow) {
      this.onBudgetSince = null;
      if (this.index < AUTO_SCALES.length - 1 && this.downHold.open(now)) {
        this.run ??= { from: this.index, best: this.index };
        this.check = { kind: 'down', before: median };
        return this.setIndex(this.index + 1);
      }
      return null;
    }
    this.run = null;
    if (median > budget * ON_BUDGET) {
      this.onBudgetSince = null;
      return null;
    }
    this.onBudgetSince ??= started;
    if (this.index > 0 && now - this.onBudgetSince >= UP_AFTER_MS && this.upHold.open(now)) {
      this.onBudgetSince = null;
      this.check = { kind: 'up' };
      return this.setIndex(this.index - 1);
    }
    return null;
  }

  private setIndex(index: number): number {
    this.index = index;
    return this.scale;
  }
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
