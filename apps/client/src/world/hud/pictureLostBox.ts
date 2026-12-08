// 2026-12-09 (white-screen): the box `PictureWatch` opens when the world has gone undrawn too long (pictureWatch.ts):
// Neuz's message box picture, as the dropped world's box (dropBox.ts), with the reason, **Reload** and **Later**. Not
// Neuz's: a lost WebGL context is the web's. Modal; no close button, Escape does not close it: the player chooses.

import type { UiArt } from './art';
import { place } from './button';
import { WindowFrame } from './frame';
import { ModalBackdrop } from './modal';

/** `APP_MESSAGEBOX "WndMessagebox.tga" 0 256 144` (resdata.inc:24534), as the dropped world's box. */
const WIDTH = 256;
const HEIGHT = 144;
/** `IDS_RESDATA_INC_003100`: the message box's title. */
const TITLE = 'Message Box';
const CLIENT_WIDTH = WIDTH - 4 - 8;
const CLIENT_HEIGHT = HEIGHT - 22 - 10;
const BUTTON_WIDTH = 104;
const BUTTON_HEIGHT = 22;
/** As the dropped world's box: 70 px from the top. */
const TOP = 70;

export class PictureLostBox {
  readonly frame: WindowFrame;
  readonly modal: ModalBackdrop;
  onReload: () => void = () => {};
  onLater: () => void = () => {};
  private readonly text: HTMLElement;

  constructor(art: UiArt, text: string, doc: Document = document) {
    const frame = new WindowFrame(TITLE, art, { width: WIDTH, height: HEIGHT, texture: 'WndMessagebox.tga', closeButton: false }, doc);
    frame.escapeCloses = false;
    // its own class: the dropped world's box is found by `.hud-dropbox`, and this one stays on the page, hidden
    frame.element.classList.add('hud-picture-lost');
    this.text = doc.createElement('div');
    this.text.className = 'hud-dropbox-text';
    this.text.setAttribute('role', 'alert');
    this.text.textContent = text;
    place(this.text, { left: 10, top: 10, width: CLIENT_WIDTH - 20, height: CLIENT_HEIGHT - 45 });
    const button = (key: string, label: string, left: number, press: () => void): HTMLButtonElement => {
      const element = doc.createElement('button');
      element.type = 'button';
      element.className = 'hud-dropbox-button';
      element.dataset.button = key;
      element.textContent = label;
      place(element, { left, top: CLIENT_HEIGHT - 32, width: BUTTON_WIDTH, height: BUTTON_HEIGHT });
      element.addEventListener('click', press);
      return element;
    };
    const middle = CLIENT_WIDTH / 2;
    const reload = button('reload', 'Reload', middle - BUTTON_WIDTH - 6, () => this.onReload());
    const later = button('later', 'Later', middle + 6, () => this.onLater());
    frame.body.append(this.text, reload, later);
    this.frame = frame;
    this.modal = new ModalBackdrop(frame, doc);
  }

  /** The modal backdrop with the box in it: what goes in the windows' layer. */
  get element(): HTMLElement {
    return this.modal.element;
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** Opens it at the middle of a layer `layerWidth` px wide, unless it is open. */
  show(layerWidth: number): void {
    if (this.frame.isOpen) return;
    this.modal.show();
    this.frame.open({ x: Math.max(0, Math.trunc((layerWidth - WIDTH) / 2)), y: TOP });
  }

  /** Closes it and gives the page its keys back (the backdrop held them). */
  hide(): void {
    if (this.frame.isOpen) this.frame.close();
    this.modal.hide();
  }

  /** Closes it and takes it off its layer. */
  dispose(): void {
    this.hide();
    this.element.remove();
  }
}
