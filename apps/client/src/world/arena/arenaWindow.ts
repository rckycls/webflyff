// custom (owner 2026-12-17): the Arena 6v6 window (Start > Events > Arena 6v6). Two tabs since 2026-12-23, four and a bigger
// window since 2026-12-26 (owner: unranked lobbies, a lobby browser and the match history), the Cases window's and the GM
// Panel's size, which a phone on its side shows fitted whole:
//
//   Ranked    the Match tab until 2026-12-26: the rules in short, the player's rank with its tier, the record, the queue line,
//             and Join Queue / Leave. Leave is the queue's Leave Queue while searching, and Leave Match (asked first, by the
//             HUD) in a match. All from the World's ARENA_QUEUE. No Join Queue while in a lobby: the World takes one or the other.
//   Lobbies   the unranked lobbies: the browser, or the own lobby (arenaLobbies.ts)
//   History   the own past matches, ranked and unranked (arenaHistory.ts)
//   Shop      the Arena Points and what they buy (arenaShop.ts), from the World's ARENA_LADDER.

import type { ArenaLadder, ArenaQueue } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { tabStrip } from '../hud/tiles';
import { ArenaHistoryView } from './arenaHistory';
import type { ArenaHistoryHost } from './arenaHistory';
import { ArenaLobbiesView } from './arenaLobbies';
import type { ArenaLobbiesHost } from './arenaLobbies';
import { arenaTier, queueStateNow, queueText, rankText } from './arenaModel';
import { ArenaShop } from './arenaShop';
import type { ArenaShopHost } from './arenaShop';

const EDIT = 'WndEditTile00.tga';

const LAYOUT: ResLayout = {
  title: 'Arena 6v6', width: 640, height: 400,
  controls: [
    { kind: 'text', id: 'WIDC_TEXT1', rect: [10, 8, 618, 76], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [10, 90, 618, 114], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT3', rect: [10, 120, 618, 144], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT4', rect: [10, 150, 618, 174], tile: EDIT },
  ],
};

const RULES = '6v6 with random teams. First to 30 kills wins; limit 15:00. Your own gear: equipment, skills and pets '
  + 'lock from Accept to the end. No resurrection, mounts, flying, or speed over 100%.';

const TABS = ['Ranked', 'Lobbies', 'History', 'Shop'];
/** The tabs' places in `TABS`. */
export const ARENA_TAB = { ranked: 0, lobbies: 1, history: 2, shop: 3 } as const;
/** The strip under the pages, as V15's tab controls have it. */
const STRIP = { left: 10, top: 340, width: 608 };
/** The tier's gem by the rank, in its colour (style.css `.arena-tier`). */
const GEM = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 1h6l3 3.5L6 12 0 4.5z" fill="currentColor"/>'
  + '<path d="M3 1h6l3 3.5H0z" fill="#ffffff" opacity="0.4"/></svg>';
/** Why Join Queue is grey in a lobby. */
const IN_LOBBY = 'You are in a lobby. Leave it (Lobbies tab) to join the ranked queue.';

export class ArenaWindow {
  readonly window: ResWindow;
  /** custom (owner 2026-12-26): the Lobbies and History tabs; the HUD hands them the World's messages. */
  readonly lobbies: ArenaLobbiesView;
  readonly history: ArenaHistoryView;
  private queue: ArenaQueue = { state: 'out', seconds: 0, rank: 0, wins: 0, losses: 0 };
  private queueAt = 0;
  private inMatch = false;
  private tab = 0;
  private readonly shop: ArenaShop;
  private readonly pages: HTMLElement[];
  private strip: HTMLElement | undefined;
  /** Hears each opening: the HUD asks the World for the rank and record then (owner 2026-12-22). */
  onOpen: () => void = () => {};
  private readonly join: HTMLButtonElement;
  private readonly leave: HTMLButtonElement;
  private readonly hint: HTMLElement;

