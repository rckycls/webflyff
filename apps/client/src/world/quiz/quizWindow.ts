// custom (owner 2026-11-28, Quiz Event; docs/superpowers/specs/2026-11-28-quiz-event-design.md "Game"): the Quiz window
// (custom applet 9010), from the Start menu's Extras folder and the HUD icon (quizIcon.ts), and by itself at the start
// for a player who joined (and on a reload while the player is still in the quiz). It is no window of Neuz's; it is built
// like the Vote window (the V15 tiled frame, Auto Play's silver word buttons) and, owner 2026-11-29, in the V15 window's
// own colours only: one plain window (no box inside), black words, blue heads, four silver A–D buttons, and the timer in
// its normal / warning / critical colour (style.css `.hud-quiz`). What it does is quizRun.ts's; the server alone
// decides; this only shows:
//
//   info       the title, the schedule, the countdown to the start (LIVE while running), the short description,
//              "N joined", what the player's place is (joined, closed, the round's end text)
//   countdown  the owner's two lines over 15… 14… 13…
//   question   "Question 3/10", the progress bar, the big timer, the question and the four A–D buttons
//   right      Correct! and the next question coming
//   game over  GAME OVER (or TIME'S UP), the right answer and the server's explanation (once everyone has answered that
//              question; until then a line saying so)
//   victory    the owner's three lines, and the reward coming by mail
//   password   only after a lost session: the box (Enter) and OK
//   buttons    JOIN (while the player can join) and CLOSE, which only hides the window: the run goes on
//
// The phone: the same window, scaled to fit the screen whole (ResWindow's fitWhole), with finger-sized buttons over the
// open bag (style.css).

import type { QuizChoiceIndex, QuizPublicView } from '../../site/vipApi';
import type { UiArt } from '../hud/art';
import { textButton } from '../hud/numpad';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { leftText } from '../vote/voteFlow';
import { QuizRun } from './quizRun';
import type { QuizRunHost, QuizView } from './quizRun';
import { QUIZ_LETTERS, QUIZ_TEXTS, fillQuiz } from './quizTexts';
import { clockText } from './quizWatch';
import type { QuizWatch } from './quizWatch';

const EDIT = 'WndEditTile00.tga';

// owner 2026-11-29: one plain window, no empty band above CLOSE. The rare rows (the password a lapsed session asks for, a
// refusal) sit over the panel's foot; the panel makes room for them while they show (`data-foot`, style.css).
// 2026-11-30 (owner: "Have to scroll down to see all the contents overlapping ... make the window taller"): 48 px taller
// (272 -> 320), all of it the panel's, so the info screen with the password row (the lobby's lines, "N joined" and "Type
// your password ...") fits whole and its last line ends above the row; the rows keep their places at the panel's foot.
export const QUIZ_LAYOUT: ResLayout = {
  title: QUIZ_TEXTS.title,
  width: 400,
  height: 320,
  controls: [
    // fits the info screen with the password row and the question screen (two-line question, two-line answers);
    // anything longer scrolls
    { kind: 'custom', id: 'WIDC_PANEL', rect: [8, 6, 384, 244] },
    { kind: 'static', id: 'WIDC_STATIC1', rect: [8, 195, 74, 211], text: 'Password' },
    { kind: 'edit', id: 'WIDC_PASSWORD', rect: [76, 192, 312, 212], tile: EDIT, maxLength: 64 },
    { kind: 'custom', id: 'WIDC_PASSWORD_OK', rect: [318, 191, 384, 213] },
    // two lines: a refusal of about 50 characters takes two at this width
    { kind: 'custom', id: 'WIDC_MESSAGE', rect: [8, 214, 384, 244] },
    { kind: 'custom', id: 'WIDC_BUTTONS', rect: [8, 250, 384, 276] },
  ],
};

/** The steps the window opens by itself for (a joined player at the start, or back in the quiz after a reload). */
const IN_QUIZ: ReadonlyArray<QuizView['step']> = ['countdown', 'question', 'right'];

/** Why the window opened by itself for a joined player: the quiz, or the password a lapsed session asks for at its start. */
function autoOpenReason(view: QuizView): 'quiz' | 'password' | null {
  if (!view.joined) return null;
  if (IN_QUIZ.includes(view.step)) return 'quiz';
  return view.step === 'password' ? 'password' : null;
}

