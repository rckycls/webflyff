// custom (owner 2026-12-25, "Add a button to teleport automatically to World Boss when it arrives"): the World tells every
// player that a boss is out with the text line "!WBA|x|z|place" (when it comes, and at login while one is alive) and that it is
// dead or gone with "!WBZ" (WorldBossRules.h ArrivedLine, WorldBoss.cpp). Neither is a chat line. While a boss is out a small
// window in Neuz's own frame shows where it is and a Teleport button; the button sends "/wbgo", and the World puts the player
// some metres from the boss (CWorldBossMng::Teleport: not from a dungeon, the Arena or a siege, not while fighting, flying,
// trading or dead, once in 10 s).

import type { UiArt } from './art';
import { wordButton } from './button';
import { WindowFrame } from './frame';
import { PHONE_QUERY } from './phoneWindows';

export const BOSS_ARRIVED_PREFIX = '!WBA|';
export const BOSS_GONE_LINE = '!WBZ';
/** The command the Teleport button sends. */
export const BOSS_GO_COMMAND = '/wbgo';

export interface BossArrival { x: number; z: number; place: string }

/** One of the two lines: never put in the chat. */
export function isBossGoLine(text: string): boolean {
  return text === BOSS_GONE_LINE || text.startsWith(BOSS_ARRIVED_PREFIX);
}

/** The "!WBA|x|z|place" line, or null for any other text or a bad line. */
export function parseBossArrived(text: string): BossArrival | null {
  if (!text.startsWith(BOSS_ARRIVED_PREFIX)) return null;
  const f = text.slice(BOSS_ARRIVED_PREFIX.length).split('|');
  if (f.length !== 3 || !/^\d{1,6}$/.test(f[0]!) || !/^\d{1,6}$/.test(f[1]!) || f[2] === '') return null;
  return { x: Number(f[0]), z: Number(f[1]), place: f[2]! };
}

/** A tiled window in whole 16 px tiles; the client area is 12 px narrower than the window. */
const WIDTH = 208;
const HEIGHT = 96;
const INNER = WIDTH - 12;
const BUTTON = { left: (INNER - 88) / 2, top: 36, width: 88, height: 20 };
/** Where it opens: at the right edge under the Damage Stats window (a phone's, under that window at its phone size). */
const TOP = 426;
const PHONE_TOP = 250;
/** How long the button rests after a press (ms): the World takes one "/wbgo" in 10 s, a second press would only get its refusal. */
export const BOSS_GO_REST_MS = 3000;

/**
 * The window: "World Boss is out!", "near <place>" and the Teleport button on the Start button's picture. It opens when a boss
 * comes (or at login while one is out) and closes when the boss is dead or gone; its close button puts it away until the next
 * boss or login. It can be dragged, and opens where it was left.
 */
export class WorldBossGoWindow {
  readonly frame: WindowFrame;
  private readonly where: HTMLElement;
  private readonly button: HTMLButtonElement;
  private rest: number | undefined;

  constructor(art: UiArt, go: () => void, private readonly doc: Document = document) {
    this.frame = new WindowFrame('World Boss', art, { width: WIDTH, height: HEIGHT, phone: 'hud', mobileScale: 0.65 }, doc);
    this.frame.element.classList.add('hud-wb-go');
    this.frame.element.setAttribute('role', 'status');
    this.frame.escapeCloses = false;
    this.frame.rememberAs = 'BB_WORLD_BOSS_GO';

    const title = doc.createElement('div');
    title.className = 'hud-wb-go-title';
    title.textContent = 'World Boss is out!';
    this.where = doc.createElement('div');
    this.where.className = 'hud-wb-go-where';
    this.button = wordButton(doc, art, 'ButtStart.bmp', 'Teleport', BUTTON, 64, () => {
      if (this.button.disabled) return;
      go();
      this.button.disabled = true;
      const win = this.doc.defaultView ?? window;
      this.rest = win.setTimeout(() => { this.rest = undefined; this.button.disabled = false; }, BOSS_GO_REST_MS);
    });
    this.button.dataset.button = 'teleport';
    this.frame.body.append(title, this.where, this.button);
  }

  get element(): HTMLElement {
    return this.frame.element;
  }

  get isShown(): boolean {
    return this.frame.isOpen;
  }

  /** A boss is out near `arrival.place`. */
  show(arrival: BossArrival): void {
    this.where.textContent = `near ${arrival.place}`;
    this.where.title = `x ${arrival.x}, z ${arrival.z}`;
    if (this.frame.isOpen) return;
    const win = this.doc.defaultView ?? window;
    // past the right edge: the frame keeps it on its layer, against that edge
    this.frame.open({ x: 100_000, y: win.matchMedia?.(PHONE_QUERY).matches === true ? PHONE_TOP : TOP });
  }

  /** What is known now: a boss out near a place, or none (also for a line that came before this window was made). */
  follow(arrival: BossArrival | null): void {
    if (arrival !== null) this.show(arrival);
    else this.hide();
  }

  /** The boss is dead or gone. */
  hide(): void {
    this.frame.close();
  }

  dispose(): void {
    if (this.rest !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.rest);
    this.rest = undefined;
    this.hide();
    this.frame.element.remove();
  }
}
