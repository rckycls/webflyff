// 2026-11-28 (graphics-presets, custom; docs/superpowers/specs/2026-11-28-graphics-presets-design.md): the Video page's
// Frame Rate, Dota's "Maximum frames per second". The animation loop runs at the screen's rate (120 on many Android
// phones, which then heat up and slow down); with a cap, a frame is drawn only on a schedule of `1000 / cap` ms.
//
// A schedule, not a gap test: each drawn frame moves the next due time on by one interval, so a 90 Hz screen at cap 60
// draws two frames of three (60 a second, unevenly) rather than one of two (45). A frame up to `tolerance` early is drawn,
// so the browser's jitter of a ms or two never drops a frame of a 60 Hz screen at cap 60. After a gap (a hidden tab, a
// long freeze) the schedule starts again from now, so the first frame back is drawn at once.
//
// 2026-11-28 (final review): a frame a hair early (1 ms or less) moves the schedule to itself. A screen a little faster
// than the cap (60.05 Hz, 61 Hz at cap 60) brings every frame a little earlier; on a fixed schedule that added up to a
// frame past the tolerance, dropped, every few seconds.

/** At most this early, a frame is drawn on the due time's behalf (ms); never more than a quarter of the interval. */
const MAX_TOLERANCE_MS = 4;
/** A drawn frame at most this early (ms) starts the schedule again from itself. */
const REANCHOR_MS = 1;

export class FramePacer {
  /** The most frames a second; null, every frame the screen gives. */
  cap: number | null = null;
  /** When the next frame is due (ms, the animation loop's clock); null before the first. */
  private next: number | null = null;

  /** Whether the frame of time `now` (the animation loop's) is drawn. */
  shouldDraw(now: number): boolean {
    if (this.cap === null) {
      this.next = null;
      return true;
    }
    const interval = 1000 / this.cap;
    const tolerance = Math.min(MAX_TOLERANCE_MS, interval / 4);
    if (this.next === null || now > this.next + interval) {
      this.next = now + interval;
      return true;
    }
    if (now >= this.next - tolerance) {
      const early = this.next - now;
      this.next = early > 0 && early <= REANCHOR_MS ? now + interval : this.next + interval;
      return true;
    }
    return false;
  }
}
