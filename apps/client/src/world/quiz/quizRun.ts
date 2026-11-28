// custom (owner 2026-11-28, Quiz Event; docs/superpowers/specs/2026-11-28-quiz-event-design.md "Game"): what the Quiz
// window does, without the window. The web service is the only clock and the only judge (apps/web/src/quiz/): this run
// never decides right or wrong and never starts a timer of its own. Every timer is the server's: its `*InMs` turned, at
// the answer's arrival, into instants of the page's steady clock (performance.now), so no later poll's clock offset
// moves them; the event's start is compared on the server's clock (QuizWatch.serverNow). A reload or a second tab asks
// /api/quiz/me and goes on where the server is, with the time that is left.
//
//   lobby      the event is open and the player has not joined: JOIN
//   waiting    joined; the start is still to come (or the server has not started the event yet: asked again)
//   countdown  from the start to the quiz's start (15 s): the owner's two lines over 15… 14… 13…
//   question   n/10, the server's question and its four choices, the timer from deadlineInMs
//   right      the server said right: 1.5 s, then the next question is asked from the server
//   winner | out-wrong | out-timeout   the server's verdict (Game Over and Time's Up show its right choice and why,
//              once the server gives them: it holds them while somebody may still answer that question)
//   ended      the round is over (or started) without this player in it
//
// `me` is asked when the window opens, at every step (the start, each question's opening, a deadline passed) and after
// a refused answer (a 409 `answered` from another tab, a replay). A step the server does not show yet is asked again
// after 1 s; no answer or a 429 waits 2 s, then 5 s. A held right answer is asked for every 2 s while the window is open
// and the event runs (once more when it ends). A lost site session asks for the password, as the Vote window does
// (vote/voteFlow.ts). A win's reward comes by mail (`Quiz reward #<id>`, codes/codeMailTaker.ts QUIZ_MAILS).

import type {
  Answer, QuizAnswerResult, QuizChoiceIndex, QuizEventView, QuizJoinResult, QuizMeView, QuizOutReason, QuizQuestion, VipError,
} from '../../site/vipApi';
import { QUIZ_TEXTS } from './quizTexts';

/** Every call has this long; no answer is "can't reach", never a verdict. */
export const QUIZ_CALL_TIMEOUT_MS = 15_000;
/** A question's deadline passed this long ago (the server's grace is 500 ms): the server is asked, and says timeout. */
export const QUIZ_LATE_ASK_MS = 1_000;
/** A step that was due but the server did not show yet (its 1 s tick, the clocks a little apart) is asked again this often. */
export const QUIZ_RETRY_MS = 1_000;
/** After a failed ask (no answer, 429, a server error): the first wait, then every later one. */
export const QUIZ_BACKOFF_MS = [2_000, 5_000] as const;
/** Game Over / Time's Up whose right answer the server still holds (somebody may still answer it): asked again this often. */
export const QUIZ_HELD_ASK_MS = 2_000;
/** The pre-quiz countdown's length when the event's start is not known (the panel's default). */
const PRE_COUNTDOWN_MS = 15_000;

export type QuizStep =
  | 'idle' | 'loading' | 'lobby' | 'waiting' | 'countdown' | 'question' | 'right' | 'winner' | 'out-wrong' | 'out-timeout' | 'ended'
  | 'password';
/** The timer's look (style.css): 10–6 normal, 5–3 warning, 2–0 critical (it shakes). */
export type QuizTimer = 'is-normal' | 'is-warning' | 'is-critical';

export const timerClass = (seconds: number): QuizTimer => (seconds >= 6 ? 'is-normal' : seconds >= 3 ? 'is-warning' : 'is-critical');

/** The calls the run makes (site/vipApi.ts VipApi). */
export interface QuizApiLike {
  /** The session's account (and its token for the POSTs), or `undefined`. */
  session(): Promise<string | undefined>;
  login(account: string, password: string): Promise<Answer<string>>;
  quizMe(eventId: number): Promise<Answer<QuizMeView>>;
  quizJoin(eventId: number, character: number): Promise<Answer<QuizJoinResult>>;
  quizAnswer(eventId: number, position: number, choice: QuizChoiceIndex): Promise<Answer<QuizAnswerResult>>;
}

