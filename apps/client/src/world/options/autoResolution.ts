// 2026-11-28 (graphics-presets, custom; docs/superpowers/specs/2026-11-28-graphics-presets-design.md): the Video page's
// Resolution Auto. The 3D view starts at High's sharpness and is lowered a step only while frames are slow, then raised
// again when there is room:
//  - frames are looked at in windows of about 2 s, by their median (a lone slow frame changes nothing);
//  - a window slower than the frame budget by 20% or more: one step down;
//  - windows 70% of the budget or less for about 5 s: one step up;
//  - the window after a step down is its check: frames not at least 10% faster mean the graphics chip was not the limit
//    (the CPU was), so the step is taken back and no step down is tried for 30 s; the picture is never softened for nothing.
// The scale changes at most once a window, and the gap between "slow" (120%) and "room" (70%) keeps frame times near
// the budget from switching it back and forth.

/** The shares of High's pixel ratio Auto draws at, sharpest first (High's 100% to Low's 50%). */
export const AUTO_SCALES = [1, 0.85, 0.7, 0.5] as const;

const WINDOW_MS = 2000;
const SLOW = 1.2;
const ROOM = 0.7;
const UP_AFTER_MS = 5000;
/** A step down helped when the frames after it took at most this share of those before it. */
const HELPED = 0.9;
const HOLD_MS = 30_000;
/** A frame this long or longer is a gap (a hidden tab, a freeze), not a frame. */
const GAP_MS = 1000;

export class AutoResolution {
  private index = 0;
  private windowStart: number | null = null;
  private readonly samples: number[] = [];
  /** The median before the last step down, while the next window checks it; null when no check is due. */
  private before: number | null = null;
  /** No step down before this time (ms), after one that did not help. */
  private holdUntil = -Infinity;
  /** When the run of windows with room began; null when the last window had none. */
  private roomSince: number | null = null;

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

    if (this.before !== null) {
      const before = this.before;
      this.before = null;
      if (median > before * HELPED) {
        this.index--;
        this.holdUntil = now + HOLD_MS;
        this.roomSince = null;
        return this.scale;
      }
      return null;
    }
    if (median >= budget * SLOW) {
      this.roomSince = null;
      if (this.index < AUTO_SCALES.length - 1 && now >= this.holdUntil) {
        this.index++;
        this.before = median;
        return this.scale;
      }
      return null;
    }
    if (median <= budget * ROOM) {
      this.roomSince ??= started;
      if (this.index > 0 && now - this.roomSince >= UP_AFTER_MS) {
        this.index--;
        this.roomSince = null;
        return this.scale;
      }
      return null;
    }
    this.roomSince = null;
    return null;
  }
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
