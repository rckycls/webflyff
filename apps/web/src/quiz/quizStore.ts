// Quiz Event (2026-11-28, docs/superpowers/specs/2026-11-28-quiz-event-design.md): what the engine asks of the database
// (apps/web/sql/quiz.sql), as `flyffweb_site`. Every change of state there is one conditional step (a status `WHERE
// status = <from>`, an answer only for the participant's current position, one announcement per event and kind, one join
// per account or bot and event), so a tick run twice or two answers at once change it once. The tests use
// test/support/memoryQuizStore.ts. Times are UTC milliseconds.

import type {
  AnnouncementKind, EventQuestion, PoolQuestion, QuizAnnouncement, QuizCounts, QuizEvent, QuizEventStatus, QuizKind,
  QuizParticipant, QuizSettings,
} from './quizTypes';

/** One (Manila date, slot time) event to make when it is not there yet. */
export interface NewQuizEvent { slotId: number; label: string; date: string; time: string; announceAt: number; startAt: number }

/** What a status change writes besides the status. */
export type EventPatch = Partial<Pick<QuizEvent, 'quizStartsAt' | 'startedAt' | 'endedAt' | 'reason' | 'botsPlanned' |
  'questionSec' | 'questionsTotal' | 'reward' | 'rewardBound' | 'botRewards'>>;

/** What a counted answer does: the next question's times, out (`wrong`), or the win (with its reward row, if any). */
export type AnswerOutcome =
  | { kind: 'next'; opensAt: number; deadline: number }
  | { kind: 'out' }
  | { kind: 'winner'; reward: 'mail' | 'bot' | null };

export interface QuizStore {
  settings(): Promise<QuizSettings>;
  /** Inserts the (date, time) pairs not there yet, status scheduled. */
  ensureEvents(events: NewQuizEvent[]): Promise<void>;
  /** scheduled | open | running. */
  liveEvents(): Promise<QuizEvent[]>;
  /** The latest done | cancelled | missed. */
  lastEnded(): Promise<QuizEvent | undefined>;
  /** Only when the event is still `from`; false otherwise. */
  transition(eventId: number, from: QuizEventStatus, to: QuizEventStatus, patch: EventPatch): Promise<boolean>;
  /** Enabled, not deleted questions; `recent` = used in the last N events. */
  questionPool(recentEvents: number): Promise<PoolQuestion[]>;
  /**
   * The start, one transaction: only while the event is `open` → `running` with startedAt and quizStartsAt, the picked
   * questions saved, and every participant armed (position 1, opensAt = quizStartsAt, this deadline). False when the
   * event was not open (nothing written).
   */
  startEvent(eventId: number, s: { startedAt: number; quizStartsAt: number; deadline: number; questions: EventQuestion[] }): Promise<boolean>;
  eventQuestions(eventId: number): Promise<EventQuestion[]>;
  /** The character's name when `idPlayer` (7 digits) is the account's. */
  character(account: string, idPlayer: string): Promise<string | undefined>;
  ensureBots(count: number): Promise<Array<{ id: number; label: string }>>;
  /**
   * Only while the event is `open`, in the same step (serialized with startEvent): one per (event, account) for a player
   * and per (event, botId) for a bot; a second one gives the first with `repeat`. Null when the event is not open.
   */
  join(p: { eventId: number; kind: QuizKind; account: string | null; idPlayer: string | null; characterName: string | null;
    botId: number | null; joinedAt: number }): Promise<{ participant: QuizParticipant; repeat: boolean } | null>;
  participants(eventId: number): Promise<QuizParticipant[]>;
  participantOf(eventId: number, account: string): Promise<QuizParticipant | undefined>;
  /**
   * One transaction: only while the participant is `active` at `position` and no answer row exists for (participant,
   * position). Writes the answer row, then the outcome (`next`: position + 1 and the new times; `out`: `wrong` at
   * `position`; `winner`: status winner and, for `mail` / `bot`, a reward row with the event's snapshot items, its id in
   * `rewardId`). False when the condition failed.
   */
  recordAnswer(a: { participantId: number; position: number; choice: number; right: boolean; at: number; outcome: AnswerOutcome }): Promise<boolean>;
  /** Active ones with deadline < before → out `timeout` at their position; how many. */
  timeOutDue(eventId: number, before: number, at: number): Promise<number>;
  /** Running and nobody active → done, with the counts (counted from the participants); null otherwise. */
  finishIfEmpty(eventId: number, at: number): Promise<QuizCounts | null>;
  /** Once per (event, kind): a second call writes nothing. */
  announce(eventId: number, kind: AnnouncementKind, text: string, at: number): Promise<void>;
  announcements(since: number): Promise<QuizAnnouncement[]>;
  /** Humans + bots. */
  registered(eventId: number): Promise<number>;
}
