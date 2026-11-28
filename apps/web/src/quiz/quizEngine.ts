// Quiz Event (2026-11-28, docs/superpowers/specs/2026-11-28-quiz-event-design.md): the quiz's only clock. A tick a
// second makes today's and tomorrow's events (Manila), opens and starts what is due, times out the players past their
// deadline and ends an event once nobody is left in it. Every state is in the store (SQL) and every change there is
// conditional, so a restart carries on where it was (no timer is ever extended) and a tick run twice changes nothing
// twice. Answers are checked here on the server's clock; the right choice and the explanation only go to a player who is
// out on that question, and only once nobody can still use them (no participant, player or bot, still active on that
// question or one before it, or the event no longer running); the public view has no question at all.

import type { Logger } from '../log';
import { botAnswerDelay, botGuess, botJoinTimes, plannedBots } from './quizBots';
import { pickQuestions } from './quizPick';
import type { AnswerOutcome, NewQuizEvent, QuizStore } from './quizStore';
import { CANCEL_TEXT, endText, MISSED_TEXT } from './quizTexts';
import { addDays, manilaDate, manilaInstant } from './quizTime';
import { ANSWER_GRACE_MS, LATE_START_MS, NEXT_QUESTION_PAUSE_MS, publicOf } from './quizTypes';
import type {
  AnnouncementKind, ChoiceIndex, EventQuestion, PublicQuestion, QuizEvent, QuizEventStatus, QuizOutReason, QuizParticipant,
  QuizParticipantStatus, QuizSettings, QuizSlot,
} from './quizTypes';

/** Settings are read again at most this often. */
const SETTINGS_EVERY_MS = 10_000;
/** Today's and tomorrow's events are made at most this often. */
const ENSURE_EVERY_MS = 60_000;
const PUBLIC_CACHE_MS = 1000;
/** The public view keeps showing an ended event this long. */
const ENDED_SHOWN_MS = 10 * 60_000;
/** The public view carries the announcements of this long. */
const ANNOUNCEMENTS_SHOWN_MS = 30 * 60_000;
/** The picked questions of this many events stay in memory (they never change once picked). */
const QUESTION_CACHE_EVENTS = 10;
/** The sweep times out 250 ms after the answer path stops taking answers, for answers still on their way. */
const SWEEP_MARGIN_MS = 250;
/** A start this close to its time counts the quiz from the start time itself (the tick's phase is not added). */
const ON_TIME_MS = 1000;
/** Lost chat lines are written again at most this often. */
const MEND_EVERY_MS = 10_000;
/** `missed` reasons: down at the start of an announced event (it gets the missed line), or over both its times. */
const MISSED_LATE = 'late';
const MISSED_UNANNOUNCED = 'unannounced';
/** A failure that comes back every tick (the database down) is logged at most this often; the first one at once. */
const FAILURE_LOG_EVERY_MS = 60_000;

export interface QuizPublicView {
  serverNow: number; enabled: boolean; schedule: Array<{ time: string; label: string }>;
  event: null | { id: number; status: QuizEventStatus; label: string; announceAt: number; startAt: number;
    quizStartsAt: number | null; registered: number; humanWinners: number | null; endedAt: number | null };
  announcements: Array<{ id: number; kind: AnnouncementKind; text: string; at: number }>;
}
/** `rightChoice` and `explanation` are both null while somebody may still answer that question (asked again later). */
export interface QuizMeView {
  eventId: number; joined: boolean; status: 'none' | QuizParticipantStatus; position: number; total: number;
  opensInMs: number | null; deadlineInMs: number | null; question: PublicQuestion | null;
  out: null | { reason: QuizOutReason; position: number; rightChoice: ChoiceIndex | null; explanation: string | null };
  character: string | null; rewardId: number | null;
}
export type JoinResult = { ok: true; repeat: boolean; registered: number } | { ok: false; error: 'closed' | 'started' | 'character' | 'off' };
export type AnswerResult =
  | { ok: true; result: 'right'; nextInMs: number; position: number }
  | { ok: true; result: 'winner'; rewardId: number | null }
  | { ok: true; result: 'wrong' | 'timeout'; rightChoice: ChoiceIndex | null; explanation: string | null }
  | { ok: false; error: 'answered' | 'position' | 'not_active' | 'not_running' | 'invalid' };
