// custom (owner 2026-12-16, vendor-stall): the My Stall window: the items with Take back and their offers (Whisper for a
// buyer online), the money waiting, the last sales, the time left, Collect money, Take down stall and Open again.
// 2026-12-19 (owner, stall-look): bigger, in sections (the state, the items with their offers, the sales, the money), the
// buttons the game's own (stallButtons.ts).

import type { MyStall, StallGood, StallOffer } from '@flyffweb/protocol';
import type { UiArt } from '../art';
import { WindowFrame } from '../frame';
import { stallButton } from './stallButtons';
import type { GameData } from '../../gameData';
import { itemIconOf, itemName } from '../../pets/petStatus';
import { priceText } from '../../vendor/vendorRules';

export interface MyStallActions {
  takeBack(slot: number): void;
  collect(): void;
  takeDown(): void;
  openAgain(): void;
  whisper(name: string): void;
}

const amounts = (penya: number, perin: number, chips: number): string =>
  [penya, perin, chips].flatMap((amount, currency) => (amount > 0 ? [priceText(amount, currency)] : [])).join(', ');

export class MyStallWindow {
  readonly frame: WindowFrame;
  readonly element: HTMLElement;
  private readonly body: HTMLElement;

  constructor(private readonly art: UiArt, private readonly actions: MyStallActions, private readonly data: GameData,
    private readonly doc: Document = document) {
    const frame = new WindowFrame('My Stall', art, { width: 580, height: 470, mobileScale: 1, fitWhole: true }, doc);
    this.frame = frame;
    this.element = frame.element;
    this.body = frame.body;
    this.body.classList.add('stall-mine');
    frame.element.classList.add('hud-stall-mine');
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  open(): void {
    this.frame.open('center');
  }

  close(): void {
    this.frame.close();
  }

  /** The own stall as the World last told it; null before it has answered. */
  set(mine: MyStall | null): void {
    const scrolled = this.body.querySelector('.stall-list')?.scrollTop ?? 0;
    this.body.replaceChildren();
    if (mine === null) { this.line('stall-status stall-notice', 'Asking...'); return; }
    if (mine.state === 'none') {
      this.line('stall-status stall-notice', 'You have no stall. Open your Private Shop, register your items, then press Set up stall.');
      return;
    }
    if (mine.state === 'other') {
      this.line('stall-status stall-notice', `This account's stall belongs to ${mine.character}. Only that character can manage it.`);
      return;
    }
    const minutes = Math.floor(mine.secondsLeft / 60);
    const time = mine.secondsLeft < 0 ? 'no time limit' : `${Math.floor(minutes / 60)}h ${minutes % 60}m left today`;
    const head = this.doc.createElement('div');
    head.className = 'stall-head';
    head.dataset.state = mine.state;
    this.line('stall-status', `${mine.state === 'open' ? 'Open' : 'Closed'}, ${time}`, head);
    this.line('stall-slots', `${mine.goods.length} / ${mine.slots} slots`, head);
    this.body.append(head);

    const list = this.doc.createElement('div');
    list.className = 'stall-list';
    this.line('stall-section', `Items on sale (${mine.goods.length})`, list);
    for (const good of mine.goods) list.append(this.good(good, mine.offers.filter((offer) => offer.slot === good.slot)));
    if (mine.goods.length === 0) this.line('stall-empty', 'No items left.', list);
    if (mine.sales.length > 0) {
      this.line('stall-section', 'Sales', list);
      for (const sale of mine.sales) {
        this.line('stall-sale', `${this.name(sale.itemId)} x${sale.count} to ${sale.buyer} for ${priceText(sale.price * sale.count, sale.currency)}`, list);
      }
    }
    this.body.append(list);

    const money = this.doc.createElement('div');
    money.className = 'stall-money-box';
    const waiting = this.doc.createElement('div');
    this.line('stall-money-label', 'Money waiting', waiting);
    this.line('stall-money', amounts(mine.penya, mine.perin, mine.chips) || 'none', waiting);
    money.append(waiting, stallButton(this.doc, this.art, 'Collect money', () => this.actions.collect(), 'collect'));
    this.body.append(money);

    const buttons = this.doc.createElement('div');
    buttons.className = 'stall-buttons';
    if (mine.state === 'closed') buttons.append(stallButton(this.doc, this.art, 'Open again', () => this.actions.openAgain(), 'open-again'));
    buttons.append(stallButton(this.doc, this.art, 'Take down stall', () => this.actions.takeDown(), 'take-down'));
    this.body.append(buttons);
    list.scrollTop = scrolled;
  }

  private line(className: string, text: string, to: HTMLElement = this.body): void {
    const line = this.doc.createElement('p');
    line.className = className;
    line.textContent = text;
    to.append(line);
  }

  private name(itemId: number): string {
    return this.data.itemProps.get(itemId)?.name ?? `#${itemId}`;
  }

  private good(good: StallGood, offers: readonly StallOffer[]): HTMLElement {
    const row = this.doc.createElement('div');
    row.className = 'stall-good';
    const main = this.doc.createElement('div');
    main.className = 'stall-good-main';
    const slot = this.doc.createElement('span');
    slot.className = 'stall-slot';
    const prop = this.data.itemProps.get(good.item.itemId);
    const icon = itemIconOf(good.item, prop);
    if (icon !== null) {
      const image = this.doc.createElement('img');
      image.src = this.art.url(icon);
      image.alt = '';
      slot.append(image);
    }
    const about = this.doc.createElement('div');
    about.className = 'stall-about';
    const upgrade = good.item.abilityOption ?? 0;
    const name = prop === undefined ? `#${good.item.itemId}` : itemName(good.item, prop, this.data);
    this.line('stall-name', `${name}${upgrade > 0 ? ` +${upgrade}` : ''}`, about);
    const price = this.doc.createElement('p');
    price.className = 'stall-price';
    const each = this.doc.createElement('span');
    each.textContent = priceText(good.price, good.currency);
    const left = this.doc.createElement('span');
    left.className = 'stall-left';
    left.textContent = `${good.count} left`;
    price.append(each, left);
    about.append(price);
    main.append(slot, about, stallButton(this.doc, this.art, 'Take back', () => this.actions.takeBack(good.slot), 'take-back'));
    row.append(main);
    if (offers.length > 0) {
      const box = this.doc.createElement('div');
      box.className = 'stall-offers';
      this.line('stall-offers-title', `Offers (${offers.length})`, box);
      for (const offer of offers) {
        const line = this.doc.createElement('div');
        line.className = 'stall-offer';
        if (offer.online) line.dataset.online = '';
        const words = this.doc.createElement('span');
        words.textContent = `${offer.buyer}${offer.online ? ' (online)' : ''} offers ${amounts(offer.penya, offer.perin, offer.chips)}`;
        line.append(words);
        if (offer.online) line.append(stallButton(this.doc, this.art, 'Whisper', () => this.actions.whisper(offer.buyer), 'whisper'));
        box.append(line);
      }
      row.append(box);
    }
    return row;
  }
}
