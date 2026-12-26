// custom (owner 2026-12-26): the invitation to an unranked lobby (the World's ARENA_INVITE): who invites, to which lobby, the
// seconds left, Accept and Decline. Accepting joins without the PIN (the World lets an invited player in).
//
// Its own popup, not one of arenaPrompt.ts's: that one shows a single question at a time, and the accept popup of a ready
// check or a ranked match must never be replaced or closed by an invitation. The two can be open together: this one opens
// under the other's place.
//
// The time running out closes it without an answer (the World's own timer decides), and so does the World (lobby 0).
// The close box is Decline. Not modal: the player keeps moving.

import type { ArenaInvite } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { inviteText } from './arenaLobbyModel';

const EDIT = 'WndEditTile00.tga';
export const INVITE_WIDTH = 320;
/** Under the accept popup's place (arenaPrompt.ts: 70 down, 162 high). */
const TOP = 240;

const LAYOUT: ResLayout = {
  title: 'Lobby invitation', width: INVITE_WIDTH, height: 150,
  controls: [
    { kind: 'text', id: 'WIDC_TEXT1', rect: [10, 8, 298, 80], tile: EDIT },
    { kind: 'static', id: 'WIDC_STATIC1', rect: [14, 92, 70, 108] },
  ],
};

export class ArenaInvitePopup {
  readonly window: ResWindow;
  private invite: ArenaInvite | null = null;
  private seconds = 0;
  private timer: number | undefined;
  /** The next close answers nothing (a press already answered, the World closed it, the time ran out, a newer invitation). */
  private quiet = false;

  /** `answer(lobbyId, accept)`: Accept, Decline, or the close box (Decline). */
  constructor(art: UiArt, private readonly answer: (lobbyId: number, accept: boolean) => void, private readonly doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    window.frame.element.classList.add('hud-dungeon-ready', 'hud-arena-invite'); // not 'hud-arena-prompt': that names the match's one popup
    window.frame.overBag = true;
    window.frame.escapeCloses = false; // as the accept popup: Escape (clearing a target) never answers
    const yes = wordButton(doc, art, 'ButtStart.bmp', 'Accept', { left: 80, top: 90, width: 72, height: 20 }, 64, () => this.reply(true));
    const no = wordButton(doc, art, 'ButtStart.bmp', 'Decline', { left: 164, top: 90, width: 72, height: 20 }, 64, () => this.reply(false));
    yes.dataset.arena = 'invite-yes';
    no.dataset.arena = 'invite-no';
    window.frame.body.append(yes, no);
    window.onClose = () => {
      this.stop();
      const invite = this.invite, quiet = this.quiet;
      this.invite = null;
      this.quiet = false;
      if (!quiet && invite !== null) this.answer(invite.lobbyId, false);
    };
    this.window = window;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** The lobby the open invitation is to, or 0. */
  get lobbyId(): number {
    return this.invite?.lobbyId ?? 0;
  }

  /** Shows an invitation; one already open gives way to it without an answer (its own time runs out at the World). */
  open(invite: ArenaInvite): void {
    this.stop();
    this.invite = invite;
    this.window.setText('WIDC_TEXT1', inviteText(invite));
    this.seconds = invite.seconds;
    this.draw();
    if (!this.window.isOpen) {
      const width = this.window.frame.element.parentElement?.clientWidth ?? 0;
      this.window.open({ x: Math.max(0, Math.trunc((width - INVITE_WIDTH) / 2)), y: TOP });
    }
    if (this.seconds > 0) this.schedule();
  }

  /** Closed by the game: no answer. */
  close(): void {
    if (!this.window.isOpen) return;
    this.quiet = true;
    this.window.close();
  }

  dispose(): void {
    this.stop();
    this.quiet = true;
    this.window.dispose();
  }

  private reply(accept: boolean): void {
    const invite = this.invite;
    if (!this.window.isOpen || invite === null) return;
    this.close();
    this.answer(invite.lobbyId, accept);
  }

  private draw(): void {
    this.window.setText('WIDC_STATIC1', this.seconds > 0 ? `${this.seconds} s` : '');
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
