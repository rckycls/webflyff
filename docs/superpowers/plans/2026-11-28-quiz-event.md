# Quiz Event Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A three-times-daily, server-run FlyFF quiz in the game: announcements, a HUD icon, joins, bots, 10 timed questions, rewards by in-game mail, and a panel tab.

**Architecture:** `apps/web/src/quiz/` owns the clock and every rule; SQL (`apps/web/sql/quiz.sql`) holds every state.
The game polls a public GET and calls three session POSTs. Bots run in the web service through the same answer path.

**Tech Stack:** TypeScript (Node, vitest), SQL Server procedures, the game's DOM HUD; no new packages.

**Spec:** `docs/superpowers/specs/2026-11-28-quiz-event-design.md` (read it first; it holds every behaviour and default).

## Global Constraints

- No new npm dependency. Node's `crypto.randomInt`/`Math.random` only.
- Manila time = UTC + 8 h, fixed (`MANILA_OFFSET_MS = 8 * 3600_000`); never the machine's zone.
- Times in TypeScript are epoch milliseconds (number); SQL stores `datetime2` UTC and the SQL store converts.
- `ANSWER_GRACE_MS = 500`, `NEXT_QUESTION_PAUSE_MS = 1500`, `LATE_START_MS = 2 * 60_000`, tick every 1000 ms.
- The answer key (`right`, `explanation`) never leaves the server before the player is out on that question; the bot code
  only ever receives `PublicQuestion`.
- No real question text in FlyffWeb (public repo). Tests use made-up questions.
- Every SQL procedure: typed parameters, no SQL built from text; `flyffweb_site` EXECUTE on `usp_WebQuiz*`,
  `flyffweb_admin` on `usp_AdminQuiz*`; tables only `IF OBJECT_ID(...) IS NULL`.
- Comments and log lines in the project's plain style (see `apps/web/src/vote/*`). One log line per join/answer outcome
  is too many: log per event (opened, started, done with counts, cancelled/missed) and per reward mail.
- Builders run only `npm test` (or the touched test files) and `npm run typecheck`. No e2e suites.

## Review Focus

