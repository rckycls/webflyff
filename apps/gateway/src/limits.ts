/**
 * A sliding window, one second unless `windowMs` says otherwise: `allow()` is true for at most `maxPerWindow` calls in
 * any span of `windowMs`, and records the call when it is. A refused call is not recorded, so it does not push the
 * next allowed one back. `now` is the clock in milliseconds (default: a monotonic one).
 */
export class RateWindow {
  /** When the allowed calls of the last window were made, oldest first. At most `maxPerWindow` entries. */
  private readonly calls: number[] = [];

  constructor(
    private readonly maxPerWindow: number,
    private readonly now: () => number = () => performance.now(),
    private readonly windowMs = 1000,
  ) {}

  allow(): boolean {
    const now = this.now();
    this.forget(now);
    if (this.calls.length >= this.maxPerWindow) return false;
    this.calls.push(now);
    return true;
  }

  /** True when no recorded call is still inside the window. */
  isIdle(): boolean {
    this.forget(this.now());
    return this.calls.length === 0;
  }

  /** A call leaves the window `windowMs` after it was made. */
  private forget(now: number): void {
    while (this.calls.length > 0 && now - this.calls[0]! >= this.windowMs) this.calls.shift();
  }
}

/** A quiet spell at least this long between two packets ends a `PacketBudget` run. */
export const RUN_PAUSE_MS = 500;

/**
 * The packet budget of one connection, a token bucket: it starts full at `burst` packets and fills again at `perSecond`
 * a second, never past `burst`. `allow()` takes one packet from it, and is false, taking nothing, when less than one is
 * left. So a browser may send `perSecond` packets a second for as long as it likes, and after a quiet spell up to
 * `burst` at once. A phone whose link stalled for some seconds sends that: what the game queued meanwhile (10 to 40
 * packets a second in play) arrives in one go when the link comes back. The cache server's own budget has the same
 * shape, a bigger refill and the same burst (CACHE_PACKET_BURST 400, 200 a second, Source/CACHESERVER/Player.cpp), so
 * whatever passes here passes there too. `now` is the clock in milliseconds (default: a monotonic one).
 *
 * 2026-12-10 (owner: "a lot of players get disconnected a lot"): a one-second window of 100 packets cut 46 players in
 * a day with 4004, "Too much data was sent", most of them players whose links also broke.
 *
 * For the log line of a cut it keeps the current run: the calls since the last pause of `RUN_PAUSE_MS` or more (the
 * refused one included), how long the run has lasted and how long that pause was. A stalled link that catches up
 * shows a long pause and a run of a few milliseconds; a flood shows a run of seconds.
 */
export class PacketBudget {
  private tokens: number;
  private filledAt: number;
  private lastCall: number;
  private runStart: number;
  private runCalls = 0;
  private pause = 0;

  constructor(
    private readonly perSecond: number,
    private readonly burst: number,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.tokens = burst;
    this.filledAt = this.lastCall = this.runStart = now();
  }

  allow(): boolean {
    const now = this.now();
    if (now - this.lastCall >= RUN_PAUSE_MS) {
      this.pause = now - this.lastCall;
      this.runStart = now;
      this.runCalls = 0;
    }
    this.lastCall = now;
    this.runCalls++;
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.filledAt) * this.perSecond) / 1000);
    this.filledAt = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }

  /** The current run, in whole milliseconds: `packets` calls in `ms`, after a quiet spell of `pauseMs`. */
  get run(): { packets: number; ms: number; pauseMs: number } {
    return { packets: this.runCalls, ms: Math.round(this.lastCall - this.runStart), pauseMs: Math.round(this.pause) };
  }
}

/**
 * A `RateWindow` per address. An address is forgotten once its window is idle: at most once every `windowMs`, at the
 * start of `allow`, every idle address is swept out, so the map holds only addresses seen in about the last two
 * windows.
 */
export class AddressRate {
  private readonly windows = new Map<string, RateWindow>();
  private lastSweep: number;

  constructor(
    private readonly maxPerWindow: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.lastSweep = now();
  }

  allow(address: string): boolean {
    const now = this.now();
    if (now - this.lastSweep >= this.windowMs) {
      for (const [key, window] of this.windows) if (window.isIdle()) this.windows.delete(key);
      this.lastSweep = now;
    }
    let window = this.windows.get(address);
    if (window === undefined) {
      window = new RateWindow(this.maxPerWindow, this.now, this.windowMs);
      this.windows.set(address, window);
    }
    return window.allow();
  }

  /** How many addresses it remembers. */
  get size(): number {
    return this.windows.size;
  }
}

/** Counts the open connections per address, up to `max` each. */
export class AddressCounter {
  private readonly counts = new Map<string, number>();

  constructor(private readonly max: number) {}

  /** Takes a slot for `address`; false, and nothing taken, when it already has `max`. */
  acquire(address: string): boolean {
    const count = this.counts.get(address) ?? 0;
    if (count >= this.max) return false;
    this.counts.set(address, count + 1);
    return true;
  }

  /** Gives a slot back. An address with none taken is left as it is. */
  release(address: string): void {
    const count = this.counts.get(address);
    if (count === undefined) return;
    if (count <= 1) this.counts.delete(address);
    else this.counts.set(address, count - 1);
  }
}
