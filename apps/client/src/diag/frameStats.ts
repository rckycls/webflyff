// The frame times of a stretch of play (2026-12-25, diagnostics), as counts: how many frames, how long they took in
// all, how many fell in each time bucket, and how many were freezes. Counts only, so an hour of play is as small as a
// minute; the website adds them up (apps/web/src/diag/health.ts reads the same buckets).

/** The buckets' upper edges in ms: 60, 45, 30, 20, 10, 4 and 1 frames a second; the last bucket has no edge. */
export const FRAME_EDGES_MS: readonly number[] = [17, 22, 34, 50, 100, 250, 1000];
/** A frame this long is a freeze: the picture stood still for a second or more. */
export const FREEZE_MS = 1000;

export interface FrameWindow {
  frames: number;
  /** The frames' times added up, in ms: the time played, without the time the page was hidden. */
  ms: number;
  /** Frames by bucket (`FRAME_EDGES_MS`, then the rest). */
  hist: number[];
  freezes: number;
  /** The longest frame, in ms. */
  worst: number;
}

const empty = (): FrameWindow => ({ frames: 0, ms: 0, hist: new Array<number>(FRAME_EDGES_MS.length + 1).fill(0), freezes: 0, worst: 0 });

export class FrameStats {
  private window = empty();

  /** A drawn frame, `ms` after the one before. Zero, negative or NaN is ignored. */
  add(ms: number): void {
    if (!(ms > 0) || !Number.isFinite(ms)) return;
    const w = this.window;
    let bucket = 0;
    while (bucket < FRAME_EDGES_MS.length && ms > FRAME_EDGES_MS[bucket]!) bucket++;
    w.hist[bucket]!++;
    w.frames++;
    w.ms += ms;
    if (ms >= FREEZE_MS) w.freezes++;
    if (ms > w.worst) w.worst = ms;
  }

  /** The time counted so far, in ms. */
  get ms(): number {
    return this.window.ms;
  }

  /** What was counted, and a fresh start. */
  take(): FrameWindow {
    const taken = this.window;
    this.window = empty();
    return taken;
  }
}