1. Two tabs (or a replay) answering the same position at once → exactly one counts, the other gets `409 answered`.
2. A restart mid-quiz → nobody's timer restarts; past-deadline players are out `timeout`; the event still ends.
3. The tick firing twice (or overlapping) → one announcement, one start, one end per event.
4. Everyone out before question 10 → the event ends at once (not after the 10 questions' time) with the right counts.
5. A bot never receives `right`: `quizBots.ts` imports no type that has it.

Each has a named test in the task that owns it (marked **RF1**–**RF5**).

---

### Task 1: Quiz types, Manila time, question picking

**Files:**
- Create: `apps/web/src/quiz/quizTypes.ts`, `apps/web/src/quiz/quizTime.ts`, `apps/web/src/quiz/quizPick.ts`,
  `apps/web/src/quiz/quizTexts.ts`
- Test: `apps/web/test/quizTime.test.ts`, `apps/web/test/quizPick.test.ts`

**Interfaces — Produces (exact):**

```ts
// quizTypes.ts
export type QuizEventStatus = 'scheduled' | 'open' | 'running' | 'done' | 'cancelled' | 'missed';
export type QuizParticipantStatus = 'active' | 'out' | 'winner';
export type QuizOutReason = 'wrong' | 'timeout';
export type QuizKind = 'H' | 'B';
export type BotJoin = 'spread' | 'start';
export type AnnouncementKind = 'soon' | 'end' | 'cancel' | 'missed';
export type Choices = [string, string, string, string];
export type ChoiceIndex = 0 | 1 | 2 | 3;
export interface QuizItem { itemId: number; count: number }
export interface QuizSlot { id: number; time: string /* 'HH:MM' Manila */; label: string; announceText: string; enabled: boolean }
export interface QuizSettings {
  enabled: boolean; slots: QuizSlot[]; announceLeadMin: number; preCountdownSec: number; questionSec: number;
  questionsPerEvent: number; recentEvents: number; reward: QuizItem[]; rewardBound: boolean;
  botsEnabled: boolean; botsMin: number; botsMax: number; botChance: number /* 0-100 */; botJoin: BotJoin;
  botDelayMinMs: number; botDelayMaxMs: number; botRewards: boolean;
}
export interface QuizCounts { humans: number; bots: number; humansOut: number; botsOut: number; humanWinners: number; botWinners: number }
export interface QuizEvent {
  id: number; slotId: number; label: string; date: string /* Manila YYYY-MM-DD */; time: string;
  announceAt: number; startAt: number; quizStartsAt: number | null; startedAt: number | null; endedAt: number | null;
  status: QuizEventStatus; reason: string | null; botsPlanned: number;
  // snapshot taken when the event opens
  questionSec: number; questionsTotal: number; reward: QuizItem[]; rewardBound: boolean; botRewards: boolean;
  counts: QuizCounts | null;
}
export interface PoolQuestion { id: number; categoryId: number; text: string; choices: Choices; right: ChoiceIndex; explanation: string; recent: boolean }
export interface EventQuestion { position: number; questionId: number; text: string; choices: Choices /* shown order */; right: ChoiceIndex /* shown index */; explanation: string }
export interface PublicQuestion { position: number; text: string; choices: Choices }
export interface QuizParticipant {
  id: number; eventId: number; kind: QuizKind; account: string | null; idPlayer: string | null; characterName: string | null;
  botId: number | null; status: QuizParticipantStatus; position: number; opensAt: number; deadline: number;
  outReason: QuizOutReason | null; outPosition: number | null; joinedAt: number; endedAt: number | null; rewardId: number | null;
}
export interface QuizAnnouncement { id: number; eventId: number; kind: AnnouncementKind; text: string; at: number }
export const DEFAULT_QUIZ_SETTINGS: QuizSettings; // the spec's defaults table; slots ids 1-3 with the owner's three texts
export const ANSWER_GRACE_MS = 500; export const NEXT_QUESTION_PAUSE_MS = 1500; export const LATE_START_MS = 120_000;
export function publicOf(q: EventQuestion): PublicQuestion; // drops right and explanation
export function validateSettings(s: unknown): QuizSettings | { error: string; field: string };
```

`validateSettings` limits: `HH:MM` 00:00–23:59; 1–6 slots, distinct times; announceLeadMin 1–60; preCountdownSec 3–60;
questionSec 5–30; questionsPerEvent 1–20; recentEvents 0–20; reward 1–6 items, itemId 1–99999999, count 1–9999;
botsMin ≤ botsMax ≤ 50; botChance 0–100; botDelayMinMs ≥ 300 and ≤ botDelayMaxMs < questionSec × 1000; texts 1–300 chars.

```ts
// quizTime.ts
export const MANILA_OFFSET_MS = 8 * 3600_000;
export function manilaDate(ms: number): string;                 // 'YYYY-MM-DD' of that instant in Manila
export function manilaInstant(date: string, time: string): number; // UTC ms of that Manila wall time
export function addDays(date: string, days: number): string;
// quizPick.ts
export function pickQuestions(pool: PoolQuestion[], count: number, random: () => number): EventQuestion[] | null;
// quizTexts.ts (the owner's words, spec §1 and §8)
export const QUIZ_ANNOUNCE_TEXTS: { morning: string; afternoon: string; evening: string };
export function endText(humanWinners: number): string;  // 0 → the 0 text; 1 → the 1 text; n → the n text with n
export const CANCEL_TEXT: string; export const MISSED_TEXT: string;
```

`pickQuestions`: null when `pool.length < count`; non-`recent` ones first (random order), then recent ones at random;
never one id twice; positions 1..count; each question's 4 choices shuffled (Fisher–Yates with `random`) and `right`
moved to its shown index.

- [ ] **Step 1: Write the failing tests**
  - `quizTime.test.ts`: `manilaDate(Date.UTC(2026,10,28,16,30))` is `'2026-11-29'`; `manilaInstant('2026-11-29','07:00')`
    is `Date.UTC(2026,10,28,23,0)`; `'23:00'` on `2026-12-31` is `Date.UTC(2026,11,31,15,0)`; `addDays('2026-12-31',1)`
    is `'2027-01-01'`; the result does not change with `process.env.TZ`.
  - `quizPick.test.ts`: returns null for 9 of 10; 10 distinct ids from 30; with 12 non-recent and 20 recent, all 10 are
    non-recent; with 4 non-recent, those 4 are in and 6 recent fill; the shown `choices[right]` equals the pool's
    `choices[right]` text for every pick over 200 seeded runs; each shown index 0–3 appears as `right` across runs.
  - `endText(0)`, `endText(1)`, `endText(5)` equal the owner's three texts (5 filled in).
- [ ] **Step 2: Run** `npx vitest run apps/web/test/quizTime.test.ts apps/web/test/quizPick.test.ts` — FAIL (no module).
- [ ] **Step 3: Implement** the four files as above.
- [ ] **Step 4: Run** the same — PASS; `npx tsc --noEmit -p apps/web` clean.
- [ ] **Step 5: Commit** `feat(quiz): types, Manila time and question picking`.

### Task 2: Store contract, memory store, engine (no bots yet)

**Files:**
- Create: `apps/web/src/quiz/quizStore.ts`, `apps/web/src/quiz/quizEngine.ts`, `apps/web/test/support/memoryQuizStore.ts`
- Test: `apps/web/test/quizEngine.test.ts`

**Interfaces — Produces (exact):**

```ts
// quizStore.ts — what the engine asks of the database (as flyffweb_site)
export interface NewQuizEvent { slotId: number; label: string; date: string; time: string; announceAt: number; startAt: number }
export type EventPatch = Partial<Pick<QuizEvent, 'quizStartsAt' | 'startedAt' | 'endedAt' | 'reason' | 'botsPlanned' |
  'questionSec' | 'questionsTotal' | 'reward' | 'rewardBound' | 'botRewards'>>;
export type AnswerOutcome =
  | { kind: 'next'; opensAt: number; deadline: number }
  | { kind: 'out' }
  | { kind: 'winner'; reward: 'mail' | 'bot' | null };
export interface QuizStore {
  settings(): Promise<QuizSettings>;
  ensureEvents(events: NewQuizEvent[]): Promise<void>;          // inserts (date,time) pairs not there; status scheduled
  liveEvents(): Promise<QuizEvent[]>;                           // scheduled | open | running
  lastEnded(): Promise<QuizEvent | undefined>;                  // the latest done | cancelled | missed
  transition(eventId: number, from: QuizEventStatus, to: QuizEventStatus, patch: EventPatch): Promise<boolean>;
  questionPool(recentEvents: number): Promise<PoolQuestion[]>;  // enabled, not deleted; recent = used in the last N events
  saveEventQuestions(eventId: number, questions: EventQuestion[]): Promise<void>;
  eventQuestions(eventId: number): Promise<EventQuestion[]>;
  character(account: string, idPlayer: string): Promise<string | undefined>; // the name when it is the account's
  ensureBots(count: number): Promise<Array<{ id: number; label: string }>>;
  join(p: { eventId: number; kind: QuizKind; account: string | null; idPlayer: string | null; characterName: string | null;
    botId: number | null; joinedAt: number }): Promise<{ participant: QuizParticipant; repeat: boolean }>;
  participants(eventId: number): Promise<QuizParticipant[]>;
  participantOf(eventId: number, account: string): Promise<QuizParticipant | undefined>;
  arm(eventId: number, opensAt: number, deadline: number): Promise<void>;   // every participant: position 1
  recordAnswer(a: { participantId: number; position: number; choice: number; right: boolean; at: number; outcome: AnswerOutcome }): Promise<boolean>;
  timeOutDue(eventId: number, before: number, at: number): Promise<number>; // active with deadline < before → out timeout
  finishIfEmpty(eventId: number, at: number): Promise<QuizCounts | null>;  // running and none active → done; the counts
  announce(eventId: number, kind: AnnouncementKind, text: string, at: number): Promise<void>; // once per (event, kind)
  announcements(since: number): Promise<QuizAnnouncement[]>;
  registered(eventId: number): Promise<number>;                 // humans + bots
}
```

`recordAnswer` is one transaction: only while the participant is `active` at `position` and no answer row exists for
(participant, position); it writes the answer row, then the outcome (`next`: position+1 and the new times; `out`:
`wrong` at `position`; `winner`: status winner and, for `mail`/`bot`, a reward row with the event's snapshot items —
its id lands in `rewardId`). False when the condition failed. `finishIfEmpty` counts from the participants.

```ts
// quizEngine.ts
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
export class QuizEngine {
  constructor(deps: QuizEngineDeps);
  tick(): Promise<void>;            // a call while one runs returns at once
  start(everyMs?: number): void;    // setInterval(...).unref(); default 1000
  stop(): void;
  publicView(): Promise<QuizPublicView>;   // cached 1000 ms
  me(account: string, eventId: number): Promise<QuizMeView>;
  join(account: string, eventId: number, idPlayer: string): Promise<JoinResult>;
  answer(account: string, eventId: number, position: number, choice: number): Promise<AnswerResult>;
}
```

The tick, the start, the answer checks, timeouts and the end are exactly the spec's "Event states", "Question picking"
and "A participant's run". Settings are re-read at most every 10 s; events for today and tomorrow (Manila) are ensured at
most once a minute. Bots come in Task 3 (leave a `runBots(event, now)` hook that does nothing yet).

- [ ] **Step 1: Write the failing tests** (`quizEngine.test.ts`, fake clock + memory store + seeded random), one `it` each:
  - opens at 06:45 Manila with the morning text; one `soon` announcement even after 3 ticks in the same second (**RF3**)
  - starts at 07:00: joins after that get `started`; questions saved; `quizStartsAt = start + 15 s`
  - no participants at the start → `done` at once, 0 winners, the 0-winner text
  - right answer → `right`, next opens 1.5 s later, `me` shows no question before then and the next one after
  - wrong answer → `wrong` with `rightChoice` and `explanation`; the next `me` shows `out`
  - no answer → after deadline + 500 ms a tick makes it `timeout`; an answer then gets `timeout`
  - an answer 400 ms after the deadline still counts; 600 ms after does not
  - all 10 right → `winner`, a reward row for a human; `onReward` called with its id
  - two answers for the same position at once (`Promise.all`) → one `right`, one `answered` (**RF1**)
  - a position ahead or behind → `position`; a second answer after `wrong` → `not_active`
  - everyone out at question 3 → the event is `done` right then, end text written once (**RF4**)
  - 3 human winners → the end text says 3; `counts.humanWinners` 3
  - a new engine on the same store mid-quiz (restart): a player past their deadline is `timeout`, others carry on,
    nobody's `deadline` changed (**RF2**)
  - down at 07:00, back at 07:01:30 → starts late; back at 07:03 → `missed` with `MISSED_TEXT`
  - 9 enabled questions → `cancelled` reason `questions`, a warn line, no `running`
  - the morning event still `running` when the afternoon one is due to open → the old one ends first
  - `publicView` never contains `right` or `explanation` (JSON text check)
- [ ] **Step 2: Run** `npx vitest run apps/web/test/quizEngine.test.ts` — FAIL.
- [ ] **Step 3: Implement** `quizStore.ts` (types only), `memoryQuizStore.ts` (the conditions above, in memory) and
  `quizEngine.ts`.
- [ ] **Step 4: Run** — PASS; typecheck clean.
- [ ] **Step 5: Commit** `feat(quiz): the quiz engine and its store contract`.

### Task 3: Bots

**Files:**
- Create: `apps/web/src/quiz/quizBots.ts`; Modify: `apps/web/src/quiz/quizEngine.ts` (the `runBots` hook)
- Test: `apps/web/test/quizBots.test.ts`

**Interfaces — Produces:**

```ts
// quizBots.ts — imports only PublicQuestion, BotJoin, QuizSettings from quizTypes (never EventQuestion)
export function plannedBots(s: QuizSettings, random: () => number): number;  // 0 when off or the chance fails; else min..max
export function botJoinTimes(eventId: number, announceAt: number, startAt: number, count: number, mode: BotJoin): number[];
export function botAnswerDelay(eventId: number, botId: number, position: number, minMs: number, maxMs: number): number;
export function botGuess(question: PublicQuestion, random: () => number): ChoiceIndex;
```

Join times and delays come from a small seeded hash of the ids (so a restart re-derives the same plan without storing
it); `spread` spreads joins over the window, `start` puts them in its first minute; every join time is before `startAt`.
The engine: at open it stores `botsPlanned`; each tick it joins the bots whose time came (`ensureBots(botsPlanned)`,
kind `B`); while running, an active bot answers at `opensAt + botAnswerDelay(...)` with `botGuess(publicOf(q))` through
the same internal answer function as `answer()`. A bot winner's reward is `'bot'` with `botRewards`, else `null`.

- [ ] **Step 1: Write the failing tests:** off → 0; chance 0 → 0; 3..8 within bounds over 500 runs; join times inside
  [announceAt, startAt) and the same twice for the same ids; delays inside [min, max]; `botGuess` returns each of 0–3
  over 400 runs (no bias to one); engine: 5 bots join before the start, get the same 10 questions (same event rows),
  answer within the window, can go out on `wrong`, never on `timeout` (delay < questionSec); with a random that always
  hits, a bot wins and its reward is `null` (botRewards off) and `'bot'` (on), never counted in `humanWinners`;
  **RF5:** the text of `quizBots.ts` has no `EventQuestion`, `right` or `explanation`.
- [ ] **Step 2: Run** `npx vitest run apps/web/test/quizBots.test.ts` — FAIL. **Step 3: Implement.** **Step 4:** PASS,
  typecheck. **Step 5: Commit** `feat(quiz): bots that guess`.

### Task 4: SQL (quiz.sql) and the SQL stores

**Files:**
- Create: `apps/web/sql/quiz.sql`, `apps/web/src/quiz/sqlQuizStore.ts`; Test: `apps/web/test/quizSql.test.ts`

**Interfaces:** Consumes `QuizStore` (Task 2), `QuizMailStore` and `QuizAdminStore` (Task 5 and 6 blocks below).
Produces `sqlQuizStore(sql: SqlLogin): Closable<QuizStore>`, `sqlQuizMailStore(sql, adminLogin)`,
`sqlQuizAdminStore(sql, adminLogin)` (same shapes as `sqlVoteSiteStore` / `sqlVoteMailStore` in `vote/sqlVoteStore.ts`).

Tables in `ACCOUNT_DBF` (plus `WEB_QUIZ_SENT` in `CHARACTER_01_DBF`, like `WEB_VOTE_SENT`): `WEB_QUIZ_SETTINGS` (one
row, JSON-free columns; reward items in `WEB_QUIZ_REWARD_ITEM`), `WEB_QUIZ_SLOT`, `WEB_QUIZ_CATEGORY` (seeded with the
10 keys general, jobs, monsters, npcs, equipment, skills, systems, dungeons, pets, v15 and their names),
`WEB_QUIZ_QUESTION`, `WEB_QUIZ_EVENT` (`UNIQUE (eventDate, slotTime)`), `WEB_QUIZ_EVENT_QUESTION` (PK eventId+position,
`UNIQUE (eventId, questionId)`; the copy of the question; it is the usage history), `WEB_QUIZ_BOT`,
`WEB_QUIZ_PARTICIPANT` (filtered unique `(eventId, account) WHERE kind='H'` and `(eventId, botId) WHERE kind='B'`),
`WEB_QUIZ_ANSWER` (PK participantId+position), `WEB_QUIZ_REWARD` (`UNIQUE (participantId)`; status `waiting` | `sent` |
`bot`; tries, lastError), `WEB_QUIZ_ANNOUNCEMENT` (`UNIQUE (eventId, kind)`). The settings row and the 3 slots are
inserted with the spec's defaults when missing. The mail procedure copies `usp_AdminVoteMailSend` (6 stacks max,
`MAIL_STR 'A1'` into index 51, byFlag 2 when bound, `MAIL_STR_REALTIME 'S1'`), keyed on `WEB_QUIZ_SENT`.
`usp_WebQuizAnswer` does the whole `recordAnswer` in one transaction with `UPDLOCK, HOLDLOCK` on the participant row.
The character check reuses `usp_WebCodeCharacter` (vip.sql).