export interface QuizRunHost {
  api: QuizApiLike;
  /** The game account: the site session must be the same account's. */
  account(): string;
  /** The playing character's id: it joins, and the reward goes there. */
  playerId(): number;
  /** A win's reward id, whose mails the game moves into the bag (QUIZ_MAILS). */
  expectMails(rewardId: number): void;
  /** The page's steady clock in ms (performance.now): the server's `*InMs` count on it. */
  now(): number;
}

/** The server's verdict on the question the player went out on. */
export interface QuizOut {
  reason: QuizOutReason;
  position: number;
  /** Both null while the server holds them (somebody may still answer that question). */
  rightChoice: QuizChoiceIndex | null;
  explanation: string | null;
  /** That question as it was shown, when this page saw it. */
  question: QuizQuestion | null;
  /** The choice this page sent for it, when it did. */
  chosen: QuizChoiceIndex | null;
}

export interface QuizView {
  step: QuizStep;
  event: QuizEventView | null;
  joined: boolean;
  canJoin: boolean;
  /** A join or an answer is on its way (or, on a question, a `me`: the choices wait for it). */
  busy: boolean;
  /** "N joined": humans and bots. */
  registered: number;
  position: number;
  total: number;
  /** The open question (step `question` only). */
  question: QuizQuestion | null;
  /** The choice sent and waiting for the server's word. */
  chosen: QuizChoiceIndex | null;
  /** The question's seconds left, or the countdown's (15… 1); 0 otherwise. */
  secondsLeft: number;
  timer: QuizTimer;
  /** Until the event's start, on the server's clock (0 once started, or no event). */
  startsInMs: number;
  out: QuizOut | null;
  rewardId: number | null;
  /** What the last press did (joined), or null. */
  note: string | null;
  /** A refusal or a problem, or null: a failed ask's until an ask works, else a press's until the next press. */
  message: string | null;
}

type Refusal = Extract<Answer<unknown>, { ok: false }>;
const UNREACHABLE: Refusal = { ok: false, error: 'unreachable' };
const sessionLost = (error: VipError): boolean => error === 'session' || error === 'forbidden';
const ENDED: ReadonlyArray<QuizEventView['status']> = ['done', 'cancelled', 'missed'];

function timed<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), QUIZ_CALL_TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

function errorText(error: VipError): string {
  switch (error) {
    case 'too_many': return QUIZ_TEXTS.tooMany;
    case 'closed': return QUIZ_TEXTS.closed;
    case 'started': return QUIZ_TEXTS.started;
    case 'character': return QUIZ_TEXTS.character;
    case 'off': return QUIZ_TEXTS.off;
    case 'unreachable': return QUIZ_TEXTS.unreachable;
    default: return QUIZ_TEXTS.server;
  }
}

export class QuizRun {
  view: QuizView;
  private event: QuizEventView | null = null;
  /** The server told this run the player's place in the event (a `me` answer, or a join). */
  private known = false;
  private joined = false;
  /** The joined player's step (the others' comes from the event's state, `make`). */
  private step: QuizStep = 'idle';
  private beforePassword: QuizStep = 'idle';
  private position = 0;
  private total = 0;
  private question: QuizQuestion | null = null;
  /** The questions this page was shown, by position (Game Over shows the right choice's words). */
  private readonly questions = new Map<number, QuizQuestion>();
  /** When the current question opens and its deadline, on the page's steady clock (host.now). */
  private opensAt: number | null = null;
  private deadlineAt: number | null = null;
  private chosen: QuizChoiceIndex | null = null;
  /** The last answer sent (Game Over says "your answer"). */
  private sent: { position: number; choice: QuizChoiceIndex } | null = null;
  private out: QuizOut | null = null;
  private rewardId: number | null = null;
  /** The reward ids handed to the mail taker. */
  private readonly expected = new Set<number>();
  private joinRegistered = 0;
  private note: string | null = null;
  /** A failed ask's problem (gone once an ask works), and a press's refusal (gone at the next press). */
  private askMessage: string | null = null;
  private pressMessage: string | null = null;
  /** A join or an answer on its way, and a `me` on its way. */
  private calls = 0;
  private asking = false;
  /** A due step is not asked again before this (steady clock), and the failed asks in a row (the back-off). */
  private nextAsk = -Infinity;
  private failures = 0;
  /** The event was seen ended while a right answer was held, and the one last `me` for it was asked. */
  private heldEndAsked = false;
  private ready = false;
  private resume: (() => Promise<void>) | null = null;

