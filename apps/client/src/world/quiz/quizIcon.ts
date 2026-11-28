// custom (owner 2026-11-28, Quiz Event): the HUD's Quiz Event icon, a FlyffWeb control with no Neuz counterpart. It sits
// with the window shortcuts at the top right (`.hud-mobile-tools`, beside the full screen button), on the desktop and
// the phone, from the announcement until the event ends (quizWatch.ts iconState): a small drawn scroll with a question
// mark in a gold border with a gentle pulsing glow, "QUIZ EVENT" and the countdown under it (14:59), LIVE while the quiz
// runs. A press opens the Quiz window, or closes it (quizWindow.ts). Its look is style.css's `.hud-quiz-icon`.

import type { QuizIconState } from './quizWatch';

/** The scroll with its question mark, drawn (no picture file). */
const SCROLL_SVG = '<svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true">'
  + '<rect x="8" y="6" width="16" height="20" fill="#f6e7bf" stroke="#7a4a1c" stroke-width="1.2"/>'
  + '<rect x="5" y="3" width="22" height="5" rx="2.5" fill="#dcb873" stroke="#7a4a1c" stroke-width="1.2"/>'
  + '<rect x="5" y="24" width="22" height="5" rx="2.5" fill="#dcb873" stroke="#7a4a1c" stroke-width="1.2"/>'
  + '<path d="M12.6 12.4a3.4 3.4 0 1 1 5.2 2.9c-1.1.7-1.8 1.3-1.8 2.7v.6" fill="none" stroke="#8b1e1e" stroke-width="2.2" stroke-linecap="round"/>'
  + '<circle cx="16" cy="21.6" r="1.3" fill="#8b1e1e"/></svg>';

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
    const art = doc.createElement('span');
    art.className = 'hud-quiz-scroll';
    art.innerHTML = SCROLL_SVG;
    const words = doc.createElement('span');
    words.className = 'hud-quiz-words';
    this.label = doc.createElement('span');
    this.label.className = 'hud-quiz-label';
    this.countdown = doc.createElement('span');
    this.countdown.className = 'hud-quiz-countdown';
    words.append(this.label, this.countdown);
    button.append(art, words);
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
