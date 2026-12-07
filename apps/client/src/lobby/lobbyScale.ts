// 2026-12-07 (owner: "fix login, select channel and select character windows. Its too big in mobile"): on a phone (and a
// tablet under 1600 px, which has the phone's HUD) the lobby's windows follow the game windows' size rule
// (world/hud/phoneWindows.ts): drawn at the chosen Window Size (Option > Video: Small 0.7, Medium 0.8, Large 0.9), smaller
// only when one would not fit whole. They are laid out for a finger (lobby.css's phone block: 36 px controls, 15-16 px
// words), so at Medium a control is shown 28.8 px high and a word 12 px. Before, the Select Character window filled the
// screen and the channel window most of its height.
//
// The room is the screen less a band at the bottom for the message line (`.notice`, `.status`), kept whether a message
// shows or not, so a window does not jump when one comes; a message taller than the band makes it taller.
// The PC keeps V15's sizes: nothing here acts without the phone query.

import { PHONE_MARGIN, PHONE_QUERY, PHONE_WINDOW_SCALES, phoneWindowScale } from '../world/hud/phoneWindows';
import type { Size } from '../world/hud/phoneWindows';
import { loadGameOptions } from '../world/options/gameOptions';

/** The band kept under a phone's lobby window for the message line: its 32 px panel, 4 px from the bottom, and a gap. */
export const MESSAGE_ROOM = 40;

/**
 * The scale a phone draws a lobby window of `size` at, in a `screen` with a message line `message` px high (0 for none),
 * at the chosen `scale`: the HUD windows' rule (`phoneWindowScale`) in the room above the message band.
 */
export function lobbyWindowScale(size: Size, screen: Size, message: number, scale: number): number {
  return phoneWindowScale(size, { width: screen.width, height: screen.height - messageRoom(message) + PHONE_MARGIN }, scale);
}

/** The band under the window: `MESSAGE_ROOM`, or more for a message taller than its panel. */
export function messageRoom(message: number): number {
  return Math.max(MESSAGE_ROOM, Math.ceil(message) + 8);
}

/** The Window Size the player chose (saved with the game's options), as its scale; Medium when none is saved. */
export function savedWindowScale(storage: Pick<Storage, 'getItem'> | null): number {
  return PHONE_WINDOW_SCALES[loadGameOptions(storage, true).windowSize] ?? PHONE_WINDOW_SCALES[1];
}

/**
 * Keeps the shown lobby window at its phone scale: on `#app` it sets `--lobby-scale` (lobby.css scales the window by it)
 * and `--lobby-message-room` (the room's bottom padding), and `--lobby-shrink-x`/`-y` (what the scale takes off each side,
 * the window's negative margins). It follows the screen's size, the window's (a new screen, the art loaded) and the
 * message line's.
 */
export class LobbyScale {
  private element: HTMLElement | undefined;
  private scale = PHONE_WINDOW_SCALES[1];
  private readonly query: MediaQueryList | null;
  private readonly resize: ResizeObserver | null;

  constructor(
    private readonly root: HTMLElement,
    private readonly messages: readonly HTMLElement[],
    private readonly storage: () => Pick<Storage, 'getItem'> | null = () => {
      try { return root.ownerDocument.defaultView?.localStorage ?? null; } catch { return null; }
    },
  ) {
    const view = root.ownerDocument.defaultView;
    this.query = view?.matchMedia?.(PHONE_QUERY) ?? null;
    this.query?.addEventListener?.('change', () => this.update());
    this.resize = view?.ResizeObserver === undefined ? null : new view.ResizeObserver(() => this.update());
    // its border box: the padding set here (the message room) is no resize, and observing it would loop
    this.resize?.observe(root, { box: 'border-box' });
    for (const message of messages) this.resize?.observe(message);
  }

  /** The window now shown (the stage's screen); the Window Size is read again, as it may have changed in the world. */
  show(element: HTMLElement): void {
    if (this.element !== undefined) this.resize?.unobserve(this.element);
    this.element = element;
    this.resize?.observe(element);
    this.scale = savedWindowScale(this.storage());
    this.update();
  }

  /** No window any more (the world has the page): the page's style is left as it was. */
  hide(): void {
    if (this.element !== undefined) this.resize?.unobserve(this.element);
    this.element = undefined;
    this.update();
  }

  update(): void {
    const style = this.root.style;
    const element = this.element;
    if (this.query?.matches !== true || element === undefined || !element.isConnected) {
      for (const name of VARIABLES) style.removeProperty(name);
      return;
    }
    const message = Math.max(0, ...this.messages.map((m) => (m.textContent === '' ? 0 : m.offsetHeight)));
    const screen = { width: this.root.clientWidth, height: this.root.clientHeight };
    // offsetWidth and offsetHeight are the window's own size: the scale (a transform) leaves them as they are
    const size = { width: element.offsetWidth, height: element.offsetHeight };
    const scale = Math.round(lobbyWindowScale(size, screen, message, this.scale) * 1000) / 1000;
    // the window's box, less what the scale takes off each side, so that it is centred as it is shown: a box taller than
    // the room was put at the room's top, and the window drawn lower than the room
    const values = [String(scale), `${messageRoom(message)}px`, ...[size.width, size.height].map((n) => `${(n * (1 - scale)) / 2}px`)];
    VARIABLES.forEach((name, i) => { if (style.getPropertyValue(name) !== values[i]) style.setProperty(name, values[i]); });
  }
}

/** What `LobbyScale` sets on `#app` for lobby.css. */
const VARIABLES = ['--lobby-scale', '--lobby-message-room', '--lobby-shrink-x', '--lobby-shrink-y'] as const;