export interface QuizEngineDeps { store: QuizStore; log: Logger; clock: () => number; random?: () => number;
  /** A human won: the reward mail can go now (the mail job also runs every 5 minutes). */ onReward?: (rewardId: number) => void }

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');
const named = (e: QuizEvent): string => `event ${e.id} (${e.label} ${e.date} ${e.time} Manila)`;

/**
 * One part of the tick that may fail again and again (the database down): the first failure is a warning line, then at
 * most one a minute while it keeps failing (with how many were not logged), and one line once it works again.
 */
class FailureLog {
  private failing: { loggedAt: number; failures: number; quiet: number } | null = null;

  constructor(private readonly log: Logger) {}

  failed(now: number, line: string): void {
    const f = this.failing;
    if (f === null) {
      this.failing = { loggedAt: now, failures: 1, quiet: 0 };
      this.log.warn(line);
      return;
    }
    f.failures++;
    if (now - f.loggedAt < FAILURE_LOG_EVERY_MS) {
      f.quiet++;
      return;
    }
    this.log.warn(`${line} (${f.quiet} more failure(s) not logged since the last line)`);
    f.loggedAt = now;
    f.quiet = 0;
  }

  /** It worked: one line, only when it had been failing. */
  worked(line: string): void {
    if (this.failing === null) return;
    this.log.info(`${line} (after ${this.failing.failures} failure(s) in a row)`);
    this.failing = null;
  }
}

export class QuizEngine {
  private readonly store: QuizStore;
  private readonly log: Logger;
  private readonly clock: () => number;
  private readonly random: () => number;
  private readonly onReward: ((rewardId: number) => void) | undefined;
  private ticking = false;
  private timer: NodeJS.Timeout | null = null;
  private settingsRead: { at: number; value: QuizSettings } | null = null;
  private ensuredAt: number | null = null;
  private mendedAt: number | null = null;
  private publicMade: { at: number; view: QuizPublicView } | null = null;
  /** The public view being made now: the callers that come meanwhile wait for the same one. */
  private publicMaking: Promise<QuizPublicView> | null = null;
  private readonly picked = new Map<number, EventQuestion[]>();
  /**
   * Per running event, the lowest position a participant is still active at (Infinity: nobody), as last read from the
   * store. It only rises (positions go up, an active participant only goes out or wins, nobody joins a running event),
   * so a value read up to a tick ago can only hold a right answer longer, never show it early.
   */
  private readonly lowest = new Map<number, number>();
  private readonly tickFailures: FailureLog;
  private readonly mendFailures: FailureLog;
  private readonly eventFailures = new Map<number, FailureLog>();

  constructor(deps: QuizEngineDeps) {
    this.store = deps.store;
    this.log = deps.log;
    this.clock = deps.clock;
    this.random = deps.random ?? Math.random;
    this.onReward = deps.onReward;
    this.tickFailures = new FailureLog(this.log);
    this.mendFailures = new FailureLog(this.log);
  }

