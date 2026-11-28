// Quiz Event (2026-11-28): the quiz store in memory, doing what apps/web/sql/quiz.sql's procedures do, for the tests.
// Each call is one step with no await inside, as the procedures' transactions are, so the same conditions hold when two
// calls race: a status changes only from the expected one, the start happens once and whole, a join only while the
// event is open, an answer counts only for the participant's current position and once, one announcement per (event,
// kind), one join per (event, account) and per (event, bot). The rows are open so a test can seed settings and
// questions, read what was written, or nudge a row; failNext makes one call fail (the database down).

import type { AnswerOutcome, EventPatch, NewQuizEvent, QuizStore } from '../../src/quiz/quizStore';
import { DEFAULT_QUIZ_SETTINGS } from '../../src/quiz/quizTypes';
import type {
  AnnouncementKind, ChoiceIndex, Choices, EventQuestion, PoolQuestion, QuizAnnouncement, QuizCounts, QuizEvent,
  QuizEventStatus, QuizItem, QuizKind, QuizParticipant, QuizSettings,
} from '../../src/quiz/quizTypes';
import type { MemoryCharacter } from './memoryVoteStore';

export interface MemoryQuestion {
  id: number; categoryId: number; text: string; choices: Choices; right: ChoiceIndex; explanation: string;
  enabled: boolean; deleted: boolean;
}
export interface MemoryAnswer { participantId: number; position: number; choice: number; right: boolean; at: number }
/** A winner's reward row: `mail` waits for the mail job, `bot` is only counted. */
export interface MemoryReward {
  id: number; participantId: number; eventId: number; kind: 'mail' | 'bot'; idPlayer: string | null; characterName: string | null;
  items: QuizItem[]; bound: boolean;
}

const LIVE: ReadonlySet<QuizEventStatus> = new Set(['scheduled', 'open', 'running']);
const ENDED: ReadonlySet<QuizEventStatus> = new Set(['done', 'cancelled', 'missed']);
const copy = <T>(value: T): T => structuredClone(value);

export class MemoryQuizStore implements QuizStore {
  /** The panel's settings row; a test may change it. */
  settingsRow: QuizSettings;
  readonly questionRows: MemoryQuestion[] = [];
  readonly events: QuizEvent[] = [];
  readonly eventQuestionRows = new Map<number, EventQuestion[]>();
  readonly bots: Array<{ id: number; label: string }> = [];
  readonly participantRows: QuizParticipant[] = [];
  readonly answers: MemoryAnswer[] = [];
  readonly rewards: MemoryReward[] = [];
  readonly announcementRows: QuizAnnouncement[] = [];
  private readonly failing = new Map<keyof QuizStore, string>();

  constructor(private readonly characters: MemoryCharacter[] = [], settings: QuizSettings = DEFAULT_QUIZ_SETTINGS) {
    this.settingsRow = copy(settings);
  }

  /** Adds `count` made-up questions (the real ones never go in this repo): the right choice of question N is N % 4. */
  addQuestions(count: number, enabled = true): MemoryQuestion[] {
    const added: MemoryQuestion[] = [];
    for (let i = 0; i < count; i++) {
      const id = this.questionRows.length + 1;
      const row: MemoryQuestion = {
        id, categoryId: 1, text: `Test question ${id}`, choices: [`A${id}`, `B${id}`, `C${id}`, `D${id}`],
        right: (id % 4) as ChoiceIndex, explanation: `Because ${id}.`, enabled, deleted: false,
      };
      this.questionRows.push(row);
      added.push(row);
    }
    return added;
  }

  /** The next call of `method` throws before it writes anything. */
  failNext(method: keyof QuizStore, text = 'the database is down'): void {
    this.failing.set(method, text);
  }

  private check(method: keyof QuizStore): void {
    const text = this.failing.get(method);
    if (text === undefined) return;
    this.failing.delete(method);
    throw new Error(text);
  }

  private key = (account: string): string => account.toLowerCase();

  private event(eventId: number): QuizEvent | undefined {
    return this.events.find((e) => e.id === eventId);
  }

  async settings(): Promise<QuizSettings> {
    this.check('settings');
    return copy(this.settingsRow);
  }