  /** `clock`: the server's clock now (QuizWatch.serverNow), epoch ms: only the event's start is compared on it. */
  constructor(private readonly host: QuizRunHost, private readonly clock: () => number, private readonly onChange: (view: QuizView) => void = () => {}) {
    this.view = this.make();
  }

  /** The event the public state shows now (QuizWatch.view.event): a new event starts afresh. */
  sync(event: QuizEventView | null): void {
    if ((event?.id ?? null) !== (this.event?.id ?? null)) this.reset();
    this.event = event;
  }

  /**
   * The timers again (each frame), and the step that is due asked from the server: the start, a question's opening, a
   * deadline passed (or a step the server left without its time, asked again), and a right answer the server held while
   * the window is `open`. Resolves when that ask is answered.
   */
  tick(open = true): Promise<void> {
    let work: Promise<void> = Promise.resolve();
    const now = this.host.now();
    if (this.known && this.joined && !this.asking && this.calls === 0 && now >= this.nextAsk) {
      // a cancelled or missed round keeps the player active with no time: nothing is coming, so nothing is asked (F2)
      const ended = this.event !== null && ENDED.includes(this.event.status);
      // while the event runs, and once more when it is seen ended (the server shows the key then)
      const held = open && this.held() && !(ended && this.heldEndAsked);
      const due = held
        || (this.step === 'waiting' && this.started() && !ended)
        || ((this.step === 'countdown' || this.step === 'right') && (this.opensAt === null || now >= this.opensAt))
        || (this.step === 'question' && this.chosen === null && (this.deadlineAt === null || now >= this.deadlineAt + QUIZ_LATE_ASK_MS));
      if (due) {
        if (held && ended) this.heldEndAsked = true;
        this.nextAsk = now + (held ? QUIZ_HELD_ASK_MS : QUIZ_RETRY_MS);
        work = this.refresh();
      }
    }
    this.show();
    return work;
  }

  /** The window opened: the player's place now. */
  opened(): Promise<void> {
    this.pressMessage = null;
    return this.refresh();
  }

  /**
   * Quietly, whether the player joined (the window opens by itself at the start for one who did): only on a session of
   * the game's own account, never the password row; no answer is a no.
   */
  async check(): Promise<boolean> {
    const event = this.event;
    if (event === null || this.asking || this.calls > 0) return this.known && this.joined;
    if (!this.ready) {
      this.ready = (await timed(this.host.api.session(), undefined))?.toLowerCase() === this.host.account().toLowerCase();
      if (!this.ready) return false;
    }
    this.asking = true;
    const answer = await timed(this.host.api.quizMe(event.id), UNREACHABLE as Answer<QuizMeView>);
    this.asking = false;
    if (answer.ok && this.event?.id === event.id) this.take(answer.value);
    else if (!answer.ok && sessionLost(answer.error)) this.ready = false;
    this.show();
    return this.known && this.joined;
  }

  /** The player's place from the server (`me`). */
  async refresh(): Promise<void> {
    const event = this.event;
    if (event === null || this.asking || this.step === 'password') {
      this.show();
      return;
    }
    this.asking = true;
    this.show();
    const answer = await this.call(() => this.host.api.quizMe(event.id), () => this.refresh());
    this.asking = false;
    if (answer !== undefined && this.event?.id === event.id) {
      if (answer.ok) {
        this.failures = 0;
        this.askMessage = null;
        this.take(answer.value);
      } else {
        // no answer, a 429, a server error: shown until an ask works, and the next ask waits longer (2 s, then 5 s)
        this.askMessage = errorText(answer.error);
        this.nextAsk = this.host.now() + QUIZ_BACKOFF_MS[Math.min(this.failures, QUIZ_BACKOFF_MS.length - 1)]!;
        this.failures++;
      }
    }
    this.show();
  }

  async join(): Promise<void> {
    const event = this.event;
    if (event === null || !this.make().canJoin) return;
    this.calls++;
    this.pressMessage = null;
    this.show();
    const answer = await this.call(() => this.host.api.quizJoin(event.id, this.host.playerId()), () => this.join());
    this.calls--;
    if (answer === undefined || this.event?.id !== event.id) {
      this.show();
      return;
    }
    if (answer.ok) {
      this.joinRegistered = answer.value.registered;
      this.note = answer.value.repeat ? QUIZ_TEXTS.joinedAlready : QUIZ_TEXTS.joinedNow;
      this.known = true;
      this.joined = true;
      this.step = 'waiting';
      await this.refresh();
      return;
    }
    // the refusal stays until the next press, over the state read again below
    this.pressMessage = errorText(answer.error);
    this.show();
    // the server's state as it is now (the round started, or ended)
    if (answer.error === 'closed' || answer.error === 'started') await this.refresh();
  }

