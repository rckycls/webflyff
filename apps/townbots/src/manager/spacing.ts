// 2026-12-09 (bot service): the pace of the manager's logins and logouts (a few a minute, each gap drawn a little
// shorter or longer, so they never come on a beat), and each bot's wait after a failed login or a session the manager did
// not end (the old LoginScheduler's numbers: 30 s, doubling up to 10 minutes; half an hour in the world forgets them).

export interface BackoffOptions { firstWaitMs: number; maxWaitMs: number; resetAfterMs: number }

const DEFAULTS: BackoffOptions = { firstWaitMs: 30_000, maxWaitMs: 600_000, resetAfterMs: 1_800_000 };

interface Waits { readyAt: number; wait: number; enteredAt: number | undefined }

export class Backoff {
  private readonly bots = new Map<string, Waits>();
  private readonly opts: BackoffOptions;

  constructor(private readonly now: () => number, opts: Partial<BackoffOptions> = {}) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  /** It is in the world. */
  entered(account: string): void {
    this.of(account).enteredAt = this.now();
  }

  /** Its login failed: it waits, longer next time. */
  failed(account: string): void {
    this.retry(this.of(account));
  }

  /** Its session ended without the manager asking: it waits, longer next time, unless it had been in half an hour. */
  ended(account: string): void {
    const w = this.of(account);
    if (w.enteredAt !== undefined && this.now() - w.enteredAt >= this.opts.resetAfterMs) w.wait = this.opts.firstWaitMs;
    this.retry(w);
  }

  ready(account: string): boolean {
    const w = this.bots.get(account);
    return w === undefined || this.now() >= w.readyAt;
  }

  /** An admin's login or restart: no wait, and the waits start again from the first. */
  clear(account: string): void {
    this.bots.delete(account);
  }

  private of(account: string): Waits {
    let w = this.bots.get(account);
    if (w === undefined) {
      w = { readyAt: -Infinity, wait: this.opts.firstWaitMs, enteredAt: undefined };
      this.bots.set(account, w);
    }
    return w;
  }

  private retry(w: Waits): void {
    w.enteredAt = undefined;
    w.readyAt = this.now() + w.wait;
    w.wait = Math.min(w.wait * 2, this.opts.maxWaitMs);
  }
}

/** One go every 60 000 / perMinute ms, each gap 0.7..1.3 of that (drawn at each go). */
export class Spacer {
  private lastAt = -Infinity;
  private factor = 1;

  constructor(private readonly now: () => number, private readonly random: () => number) {}

  due(perMinute: number): boolean {
    return this.now() - this.lastAt >= (60_000 / perMinute) * this.factor;
  }

  /** A go happened now. */
  mark(): void {
    this.lastAt = this.now();
    this.factor = 0.7 + 0.6 * this.random();
  }
}
