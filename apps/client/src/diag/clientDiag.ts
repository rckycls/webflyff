// The game's own reports to the website (2026-12-25, diagnostics; `POST /api/diag`, apps/web/src/diag/clientReports.ts).
// Before this nothing about a player's device, frame rate, drops or crashes left the browser. Five kinds:
//
//   start  once a page: the device (GPU, cores, memory, screen, model where the browser tells), the graphics step, and
//          how the run before ended (runMark.ts)
//   fps    the frame times of a stretch in the world (frameStats.ts): the first minute after entering (the world loads
//          in it, `first`), then every five minutes of play
//   drop   the world ended by itself: the message shown, whether the page was hidden or the device offline, how long in
//          the world; `early` for a world that never came on screen
//   back   an automatic reconnect got back in: how long after the drop
//   error  an error the page caught (the first few different ones)
//
// It sends and forgets: no answer is read, nothing is tried again, and nothing here can hold up the game. Never a
// password, a hash, or what a player typed. The page id is the first 8 characters of the one the gateway connections
// carry, so a report and the gateway's log lines of the same page can be put side by side.

import { FrameStats } from './frameStats';

export const DIAG_PATH = '/api/diag';
/** How much play an fps report covers, in seconds: the first after entering a world, and the rest. */
export const FIRST_WINDOW_S = 60;
export const WINDOW_S = 300;
/** Different errors reported a page, and reports a page in all. */
export const MAX_ERRORS = 5;
export const MAX_REPORTS = 400;
/** A drop this soon after the page was hidden counts as hidden: a locked phone notices its drop when it is shown again. */
export const HIDDEN_GRACE_MS = 30_000;
const MAX_TEXT = 200;
/** The accounts the website's check takes (its `ACCOUNT`); another name is left out, never sent to be refused. */
const ACCOUNT = /^[A-Za-z0-9_.\-]{1,32}$/;

export type DiagValue = number | boolean | string | number[] | undefined;

/** What the reporter needs of the page. */
export interface DiagEnv {
  /** Sends a report's JSON; may throw. */
  send(body: string): void;
  /** Ms since the page loaded. */
  now(): number;
  hidden(): boolean;
  online(): boolean;
  /** The Video page's graphics step (undefined: the player's own settings) and frame cap (0: the screen's own rate). */
  video(): { step: number | undefined; cap: number };
}

/** The Stats panel's numbers and the drawing size, read when an fps report is made. */
export interface WorldNumbers {
  cpuMs: number | null;
  jsHeapBytes: number | null;
  gpuBytes: number;
  drawCalls: number | null;
  triangles: number | null;
  width: number;
  height: number;
}

/** The world page's overlay, as far as the reporter uses it (packages/scene Overlay). */
export interface DiagOverlay {
  onError: ((message: string) => void) | null;
  onFrame: ((seconds: number) => void) | null;
  snapshot(): Omit<WorldNumbers, 'width' | 'height'>;
}

const mb = (bytes: number | null): number | undefined => (bytes === null ? undefined : Math.round(bytes / 1_048_576));
const round1 = (value: number): number => Math.round(value * 10) / 10;

export class ClientDiag {
  /** Told when a world is entered (the run mark's). */
  onWorld: (() => void) | null = null;
  private account: string | undefined;
  private sent = 0;
  private readonly stats = new FrameStats();
  private inWorld = false;
  private firstWindow = false;
  /** The next frame's time is not counted: it spans a hidden page or a world's opening. */
  private skip = true;
  private worldAt = 0;
  private droppedAt: number | null = null;
  /** A reconnect's world is opening: it is "back" at its first counted frame, and no new drop when it ends before that. */
  private backPending = false;
  private drops = 0;
  private hiddenAt = -Infinity;
  private shownAt = -Infinity;
  private readonly errors = new Set<string>();
  private numbers: (() => WorldNumbers) | null = null;

  constructor(private readonly env: DiagEnv, private readonly page: string) {}

  /** The page's first report: the device and how the run before ended. */
  start(device: Record<string, DiagValue>): void {
    this.send('start', device);
  }

  /** The world page was made: its errors and frames are read from now on. */
  attach(overlay: DiagOverlay, canvas: { width: number; height: number }): void {
    overlay.onError = (message) => this.error(message);
    overlay.onFrame = (seconds) => this.frame(seconds);
    this.numbers = () => ({ ...overlay.snapshot(), width: canvas.width, height: canvas.height });
  }

