// custom (owner 2026-12-07): Hide and Seek's side badge, a FlyffWeb control with no Neuz counterpart, in the Quiz Event
// icon's look (quiz/quizIcon.ts): no box, white words with a dark outline. WorldScreen puts it under the Quiz icon while that
// shows, else in its place (under the Navigator, or at the top right). It shows from the notice until the event ends
// (hideSeekBadge.ts); its title is the rules, and a press writes them in the chat (a phone has no hover). Its look is
// style.css's `.hud-hideseek-icon`.

export class HideSeekIcon {
  readonly element: HTMLButtonElement;
  private readonly text: HTMLElement;
  private shown: string | null = null;

  /** `press`: a press on the badge (WorldScreen writes the rules in the chat). */
  constructor(press: () => void, doc: Document = document) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-hideseek-icon';
    button.hidden = true;
    this.text = doc.createElement('span');
    this.text.className = 'hud-hideseek-text';
    button.append(this.text);
    button.addEventListener('click', () => { press(); button.blur(); });
    // no browser menu on a right-click or a phone's long press
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    this.element = button;
  }

  /** Draws the words (null hides the badge) and the rules title (each frame; only a change is drawn). */
  refresh(text: string | null, title: string): void {
    const key = text === null ? '' : `${text}|${title}`;
    if (key === this.shown) return;
    this.shown = key;
    this.element.hidden = text === null;
    this.text.textContent = text ?? '';
    this.element.title = text === null ? '' : title;
    this.element.setAttribute('aria-label', text === null ? 'Hide and Seek' : `${text}. ${title}`);
  }
}