- [ ] **Step 1: Write the failing text checks** (`quizSql.test.ts`, the style of `codesSql.test.ts`): every table made
  only when missing; the uniques above; every `usp_WebQuiz*` granted to `flyffweb_site` and `usp_AdminQuiz*` to
  `flyffweb_admin` and nothing else granted; `usp_WebQuizAnswer` has a transaction and `UPDLOCK`; no `EXEC(` / `sp_executesql`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Write** `quiz.sql` and `sqlQuizStore.ts` (procedure calls with typed inputs, as
  `sqlVoteStore.ts` does). **Step 4:** PASS, typecheck. **Step 5: Commit** `feat(quiz): SQL tables and procedures`.

### Task 5: Site routes, public GET, reward mails, wiring

**Files:**
- Create: `apps/web/src/quiz/siteQuiz.ts`, `apps/web/src/quiz/quizDelivery.ts`
- Modify: `apps/web/src/server.ts` (`GET /api/quiz/public`), `apps/web/src/vip/siteVip.ts` (`/api/quiz/*` on the
  session, like `vote`), `apps/web/src/vip/startVip.ts` (make the stores, the engine, the mail job; start/stop),
  `apps/web/src/main.ts` only if needed
- Test: `apps/web/test/quizSite.test.ts`, `apps/web/test/quizDelivery.test.ts`