  /** A world is being entered; `reconnected` when an automatic reconnect got this far. */
  worldOpening(account: string, reconnected: boolean): void {
    this.account = account;
    // 2026-12-25 (review): "back" is said when the world draws, not when its entry starts: an entry that fails is the same
    // drop going on, so a server that is down does not read as dozens of drops that each came back
    this.backPending = reconnected && this.droppedAt !== null;
    if (!this.backPending) this.droppedAt = null;
    this.inWorld = true;
    this.firstWindow = true;
    this.skip = true;
    this.worldAt = this.env.now();
    this.stats.take();
    try { this.onWorld?.(); } catch { /* the mark's own trouble */ }
  }

  /** The world ended by itself after it was shown, with `text` on the reconnect box. */
  dropped(text: string): void {
    if (!this.inWorld) return;
    if (this.retryEnded()) return;
    this.endWorld(text, false);
    this.droppedAt = this.env.now();
    this.drops++;
  }

  /** The world is over: with `text` it never came on screen (an entry that failed); without, the player left. */
  worldEnded(text?: string): void {
    if (!this.inWorld) return;
    if (text === undefined) {
      this.inWorld = false;
      this.backPending = false;
      this.droppedAt = null;
      this.stats.take();
    } else if (!this.retryEnded()) {
      this.endWorld(text, true);
    }
  }

  /** A drawn frame, `seconds` after the one before. */
  frame(seconds: number): void {
    if (!this.inWorld) return;
    if (this.skip) {
      this.skip = false;
      return;
    }
    if (this.backPending && this.droppedAt !== null) {
      this.send('back', { ms: Math.round(this.env.now() - this.droppedAt), n: this.drops });
      this.backPending = false;
      this.droppedAt = null;
    }
    this.stats.add(seconds * 1000);
    if (this.stats.ms >= (this.firstWindow ? FIRST_WINDOW_S : WINDOW_S) * 1000) this.reportFrames();
  }

  /** The page was hidden or shown again: the frame across it is no freeze. */
  visibilityChanged(): void {
    this.skip = true;
    if (this.env.hidden()) this.hiddenAt = this.env.now();
    else this.shownAt = this.env.now();
  }

  /** An error the page caught; each different text once, the first `MAX_ERRORS` of them. */
  error(text: string): void {
    const key = String(text).slice(0, MAX_TEXT);
    if (key === '' || this.errors.has(key) || this.errors.size >= MAX_ERRORS) return;
    this.errors.add(key);
    this.send('error', { text: key, world: this.inWorld });
  }

  /** A reconnect's world ended before it drew a frame: the drop it came from goes on; nothing is reported. */
  private retryEnded(): boolean {
    if (!this.backPending) return false;
    this.backPending = false;
    this.inWorld = false;
    this.stats.take();
    return true;
  }

  private endWorld(text: string, early: boolean): void {
    const now = this.env.now();
    const w = this.stats.take();
    this.inWorld = false;
    this.send('drop', {
      text: text.slice(0, MAX_TEXT),
      ...(early ? { early: true } : {}),
      // hidden now, hidden moments ago, or shown again moments ago (a locked phone notices its drop when it is unlocked)
      hidden: this.env.hidden() || now - this.hiddenAt < HIDDEN_GRACE_MS || now - this.shownAt < HIDDEN_GRACE_MS,
      online: this.env.online(),
      sec: Math.round((now - this.worldAt) / 1000),
      part: Math.round(w.ms / 1000), // the play since the last fps report
      fps: w.ms >= 1000 ? round1(w.frames / (w.ms / 1000)) : undefined,
      heap: mb(this.numbers?.().jsHeapBytes ?? null),
    });
  }

  private reportFrames(): void {
    const w = this.stats.take();
    const video = this.env.video();
    const n = this.numbers?.();
    this.send('fps', {
      sec: round1(w.ms / 1000), frames: w.frames, hist: w.hist, freezes: w.freezes, worst: Math.round(w.worst),
      step: video.step, cap: video.cap,
      ...(this.firstWindow ? { first: true } : {}),
      ...(n === undefined ? {} : {
        cpu: n.cpuMs === null ? undefined : round1(n.cpuMs), heap: mb(n.jsHeapBytes), gpuMb: mb(n.gpuBytes),
        draws: n.drawCalls ?? undefined, tris: n.triangles ?? undefined, bw: n.width, bh: n.height,
      }),
    });
    this.firstWindow = false;
  }

  private send(kind: string, fields: Record<string, DiagValue>): void {
    if (this.sent >= MAX_REPORTS) return;
    try {
      this.env.send(JSON.stringify({
        k: kind, p: this.page,
        ...(this.account !== undefined && ACCOUNT.test(this.account) ? { a: this.account } : {}),
        n: this.sent++, t: Math.round(this.env.now() / 1000), d: fields,
      }));
    } catch { /* a report that cannot go is dropped */ }
  }
}