  constructor(private readonly art: UiArt, onJoin: () => void, onLeave: (inMatch: boolean) => void, shop: ArenaShopHost,
    lobbies: ArenaLobbiesHost, history: ArenaHistoryHost, private readonly now: () => number, private readonly doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    window.frame.element.classList.add('hud-arena-window');
    this.join = wordButton(doc, art, 'ButtStart.bmp', 'Join Queue', { left: 206, top: 214, width: 100, height: 20 }, 64, () => onJoin());
    this.leave = wordButton(doc, art, 'ButtStart.bmp', 'Leave Queue', { left: 322, top: 214, width: 100, height: 20 }, 64,
      () => onLeave(this.inMatch));
    this.join.dataset.arena = 'join';
    this.leave.dataset.arena = 'leave';
    this.hint = doc.createElement('p');
    this.hint.className = 'arena-ranked-hint';
    this.hint.hidden = true;
    this.shop = new ArenaShop(art, shop, doc);
    this.lobbies = new ArenaLobbiesView(art, lobbies, now, doc);
    this.history = new ArenaHistoryView(art, history, doc);
    this.pages = TABS.map((_, i) => {
      const page = doc.createElement('div');
      page.className = 'arena-page';
      page.dataset.page = String(i);
      return page;
    });
    this.pages[ARENA_TAB.ranked]!.append(...window.frame.body.childNodes, this.hint, this.join, this.leave);
    this.pages[ARENA_TAB.lobbies]!.append(this.lobbies.element);
    this.pages[ARENA_TAB.history]!.append(this.history.element);
    this.pages[ARENA_TAB.shop]!.append(this.shop.element);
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
      this.tabShown();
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

  /** Each frame while open: the queue's clock, and the Lobbies tab's list every 5 s while it is the tab shown. */
  draw(): void {
    const q = this.queue;
    const state = queueStateNow(q, this.now() - this.queueAt);
    const inLobby = this.lobbies.inLobby;
    this.window.setText('WIDC_TEXT4', this.inMatch ? 'In a match' : queueText(q, this.now() - this.queueAt));
    // custom (owner 2026-12-26): a lobby or the queue, never both: Join Queue is grey in a lobby, with the reason under it,
    // and the lobbies' Create and Join are grey while the queue searches or a match is on
    this.join.disabled = this.inMatch || state !== 'out' || inLobby;
    this.leave.disabled = !this.inMatch && state !== 'searching';
    const hint = inLobby && !this.inMatch ? IN_LOBBY : '';
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    this.hint.hidden = hint === '';
    const word = this.inMatch ? 'Leave Match' : 'Leave Queue';
    if (this.leave.textContent !== word) {
      this.leave.textContent = word;
      this.leave.setAttribute('aria-label', word);
    }
    this.lobbies.setBusy(this.inMatch ? 'match' : state === 'searching' ? 'queue' : 'no');
    if (this.tab === ARENA_TAB.lobbies && this.window.isOpen) this.lobbies.frame();
  }

  dispose(): void {
    this.shop.hideItem();
    this.window.dispose();
  }

  /** The tab shown has come into view (chosen, or the window opened on it): the lobbies' list or the history's first page. */
  private tabShown(): void {
    if (this.tab === ARENA_TAB.lobbies) this.lobbies.shown();
    else if (this.tab === ARENA_TAB.history) this.history.shown();
  }

  private choose(tab: number): void {
    this.shop.hideItem();
    const changed = tab !== this.tab;
    this.tab = tab;
    this.pages.forEach((page, i) => { page.hidden = i !== tab; });
    const strip = tabStrip(this.doc, this.art, STRIP.width, TABS, tab, (chosen) => this.choose(chosen), true);
    strip.classList.add('arena-tabs');
    strip.style.left = `${STRIP.left}px`;
    strip.style.top = `${STRIP.top}px`;
    if (this.strip === undefined) this.window.frame.body.append(strip);
    else this.strip.replaceWith(strip);
    this.strip = strip;
    if (changed && this.window.isOpen) this.tabShown();
  }
}