  /** A press on choice `choice` (the shown index): sent once; the server's answer is the verdict. */
  async answer(choice: QuizChoiceIndex): Promise<void> {
    const event = this.event;
    if (event === null || this.step !== 'question' || this.question === null || this.chosen !== null || this.calls > 0 || this.asking) return;
    const position = this.position;
    this.chosen = choice;
    this.sent = { position, choice };
    this.calls++;
    this.pressMessage = null;
    this.show();
    const answer = await this.call(() => this.host.api.quizAnswer(event.id, position, choice), () => this.refresh());
    this.calls--;
    if (answer === undefined || this.event?.id !== event.id) {
      this.show();
      return;
    }
    if (answer.ok) {
      const result = answer.value;
      if (result.result === 'right') {
        this.step = 'right';
        this.position = result.position;
        this.opensAt = this.host.now() + result.nextInMs;
        this.deadlineAt = null;
        this.question = null;
        this.chosen = null;
        this.nextAsk = -Infinity;
      } else if (result.result === 'winner') this.win(result.rewardId);
      else this.setOut({ reason: result.result, position, rightChoice: result.rightChoice, explanation: result.explanation });
      this.show();
      return;
    }
    // a 409 (another tab answered, a replay, a skip), an answer the game could not read, or none: the server's state as
    // it is now, never a verdict here; a problem stays shown until the next press
    this.chosen = null;
    if (answer.error === 'too_many' || answer.error === 'unreachable' || answer.error === 'server') this.pressMessage = errorText(answer.error);
    await this.refresh();
  }

  async password(text: string): Promise<void> {
    if (this.step !== 'password') return;
    if (text === '') return;
    this.calls++;
    this.pressMessage = null;
    this.show();
    const answer = await timed(this.host.api.login(this.host.account(), text), UNREACHABLE as Answer<string>);
    this.calls--;
    if (!answer.ok) {
      this.pressMessage = answer.error === 'wrong' ? QUIZ_TEXTS.wrong : answer.error === 'banned' ? QUIZ_TEXTS.banned : QUIZ_TEXTS.unreachable;
      this.show();
      return;
    }
    this.ready = true;
    this.step = this.beforePassword;
    const resume = this.resume ?? (() => this.refresh());
    this.resume = null;
    await resume();
  }

  /** Out, with the right answer the server still holds (somebody may still answer that question). */
  private held(): boolean {
    return (this.step === 'out-wrong' || this.step === 'out-timeout') && this.out !== null && this.out.rightChoice === null;
  }

  /** Whether the event's start has come (on the server's clock; from the countdown's end when no event is known). */
  private started(): boolean {
    if (this.event !== null) return this.clock() >= this.event.startAt;
    return this.opensAt !== null && this.host.now() >= this.opensAt - PRE_COUNTDOWN_MS;
  }

  private reset(): void {
    this.known = false;
    this.joined = false;
    this.step = 'idle';
    this.position = 0;
    this.total = 0;
    this.question = null;
    this.questions.clear();
    this.opensAt = null;
    this.deadlineAt = null;
    this.chosen = null;
    this.sent = null;
    this.out = null;
    this.rewardId = null;
    this.joinRegistered = 0;
    this.note = null;
    this.askMessage = null;
    this.pressMessage = null;
    this.nextAsk = -Infinity;
    this.failures = 0;
    this.heldEndAsked = false;
  }

  /** The server's `me`: everything the run shows of a joined player comes from here or from an answer's result. */
  private take(me: QuizMeView): void {
    const now = this.host.now();
    this.known = true;
    this.joined = me.joined;
    if (!me.joined) return;
    this.position = me.position;
    this.total = me.total;
    // counted from the answer's arrival: a question is never asked for before it opens (it would show a second late)
    this.opensAt = me.opensInMs === null ? null : now + me.opensInMs;
    this.deadlineAt = me.deadlineInMs === null ? null : now + me.deadlineInMs;
    // an opening the server named is asked for at that moment, not after the retry's wait
    if (me.opensInMs !== null && me.opensInMs > 0) this.nextAsk = -Infinity;
    if (me.question !== null) this.questions.set(me.question.position, me.question);
    if (me.status === 'winner') {
      this.win(me.rewardId);
      return;
    }
    if (me.status === 'out' && me.out !== null) {
      this.setOut(me.out);
      return;
    }
    if (me.status !== 'active') {
      this.step = 'ended';
      return;
    }
    this.chosen = null;
    if (me.question !== null && me.question.position === me.position) {
      this.question = me.question;
      this.step = 'question';
      return;
    }
    this.question = null;
    // before the first question: the server gives no time until it has started the event (its 1 s tick may come after
    // our start), so the run waits, asking again, until it does
    if (me.position <= 1) this.step = me.opensInMs !== null && this.started() ? 'countdown' : 'waiting';
    else this.step = 'right';
  }

