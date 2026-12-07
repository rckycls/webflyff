// custom (owner 2026-12-01): the ready check's prompt, "<leader> wants to enter <dungeon>. Are you ready?" with V15's Yes and
// No, in the Duel Request's layout (hud/duel/duelWindows.ts DUEL_CONFIRM, 288 x 128: ButtYes, ButtNo, a text) and a line of
// the seconds left under the question.
//
//   Yes            the answer "ready"
//   No, close box  the answer "not ready" (as the duel's close box is No)
//   0 seconds      the prompt closes without an answer: the World's own timer ends the check (30 s) and tells everyone
//   the World      closes it (the check ended or changed): no answer
//
// Not modal: the player keeps moving while it is open.

import type { UiArt } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';

const EDIT = 'WndEditTile00.tga';
const WIDTH = 288;

/** The Duel Request's layout with a second text for the seconds. */
const READY_PROMPT: ResLayout = {
  title: 'Ready check', width: WIDTH, height: 152,
  controls: [
    { kind: 'button', id: 'WIDC_YES', rect: [64, 98, 136, 118], picture: 'ButtYes.tga', label: 'Yes', quarter: 72 },
    { kind: 'button', id: 'WIDC_NO', rect: [148, 98, 220, 118], picture: 'ButtNo.tga', label: 'No', quarter: 72 },
    { kind: 'text', id: 'WIDC_TEXT1', rect: [10, 8, 266, 62], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [10, 66, 266, 90], tile: EDIT },
  ],
};

/** What the World's ready check tells a member who has not answered yet. */
export interface ReadyOpen {
  leaderName: string;
  worldId: number;
  secondsLeft: number;
  /** owner 2026-12-06: the check's difficulty ("Hard"); empty or missing: not said. */
  difficultyName?: string;
}

/** "Lead wants to enter Dark Ivillis (Hard). Are you ready?" */
export function readyQuestion(leaderName: string, dungeonName: string, difficultyName = ''): string {
  return `${leaderName} wants to enter ${dungeonName}${difficultyName !== '' ? ` (${difficultyName})` : ''}. Are you ready?`;
}

export class ReadyPrompt {
  readonly window: ResWindow;
  private seconds = 0;
  private timer: number | undefined;
  private quiet = false;
  private answered = false;

  /** `answer(ready)` sends READY_ANSWER; `nameOf(worldId)` is the dungeon's name. */
  constructor(art: UiArt, private readonly answer: (ready: boolean) => void, private readonly nameOf: (worldId: number) => string,
    private readonly doc: Document = document) {
    const window = new ResWindow(READY_PROMPT, art, doc);
    window.frame.element.classList.add('hud-dungeon-ready'); // the duel boxes' look (style.css), not their class
    window.frame.overBag = true; // a phone: above the open bag and the Dungeons window
    window.button('WIDC_YES').addEventListener('click', () => this.reply(true));
    window.button('WIDC_NO').addEventListener('click', () => this.reply(false));
    // the close box is No
    window.onClose = () => {
      this.stop();
      const quiet = this.quiet;
      this.quiet = false;
      if (!quiet && !this.answered) this.answer(false);
      this.answered = false;
    };
    this.window = window;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** The question, with `secondsLeft` counting down; shown again while open, it only updates the time. */
  open(ready: ReadyOpen): void {
    this.window.setText('WIDC_TEXT1', readyQuestion(ready.leaderName, this.nameOf(ready.worldId), ready.difficultyName));
    this.seconds = ready.secondsLeft;
    this.draw();
    this.stop();
    this.answered = false;
    if (!this.window.isOpen) {
      const layer = this.window.frame.element.parentElement;
      this.window.open({ x: Math.trunc(((layer?.clientWidth ?? 0) - WIDTH) / 2), y: 70 });
    }
    this.schedule();
  }

  /** Closed by the game (the check ended or changed): no answer sent. */
  close(): void {
    if (!this.window.isOpen) return;
    this.quiet = true;
    this.window.close();
  }

  dispose(): void {
    this.stop();
    this.window.dispose();
  }

  private reply(ready: boolean): void {
    if (!this.window.isOpen) return;
    this.answered = true;
    this.quiet = true;
    this.window.close();
    this.answer(ready);
  }

  private draw(): void {
    this.window.setText('WIDC_TEXT2', `${this.seconds} s`);
  }

  private schedule(): void {
    const view = this.doc.defaultView ?? window;
    this.timer = view.setTimeout(() => {
      this.timer = undefined;
      this.seconds -= 1;
      if (this.seconds <= 0) {
        // the time is up: gone without an answer (the World's timer closes the check)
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
