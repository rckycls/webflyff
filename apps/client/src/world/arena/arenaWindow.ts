// custom (owner 2026-12-17): the Arena 6v6 window (Start > Events > Arena 6v6): the rules in short, the player's rank
// and record, the queue line, and Join Queue / Leave. Leave is the queue's Leave Queue while searching, and Leave Match
// (asked first, by the HUD) in a match. Everything it shows comes from the World's ARENA_QUEUE.

import type { ArenaQueue } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { queueText } from './arenaModel';

const EDIT = 'WndEditTile00.tga';

const LAYOUT: ResLayout = {
  title: 'Arena 6v6', width: 300, height: 260,
  controls: [
    { kind: 'text', id: 'WIDC_TEXT1', rect: [10, 8, 278, 106], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [10, 112, 278, 136], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT3', rect: [10, 140, 278, 164], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT4', rect: [10, 168, 278, 192], tile: EDIT },
  ],
};

const RULES = '6v6 with random teams. First to 30 kills wins; limit 15:00. Your own gear: equipment, skills and pets '
  + 'lock from Accept to the end. No resurrection, mounts, flying, or speed over 100%.';

export class ArenaWindow {
  readonly window: ResWindow;
  private queue: ArenaQueue = { state: 'out', seconds: 0, rank: 0, wins: 0, losses: 0 };
  private queueAt = 0;
  private inMatch = false;
  private readonly join: HTMLButtonElement;
  private readonly leave: HTMLButtonElement;

  constructor(art: UiArt, onJoin: () => void, onLeave: (inMatch: boolean) => void, private readonly now: () => number,
    doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    window.frame.element.classList.add('hud-arena-window');
    this.join = wordButton(doc, art, 'ButtStart.bmp', 'Join Queue', { left: 50, top: 204, width: 92, height: 20 }, 64, () => onJoin());
    this.leave = wordButton(doc, art, 'ButtStart.bmp', 'Leave Queue', { left: 156, top: 204, width: 92, height: 20 }, 64,
      () => onLeave(this.inMatch));
    this.join.dataset.arena = 'join';
    this.leave.dataset.arena = 'leave';
    window.frame.body.append(this.join, this.leave);
    window.setText('WIDC_TEXT1', RULES);
    this.window = window;
    this.draw();
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  open(): void {
    if (!this.window.isOpen) this.window.open('center');
    this.draw();
  }

  /** Out of the way (a match found, a match starting): the scoreboard and the popup show alone. */
  close(): void {
    if (this.window.isOpen) this.window.close();
  }

  toggle(): void {
    if (this.window.isOpen) this.window.close();
    else this.open();
  }

  setQueue(queue: ArenaQueue): void {
    this.queue = queue;
    this.queueAt = this.now();
    this.draw();
  }

  setInMatch(inMatch: boolean): void {
    if (inMatch === this.inMatch) return;
    this.inMatch = inMatch;
    this.draw();
  }

  /** Each frame while open: the queue's clock. */
  draw(): void {
    const q = this.queue;
    this.window.setText('WIDC_TEXT2', `Your rank: ${q.rank}`);
    this.window.setText('WIDC_TEXT3', `Wins ${q.wins} · Losses ${q.losses}`);
    this.window.setText('WIDC_TEXT4', this.inMatch ? 'In a match' : queueText(q, this.now() - this.queueAt));
    this.join.disabled = this.inMatch || q.state !== 'out';
    this.leave.disabled = !this.inMatch && q.state !== 'searching';
    const word = this.inMatch ? 'Leave Match' : 'Leave Queue';
    if (this.leave.textContent !== word) {
      this.leave.textContent = word;
      this.leave.setAttribute('aria-label', word);
    }
  }

  dispose(): void {
    this.window.dispose();
  }
}