/** '07:00' → '7:00 AM'. */
function twelveHour(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${(h! % 12) || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
}

/** "Every day at 7:00 AM, 3:00 PM and 11:00 PM (Manila time)". */
export function scheduleText(view: QuizPublicView | null): string {
  if (view === null) return ''; // the first poll has not answered yet
  if (!view.enabled) return QUIZ_TEXTS.off;
  const times = view.schedule.map((slot) => twelveHour(slot.time));
  if (times.length === 0) return QUIZ_TEXTS.scheduleNone;
  const list = times.length === 1 ? times[0]! : `${times.slice(0, -1).join(', ')} and ${times.at(-1)!}`;
  return fillQuiz(QUIZ_TEXTS.schedule, { times: list });
}

export type QuizWindowHost = QuizRunHost;

export class QuizWindow {
  readonly window: ResWindow;
  readonly run: QuizRun;
  private readonly panel: HTMLElement;
  private readonly password: HTMLInputElement;
  private readonly okButton: HTMLButtonElement;
  private readonly joinButton: HTMLButtonElement;
  private readonly message: HTMLElement;
  /** The panel's drawn state; a change draws it anew, the live parts (timer, countdowns) are set each frame. */
  private drawn = '';
  private live: { timer?: HTMLElement; count?: HTMLElement; clock?: HTMLElement } = {};
  /** What this page opened the window for by itself (`<event id>:<reason>`, once each), and the quiet checks made. */
  private readonly autoOpened = new Set<string>();
  private checked = '';

  constructor(host: QuizWindowHost, private readonly watch: QuizWatch, art: UiArt, private readonly doc: Document = document) {
    const window = new ResWindow(QUIZ_LAYOUT, art, doc);
    window.frame.element.classList.add('hud-quiz');
    // above the phone's open bag, as the other windows a Start menu line opens
    window.frame.overBag = true;
    this.window = window;

    this.panel = window.control('WIDC_PANEL');
    this.panel.classList.add('quiz-panel');
    this.panel.setAttribute('aria-live', 'polite');

    this.password = window.input('WIDC_PASSWORD');
    this.password.type = 'password';
    this.password.setAttribute('aria-label', 'Password');
    this.password.autocomplete = 'current-password';
    this.password.addEventListener('keydown', (event) => { if (event.key === 'Enter') void this.sendPassword(); });
    this.okButton = textButton(doc, 'OK', () => void this.sendPassword(), 'ok', 'quiz');
    this.okButton.classList.add('auto-word');
    window.control('WIDC_PASSWORD_OK').append(this.okButton);

    this.joinButton = textButton(doc, QUIZ_TEXTS.join, () => void this.run.join(), 'join', 'quiz');
    const close = textButton(doc, QUIZ_TEXTS.close, () => this.close(), 'close', 'quiz');
    this.joinButton.classList.add('auto-word', 'quiz-join');
    close.classList.add('auto-word');
    window.control('WIDC_BUTTONS').append(this.joinButton, close);

    this.message = window.control('WIDC_MESSAGE');
    this.message.classList.add('quiz-message');

    this.run = new QuizRun(host, () => watch.serverNow());
    this.render();
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** What goes in the windows' layer. */
  get element(): HTMLElement {
    return this.window.element;
  }

  open(): void {
    this.run.sync(this.watch.view?.event ?? null);
    this.window.open();
    this.render();
    void this.run.opened();
  }

  /** The Start menu line and the HUD icon: open it, or close it when it is open. */
  toggle(): void {
    if (this.window.isOpen) this.close();
    else this.open();
  }

  /** CLOSE only hides it: the run goes on (its timer is the server's). */
  close(): void {
    this.window.close();
  }

  dispose(): void {
    this.window.dispose();
  }

  /**
   * Each frame: the event the watch sees, the run's timers and due steps, the quiet checks of whether the player joined
   * (once per event state), the opening by itself at the start for a joined player, and the open window's drawing.
   */
  update(): void {
    const event = this.watch.view?.event ?? null;
    this.run.sync(event);
    void this.run.tick(this.window.isOpen);
    const view = this.run.view;
    // (an open window asked when it opened, and shows what the event's state says meanwhile)
    if (event !== null && (event.status === 'open' || event.status === 'running') && !view.joined && !this.window.isOpen) {
      const key = `${event.id}:${event.status}`;
      if (key !== this.checked) {
        this.checked = key;
        void this.run.check();
      }
    }
    // once per event each: the quiz's start (or a reload in it), and a password asked for at its start (a lapsed session)
    const reason = event === null ? null : autoOpenReason(view);
    if (event !== null && reason !== null && !this.autoOpened.has(`${event.id}:${reason}`)) {
      this.autoOpened.add(`${event.id}:${reason}`);
      if (!this.window.isOpen) this.open();
    }
    if (this.window.isOpen) this.render();
  }

  private async sendPassword(): Promise<void> {
    const text = this.password.value;
    this.password.value = ''; // never kept
    await this.run.password(text);
  }

  private el(tag: string, className: string, text?: string): HTMLElement {
    const element = this.doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  /** The panel drawn anew when what it shows changed; the timer and countdowns set each time. */
  private render(): void {
    const view = this.run.view;
    const asking = view.step === 'password';
    this.window.control('WIDC_STATIC1').hidden = !asking;
    this.password.closest<HTMLElement>('[data-control]')!.hidden = !asking;
    this.window.control('WIDC_PASSWORD_OK').hidden = !asking;
    this.okButton.disabled = view.busy;
    this.joinButton.hidden = view.step !== 'lobby';
    this.joinButton.disabled = !view.canJoin;
    this.message.textContent = view.message ?? '';
    this.message.hidden = view.message === null;
    // the rows over the panel's foot: the panel keeps its last lines clear of them while they show
    const foot = asking ? 'password' : view.message !== null ? 'message' : '';
    if (this.panel.dataset.foot !== foot) this.panel.dataset.foot = foot;

    const endText = this.watch.endText();
    const key = JSON.stringify([
      view.step, view.position, view.total, view.question?.text ?? null, view.chosen, view.busy, view.out?.reason ?? null,
      view.out?.position ?? null, view.out?.rightChoice ?? null, view.note, view.registered, view.event?.status ?? null, view.joined, endText,
      scheduleText(this.watch.view),
    ]);
    if (key !== this.drawn) {
      this.drawn = key;
      this.live = {};
      this.panel.dataset.step = view.step;
      this.panel.replaceChildren(...this.screen(view, endText));
    }
    this.tickLive(view);
  }

  private tickLive(view: QuizView): void {
    const { timer, count, clock } = this.live;
    if (timer !== undefined) {
      const seconds = String(view.secondsLeft);
      if (timer.textContent !== seconds) timer.textContent = seconds;
      if (!timer.classList.contains(view.timer)) {
        timer.classList.remove('is-normal', 'is-warning', 'is-critical');
        timer.classList.add(view.timer);
      }
    }
    if (count !== undefined) {
      const seconds = String(Math.max(1, view.secondsLeft));
      if (count.textContent !== seconds) count.textContent = seconds;
    }
    if (clock !== undefined) {
      const text = this.clockLine(view);
      if (clock.textContent !== text) clock.textContent = text;
    }
  }

  /** The info screen's big line: the countdown to the start, LIVE, or the next round. */
  private clockLine(view: QuizView): string {
    const event = view.event;
    if (event !== null && event.status === 'open' && view.startsInMs > 0) return fillQuiz(QUIZ_TEXTS.startsIn, { clock: clockText(view.startsInMs) });
    if (event !== null && (event.status === 'running' || event.status === 'open')) return QUIZ_TEXTS.running;
    const next = this.watch.nextStart();
    if (next === null) return '';
    const manila = new Date(next + 8 * 3_600_000);
    const time = twelveHour(`${manila.getUTCHours()}:${manila.getUTCMinutes()}`);
    return fillQuiz(QUIZ_TEXTS.nextRound, { time, left: leftText(next - this.watch.serverNow()) });
  }

  private screen(view: QuizView, endText: string | null): HTMLElement[] {
    switch (view.step) {
      case 'countdown': return this.countdownScreen();
      case 'question': return this.questionScreen(view);
      case 'right': return this.rightScreen(view);
      case 'out-wrong':
      case 'out-timeout': return this.outScreen(view);
      case 'winner': return this.winScreen();
      default: return this.infoScreen(view, endText);
    }
  }

  private infoScreen(view: QuizView, endText: string | null): HTMLElement[] {
    const parts: HTMLElement[] = [this.el('div', 'quiz-heading', QUIZ_TEXTS.heading), this.el('div', 'quiz-schedule', scheduleText(this.watch.view))];
    const clock = this.el('div', 'quiz-clock');
    if (view.event?.status === 'running') clock.classList.add('is-live');
    this.live.clock = clock;
    parts.push(clock, this.el('div', 'quiz-about', QUIZ_TEXTS.about));
    if (view.event !== null && view.event.status !== 'scheduled') {
      parts.push(this.el('div', 'quiz-joined', fillQuiz(QUIZ_TEXTS.joinedCount, { count: view.registered })));
    }
    const state = view.step === 'loading' ? QUIZ_TEXTS.loading
      : view.step === 'password' ? QUIZ_TEXTS.password
        : view.step === 'lobby' ? QUIZ_TEXTS.lobby
          : view.step === 'waiting' ? view.note ?? QUIZ_TEXTS.waiting
            : view.step === 'ended' ? endText ?? (view.event?.status === 'running' ? QUIZ_TEXTS.started : QUIZ_TEXTS.ended)
              : null;
    if (state !== null) parts.push(this.el('div', `quiz-state is-${view.step}`, state));
    if (view.step === 'waiting' && view.note !== null) parts.push(this.el('div', 'quiz-quiet', QUIZ_TEXTS.waiting));
    return parts;
  }

  private countdownScreen(): HTMLElement[] {
    const count = this.el('div', 'quiz-count');
    this.live.count = count;
    return [this.el('div', 'quiz-banner', QUIZ_TEXTS.preHead), this.el('div', 'quiz-sub', QUIZ_TEXTS.preLine), count];
  }

  /** "Question `shown`/total" over the bar filled to `done` of the total. */
  private progress(view: QuizView, shown: number, done: number): HTMLElement[] {
    const head = this.el('div', 'quiz-qhead');
    head.append(this.el('span', 'quiz-qnum', fillQuiz(QUIZ_TEXTS.question, { position: shown, total: view.total })));
    const bar = this.el('div', 'quiz-progress');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(view.total));
    bar.setAttribute('aria-valuenow', String(done));
    const fill = this.el('div', 'quiz-progress-fill');
    fill.style.width = `${view.total > 0 ? Math.min(100, (done / view.total) * 100) : 0}%`;
    bar.append(fill);
    return [head, bar];
  }

  private questionScreen(view: QuizView): HTMLElement[] {
    const [head, bar] = this.progress(view, view.position, view.position);
    const timer = this.el('div', `quiz-timer ${view.timer}`);
    timer.setAttribute('role', 'timer');
    timer.setAttribute('aria-label', 'Seconds left');
    this.live.timer = timer;
    head!.append(timer);
    const question = view.question!;
    const choices = this.el('div', 'quiz-choices');
    question.choices.forEach((text, index) => {
      const choice = index as QuizChoiceIndex;
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.className = 'quiz-choice';
      button.dataset.choice = QUIZ_LETTERS[choice];
      button.append(this.el('span', 'quiz-letter', QUIZ_LETTERS[choice]), this.el('span', 'quiz-choice-text', text));
      button.disabled = view.chosen !== null || view.busy;
      if (view.chosen === choice) button.classList.add('is-chosen');
      button.addEventListener('click', () => { button.blur(); void this.run.answer(choice); });
      choices.append(button);
    });
    const parts = [head!, bar!, this.el('div', 'quiz-question', question.text), choices];
    if (view.chosen !== null) parts.push(this.el('div', 'quiz-quiet', QUIZ_TEXTS.sending));
    return parts;
  }

  /** "Question 3/10" (the one just answered), Correct!, and the next one's number. */
  private rightScreen(view: QuizView): HTMLElement[] {
    const answered = Math.max(1, view.position - 1);
    const [head, bar] = this.progress(view, answered, answered);
    return [
      head!, bar!, this.el('div', 'quiz-result is-right', `✔ ${QUIZ_TEXTS.right}`),
      this.el('div', 'quiz-sub', fillQuiz(QUIZ_TEXTS.rightNext, { position: view.position, total: view.total })),
    ];
  }

  private outScreen(view: QuizView): HTMLElement[] {
    const out = view.out!;
    const wrong = out.reason === 'wrong';
    const parts = [this.el('div', `quiz-result ${wrong ? 'is-over' : 'is-late'}`, wrong ? QUIZ_TEXTS.gameOver : QUIZ_TEXTS.timesUp)];
    if (out.question !== null) {
      parts.push(this.el('div', 'quiz-question is-small', `${fillQuiz(QUIZ_TEXTS.question, { position: out.position, total: view.total })}: ${out.question.text}`));
    }
    if (!wrong) parts.push(this.el('div', 'quiz-quiet', QUIZ_TEXTS.timesUpLine));
    if (wrong && out.chosen !== null) parts.push(this.el('div', 'quiz-your', fillQuiz(QUIZ_TEXTS.yourAnswer, { letter: QUIZ_LETTERS[out.chosen] })));
    // held by the server while somebody may still answer it (the run asks again); shown as soon as it comes
    if (out.rightChoice === null) {
      parts.push(this.el('div', 'quiz-quiet', QUIZ_TEXTS.answerHeld));
      return parts;
    }
    const letter = QUIZ_LETTERS[out.rightChoice];
    const words = out.question?.choices[out.rightChoice];
    parts.push(this.el('div', 'quiz-answer', fillQuiz(QUIZ_TEXTS.rightAnswer, { answer: words === undefined ? letter : `${letter}. ${words}` })));
    if (out.explanation !== null && out.explanation !== '') parts.push(this.el('div', 'quiz-explain', out.explanation));
    return parts;
  }

  private winScreen(): HTMLElement[] {
    return [
      this.el('div', 'quiz-win-head', QUIZ_TEXTS.winHead),
      this.el('div', 'quiz-win-line', QUIZ_TEXTS.winLine),
      this.el('div', 'quiz-win-sub', QUIZ_TEXTS.winLine2),
      this.el('div', 'quiz-quiet', QUIZ_TEXTS.reward),
    ];
  }
}