**Interfaces:**

```ts
// quizStore.ts (add)
export interface QuizRewardRow { id: number; eventId: number; idPlayer: string; characterName: string; items: QuizItem[]; bound: boolean; tries: number }
export interface QuizMailStore {
  pendingRewards(limit: number, afterId: number): Promise<QuizRewardRow[]>;  // status waiting
  pendingReward(id: number): Promise<QuizRewardRow | undefined>;
  send(reward: QuizRewardRow, title: string, text: string): Promise<{ result: 0 | 1 }>; // 1 written now or before
  markSent(id: number, at: number): Promise<void>;
  markFailed(id: number, error: string, at: number): Promise<void>;          // tries + 1, lastError
}
// quizDelivery.ts
export const quizMailTitle = (rewardId: number): string => `Quiz reward #${rewardId}`;
export const QUIZ_MAIL_TEXT = 'Congratulations on winning the FlyFF Quiz Event! Bound to your character. Collect within 15 days.'; // "Bound…" only when bound
export class QuizMailJob { constructor(store: QuizMailStore, log: Logger, clock: () => number); run(): Promise<number | undefined>; runOne(id: number): Promise<void>; start(firstMs?: number, everyMs?: number): void; stop(): void }
// siteQuiz.ts
export function quizRoutes(deps: { engine: QuizEngine; meByAccount: HourlyLimit; joinsByAccount: HourlyLimit; answersByAccount: HourlyLimit; log: Logger }): QuizRoutes;
export type QuizRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string, account: string) => Promise<boolean>;
```

Bodies and answers exactly as the spec's API section (`me` 600/h, `join` 60/h, `answer` 200/h; 256-byte bodies; `400
{error:'invalid', field}` for bad numbers). `character` in join is the game's idPlayer number, padded to 7 like the vote.
`GET /api/quiz/public` answers `engine.publicView()`, or `{enabled:false, …}` (200) when the quiz is not running here.
Off without the vip + admin sections, like the vote. One log line per reward mail and per refusal of `join`.

- [ ] **Step 1: Write the failing tests:** each route's 200 and each 409 through `siteVip` with a session (copy
  `voteSite.test.ts`' setup); the CSRF/Origin checks apply; the public GET needs no session and has no `right`;
  the mail job writes one mail set per reward even when run twice at once, marks failed and retries next run, skips a
  `bot` reward.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement + wire.** **Step 4:** PASS, typecheck. **Step 5: Commit**
  `feat(quiz): site routes, public state and reward mails`.

### Task 6: Panel Quiz tab

**Files:**
- Create: `apps/web/src/admin/actions/quiz.ts`, `apps/web/admin/js/quiz.js`
- Modify: `apps/web/src/admin/actions/index.ts`, `apps/web/src/admin/adminServer.ts` (`AdminDeps.quiz?`, read-only
  names), `apps/web/admin/panel.js` (`GROUPS`: `['Quiz', '<icon>', quizTab]` under Manage)
- Test: `apps/web/test/adminQuiz.test.ts`

**Interfaces:**

```ts
// quizStore.ts (add)
export interface QuizCategory { id: number; key: string; name: string; enabled: boolean; questions: number }
export interface AdminQuestion { id: number; categoryId: number; text: string; choices: Choices; right: ChoiceIndex; explanation: string; enabled: boolean; deleted: boolean; uses: number; lastUsedAt: number | null }
export interface AdminQuizEvent extends QuizEvent { rewardsSent: number; rewardsWaiting: number; rewardsFailed: number }
export interface QuizAdminStore {
  settings(): Promise<QuizSettings>; saveSettings(s: QuizSettings): Promise<void>;
  categories(): Promise<QuizCategory[]>; saveCategory(c: { id?: number; name: string; enabled: boolean }): Promise<number>;
  questions(q: { page: number; perPage: number; categoryId?: number; search?: string; showDeleted?: boolean }): Promise<{ rows: AdminQuestion[]; total: number }>;
  saveQuestion(q: { id?: number; categoryId: number; text: string; choices: Choices; right: ChoiceIndex; explanation: string; enabled: boolean }): Promise<number | 'duplicate'>;
  deleteQuestion(id: number): Promise<'deleted' | 'hidden'>;   // hidden (kept for history) once it was ever used
  events(page: number, perPage: number): Promise<{ rows: AdminQuizEvent[]; total: number }>;
}
// adminServer.ts AdminDeps (add)
quiz?: { store: QuizAdminStore; runRewards(): Promise<number | undefined> };
```

Actions (names in the style of `actions/codes.ts`): `quiz.get`, `quiz.save`, `quiz.categories`, `quiz.saveCategory`,
`quiz.questions`, `quiz.saveQuestion`, `quiz.deleteQuestion`, `quiz.events`, `quiz.retryRewards`. Read-only: `quiz.get`,
`quiz.categories`, `quiz.questions`, `quiz.events`. Validation: `validateSettings` (Task 1); a question needs text 1–200,
4 distinct non-empty choices ≤ 60 chars, `right` 0–3, explanation 1–300. Every write is audited like the others. The tab
has four views (Settings, Questions, Categories, History) built like `vipTab` in `js/vip.js`; the reward picker reuses the
Codes view's item picker; bot settings are a block in Settings. Off (a note "Quiz is off: no SQL" ) when `deps.quiz` is
missing.

- [ ] **Step 1: Write the failing tests** with a memory admin store: each action's answer; a bad setting names its field;
  a duplicate question is refused; a used question is hidden, not deleted; read-only actions need no requestId.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4:** PASS, typecheck. **Step 5: Commit**
  `feat(quiz): the panel's Quiz tab`.

