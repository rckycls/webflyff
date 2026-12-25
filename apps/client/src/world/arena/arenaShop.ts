// custom (owner 2026-12-23): the Shop tab of the Arena 6v6 window: the account's Arena Points, how the week stands, and what
// they buy (Resource/Arena.lua tArenaShop): each a picture with its price, what is left this week and Buy. The World and the
// Database have the rules; this shows the World's ARENA_LADDER and asks the HUD, which asks the player before it buys.

import type { ArenaLadder, ArenaOffer, InventoryItem } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { shopLines } from './arenaModel';

/** `m_byFlag` CItemElem::binds: what the shop sells is soul-linked. */
const SOUL_LINKED = 0x02;
const ICON = 32;

export interface ArenaShopHost {
  /** Buy was pressed. */
  ask(offer: ArenaOffer): void;
  item(id: number): { name: string; icon: string } | undefined;
  /** The tooltip (the phone: the card) of an offer's item by its picture; nulls take it away. */
  showItem(item: InventoryItem | null, anchor: HTMLElement | null): void;
}

export class ArenaShop {
  readonly element: HTMLElement;
  private ladder: ArenaLadder | null = null;
  private rank = 0;
  private inMatch = false;
  private showing = false;

  constructor(private readonly art: UiArt, private readonly host: ArenaShopHost, private readonly doc: Document = document) {
    this.element = this.el('div', 'hud-arena-shop');
    this.draw();
  }

  setLadder(ladder: ArenaLadder): void {
    this.ladder = ladder;
    this.draw();
  }

  /** The player's rank (the weekly bonus is its tier's), and a match on: no buying in one. */
  setPlayer(rank: number, inMatch: boolean): void {
    if (rank === this.rank && inMatch === this.inMatch) return;
    this.rank = rank;
    this.inMatch = inMatch;
    this.draw();
  }

  /** The tooltip goes with the window. */
  hideItem(): void {
    if (!this.showing) return;
    this.showing = false;
    this.host.showItem(null, null);
  }

  private draw(): void {
    this.hideItem();
    const l = this.ladder;
    if (l === null || !l.open) {
      this.element.replaceChildren(this.el('p', 'arena-shop-word', l === null ? 'Loading…' : 'The Arena shop is closed right now.'));
      return;
    }
    const points = this.el('p', 'arena-points');
    points.append(this.el('b', '', l.points.toLocaleString('en-US')), ' Arena Points');
    // custom (owner 2026-12-25): the shop is switched off (Resource/Arena.lua tArenaShop sells nothing): the points and
    // the week still show, with a word that they are kept
    if (l.offers.length === 0) {
      this.element.replaceChildren(
        points, ...shopLines(l, this.rank).map((line) => this.el('p', '', line)),
        this.el('p', 'arena-shop-word arena-shop-off', 'The Arena shop is closed for now. Your Arena Points are kept.'),
      );
      return;
    }
    const offers = this.el('div', 'arena-offers');
    offers.append(...l.offers.map((offer) => this.drawOffer(offer, l.points)));
    this.element.replaceChildren(
      points, ...shopLines(l, this.rank).map((line) => this.el('p', '', line)), offers,
      this.el('p', 'arena-shop-note', this.inMatch ? 'You can buy after the match.'
        : 'All soul-linked, and gear you use a stone on becomes soul-linked too.'),
    );
  }

  private drawOffer(offer: ArenaOffer, points: number): HTMLElement {
    const item = this.host.item(offer.item);
    const left = Math.max(0, offer.limit - offer.bought);
    const cell = this.el('div', 'arena-offer');
    cell.dataset.item = String(offer.item);
    const picture = this.el('span', 'arena-offer-icon');
    const img = this.doc.createElement('img');
    if (item !== undefined && item.icon !== '') img.src = this.art.url(item.icon);
    img.alt = '';
    img.width = img.height = ICON;
    img.draggable = false;
    picture.append(img, this.el('small', 'arena-offer-count', offer.num > 1 ? String(offer.num) : ''));
    const show = () => {
      this.showing = true;
      this.host.showItem({ objectId: 0, itemId: offer.item, count: offer.num, flag: SOUL_LINKED }, picture);
    };
    picture.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') show(); });
    picture.addEventListener('pointerleave', () => this.hideItem());
    picture.addEventListener('click', (event) => { if ((event as PointerEvent).pointerType !== 'mouse') show(); });
    const buy = wordButton(this.doc, this.art, 'ButtStart.bmp', 'Buy', { left: 0, top: 0, width: 64, height: 20 }, 64, () => this.host.ask(offer));
    buy.dataset.arena = 'buy';
    buy.disabled = this.inMatch || left === 0 || points < offer.price;
    cell.append(
      picture, this.el('b', 'arena-offer-name', item?.name ?? `Item ${offer.item}`),
      this.el('span', 'arena-offer-price', `${offer.price} points`), this.el('span', 'arena-offer-left', left === 0 ? 'Back Monday' : `${left} left`), buy,
    );
    return cell;
  }

  private el(tag: string, className: string, text = ''): HTMLElement {
    const e = this.doc.createElement(tag);
    if (className !== '') e.className = className;
    if (text !== '') e.textContent = text;
    return e;
  }
}
