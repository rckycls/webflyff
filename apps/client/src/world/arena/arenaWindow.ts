// custom (owner 2026-12-17): the Arena 6v6 window (Start > Events > Arena 6v6), two tabs (owner 2026-12-23):
//
//   Match   the rules in short, the player's rank with its tier, the record, the queue line, and Join Queue / Leave. Leave is
//           the queue's Leave Queue while searching, and Leave Match (asked first, by the HUD) in a match. All from the
//           World's ARENA_QUEUE.
//   Shop    the Arena Points and what they buy (arenaShop.ts), from the World's ARENA_LADDER.

import type { ArenaLadder, ArenaQueue } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { tabStrip } from '../hud/tiles';
import { arenaTier, queueStateNow, queueText, rankText } from './arenaModel';
import { ArenaShop } from './arenaShop';
import type { ArenaShopHost } from './arenaShop';

const EDIT = 'WndEditTile00.tga';

const LAYOUT: ResLayout = {
  title: 'Arena 6v6', width: 300, height: 290,
  controls: [
    { kind: 'text', id: 'WIDC_TEXT1', rect: [10, 8, 278, 106], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [10, 112, 278, 136], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT3', rect: [10, 140, 278, 164], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT4', rect: [10, 168, 278, 192], tile: EDIT },
  ],
};

const RULES = '6v6 with random teams. First to 30 kills wins; limit 15:00. Your own gear: equipment, skills and pets '
  + 'lock from Accept to the end. No resurrection, mounts, flying, or speed over 100%.';

const TABS = ['Match', 'Shop'];
/** The strip under the pages, as V15's tab controls have it. */
const STRIP = { left: 10, top: 232, width: 268 };
/** The tier's gem by the rank, in its colour (style.css `.arena-tier`). */
const GEM = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 1h6l3 3.5L6 12 0 4.5z" fill="currentColor"/>'
  + '<path d="M3 1h6l3 3.5H0z" fill="#ffffff" opacity="0.4"/></svg>';

export class ArenaWindow {
  readonly window: ResWindow;
  private queue: ArenaQueue = { state: 'out', seconds: 0, rank: 0, wins: 0, losses: 0 };
  private queueAt = 0;
  private inMatch = false;
  private readonly shop: ArenaShop;
  private readonly pages: HTMLElement[];
  private strip: HTMLElement | undefined;
  /** Hears each opening: the HUD asks the World for the rank and record then (owner 2026-12-22). */
  onOpen: () => void = () => {};
  private readonly join: HTMLButtonElement;
  private readonly leave: HTMLButtonElement;

  constructor(private readonly art: UiArt, onJoin: () => void, onLeave: (inMatch: boolean) => void, shop: ArenaShopHost,
    private readonly now: () => number, private readonly doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    window.frame.element.classList.add('hud-arena-window');
    this.join = wordButton(doc, art, 'ButtStart.bmp', 'Join Queue', { left: 50, top: 204, width: 92, height: 20 }, 64, () => onJoin());
    this.leave = wordButton(doc, art, 'ButtStart.bmp', 'Leave Queue', { left: 156, top: 204, width: 92, height: 20 }, 64,
      () => onLeave(this.inMatch));
    this.join.dataset.arena = 'join';
    this.leave.dataset.arena = 'leave';
    this.shop = new ArenaShop(art, shop, doc);
    this.pages = TABS.map((_, i) => {
      const page = doc.createElement('div');
      page.className = 'arena-page';
      page.dataset.page = String(i);
      return page;
    });
    this.pages[0]!.append(...window.frame.body.childNodes, this.join, this.leave);
    this.pages[1]!.append(this.shop.element);
    window.frame.body.append(...this.pages);
    window.setText('WIDC_TEXT1', RULES);
    window.onClose = () => this.shop.hideItem();
    this.window = window;
    this.choose(0);
    this.setQueue(this.queue);
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  open(): void {
    if (!this.window.isOpen) {
      this.window.open('center');
      this.onOpen();
    }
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
    const badge = this.doc.createElement('span');
    badge.className = 'arena-tier';
    badge.dataset.tier = arenaTier(queue.rank).name.toLowerCase();
    badge.innerHTML = GEM;
    this.window.setContent('WIDC_TEXT2', badge, rankText(queue.rank));
    this.window.setText('WIDC_TEXT3', `Wins ${queue.wins} · Losses ${queue.losses}`);
    this.shop.setPlayer(queue.rank, this.inMatch);
    this.draw();
  }

  /** custom (owner 2026-12-23): the Arena Points and the shop. */
  setLadder(ladder: ArenaLadder): void {
    this.shop.setLadder(ladder);
  }

  setInMatch(inMatch: boolean): void {
    if (inMatch === this.inMatch) return;
    this.inMatch = inMatch;
    this.shop.setPlayer(this.queue.rank, inMatch);
    this.draw();
  }

  /** Each frame while open: the queue's clock. */
  draw(): void {
    const q = this.queue;
    const state = queueStateNow(q, this.now() - this.queueAt);
    this.window.setText('WIDC_TEXT4', this.inMatch ? 'In a match' : queueText(q, this.now() - this.queueAt));
    this.join.disabled = this.inMatch || state !== 'out';
    this.leave.disabled = !this.inMatch && state !== 'searching';
    const word = this.inMatch ? 'Leave Match' : 'Leave Queue';
    if (this.leave.textContent !== word) {
      this.leave.textContent = word;
      this.leave.setAttribute('aria-label', word);
    }
  }

  dispose(): void {
    this.shop.hideItem();
    this.window.dispose();
  }

  private choose(tab: number): void {
    this.shop.hideItem();
    this.pages.forEach((page, i) => { page.hidden = i !== tab; });
    const strip = tabStrip(this.doc, this.art, STRIP.width, TABS, tab, (chosen) => this.choose(chosen), true);
    strip.classList.add('arena-tabs');
    strip.style.left = `${STRIP.left}px`;
    strip.style.top = `${STRIP.top}px`;
    if (this.strip === undefined) this.window.frame.body.append(strip);
    else this.strip.replaceWith(strip);
    this.strip = strip;
  }
}