  async ensureEvents(events: NewQuizEvent[]): Promise<void> {
    this.check('ensureEvents');
    for (const e of events) {
      if (this.events.some((x) => x.date === e.date && x.time === e.time)) continue;
      this.events.push({
        id: this.events.length + 1, slotId: e.slotId, label: e.label, date: e.date, time: e.time, announceAt: e.announceAt,
        startAt: e.startAt, quizStartsAt: null, startedAt: null, endedAt: null, status: 'scheduled', reason: null, botsPlanned: 0,
        questionSec: 0, questionsTotal: 0, reward: [], rewardBound: false, botRewards: false, counts: null,
      });
    }
  }

  async liveEvents(): Promise<QuizEvent[]> {
    this.check('liveEvents');
    return copy(this.events.filter((e) => LIVE.has(e.status)).sort((a, b) => a.startAt - b.startAt));
  }

  async lastEnded(): Promise<QuizEvent | undefined> {
    this.check('lastEnded');
    const ended = this.events.filter((e) => ENDED.has(e.status)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0) || b.id - a.id);
    return ended[0] === undefined ? undefined : copy(ended[0]);
  }

  async transition(eventId: number, from: QuizEventStatus, to: QuizEventStatus, patch: EventPatch): Promise<boolean> {
    this.check('transition');
    const event = this.event(eventId);
    if (event === undefined || event.status !== from) return false;
    Object.assign(event, copy(patch), { status: to });
    return true;
  }

  async questionPool(recentEvents: number): Promise<PoolQuestion[]> {
    this.check('questionPool');
    const lately = this.events.filter((e) => this.eventQuestionRows.has(e.id))
      .sort((a, b) => b.startAt - a.startAt || b.id - a.id).slice(0, recentEvents);
    const recent = new Set(lately.flatMap((e) => this.eventQuestionRows.get(e.id)!.map((q) => q.questionId)));
    return this.questionRows.filter((q) => q.enabled && !q.deleted).map((q) => ({
      id: q.id, categoryId: q.categoryId, text: q.text, choices: copy(q.choices), right: q.right, explanation: q.explanation,
      recent: recent.has(q.id),
    }));
  }

  async startEvent(eventId: number, s: { startedAt: number; quizStartsAt: number; deadline: number; questions: EventQuestion[] }): Promise<boolean> {
    this.check('startEvent');
    const event = this.event(eventId);
    if (event === undefined || event.status !== 'open') return false;
    event.status = 'running';
    event.startedAt = s.startedAt;
    event.quizStartsAt = s.quizStartsAt;
    this.eventQuestionRows.set(eventId, copy(s.questions));
    for (const p of this.participantRows) {
      if (p.eventId !== eventId) continue;
      p.position = 1;
      p.opensAt = s.quizStartsAt;
      p.deadline = s.deadline;
    }
    return true;
  }

  async eventQuestions(eventId: number): Promise<EventQuestion[]> {
    this.check('eventQuestions');
    return copy(this.eventQuestionRows.get(eventId) ?? []);
  }

  async character(account: string, idPlayer: string): Promise<string | undefined> {
    this.check('character');
    return this.characters.find((c) => this.key(c.account) === this.key(account) && c.idPlayer === idPlayer)?.name;
  }

  async ensureBots(count: number): Promise<Array<{ id: number; label: string }>> {
    this.check('ensureBots');
    while (this.bots.length < count) this.bots.push({ id: this.bots.length + 1, label: `QuizBot${this.bots.length + 1}` });
    return copy(this.bots.slice(0, count));
  }

  async join(p: { eventId: number; kind: QuizKind; account: string | null; idPlayer: string | null; characterName: string | null;
    botId: number | null; joinedAt: number }): Promise<{ participant: QuizParticipant; repeat: boolean } | null> {
    this.check('join');
    if (this.event(p.eventId)?.status !== 'open') return null;
    const before = this.participantRows.find((x) => x.eventId === p.eventId && x.kind === p.kind && (p.kind === 'H'
      ? x.account !== null && p.account !== null && this.key(x.account) === this.key(p.account)
      : x.botId === p.botId));
    if (before !== undefined) return { participant: copy(before), repeat: true };
    const row: QuizParticipant = {
      id: this.participantRows.length + 1, eventId: p.eventId, kind: p.kind, account: p.account, idPlayer: p.idPlayer,
      characterName: p.characterName, botId: p.botId, status: 'active', position: 1, opensAt: 0, deadline: 0,
      outReason: null, outPosition: null, joinedAt: p.joinedAt, endedAt: null, rewardId: null,
    };
    this.participantRows.push(row);
    return { participant: copy(row), repeat: false };
  }

  async participants(eventId: number): Promise<QuizParticipant[]> {
    this.check('participants');
    return copy(this.participantRows.filter((p) => p.eventId === eventId));
  }

  async participantOf(eventId: number, account: string): Promise<QuizParticipant | undefined> {
    this.check('participantOf');
    const row = this.participantRows.find((p) => p.eventId === eventId && p.kind === 'H' && p.account !== null && this.key(p.account) === this.key(account));
    return row === undefined ? undefined : copy(row);
  }

  async recordAnswer(a: { participantId: number; position: number; choice: number; right: boolean; at: number; outcome: AnswerOutcome }): Promise<boolean> {
    this.check('recordAnswer');
    const p = this.participantRows.find((x) => x.id === a.participantId);
    if (p === undefined || p.status !== 'active' || p.position !== a.position) return false;
    if (this.answers.some((x) => x.participantId === a.participantId && x.position === a.position)) return false;
    this.answers.push({ participantId: a.participantId, position: a.position, choice: a.choice, right: a.right, at: a.at });
    const o = a.outcome;
    if (o.kind === 'next') {
      p.position = a.position + 1;
      p.opensAt = o.opensAt;
      p.deadline = o.deadline;
    } else if (o.kind === 'out') {
      p.status = 'out';
      p.outReason = 'wrong';
      p.outPosition = a.position;
      p.endedAt = a.at;
    } else {
      p.status = 'winner';
      p.endedAt = a.at;
      // one reward row per participant (the table's unique key)
      if (o.reward !== null && !this.rewards.some((r) => r.participantId === p.id)) {
        const event = this.event(p.eventId)!;
        const reward: MemoryReward = {
          id: this.rewards.length + 1, participantId: p.id, eventId: p.eventId, kind: o.reward, idPlayer: p.idPlayer,
          characterName: p.characterName, items: copy(event.reward), bound: event.rewardBound,
        };
        this.rewards.push(reward);
        p.rewardId = reward.id;
      }
    }
    return true;
  }

  async timeOutDue(eventId: number, before: number, at: number): Promise<number> {
    this.check('timeOutDue');
    let count = 0;
    for (const p of this.participantRows) {
      if (p.eventId !== eventId || p.status !== 'active' || p.deadline >= before) continue;
      p.status = 'out';
      p.outReason = 'timeout';
      p.outPosition = p.position;
      p.endedAt = at;
      count++;
    }
    return count;
  }

  async finishIfEmpty(eventId: number, at: number): Promise<QuizCounts | null> {
    this.check('finishIfEmpty');
    const event = this.event(eventId);
    if (event === undefined || event.status !== 'running') return null;
    const rows = this.participantRows.filter((p) => p.eventId === eventId);
    if (rows.some((p) => p.status === 'active')) return null;
    const humans = rows.filter((p) => p.kind === 'H');
    const bots = rows.filter((p) => p.kind === 'B');
    const counts: QuizCounts = {
      humans: humans.length, bots: bots.length,
      humansOut: humans.filter((p) => p.status === 'out').length, botsOut: bots.filter((p) => p.status === 'out').length,
      humanWinners: humans.filter((p) => p.status === 'winner').length, botWinners: bots.filter((p) => p.status === 'winner').length,
    };
    event.status = 'done';
    event.endedAt = at;
    event.counts = counts;
    return copy(counts);
  }

  async announce(eventId: number, kind: AnnouncementKind, text: string, at: number): Promise<void> {
    this.check('announce');
    if (this.announcementRows.some((a) => a.eventId === eventId && a.kind === kind)) return;
    this.announcementRows.push({ id: this.announcementRows.length + 1, eventId, kind, text, at });
  }

  async announcements(since: number): Promise<QuizAnnouncement[]> {
    this.check('announcements');
    return copy(this.announcementRows.filter((a) => a.at >= since));
  }

  async registered(eventId: number): Promise<number> {
    this.check('registered');
    return this.participantRows.filter((p) => p.eventId === eventId).length;
  }
}