  private win(rewardId: number | null): void {
    this.step = 'winner';
    this.rewardId = rewardId;
    this.question = null;
    this.chosen = null;
    if (rewardId !== null && !this.expected.has(rewardId)) {
      this.expected.add(rewardId);
      this.host.expectMails(rewardId);
    }
  }

  private setOut(out: Omit<QuizOut, 'question' | 'chosen'>): void {
    const chosen = this.sent?.position === out.position ? this.sent.choice : null;
    this.out = { ...out, question: this.questions.get(out.position) ?? null, chosen };
    this.step = out.reason === 'wrong' ? 'out-wrong' : 'out-timeout';
    this.question = null;
    this.chosen = null;
    // the server just said it holds the key: asked again in 2 s, not at once
    if (out.rightChoice === null) this.nextAsk = Math.max(this.nextAsk, this.host.now() + QUIZ_HELD_ASK_MS);
  }

  /**
   * One call on the session: a session (the game account's) first, then the call; a session refusal gets a fresh session
   * and one more try, then the password row (`undefined`: `again` runs after the password).
   */
  private async call<T>(run: () => Promise<Answer<T>>, again: () => Promise<void>): Promise<Answer<T> | undefined> {
    const own = this.host.account().toLowerCase();
    const sessionOk = async (): Promise<boolean> => (await timed(this.host.api.session(), undefined))?.toLowerCase() === own;
    if (!this.ready) this.ready = await sessionOk();
    let answer: Answer<T> = this.ready ? await timed(run(), UNREACHABLE as Answer<T>) : { ok: false, error: 'session' };
    if (!answer.ok && sessionLost(answer.error)) {
      this.ready = await sessionOk();
      if (this.ready) answer = await timed(run(), UNREACHABLE as Answer<T>);
      if (!answer.ok && sessionLost(answer.error)) {
        this.ready = false;
        this.resume = again;
        if (this.step !== 'password') this.beforePassword = this.step;
        this.step = 'password';
        this.show();
        return undefined;
      }
    }
    return answer;
  }

  private make(): QuizView {
    const now = this.host.now();
    const event = this.event;
    let step = this.step;
    if (step !== 'password') {
      if (!this.known || !this.joined) {
        // not joined (or not known yet): the event's state says what shows
        step = !this.known && this.asking ? 'loading'
          : event === null || event.status === 'scheduled' ? 'idle' : event.status === 'open' ? 'lobby' : 'ended';
      } else if ((step === 'waiting' || step === 'countdown') && event !== null && ENDED.includes(event.status)) step = 'ended';
    }
    const secondsLeft = step === 'question' && this.deadlineAt !== null ? Math.max(0, Math.ceil((this.deadlineAt - now) / 1000))
      : step === 'countdown' && this.opensAt !== null ? Math.max(0, Math.ceil((this.opensAt - now) / 1000)) : 0;
    return {
      step, event, joined: this.known && this.joined,
      canJoin: step === 'lobby' && this.calls === 0 && !this.asking,
      // a press while a `me` is on its way would be dropped (answer refuses it): the choices wait for it instead (F5)
      busy: this.calls > 0 || (step === 'question' && this.asking),
      registered: Math.max(event?.registered ?? 0, this.joinRegistered),
      position: this.position, total: this.total,
      question: step === 'question' ? this.question : null,
      chosen: step === 'question' ? this.chosen : null,
      secondsLeft, timer: timerClass(secondsLeft),
      startsInMs: event === null ? 0 : Math.max(0, event.startAt - this.clock()),
      out: this.out, rewardId: this.rewardId, note: this.note, message: this.askMessage ?? this.pressMessage,
    };
  }

  private show(): void {
    this.view = this.make();
    this.onChange(this.view);
  }
}
