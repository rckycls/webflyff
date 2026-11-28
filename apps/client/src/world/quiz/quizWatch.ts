// custom (owner 2026-11-28, Quiz Event; docs/superpowers/specs/2026-11-28-quiz-event-design.md "Game"): the game's eye on
// the quiz. It reads the public state (GET /api/quiz/public, no session) every 60 seconds, and every 5 seconds from 20
// minutes before a start until 2 minutes after its end; it keeps the server clock's offset from `serverNow`, so every
// countdown counts on the server's clock, never the PC's. Each new announcement is said once in the chat (its id kept
// in the tab's sessionStorage, so a reload in the same tab does not say it again). From the announcement until the
// event ends the HUD icon shows (quizIcon.ts) with the countdown to the start, or LIVE while it runs.

import type { Answer, QuizPublicView } from '../../site/vipApi';
import { QUIZ_TEXTS } from './quizTexts';

export const QUIZ_POLL_MS = 60_000;
export const QUIZ_FAST_POLL_MS = 5_000;
/** Fast from this long before a start... */
export const QUIZ_FAST_BEFORE_MS = 20 * 60_000;
/** ...until this long after the event's end. */
export const QUIZ_FAST_AFTER_MS = 2 * 60_000;
/** One poll's answer waits this long at most (no answer: the next poll). */
const POLL_TIMEOUT_MS = 15_000;
/** An answer's offset within half its round trip and this much of the kept one leaves the kept one. */
const OFFSET_SLACK_MS = 250;
/** An end (`end`, `cancel`, `missed`) is said only while younger than this. */
export const QUIZ_END_NEWS_MS = 10 * 60_000;
/** A `soon` belongs to the open event when written at (or about) its announcement time. */
const SOON_SLACK_MS = 60_000;
/** The tab's announcement ids (sessionStorage); the newest this many are kept. */
export const QUIZ_SEEN_KEY = 'flyffweb.quizAnnounced';
const SEEN_KEPT = 100;
/** Manila is UTC+8 all year (no daylight saving): computed, never the machine's zone. */
const MANILA_MS = 8 * 3_600_000;
const DAY_MS = 24 * 3_600_000;

export interface QuizPublicApi {
  quizPublic(): Promise<Answer<QuizPublicView>>;
}
/** What the sessionStorage gives (null: none, or blocked). */
export type QuizSeenStorage = Pick<Storage, 'getItem' | 'setItem'> | null;

export interface QuizIconState {
  visible: boolean;
  label: typeof QUIZ_TEXTS.iconLabel;
  /** 'mm:ss' to the start, 'LIVE' while running, '' when hidden. */
  countdown: string;
}

/** `14:59`: whole seconds rounded up, never below 00:00. */
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The schedule's starts (server epoch ms) of the Manila day of `serverNow` and of the next day, in order. */
export function slotStarts(schedule: QuizPublicView['schedule'], serverNow: number): number[] {
  const day = new Date(serverNow + MANILA_MS);
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - MANILA_MS;
  const starts: number[] = [];
  for (const offset of [0, DAY_MS]) {
    for (const { time } of schedule) {
      const [h, m] = time.split(':').map(Number);
      if (Number.isFinite(h) && Number.isFinite(m)) starts.push(midnight + offset + h! * 3_600_000 + m! * 60_000);
    }
  }
  return starts.sort((a, b) => a - b);
}

function timed<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), POLL_TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

export class QuizWatch {
  /** The last answer, or null before the first. */
  view: QuizPublicView | null = null;
  /** A new announcement's text (once per id per tab). */
  onAnnouncement: (text: string) => void = () => {};
  /** serverNow − the page's clock: kept while each answer agrees with it (no jitter), set again when one does not. */
  private offset = 0;
  private synced = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private asking = false;
  /** The ids said, when the tab's storage cannot keep them. */
  private readonly saidHere = new Set<number>();

  /** `now`: the page's epoch clock (performance.timeOrigin + performance.now); `storage`: the tab's sessionStorage. */
  constructor(private readonly api: QuizPublicApi, private readonly now: () => number, private readonly storage: QuizSeenStorage) {}

