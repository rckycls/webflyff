// 2026-12-02 (owner, phone-items): the phone's item card outside the bag. The bag's tap shows an item's tooltip with its
// buttons under it (inventoryWindow.ts `drawDetails`); a phone has no hover, so a tap in another window that holds items (a
// private shop being browsed, the bank, the Backpack) shows the same card here: the item's tooltip by the tapped slot, its
// close box, and the window's buttons (Buy, To Inventory). A press on a button, the close box or anywhere off the card
// closes it, as the bag's card closes on a button and the NPC shop's phone tooltip on the next press.

import { positionItemDetails } from './itemDetails';

/** A button of an item card: `action` its `data-item-action` (the tests find it by it), `label` its words, `run` its press. */
export interface CardButton {
  action: string;
  label: string;
  run(): void;
}

export class PhoneItemCard {
  private card: HTMLElement | null = null;

  constructor(private readonly doc: Document = document) {}

  get isOpen(): boolean {
    return this.card !== null;
  }

  /**
   * `details` (`createItemDetails`'s tooltip) as the card, by `anchor` (the tapped slot) as an item tooltip is put, on the
   * layer of `anchor`'s window (so the window's own box does not cut it), with the close box and `buttons`.
   */
  show(details: HTMLElement, anchor: HTMLElement, buttons: readonly CardButton[]): void {
    this.hide();
    details.classList.add('phone-item-card');
    const close = this.doc.createElement('button');
    close.type = 'button';
    close.className = 'inventory-details-close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close item details');
    close.addEventListener('click', () => this.hide());
    details.append(close);
    for (const { action, label, run } of buttons) {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.dataset.itemAction = action;
      button.textContent = label;
      // the card goes first, as the bag's: the press may open a box (the count, the buy pad) where it stood
      button.addEventListener('click', () => { this.hide(); run(); });
      details.append(button);
    }
    (anchor.closest('.hud-window')?.parentElement ?? this.doc.body).append(details);
    positionItemDetails(details, anchor, this.doc);
    this.card = details;
    this.doc.addEventListener('pointerdown', this.onPress, true);
  }

  hide(): void {
    this.doc.removeEventListener('pointerdown', this.onPress, true);
    this.card?.remove();
    this.card = null;
  }

  /** A press off the card closes it (a tap on another slot then shows that one's). */
  private readonly onPress = (event: Event): void => {
    const target = event.target as Node | null;
    if (this.card !== null && target !== null && this.card.contains(target)) return;
    this.hide();
  };
}
