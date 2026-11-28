// custom (owner 2026-11-28, Quiz Event): the HUD's Quiz Event icon, a FlyffWeb control with no Neuz counterpart. It sits
// with the window shortcuts at the top right (`.hud-mobile-tools`, beside the full screen button), on the desktop and
// the phone, from the announcement until the event ends (quizWatch.ts iconState). Owner 2026-11-29: transparent, no box
// and no picture: "QUIZ EVENT" and the countdown under it (14:59), LIVE while the quiz runs, in white words with a dark
// outline like the game's own names over the world. A press opens the Quiz window, or closes it (quizWindow.ts). Its
// look is style.css's `.hud-quiz-icon`.

import type { QuizIconState } from './quizWatch';

export class QuizIcon {
  readonly element: HTMLButtonElement;
  private readonly label: HTMLElement;
  private readonly countdown: HTMLElement;
  private shown: string | null = null;

  /** `state`: the watch's icon state, read at each `refresh`; `press` opens (or closes) the Quiz window. */
  constructor(private readonly state: () => QuizIconState, press: () => void, doc: Document = document) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-quiz-icon';
    button.hidden = true;
    const words = doc.createElement('span');
    words.className = 'hud-quiz-words';
    this.label = doc.createElement('span');
    this.label.className = 'hud-quiz-label';
    this.countdown = doc.createElement('span');
    this.countdown.className = 'hud-quiz-countdown';
    words.append(this.label, this.countdown);
    button.append(words);
    // (a second finger's tap, while the first walks, clicks it too: secondFingerTaps.ts)
    button.addEventListener('click', () => { press(); button.blur(); });
    // no browser menu on a right-click or a phone's long press
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    this.element = button;
    this.refresh();
  }

  /** Draws the state (each frame; only a change is drawn). */
  refresh(): void {
    const { visible, label, countdown } = this.state();
    const key = visible ? `${label}|${countdown}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.element.hidden = !visible;
    this.label.textContent = label;
    this.countdown.textContent = countdown;
    this.element.toggleAttribute('data-live', countdown === 'LIVE');
    this.element.setAttribute('aria-label', visible ? `Quiz Event, ${countdown}` : 'Quiz Event');
    this.element.title = visible ? `Quiz Event: ${countdown}` : '';
  }
}