  /**
   * One pass of the scheduler; a call while one runs returns at once. Never throws: a failure is a warning line (at most
   * one a minute while it keeps failing, then one line when it works again).
   */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    const now = this.clock();
    try {
      await this.runTick(now);
      this.tickFailures.worked('quiz: the tick works again');
    } catch (error) {
      this.tickFailures.failed(now, `quiz: the tick failed (tried again in a second): ${message(error)}`);
    } finally {
      this.ticking = false;
    }
  }

  start(everyMs = 1000): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => { void this.tick(); }, everyMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * What anyone may see (GET /api/quiz/public): never a question. Made at most once a second, and the callers that come
   * while it is being made wait for that one (as StatusCache does), so the reads never run several times at once; a
   * failed one is not kept. serverNow is always now.
   */
  async publicView(): Promise<QuizPublicView> {
    const now = this.clock();
    if (this.publicMade !== null && now >= this.publicMade.at && now - this.publicMade.at < PUBLIC_CACHE_MS) {
      return { ...this.publicMade.view, serverNow: now };
    }
    this.publicMaking ??= this.makePublic(now).finally(() => { this.publicMaking = null; });
    return { ...(await this.publicMaking), serverNow: this.clock() };
  }

  private async makePublic(now: number): Promise<QuizPublicView> {
    const s = await this.settings(now);
    let event = (await this.store.liveEvents()).find((e) => e.status === 'open' || e.status === 'running');
    if (event === undefined) {
      const last = await this.store.lastEnded();
      if (last !== undefined && last.endedAt !== null && now - last.endedAt <= ENDED_SHOWN_MS) event = last;
    }
    const view: QuizPublicView = {
      serverNow: now,
      enabled: s.enabled,
      schedule: s.slots.filter((x) => x.enabled).sort((a, b) => a.time.localeCompare(b.time)).map((x) => ({ time: x.time, label: x.label })),
      event: event === undefined ? null : {
        id: event.id, status: event.status, label: event.label, announceAt: event.announceAt, startAt: event.startAt,
        quizStartsAt: event.quizStartsAt, registered: await this.store.registered(event.id),
        humanWinners: event.counts?.humanWinners ?? null, endedAt: event.endedAt,
      },
      announcements: (await this.store.announcements(now - ANNOUNCEMENTS_SHOWN_MS)).map((a) => ({ id: a.id, kind: a.kind, text: a.text, at: a.at })),
    };
    this.publicMade = { at: now, view };
    return view;
  }

  /** The account's place in the event. A player past their deadline is out `timeout` here already. */
  async me(account: string, eventId: number): Promise<QuizMeView> {
    const now = this.clock();
    const joined = await this.store.participantOf(eventId, account);
    const event = await this.eventById(eventId);
    const questions = await this.questionsOf(eventId);
    const total = questions.length > 0 ? questions.length : (event?.questionsTotal ?? 0);
    if (joined === undefined) {
      return { eventId, joined: false, status: 'none', position: 0, total, opensInMs: null, deadlineInMs: null, question: null, out: null, character: null, rewardId: null };
    }
    const started = event !== undefined && event.status === 'running' && event.quizStartsAt !== null;
    // the countdown before question 1 is never a time to time anyone out or show a question
    const live = started && now >= event.quizStartsAt!;
    // the current question's answer window shut (deadline + 500 ms)
    const shut = (x: QuizParticipant): boolean => live && x.status === 'active' && now > x.deadline + ANSWER_GRACE_MS;
    let p = joined;
    let ended = false;
    if (shut(p) && event !== undefined) {
      ended = await this.timeOutLate(event, now);
      p = (await this.store.participantOf(eventId, account)) ?? p;
    }
    // the sweep writes it up to 250 ms later: until then a shut window already shows as out `timeout`
    const timedOut = shut(p);
    const status = timedOut ? 'out' : p.status;
    const outPosition = timedOut ? p.position : (p.outPosition ?? p.position);
    const active = started && status === 'active';
    const current = questions.find((q) => q.position === p.position);
    const outOn = status === 'out' ? questions.find((q) => q.position === outPosition) : undefined;
    // the key only once nobody can still answer that question (else both null: the game asks again)
    const shown = outOn !== undefined && (ended || this.revealed(event, outOn.position));
    return {
      eventId, joined: true, status, position: p.position, total,
      opensInMs: active ? Math.max(0, p.opensAt - now) : null,
      deadlineInMs: active ? Math.max(0, p.deadline - now) : null,
      question: active && live && now >= p.opensAt && current !== undefined ? publicOf(current) : null,
      out: outOn === undefined ? null : {
        reason: timedOut ? 'timeout' : (p.outReason ?? 'timeout'), position: outOn.position,
        rightChoice: shown ? outOn.right : null, explanation: shown ? outOn.explanation : null,
      },
      character: p.characterName, rewardId: p.rewardId,
    };
  }

  /** A player joins with one of the account's characters (`idPlayer`, 7 digits), while the event is open. */
  async join(account: string, eventId: number, idPlayer: string): Promise<JoinResult> {
    const now = this.clock();
    if (!(await this.settings(now)).enabled) return { ok: false, error: 'off' };
    const event = (await this.store.liveEvents()).find((e) => e.id === eventId);
    if (event === undefined || event.status === 'scheduled') return { ok: false, error: 'closed' };
    // the list is locked at the start, even before the tick has started the event
    if (event.status === 'running' || now >= event.startAt) return { ok: false, error: 'started' };
    const name = await this.store.character(account, idPlayer);
    if (name === undefined) return { ok: false, error: 'character' };
    const joined = await this.store.join({ eventId, kind: 'H', account, idPlayer, characterName: name, botId: null, joinedAt: now });
    if (joined === null) {
      // the event started (or ended) while the character was checked: the store took no row
      const after = (await this.store.liveEvents()).find((e) => e.id === eventId);
      return { ok: false, error: after?.status === 'running' ? 'started' : 'closed' };
    }
    return { ok: true, repeat: joined.repeat, registered: await this.store.registered(eventId) };
  }

  /** A player's answer: `choice` is the shown index (0-3) for the question at `position`. */
  async answer(account: string, eventId: number, position: number, choice: number): Promise<AnswerResult> {
    const now = this.clock();
    if (!Number.isInteger(position) || position < 1 || !Number.isInteger(choice) || choice < 0 || choice > 3) return { ok: false, error: 'invalid' };
    const p = await this.store.participantOf(eventId, account);
    if (p === undefined) return { ok: false, error: 'not_active' };
    return this.answerAs(p, position, choice, now);
  }

  /**
   * One answer of one participant, a player's or a bot's (the spec's "A participant's run"): it counts only while the
   * event runs, the participant is active at that position, the question is open and the deadline + 500 ms has not
   * passed; the store then writes it only if no answer for that position is there yet (two tabs: one counts).
   */
  private async answerAs(p: QuizParticipant, position: number, choice: number, now: number): Promise<AnswerResult> {
    if (p.status !== 'active') {
      if (p.status === 'out' && p.outReason === 'timeout' && p.outPosition === position) return this.outAnswer('timeout', p.eventId, position);
      return { ok: false, error: 'not_active' };
    }
    const event = (await this.store.liveEvents()).find((e) => e.id === p.eventId && e.status === 'running');
    if (event === undefined || event.quizStartsAt === null) return { ok: false, error: 'not_running' };
    if (position !== p.position || now < event.quizStartsAt || now < p.opensAt) return { ok: false, error: 'position' };
    const questions = await this.questionsOf(event.id);
    const q = questions.find((x) => x.position === position);
    if (q === undefined) return { ok: false, error: 'position' };
    if (now > p.deadline + ANSWER_GRACE_MS) {
      await this.timeOutLate(event, now);
      return this.notCounted(event.id, p.id, position, now);
    }
    const right = choice === q.right;
    const opensAt = now + NEXT_QUESTION_PAUSE_MS;
    const outcome: AnswerOutcome = !right ? { kind: 'out' }
      : position >= questions.length ? { kind: 'winner', reward: p.kind === 'H' ? 'mail' : event.botRewards ? 'bot' : null }
      : { kind: 'next', opensAt, deadline: opensAt + event.questionSec * 1000 };
    if (!(await this.store.recordAnswer({ participantId: p.id, position, choice, right, at: now, outcome }))) {
      return this.notCounted(event.id, p.id, position, now);
    }
    // this answer moved the lowest position still in play only if it was on it (or it is not known yet): read it again
    const low = this.lowest.get(event.id);
    if (low === undefined || low >= position) await this.readLowest(event.id);
    if (outcome.kind === 'next') return { ok: true, result: 'right', nextInMs: NEXT_QUESTION_PAUSE_MS, position: position + 1 };
    if (outcome.kind === 'out') {
      await this.finishIfEmpty(event, now);
      return this.outAnswer('wrong', event.id, position);
    }
    const rewardId = (await this.participantById(event.id, p.id))?.rewardId ?? null;
    if (rewardId !== null && outcome.reward === 'mail') {
      try {
        this.onReward?.(rewardId);
      } catch (error) {
        this.log.warn(`quiz: reward ${rewardId} not mailed now (the mail job tries again): ${message(error)}`);
      }
    }
    await this.finishIfEmpty(event, now);
    return { ok: true, result: 'winner', rewardId };
  }

  private async runTick(now: number): Promise<void> {
    const s = await this.settings(now);
    if (s.enabled && (this.ensuredAt === null || now - this.ensuredAt >= ENSURE_EVERY_MS)) {
      await this.store.ensureEvents(this.eventsToMake(s, now));
      this.ensuredAt = now;
    }
    if (this.mendedAt === null || now - this.mendedAt >= MEND_EVERY_MS) {
      this.mendedAt = now;
      try {
        await this.mendAnnouncements(s, now);
        this.mendFailures.worked('quiz: the chat lines can be checked again');
      } catch (error) {
        this.mendFailures.failed(now, `quiz: the chat lines could not be checked (tried again in 10 s): ${message(error)}`);
      }
    }
    const events = (await this.store.liveEvents()).sort((a, b) => a.startAt - b.startAt);
    for (const event of events) {
      // one event's failure leaves the others to go on; it is tried again next tick
      try {
        await this.runEvent(event, now, s, events);
        this.eventFailures.get(event.id)?.worked(`quiz: ${named(event)} works again`);
        this.eventFailures.delete(event.id);
      } catch (error) {
        const failures = this.eventFailures.get(event.id) ?? new FailureLog(this.log);
        this.eventFailures.set(event.id, failures);
        failures.failed(now, `quiz: ${named(event)}: ${message(error)} (tried again next tick)`);
      }
    }
    // what is kept per event, only while it is live (running, for the lowest position)
    for (const id of this.lowest.keys()) if (!events.some((e) => e.id === id && e.status === 'running')) this.lowest.delete(id);
    for (const id of this.eventFailures.keys()) if (!events.some((e) => e.id === id)) this.eventFailures.delete(id);
  }

  private async runEvent(event: QuizEvent, now: number, s: QuizSettings, live: QuizEvent[]): Promise<void> {
    if (event.status === 'running') {
      // never before question 1 opens, and 250 ms after the answer path has stopped taking answers
      if (event.quizStartsAt !== null && now >= event.quizStartsAt) await this.store.timeOutDue(event.id, this.sweepBefore(now), now);
      const people = await this.store.participants(event.id);
      // the lowest position still in play, before the bots below answer (their answers can only raise it)
      this.noteLowest(event.id, people);
      await this.runBots(event, now, people);
      await this.finishIfEmpty(event, now);
    } else if (event.status === 'open') {
      if (now < event.startAt) await this.runBots(event, now);
      else if (now - event.startAt > LATE_START_MS) await this.miss(event, now);
      else await this.begin(event, now, s);
    } else if (now >= event.startAt) {
      // scheduled, and its start passed while the service was down: nobody was told, so no chat line
      await this.miss(event, now);
    } else if (now >= event.announceAt) {
      await this.open(event, now, s, live);
    }
  }

  /**
   * Each chat line is written once per (event, kind), so writing it again is safe: this mends one lost to a failure
   * right after its status change (an open event's soon line; the end, cancel or missed line of the last ended one).
   */
  private async mendAnnouncements(s: QuizSettings, now: number): Promise<void> {
    for (const event of await this.store.liveEvents()) {
      const slot = event.status === 'open' ? this.slotOf(s, event) : undefined;
      if (slot !== undefined) await this.store.announce(event.id, 'soon', slot.announceText, now);
    }
    const last = await this.store.lastEnded();
    if (last === undefined || last.endedAt === null || now - last.endedAt > ENDED_SHOWN_MS) return;
    if (last.status === 'done' && last.counts !== null) await this.store.announce(last.id, 'end', endText(last.counts.humanWinners), now);
    else if (last.status === 'missed' && last.reason === MISSED_LATE) await this.store.announce(last.id, 'missed', MISSED_TEXT, now);
    else if (last.status === 'cancelled' && (await this.store.registered(last.id)) > 0) await this.store.announce(last.id, 'cancel', CANCEL_TEXT, now);
  }

  /** Active players whose deadline is before this are out `timeout` (deadline + 500 ms + the 250 ms margin passed). */
  private sweepBefore(now: number): number {
    return now - ANSWER_GRACE_MS - SWEEP_MARGIN_MS;
  }

  /**
   * The bots: while open, each bot whose join time came joins (the plan is worked out from the event's id, so a restart
   * makes the same one); while running, each active bot whose answer time came answers through answerAs, the same
   * checks as a player. A bot is only handed the public question. A failure of one bot does not stop the others.
   * `people`: the running event's participants, as the tick just read them.
   */
  private async runBots(event: QuizEvent, now: number, people?: QuizParticipant[]): Promise<void> {
    if (event.botsPlanned <= 0) return;
    if (event.status === 'open') {
      const times = botJoinTimes(event.id, event.announceAt, event.startAt, event.botsPlanned, (await this.settings(now)).botJoin);
      const due = times.filter((t) => t <= now).length;
      if (due === 0) return;
      const joined = (await this.store.participants(event.id)).filter((p) => p.kind === 'B').length;
      if (joined >= due) return;
      const bots = await this.store.ensureBots(event.botsPlanned);
      for (const bot of bots.slice(0, due)) {
        // null: the event started meanwhile; the bot is simply not in it
        await this.store.join({ eventId: event.id, kind: 'B', account: null, idPlayer: null, characterName: bot.label, botId: bot.id, joinedAt: now });
      }
      return;
    }
    if (event.status !== 'running') return;
    const s = await this.settings(now);
    const questions = await this.questionsOf(event.id);
    for (const p of people ?? await this.store.participants(event.id)) {
      if (p.kind !== 'B' || p.status !== 'active' || p.botId === null) continue;
      const q = questions.find((x) => x.position === p.position);
      if (q === undefined) continue;
      if (now < p.opensAt + botAnswerDelay(event.id, p.botId, p.position, s.botDelayMinMs, s.botDelayMaxMs)) continue;
      try {
        await this.answerAs(p, p.position, botGuess(publicOf(q), this.random), now);
      } catch (error) {
        this.log.warn(`quiz: ${named(event)}: bot ${p.botId}: ${message(error)}`);
      }
    }
  }

  /** Today's and tomorrow's events of the enabled slots; a slot time already past is not made. */
  private eventsToMake(s: QuizSettings, now: number): NewQuizEvent[] {
    const today = manilaDate(now);
    const out: NewQuizEvent[] = [];
    for (const date of [today, addDays(today, 1)]) {
      for (const slot of s.slots) {
        if (!slot.enabled) continue;
        const startAt = manilaInstant(date, slot.time);
        if (startAt <= now) continue;
        out.push({ slotId: slot.id, label: slot.label, date, time: slot.time, announceAt: startAt - s.announceLeadMin * 60_000, startAt });
      }
    }
    return out;
  }

  /** The event's slot when the quiz and the slot are on and the slot still has the event's time. */
  private slotOf(s: QuizSettings, event: QuizEvent): QuizSlot | undefined {
    return s.enabled ? s.slots.find((x) => x.id === event.slotId && x.enabled && x.time === event.time) : undefined;
  }

  /** scheduled → open at start − lead: the settings snapshot, the slot's announcement; joins are taken from now. */
  private async open(event: QuizEvent, now: number, s: QuizSettings, live: QuizEvent[]): Promise<void> {
    // one event at a time: one still running is finished first, its active players out as timeout
    for (const old of live) {
      if (old.id === event.id || old.status !== 'running') continue;
      await this.store.timeOutDue(old.id, Number.MAX_SAFE_INTEGER, now);
      if (await this.finishIfEmpty(old, now)) this.log.warn(`quiz: ${named(old)} was still running when ${named(event)} opened; ended it first`);
    }
    const slot = this.slotOf(s, event);
    if (slot === undefined) {
      if (await this.store.transition(event.id, 'scheduled', 'cancelled', { reason: 'disabled', endedAt: now })) {
        this.log.info(`quiz: ${named(event)} cancelled: the quiz or its slot is off`);
      }
      return;
    }
    const pool = await this.store.questionPool(s.recentEvents);
    if (pool.length < s.questionsPerEvent) {
      await this.cancelForQuestions(event, 'scheduled', pool.length, s.questionsPerEvent, now);
      return;
    }
    const opened = await this.store.transition(event.id, 'scheduled', 'open', {
      questionSec: s.questionSec, questionsTotal: s.questionsPerEvent, reward: s.reward, rewardBound: s.rewardBound,
      botRewards: s.botRewards, botsPlanned: plannedBots(s, this.random),
    });
    if (!opened) return;
    await this.store.announce(event.id, 'soon', slot.announceText, now);
    this.log.info(`quiz: ${named(event)} open, ${pool.length} question(s) to pick from`);
  }

  /** open → running at the start (or up to 2 minutes late): joins stop, the questions are picked, the clocks set. */
  private async begin(event: QuizEvent, now: number, s: QuizSettings): Promise<void> {
    if (this.slotOf(s, event) === undefined) {
      if (await this.cancelOpen(event, 'disabled', now)) this.log.info(`quiz: ${named(event)} cancelled at its start: the quiz or its slot is off`);
      return;
    }
    const pool = await this.store.questionPool(s.recentEvents);
    const picked = pickQuestions(pool, event.questionsTotal, this.random);
    if (picked === null) {
      await this.cancelForQuestions(event, 'open', pool.length, event.questionsTotal, now);
      return;
    }
    // on time the countdown runs from the start time itself; a late start counts it from now
    const late = now - event.startAt > ON_TIME_MS;
    const quizStartsAt = (late ? now : event.startAt) + s.preCountdownSec * 1000;
    // one step: running, the questions saved and everyone armed, or nothing at all
    const started = await this.store.startEvent(event.id, {
      startedAt: now, quizStartsAt, deadline: quizStartsAt + event.questionSec * 1000, questions: picked,
    });
    if (!started) return;
    const people = await this.store.participants(event.id);
    const humans = people.filter((p) => p.kind === 'H').length;
    const lateBy = late ? `${Math.round((now - event.startAt) / 1000)} s late ` : '';
    this.log.info(`quiz: ${named(event)} started ${lateBy}with ${humans} player(s) and ${people.length - humans} bot(s)`);
    await this.finishIfEmpty(event, now);
  }

  private async cancelForQuestions(event: QuizEvent, from: 'scheduled' | 'open', have: number, need: number, now: number): Promise<void> {
    const cancelled = from === 'open'
      ? await this.cancelOpen(event, 'questions', now)
      : await this.store.transition(event.id, 'scheduled', 'cancelled', { reason: 'questions', endedAt: now });
    if (cancelled) this.log.warn(`quiz: ${named(event)} cancelled: ${have} enabled question(s), ${need} needed`);
  }

  /** An open event cancelled at its start; the players who joined get the cancel line. */
  private async cancelOpen(event: QuizEvent, reason: string, now: number): Promise<boolean> {
    if (!(await this.store.transition(event.id, 'open', 'cancelled', { reason, endedAt: now }))) return false;
    if ((await this.store.registered(event.id)) > 0) await this.store.announce(event.id, 'cancel', CANCEL_TEXT, now);
    return true;
  }

  /** The service was down at the start and more than 2 minutes went by (or it never opened): missed. */
  private async miss(event: QuizEvent, now: number): Promise<void> {
    const from = event.status === 'open' ? 'open' : 'scheduled';
    const reason = from === 'open' ? MISSED_LATE : MISSED_UNANNOUNCED;
    if (!(await this.store.transition(event.id, from, 'missed', { reason, endedAt: now }))) return;
    if (from === 'open') await this.store.announce(event.id, 'missed', MISSED_TEXT, now);
    this.log.warn(`quiz: ${named(event)} missed: the service was not running at its ${from === 'open' ? 'start' : 'announcement or start'}`);
  }

  /** A running event with nobody active is done: the counts, the end line. True when this call ended it. */
  private async finishIfEmpty(event: QuizEvent, now: number): Promise<boolean> {
    const counts = await this.store.finishIfEmpty(event.id, now);
    if (counts === null) return false;
    await this.store.announce(event.id, 'end', endText(counts.humanWinners), now);
    this.log.info(`quiz: ${named(event)} done: ${counts.humanWinners} of ${counts.humans} player(s) won, `
      + `${counts.botWinners} of ${counts.bots} bot(s) won`);
    return true;
  }

  /**
   * The sweep the next tick would do, now (same margin); ends the event if that left nobody (true when this call ended
   * it), else reads the lowest position still in play again.
   */
  private async timeOutLate(event: QuizEvent, now: number): Promise<boolean> {
    if ((await this.store.timeOutDue(event.id, this.sweepBefore(now), now)) === 0) return false;
    if (await this.finishIfEmpty(event, now)) return true;
    await this.readLowest(event.id);
    return false;
  }

  /** The lowest position still in play from a read of the participants; never lowered (see `lowest`). */
  private noteLowest(eventId: number, people: QuizParticipant[]): void {
    const low = Math.min(...people.filter((p) => p.status === 'active').map((p) => p.position)); // Infinity: nobody
    this.lowest.set(eventId, Math.max(low, this.lowest.get(eventId) ?? 0));
  }

  private async readLowest(eventId: number): Promise<void> {
    this.noteLowest(eventId, await this.store.participants(eventId));
  }

  /**
   * Whether question `position`'s right choice and explanation may be shown to one who is out on it: the event is no
   * longer running, or no participant (player or bot) is still active on it or on one before it. Not known yet: held.
   */
  private revealed(event: QuizEvent | undefined, position: number): boolean {
    if (event === undefined || event.status !== 'running') return true;
    return (this.lowest.get(event.id) ?? 0) > position;
  }

  /**
   * An answer that did not count: `timeout` (with the key) only when the participant really ran out of time on that
   * position (out `timeout` there, or still on it with its window shut and the sweep not there yet); else `answered`
   * (another tab's answer got there first, or this one came from a stale read).
   */
  private async notCounted(eventId: number, participantId: number, position: number, now: number): Promise<AnswerResult> {
    const r = await this.participantById(eventId, participantId);
    const timedOut = r !== undefined && (r.status === 'out'
      ? r.outReason === 'timeout' && r.outPosition === position
      : r.status === 'active' && r.position === position && now > r.deadline + ANSWER_GRACE_MS);
    return timedOut ? this.outAnswer('timeout', eventId, position) : { ok: false, error: 'answered' };
  }

  /** Out on `position`: the right choice and the explanation once nobody can still answer it, else both null. */
  private async outAnswer(reason: QuizOutReason, eventId: number, position: number): Promise<AnswerResult> {
    const q = (await this.questionsOf(eventId)).find((x) => x.position === position);
    if (q === undefined) return { ok: false, error: 'not_active' };
    const shown = this.revealed(await this.eventById(eventId), position);
    return { ok: true, result: reason, rightChoice: shown ? q.right : null, explanation: shown ? q.explanation : null };
  }

  private async settings(now: number): Promise<QuizSettings> {
    if (this.settingsRead === null || now - this.settingsRead.at >= SETTINGS_EVERY_MS) {
      this.settingsRead = { at: now, value: await this.store.settings() };
    }
    return this.settingsRead.value;
  }

  private async eventById(eventId: number): Promise<QuizEvent | undefined> {
    const live = (await this.store.liveEvents()).find((e) => e.id === eventId);
    if (live !== undefined) return live;
    const last = await this.store.lastEnded();
    return last?.id === eventId ? last : undefined;
  }

  private async participantById(eventId: number, participantId: number): Promise<QuizParticipant | undefined> {
    return (await this.store.participants(eventId)).find((x) => x.id === participantId);
  }

  /** The event's picked questions in order; kept once there (a pick never changes), never while there are none yet. */
  private async questionsOf(eventId: number): Promise<EventQuestion[]> {
    const known = this.picked.get(eventId);
    if (known !== undefined) return known;
    const rows = (await this.store.eventQuestions(eventId)).sort((a, b) => a.position - b.position);
    if (rows.length > 0) {
      this.picked.set(eventId, rows);
      if (this.picked.size > QUESTION_CACHE_EVENTS) this.picked.delete(this.picked.keys().next().value!);
    }
    return rows;
  }
}
