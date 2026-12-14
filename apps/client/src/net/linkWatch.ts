// The client's own dead-link timeout (2026-12-12, lag and reconnect batch 1). A phone that changes network or loses
// signal often leaves its WebSockets "open" with nothing arriving; the gateway only notices after its 60 s pong timeout,
// and the player stares at a frozen world. The login server answers each PING at once (`DPLoginSrvr::OnPing`), so a
// healthy link is never quiet for long: after `PROBE_AFTER_MS` of silence one extra PING is sent, and after
// `DEAD_AFTER_MS` the link is taken for dead.
//
// Only a page that is shown and running counts the silence: a hidden tab's timers and messages are held back by the
// browser, and a long frame (loading, a stall) is not the network's fault, so both start the count again.

import type { FlowClock } from '../lobby/LoginFlow';
import type { PageSignals } from './pageSignals';

export const LINK_CHECK_MS = 1_000;
export const PROBE_AFTER_MS = 7_000;
export const DEAD_AFTER_MS = 15_000;
/** After the page comes back: how long the link has to answer the probe sent then. */
export const BACK_ANSWER_MS = 5_000;
/** A check that runs this much later than asked means the page was held back: the silence says nothing. */
export const STALL_MS = 3_000;

export class LinkWatch {
  private heardAt = 0;
  private checkedAt = 0;
  private probed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private unsubscribe: (() => void) | undefined;

  constructor(
    private readonly clock: FlowClock,
    private readonly page: PageSignals,
    /** Sends a PING now. */
    private readonly probe: () => void,
    /** The link is dead. Called once, after `stop`. */
    private readonly dead: () => void,
  ) {}

  start(): void {
    if (this.unsubscribe !== undefined) return;
    this.heardAt = this.checkedAt = this.clock.now();
    this.unsubscribe = this.page.onBack(() => this.back());
    this.schedule();
  }

  /** A packet arrived, on either connection. */
  heard(): void {
    this.heardAt = this.clock.now();
    this.probed = false;
  }

  stop(): void {
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private schedule(): void {
    this.timer = this.clock.setTimeout(() => this.check(), LINK_CHECK_MS);
  }

  private check(): void {
    this.timer = undefined;
    const now = this.clock.now();
    const late = now - this.checkedAt > LINK_CHECK_MS + STALL_MS;
    this.checkedAt = now;
    if (late || !this.page.visible()) this.heard();
    const silent = now - this.heardAt;
    if (silent >= DEAD_AFTER_MS) {
      this.stop();
      this.dead();
      return;
    }
    if (silent >= PROBE_AFTER_MS && !this.probed) {
      this.probed = true;
      this.probe();
    }
    this.schedule();
  }

  /** The page is shown again, or the network returned: ask at once, and give the answer a few seconds. */
  private back(): void {
    if (this.timer === undefined) return;
    const now = this.clock.now();
    this.clock.clearTimeout(this.timer);
    this.checkedAt = now;
    this.heardAt = now - (DEAD_AFTER_MS - BACK_ANSWER_MS);
    this.probed = true;
    this.probe();
    this.schedule();
  }
}
