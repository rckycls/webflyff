// custom (owner 2026-12-17): Arena 6v6's popups, one at a time, in the ready check's layout (dungeon/readyPrompt.ts): a
// question, a line of the seconds left, and two word buttons (START's picture with its own word, hud/button.ts).
//
//   accept   "Match found": Accept / Reject, 15 s (the World's ARENA_PROMPT kind 0). The close box is Reject.
//   vote     the forfeit vote at 0-0 (ARENA_VOTE): Forfeit / Stay, 15 s. No answer is Stay.
//   return   back in the base after a reconnect (ARENA_PROMPT kind 1): Return / Leave. Return just closes it.
//   leave    the window's Leave Match: Yes leaves (a loss and the queue bar) / No.
//   buy      custom (owner 2026-12-23): the ladder shop's Buy: Buy / Cancel, with the item and its price (`open`'s question).
//
// The time running out closes the popup without an answer (the World's own timer decides). A popup the game closes
// (ARENA_PROMPT kind 255, a match that ended) answers nothing. Not modal: the player keeps moving.

import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';

export type ArenaPromptKind = 'accept' | 'vote' | 'return' | 'leave' | 'buy';

const EDIT = 'WndEditTile00.tga';
const WIDTH = 288;

const LAYOUT: ResLayout = {
  title: 'Arena 6v6', width: WIDTH, height: 162,
  controls: [
    { kind: 'text', id: 'WIDC_TEXT1', rect: [10, 8, 266, 72], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [10, 76, 266, 100], tile: EDIT },
  ],
};

const WORDS: Record<ArenaPromptKind, { title: string; question: string; yes: string; no: string }> = {
  accept: {
    title: 'Match found', yes: 'Accept', no: 'Reject',
    question: 'An Arena 6v6 match is ready. Accepting locks your equipment, skills and pets until the match ends.',
  },
  vote: {
    title: 'Forfeit vote', yes: 'Forfeit', no: 'Stay',
    question: 'No kills yet. Forfeit the match? 7 of 12 votes end it with no rank change.',
  },
  return: {
    title: 'Arena 6v6', yes: 'Return', no: 'Leave',
    question: 'You are back in your base. Return to the match, or leave it (it counts as a loss)?',
  },
  leave: {
    title: 'Leave the match', yes: 'Leave', no: 'Stay',
    question: 'Leave the Arena match? It counts as a loss and bars you from the queue for 5 minutes.',
  },
  buy: { title: 'Arena shop', yes: 'Buy', no: 'Cancel', question: '' },
};

/**
 * custom (owner 2026-12-26): the questions of an unranked match (from a lobby): nothing is lost by leaving it, the
 * forfeit vote needs more than half of those who play, and the ready check is the lobby's own.
 */
export const UNRANKED_QUESTIONS: Readonly<Partial<Record<ArenaPromptKind, string>>> = {
  accept: 'Your lobby\'s match is ready. Accepting locks your equipment, skills and pets until the match ends.',
  vote: 'No kills yet. Forfeit the match? More than half of the players must vote for it. It is unranked: nothing changes.',
  return: 'You are back in your base. Return to the match, or leave it? It is unranked: leaving costs nothing.',
  leave: 'Leave the match? It is unranked: leaving costs nothing, but you can\'t come back to it.',
};

export class ArenaPrompt {
  readonly window: ResWindow;
  private open_: ArenaPromptKind | null = null;
  private seconds = 0;
  private timer: number | undefined;
  /** The next close answers nothing (a press already answered, the game closed it, the time ran out, a new popup). */
  private quiet = false;
  /** custom (owner 2026-12-25): opened while its layer had no width: still to be centred (`frame`). */
  private unplaced = false;
  private readonly yes: HTMLButtonElement;
  private readonly no: HTMLButtonElement;

