// Quiz Event (2026-11-28, docs/superpowers/specs/2026-11-28-quiz-event-design.md): the quiz's only clock. A tick a
// second makes today's and tomorrow's events (Manila), opens and starts what is due, times out the players past their
// deadline and ends an event once nobody is left in it. Every state is in the store (SQL) and every change there is
// conditional, so a restart carries on where it was (no timer is ever extended) and a tick run twice changes nothing
// twice. Answers are checked here on the server's clock; the right choice and the explanation only go to a player who is
// out on that question, and the public view has no question at all.

import type { Logger } from '../log';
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

export interface QuizPublicView {
  serverNow: number; enabled: boolean; schedule: Array<{ time: string; label: string }>;
  event: null | { id: number; status: QuizEventStatus; label: string; announceAt: number; startAt: number;
    quizStartsAt: number | null; registered: number; humanWinners: number | null; endedAt: number | null };
  announcements: Array<{ id: number; kind: AnnouncementKind; text: string; at: number }>;
}
export interface QuizMeView {
  eventId: number; joined: boolean; status: 'none' | QuizParticipantStatus; position: number; total: number;
  opensInMs: number | null; deadlineInMs: number | null; question: PublicQuestion | null;
  out: null | { reason: QuizOutReason; position: number; rightChoice: ChoiceIndex; explanation: string };
  character: string | null; rewardId: number | null;
}
export type JoinResult = { ok: true; repeat: boolean; registered: number } | { ok: false; error: 'closed' | 'started' | 'character' | 'off' };
export type AnswerResult =
  | { ok: true; result: 'right'; nextInMs: number; position: number }
  | { ok: true; result: 'winner'; rewardId: number | null }
  | { ok: true; result: 'wrong' | 'timeout'; rightChoice: ChoiceIndex; explanation: string }
  | { ok: false; error: 'answered' | 'position' | 'not_active' | 'not_running' | 'invalid' };