### Task 7: The game: poller, chat lines, icon, window, reward mails

**Files:**
- Create: `apps/client/src/world/quiz/quizWatch.ts`, `quizRun.ts`, `quizWindow.ts`, `quizIcon.ts`, `quizTexts.ts`
- Modify: `apps/client/src/site/vipApi.ts` (`quizPublic`, `quizMe`, `quizJoin`, `quizAnswer` + view types),
  `apps/client/src/world/hud/applets.ts` (`AppId.QUIZ = 9010` + applet entry), `hud/taskBar.ts` (`'quiz'`, `WINDOWS`,
  Start → Extras "Quiz Event"), `world/codes/codeMailTaker.ts` (`QUIZ_MAILS`, title `/^Quiz reward #(\d+)$/`),
  `world/WorldScreen.ts` (make them next to the Vote window; chat line; per-frame refresh; dispose), `apps/client/src/style.css`
- Test: `apps/client/test/quizWatch.test.ts`, `apps/client/test/quizRun.test.ts` (wherever the client's unit tests live)

**Interfaces:** Consumes the JSON of the spec's API section (types mirrored from Task 2's `QuizPublicView`,
`QuizMeView`, `JoinResult`, `AnswerResult` — copy them into `vipApi.ts`; the client never imports `apps/web`).