  /** `answer(kind, yes)`: a press, or the close box (no) for accept and leave. */
  constructor(art: UiArt, private readonly answer: (kind: ArenaPromptKind, yes: boolean) => void,
    private readonly doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    window.frame.element.classList.add('hud-dungeon-ready', 'hud-arena-prompt');
    window.frame.overBag = true;
    // review 2026-12-17: Escape (Neuz's habit for clearing a target) never answers: only the buttons and the close box do
    window.frame.escapeCloses = false;
    this.yes = wordButton(doc, art, 'ButtStart.bmp', 'Yes', { left: 64, top: 108, width: 72, height: 20 }, 64, () => this.reply(true));
    this.no = wordButton(doc, art, 'ButtStart.bmp', 'No', { left: 148, top: 108, width: 72, height: 20 }, 64, () => this.reply(false));
    this.yes.dataset.arena = 'yes';
    this.no.dataset.arena = 'no';
    window.frame.body.append(this.yes, this.no);
    window.onClose = () => {
      this.stop();
      const kind = this.open_;
      const quiet = this.quiet;
      this.open_ = null;
      this.quiet = false;
      // the close box: no for accept and leave; for the vote (no answer is Stay) and the Return / Leave box (it means
      // Return: only the Leave button leaves, review 2026-12-17) nothing is sent
      if (!quiet && kind !== null && kind !== 'vote' && kind !== 'return') this.answer(kind, false);
    };
    this.window = window;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** The popup open, or null. */
  get kind(): ArenaPromptKind | null {
    return this.open_;
  }

  /** Shows `kind` with `seconds` to answer (0: no timer); an open popup is replaced without an answer. */
  open(kind: ArenaPromptKind, seconds: number, question = WORDS[kind].question): void {
    if (this.window.isOpen && this.open_ !== kind) this.close();
    this.stop();
    const words = WORDS[kind];
    this.open_ = kind;
    this.window.frame.setTitle(words.title);
    this.window.setText('WIDC_TEXT1', question);
    this.setWord(this.yes, words.yes);
    this.setWord(this.no, words.no);
    this.seconds = seconds;
    this.draw();
    if (!this.window.isOpen) {
      const width = this.layerWidth();
      this.unplaced = width <= 0;
      this.window.open({ x: Math.trunc((width - WIDTH) / 2), y: 70 });
    }
    if (seconds > 0) this.schedule();
  }

  /**
   * custom (owner 2026-12-25): each frame (Arena6v6Hud's `frame`). A popup opened on a layer with no size yet (the Return /
   * Leave box right after a re-login, before the HUD is laid out) could not be centred, and the first resize then put it
   * against the left edge: it is centred here, once, as soon as the layer has a width.
   */
  frame(): void {
    if (!this.unplaced) return;
    const width = this.layerWidth();
    if (this.window.isOpen && width <= 0) return; // not laid out yet
    this.unplaced = false;
    if (this.window.isOpen) this.window.open({ x: Math.trunc((width - WIDTH) / 2), y: 70 });
  }

  /** Closed by the game: no answer. */
  close(): void {
    if (!this.window.isOpen) return;
    this.quiet = true;
    this.window.close();
  }

  dispose(): void {
    this.stop();
    this.window.dispose();
  }

  private layerWidth(): number {
    return this.window.frame.element.parentElement?.clientWidth ?? 0;
  }

  private setWord(button: HTMLButtonElement, word: string): void {
    button.textContent = word;
    button.setAttribute('aria-label', word);
  }

  private reply(yes: boolean): void {
    const kind = this.open_;
    if (!this.window.isOpen || kind === null) return;
    this.close();
    this.answer(kind, yes);
  }

  private draw(): void {
    this.window.control('WIDC_TEXT2').parentElement!.hidden = this.seconds <= 0; // no empty box where no time runs
    this.window.setText('WIDC_TEXT2', this.seconds > 0 ? `${this.seconds} s` : '');
  }

  private schedule(): void {
    const view = this.doc.defaultView ?? window;
    this.timer = view.setTimeout(() => {
      this.timer = undefined;
      this.seconds -= 1;
      if (this.seconds <= 0) {
        this.close();
        return;
      }
      this.draw();
      this.schedule();
    }, 1000);
  }

  private stop(): void {
    if (this.timer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.timer);
    this.timer = undefined;
  }
}
