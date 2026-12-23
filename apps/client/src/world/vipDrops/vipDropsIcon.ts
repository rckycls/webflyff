// custom (owner 2026-12-23, VIP Drops): the gift icon on the screen while items wait to be claimed, with how many; a press
// opens the VIP Drops window. A FlyffWeb control with no Neuz counterpart. WorldScreen puts it under the Navigator, below
// the Quiz Event and Hide and Seek badges while those show, or at the top right while the Navigator is closed; its look is
// style.css's `.hud-drops-icon`.

import type { UiArt } from '../hud/art';

export class VipDropsIcon {
  readonly element: HTMLButtonElement;
  private readonly number: HTMLElement;
  private count = 0;

  constructor(art: UiArt, press: () => void, doc: Document = document) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-drops-icon';
    button.hidden = true;
    const picture = doc.createElement('img');
    picture.src = art.url('ui/bare/icon_vipdrops.png');
    picture.alt = '';
    picture.draggable = false;
    this.number = doc.createElement('small');
    button.append(picture, this.number);
    button.addEventListener('click', () => { press(); button.blur(); });
    // no browser menu on a right-click or a phone's long press
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    this.element = button;
  }

  set(count: number): void {
    if (count === this.count) return;
    this.count = count;
    this.element.hidden = count === 0;
    this.number.textContent = String(count);
    this.element.title = `VIP Drops: ${count} to claim`;
    this.element.setAttribute('aria-label', this.element.title);
  }
}