- `QuizWatch(api, now, storage)`: polls every 60 s, every 5 s from 20 min before a start until 2 min after its end; keeps
  `offset = serverNow − localNow`; `onAnnouncement(text)` once per id per tab (`sessionStorage`); `iconState()` →
  `{ visible, label: 'QUIZ EVENT', countdown: 'mm:ss' | 'LIVE' }`.
- `QuizRun(api, clock)`: the joined player's state machine — `waiting` → `countdown` (15 s, the owner's two lines) →
  `question` (n/10, timer from `deadlineInMs`) → `right` (1.5 s) → … → `winner` | `out-wrong` | `out-timeout` | `ended`;
  it asks `quizMe` on open, on reload and on every step; it never decides right or wrong itself; a `409 answered`
  re-reads `quizMe`.
- Window: the spec's "Game" section; timer classes `is-normal` (10–6), `is-warning` (5–3), `is-critical` (2–1, shake).
  Opens by itself at the start for a joined player. Victory texts are the owner's three lines.
- On `winner` with a `rewardId`, the mail taker expects that id (`QUIZ_MAILS`), as the vote does with its claim id.

- [ ] **Step 1: Write the failing tests:** `QuizWatch` prints an announcement once across polls and a reload in the same
  tab; the countdown uses the server offset; poll speed switches at 20 min; `QuizRun` goes countdown → question → right
  → question with fake answers, shows Game Over with the given right choice, survives a "reload" (new `QuizRun`, same
  server state) without restarting the timer, and turns a `409 answered` into a re-read.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement + wire.** **Step 4:** PASS, `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(quiz): the game's Quiz Event icon and window`.

### Task 8: Deploy (server repo) and the owner's notes

**Files (server repo `Blouflash VS22 V15`, branch `quiz-event`):**
- Create: `deploy/quiz/questions.json` (the 100, from the question writer), `deploy/BB_QuizEvent.ps1` (runs FlyffWeb's
  `apps/web/sql/quiz.sql` the way `BB_GtopVote.ps1` runs `vote.sql`, then adds each question whose text is not in
  `WEB_QUIZ_QUESTION` yet, through `usp_AdminQuizQuestionSave` with typed parameters), `docs/quiz-event/README.md`
- FlyffWeb: `docs/2026-11-28-quiz-event.md` (what was built, the VM test, the VPS steps)

- [ ] **Step 1:** the script's `-WhatIf` run lists the steps without touching SQL (see the `deploy-param-clash` rule:
  no param named like a `Common.ps1` variable).
- [ ] **Step 2: Commit** in each repo.
