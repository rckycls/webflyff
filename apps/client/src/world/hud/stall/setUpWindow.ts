// custom (owner 2026-12-16, vendor-stall): "Set up stall": what it takes (the items, the VIP's slots and hours), the look to
// stand as (the character, or a stall keeper item of the bag, which is not used up) and the question before it is sent.
// 2026-12-19 (owner, stall-look): bigger, the about in a panel, the looks under a section title, the game's buttons.

import type { UiArt } from '../art';
import { WindowFrame } from '../frame';
import { stallButton, stallCancel } from './stallButtons';

export interface StallChoice {
  /** 0: the character's own look; else the stall keeper item's id. */
  item: number;
  name: string;
  icon: string | null;
}

export class SetUpStallWindow {
  readonly frame: WindowFrame;
  readonly element: HTMLElement;
  private readonly about: HTMLElement;
  private readonly looks: HTMLElement;
  private chosen = 0;
  private submit: (avatarItem: number) => void = () => {};

  constructor(private readonly art: UiArt, private readonly doc: Document = document) {
    const frame = new WindowFrame('Set up Stall', art, { width: 440, height: 380, mobileScale: 1, fitWhole: true }, doc);
    this.frame = frame;
    this.element = frame.element;
    frame.body.classList.add('stall-setup');
    this.about = doc.createElement('p');
    this.about.className = 'stall-about-box';
    const title = doc.createElement('p');
    title.className = 'stall-section';
    title.textContent = 'Stall keeper';
    this.looks = doc.createElement('div');
    this.looks.className = 'stall-looks';
    this.looks.setAttribute('role', 'group');
    this.looks.setAttribute('aria-label', 'Stall keeper');
    const buttons = doc.createElement('div');
    buttons.className = 'stall-buttons';
    buttons.append(
      stallButton(doc, art, 'Set up', () => { this.close(); this.submit(this.chosen); }, 'ok'),
      stallCancel(doc, art, () => this.close()),
    );
    frame.body.append(this.about, title, this.looks, buttons);
    frame.element.classList.add('hud-stall-setup');
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  open(about: string, choices: readonly StallChoice[], submit: (avatarItem: number) => void): void {
    this.submit = submit;
    this.about.textContent = about;
    this.chosen = 0;
    this.looks.replaceChildren(...choices.map((choice) => {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.dataset.look = String(choice.item);
      button.setAttribute('aria-pressed', String(choice.item === this.chosen));
      const icon = this.doc.createElement('span');
      icon.className = 'stall-slot';
      if (choice.icon !== null) {
        const image = this.doc.createElement('img');
        image.src = this.art.url(choice.icon);
        image.alt = '';
        icon.append(image);
      }
      button.append(icon);
      const name = this.doc.createElement('span');
      name.textContent = choice.name;
      button.append(name);
      button.addEventListener('click', () => {
        this.chosen = choice.item;
        for (const other of this.looks.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
      });
      return button;
    }));
    this.frame.open('center');
  }

  close(): void {
    this.frame.close();
  }
}