export interface QuizEngineDeps { store: QuizStore; log: Logger; clock: () => number; random?: () => number;
  /** A human won: the reward mail can go now (the mail job also runs every 5 minutes). */ onReward?: (rewardId: number) => void }

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');
const named = (e: QuizEvent): string => `event ${e.id} (${e.label} ${e.date} ${e.time} Manila)`;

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
  private publicMade: { at: number; view: QuizPublicView } | null = null;
  private readonly picked = new Map<number, EventQuestion[]>();

  constructor(deps: QuizEngineDeps) {
    this.store = deps.store;
    this.log = deps.log;
    this.clock = deps.clock;
    this.random = deps.random ?? Math.random;
    this.onReward = deps.onReward;
  }

  /** One pass of the scheduler; a call while one runs returns at once. Never throws: a failure is one warning line. */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.runTick(this.clock());
    } catch (error) {
      this.log.warn(`quiz: the tick failed (tried again in a second): ${message(error)}`);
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

  /** What anyone may see (GET /api/quiz/public): never a question. Made at most once a second; serverNow is always now. */
  async publicView(): Promise<QuizPublicView> {
    const now = this.clock();
    if (this.publicMade !== null && now >= this.publicMade.at && now - this.publicMade.at < PUBLIC_CACHE_MS) {
      return { ...this.publicMade.view, serverNow: now };
    }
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
    let p = joined;
    if (live && p.status === 'active' && now > p.deadline + ANSWER_GRACE_MS) {
      await this.timeOutLate(event, now);
      p = (await this.store.participantOf(eventId, account)) ?? p;
    }
    const active = started && p.status === 'active';
    const current = questions.find((q) => q.position === p.position);
    const outOn = p.status === 'out' ? questions.find((q) => q.position === (p.outPosition ?? p.position)) : undefined;
    return {
      eventId, joined: true, status: p.status, position: p.position, total,
      opensInMs: active ? Math.max(0, p.opensAt - now) : null,
      deadlineInMs: active ? Math.max(0, p.deadline - now) : null,
      question: active && live && now >= p.opensAt && current !== undefined ? publicOf(current) : null,
      out: outOn === undefined ? null : {
        reason: p.outReason ?? 'timeout', position: outOn.position, rightChoice: outOn.right, explanation: outOn.explanation,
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
    const { repeat } = await this.store.join({ eventId, kind: 'H', account, idPlayer, characterName: name, botId: null, joinedAt: now });
    return { ok: true, repeat, registered: await this.store.registered(eventId) };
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
      return this.outAnswer('timeout', event.id, position);
    }
    const right = choice === q.right;
    const opensAt = now + NEXT_QUESTION_PAUSE_MS;
    const outcome: AnswerOutcome = !right ? { kind: 'out' }
      : position >= questions.length ? { kind: 'winner', reward: p.kind === 'H' ? 'mail' : event.botRewards ? 'bot' : null }
      : { kind: 'next', opensAt, deadline: opensAt + event.questionSec * 1000 };
    if (!(await this.store.recordAnswer({ participantId: p.id, position, choice, right, at: now, outcome }))) {
      // another answer for this position got there first, or the tick timed the participant out meanwhile
      const after = await this.participantById(event.id, p.id);
      if (after?.status === 'out' && after.outReason === 'timeout' && after.outPosition === position) return this.outAnswer('timeout', event.id, position);
      return { ok: false, error: 'answered' };
    }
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
    const events = (await this.store.liveEvents()).sort((a, b) => a.startAt - b.startAt);
    for (const event of events) {
      if (event.status === 'running') {
        await this.store.timeOutDue(event.id, now - ANSWER_GRACE_MS, now);
        await this.runBots(event, now);
        await this.finishIfEmpty(event, now);
      } else if (event.status === 'open') {
        if (now < event.startAt) await this.runBots(event, now);
        else if (now - event.startAt > LATE_START_MS) await this.miss(event, now);
        else await this.begin(event, now, s);
      } else if (now >= event.startAt) {
        // scheduled, and its start passed while the service was down: nobody was told, so no chat line
        await this.miss(event, now);
      } else if (now >= event.announceAt) {
        await this.open(event, now, s, events);
      }
    }
  }

  /** Task 3: the bots' joins while open and their due answers while running (through answerAs). Nothing yet. */
  private async runBots(event: QuizEvent, now: number): Promise<void> {}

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
      botRewards: s.botRewards, botsPlanned: 0,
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
    const quizStartsAt = now + s.preCountdownSec * 1000;
    if (!(await this.store.transition(event.id, 'open', 'running', { startedAt: now, quizStartsAt }))) return;
    const people = await this.store.participants(event.id);
    // an empty event uses up no questions (they stay fresh for the next one)
    if (people.length > 0) {
      await this.store.arm(event.id, quizStartsAt, quizStartsAt + event.questionSec * 1000);
      await this.store.saveEventQuestions(event.id, picked);
    }
    const humans = people.filter((p) => p.kind === 'H').length;
    const late = now - event.startAt >= 1000 ? `${Math.round((now - event.startAt) / 1000)} s late ` : '';
    this.log.info(`quiz: ${named(event)} started ${late}with ${humans} player(s) and ${people.length - humans} bot(s)`);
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
    if (!(await this.store.transition(event.id, from, 'missed', { reason: 'late', endedAt: now }))) return;
    if (from === 'open') await this.store.announce(event.id, 'missed', MISSED_TEXT, now);
    this.log.warn(`quiz: ${named(event)} missed: the service was not running at its start`);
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

  /** Everyone in the event past their deadline + 500 ms is out `timeout` now (what the next tick would do). */
  private async timeOutLate(event: QuizEvent, now: number): Promise<void> {
    if ((await this.store.timeOutDue(event.id, now - ANSWER_GRACE_MS, now)) > 0) await this.finishIfEmpty(event, now);
  }

  private async outAnswer(reason: QuizOutReason, eventId: number, position: number): Promise<AnswerResult> {
    const q = (await this.questionsOf(eventId)).find((x) => x.position === position);
    if (q === undefined) return { ok: false, error: 'not_active' };
    return { ok: true, result: reason, rightChoice: q.right, explanation: q.explanation };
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
