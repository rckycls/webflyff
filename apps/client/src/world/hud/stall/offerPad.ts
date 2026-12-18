// custom (owner 2026-12-16, vendor-stall): "Add Offer" on a stall's item: an amount in each of the three currencies, typed
// with the numpad or the keys. A note to the seller only: nothing is taken from the bag or held.
// 2026-12-19 (owner, stall-look): bigger, the item and its asking price in a panel, "Your offer" over the three amounts,
// the game's buttons.

import type { UiArt } from '../art';
import { WindowFrame } from '../frame';
import { COUNT_KEYS, dropTyping, numpad, valueBox } from '../numpad';
import { stallButton, stallCancel } from './stallButtons';
import type { PadKey } from '../../vendor/vendorKeypad';
import { currencyName, priceText, withCommas } from '../../vendor/vendorRules';
import type { Coins } from '../vendor/vendorWindows';

/** What the World takes in one offer (`VendorStallRules.h`, `OfferOk`). */
const MOST: readonly number[] = [2_147_483_647, 999_999, 999_999];

export interface Offer {
  penya: number;
  perin: number;
  chips: number;
}

export class OfferPadWindow {
  readonly frame: WindowFrame;
  readonly element: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly asking: HTMLElement;
  private readonly fields: HTMLElement[];
  private readonly ok: HTMLButtonElement;
  private amounts = [0, 0, 0];
  private focus = 0;

  constructor(art: UiArt, private readonly submit: (offer: Offer) => void, private readonly doc: Document = document,
    coins: Coins = []) {
    const frame = new WindowFrame('Make an Offer', art, { width: 540, height: 340, mobileScale: 1, fitWhole: true }, doc);
    this.frame = frame;
    this.element = frame.element;
    frame.body.classList.add('vendor-sheet', 'stall-offer-sheet');
    const item = doc.createElement('div');
    item.className = 'stall-offer-item';
    this.heading = doc.createElement('p');
    this.heading.className = 'stall-offer-heading';
    this.asking = doc.createElement('p');
    this.asking.className = 'stall-offer-asking';
    item.append(this.heading, this.asking);
    const title = doc.createElement('p');
    title.className = 'stall-section';
    title.textContent = 'Your offer';
    const side = doc.createElement('div');
    side.className = 'vendor-sheet-side';
    side.append(item, title);
    this.fields = [0, 1, 2].map((currency) => {
      const box = valueBox(doc, currencyName(currency), `field-${currency}`, () => { this.focus = currency; this.draw(); });
      const coin = coins[currency];
      if (coin) {
        const image = doc.createElement('img');
        image.className = 'vendor-coin';
        image.src = art.url(coin);
        image.alt = '';
        box.row.append(image);
      }
      side.append(box.row);
      return box.value;
    });
    const buttons = doc.createElement('div');
    buttons.className = 'stall-buttons';
    this.ok = stallButton(doc, art, 'Add Offer', () => this.send(), 'ok');
    buttons.append(this.ok, stallCancel(doc, art, () => this.close()));
    side.append(buttons);
    frame.body.append(side, numpad(doc, COUNT_KEYS, 4, (key) => this.press(key)));
    frame.element.tabIndex = -1;
    frame.element.addEventListener('keydown', (event) => this.onKey(event));
    frame.element.classList.add('hud-stall-offer');
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  open(itemName: string, price: number, currency: number): void {
    this.amounts = [0, 0, 0];
    this.focus = 0;
    this.heading.textContent = `Offer for: ${itemName}`;
    this.asking.textContent = `Asking: ${priceText(price, currency)}`;
    this.frame.open('center');
    this.draw();
    dropTyping(this.doc, this.frame.element);
  }

  close(): void {
    this.frame.close();
  }

  private press(key: PadKey): void {
    let value = this.amounts[this.focus]!;
    if (key === 'back') value = Math.floor(value / 10);
    else if (key === 'escape') value = 0;
    else if (key === 'min') value = 1;
    else if (key === 'max') value = MOST[this.focus]!;
    else if (/^0*[0-9]$/.test(key)) value = Number(`${value}${key}`);
    else return;
    this.amounts[this.focus] = Math.min(value, MOST[this.focus]!);
    this.draw();
  }

  private onKey(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Enter') { event.preventDefault(); this.send(); return; }
    if (event.key === 'Escape') { event.preventDefault(); this.close(); return; }
    const key = event.key === 'Backspace' ? 'back' : /^[0-9]$/.test(event.key) ? event.key as PadKey : null;
    if (key === null) return;
    event.preventDefault();
    this.press(key);
  }

  private send(): void {
    const [penya, perin, chips] = this.amounts as [number, number, number];
    if (penya === 0 && perin === 0 && chips === 0) return;
    this.submit({ penya, perin, chips });
  }

  private draw(): void {
    for (const [currency, field] of this.fields.entries()) {
      field.textContent = withCommas(this.amounts[currency]!);
      field.setAttribute('aria-pressed', String(this.focus === currency));
    }
    this.ok.disabled = this.amounts.every((amount) => amount === 0);
  }
}