  /** Polls now, then on by itself at its speed (`nextDelay`). */
  start(): void {
    if (this.running) return;
    this.running = true;
    void this.poll();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** The server's clock now (epoch ms), from the last answer's offset. */
  serverNow(): number {
    return this.now() + this.offset;
  }

  /** One read of the public state; when started, the next one is planned. */
  async poll(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const sent = this.now();
    const answer = await timed(this.api.quizPublic(), { ok: false, error: 'unreachable' } as Answer<QuizPublicView>);
    this.asking = false;
    if (answer.ok) {
      // the server answered about halfway through the call, give or take half of it: an offset within that (and a
      // little more) is kept, so the countdowns do not step back and forth from one poll to the next
      const received = this.now();
      const estimate = answer.value.serverNow - (sent + received) / 2;
      if (!this.synced || Math.abs(estimate - this.offset) > (received - sent) / 2 + OFFSET_SLACK_MS) {
        this.offset = estimate;
        this.synced = true;
      }
      this.view = answer.value;
      this.announce(answer.value);
    }
    if (this.running) this.timer = setTimeout(() => { this.timer = null; void this.poll(); }, this.nextDelay());
  }

  /** How long until the next poll: 5 s from 20 minutes before a start until 2 minutes after its end, else 60 s. */
  nextDelay(): number {
    const view = this.view;
    if (view === null) return QUIZ_POLL_MS;
    const now = this.serverNow();
    const event = view.event;
    if (event !== null) {
      if (event.status === 'scheduled' || event.status === 'open' || event.status === 'running') {
        if (now >= event.startAt - QUIZ_FAST_BEFORE_MS) return QUIZ_FAST_POLL_MS;
      } else if (event.endedAt !== null && now < event.endedAt + QUIZ_FAST_AFTER_MS) return QUIZ_FAST_POLL_MS;
    }
    if (!view.enabled) return QUIZ_POLL_MS;
    const soon = slotStarts(view.schedule, now).some((start) => now >= start - QUIZ_FAST_BEFORE_MS && now < start);
    return soon ? QUIZ_FAST_POLL_MS : QUIZ_POLL_MS;
  }

  /** The HUD icon: shown from the announcement (open) until the event ends; the countdown to the start, or LIVE. */
  iconState(): QuizIconState {
    const event = this.view?.event ?? null;
    if (event === null || (event.status !== 'open' && event.status !== 'running')) {
      return { visible: false, label: QUIZ_TEXTS.iconLabel, countdown: '' };
    }
    const left = event.startAt - this.serverNow();
    return { visible: true, label: QUIZ_TEXTS.iconLabel, countdown: event.status === 'open' && left > 0 ? clockText(left) : QUIZ_TEXTS.live };
  }

  /** The next start of the schedule after now (server epoch ms), or null (off, or no slot). */
  nextStart(): number | null {
    const view = this.view;
    if (view === null || !view.enabled) return null;
    const now = this.serverNow();
    return slotStarts(view.schedule, now).find((start) => start > now) ?? null;
  }

  /** The text of the event's end (its `end`, `cancel` or `missed` announcement), or null. */
  endText(): string | null {
    const view = this.view;
    const event = view?.event ?? null;
    if (view === null || event === null) return null;
    const ends = view.announcements.filter((a) => a.kind !== 'soon' && a.at >= event.announceAt);
    return ends.length === 0 ? null : ends.reduce((a, b) => (b.at >= a.at ? b : a)).text;
  }

  /**
   * Says each announcement not said yet in this tab, oldest first, while it is still news: a `soon` only while its
   * event is still open, an `end`, `cancel` or `missed` only under 10 minutes old (a tab opened later does not hear
   * "begins in 15 minutes" for a quiz already running). The others are marked as said, unsaid.
   */
  private announce(view: QuizPublicView): void {
    const seen = this.seen();
    const fresh = view.announcements.filter((a) => !seen.has(a.id)).sort((a, b) => a.at - b.at || a.id - b.id);
    if (fresh.length === 0) return;
    for (const a of fresh) {
      seen.add(a.id);
      this.saidHere.add(a.id);
    }
    try {
      this.storage?.setItem(QUIZ_SEEN_KEY, JSON.stringify([...seen].slice(-SEEN_KEPT)));
    } catch {
      // blocked storage: this watch still says each once (`saidHere`)
    }
    const event = view.event;
    const news = (a: QuizPublicView['announcements'][number]): boolean => (a.kind === 'soon'
      ? event !== null && event.status === 'open' && a.at >= event.announceAt - SOON_SLACK_MS
      : view.serverNow - a.at < QUIZ_END_NEWS_MS);
    for (const a of fresh) if (news(a)) this.onAnnouncement(a.text);
  }

  private seen(): Set<number> {
    const seen = new Set<number>();
    try {
      const kept: unknown = JSON.parse(this.storage?.getItem(QUIZ_SEEN_KEY) ?? '[]');
      if (Array.isArray(kept)) for (const id of kept) if (typeof id === 'number') seen.add(id);
    } catch {
      // nothing kept
    }
    for (const id of this.saidHere) seen.add(id);
    return seen;
  }
}
