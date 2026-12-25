// custom (owner 2026-12-25, Photo Mode): Photo Mode's toolbar, along the bottom of the screen: Capture, the six views, the
// zoom, Reset, the three switches and Exit, each an icon with its name small and bold under it (owner 2026-12-15: icons,
// not wide name rows); a line over it for "Picture saved."; and the white flash of a Capture. All of it is the page's, over
// the game's canvas: the picture is the canvas alone (photoCapture.ts), so none of it can be in one.

import { photoIcon } from './photoIcons';
import type { PhotoIcon } from './photoIcons';
import type { PhotoOption, PhotoOptions } from './photoMode';
import type { PhotoView } from './photoViews';

export interface PhotoBarActions {
  capture(): void;
  view(view: PhotoView): void;
  zoom(direction: 1 | -1): void;
  reset(): void;
  toggle(option: PhotoOption): void;
  exit(): void;
}

/** The view buttons, in their order: the name under the icon (also the button's label). */
const VIEWS: ReadonlyArray<{ view: PhotoView; name: string }> = [
  { view: 'front', name: 'Front' },
  { view: 'back', name: 'Back' },
  { view: 'left', name: 'Left' },
  { view: 'right', name: 'Right' },
  { view: 'drone', name: 'Drone' },
  { view: 'default', name: 'Default' },
];

/** The switches: the name under the icon, and the button's label. */
const SWITCHES: ReadonlyArray<{ option: PhotoOption; name: string; label: string }> = [
  { option: 'players', name: 'Players', label: 'Players' },
  { option: 'names', name: 'Names', label: 'Names' },
  { option: 'watermark', name: 'Mark', label: 'Watermark' },
];

/** How long the line over the toolbar stays. */
const LINE_MS = 2500;

export class PhotoBar {
  /** The toolbar and its line; hidden while Photo Mode is off. */
  readonly element: HTMLElement;
  /** The flash, over the whole screen. */
  readonly flashElement: HTMLElement;
  private readonly line: HTMLElement;
  private readonly captureButton: HTMLButtonElement;
  private readonly switches = new Map<PhotoOption, HTMLButtonElement>();
  private lineTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly doc: Document, actions: PhotoBarActions, options: Readonly<PhotoOptions>) {
    const root = doc.createElement('div');
    root.className = 'photo-bar';
    root.hidden = true;
    const line = doc.createElement('div');
    line.className = 'photo-line';
    line.setAttribute('role', 'status');
    line.hidden = true;
    const bar = doc.createElement('div');
    bar.className = 'photo-tools';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Photo Mode');

    this.captureButton = this.button('capture', 'Capture', 'Capture', () => actions.capture());
    this.captureButton.classList.add('photo-capture');
    const group = (...buttons: HTMLElement[]): HTMLElement => {
      const element = doc.createElement('div');
      element.className = 'photo-group';
      element.append(...buttons);
      return element;
    };
    bar.append(
      group(this.captureButton),
      group(...VIEWS.map(({ view, name }) => this.button(view, name, name, () => actions.view(view)))),
      group(
        this.button('zoomIn', 'Zoom +', 'Zoom In', () => actions.zoom(1)),
        this.button('zoomOut', 'Zoom -', 'Zoom Out', () => actions.zoom(-1)),
        this.button('reset', 'Reset', 'Reset', () => actions.reset()),
      ),
      group(...SWITCHES.map(({ option, name, label }) => {
        const button = this.button(option, name, label, () => actions.toggle(option));
        button.classList.add('photo-switch');
        this.switches.set(option, button);
        return button;
      })),
      group(this.button('exit', 'Exit', 'Exit', () => actions.exit())),
    );
    root.append(line, bar);
    this.element = root;
    this.line = line;
    for (const { option } of SWITCHES) this.setOption(option, options[option]);

    const flash = doc.createElement('div');
    flash.className = 'photo-flash';
    flash.setAttribute('aria-hidden', 'true');
    flash.hidden = true;
    flash.addEventListener('animationend', () => { flash.hidden = true; });
    this.flashElement = flash;
  }

  private button(icon: PhotoIcon, name: string, label: string, run: () => void): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    const text = this.doc.createElement('span');
    text.className = 'photo-name';
    text.textContent = name;
    button.append(photoIcon(this.doc, icon), text);
    button.addEventListener('click', () => {
      // the keys stay the game's (Esc leaves): the button does not keep the focus
      button.blur();
      run();
    });
    return button;
  }

  /** Shows or hides the toolbar (Photo Mode on or off); hidden, its line and the flash go too. */
  show(on: boolean): void {
    this.element.hidden = !on;
    if (!on) {
      clearTimeout(this.lineTimer);
      this.line.hidden = true;
      this.flashElement.hidden = true;
    }
  }

  /** A switch's state: pressed while what it names is shown. */
  setOption(option: PhotoOption, on: boolean): void {
    this.switches.get(option)?.setAttribute('aria-pressed', String(on));
  }

  /** Capture locked (a picture is being made or saved) or free. */
  setBusy(on: boolean): void {
    this.captureButton.disabled = on;
  }

  /** A short white flash over the screen. */
  flash(): void {
    this.flashElement.hidden = true;
    // (asked for anew: a hidden element's animation starts again when it shows)
    void this.flashElement.offsetWidth;
    this.flashElement.hidden = false;
  }

  /** A line over the toolbar, for a moment. */
  say(text: string): void {
    clearTimeout(this.lineTimer);
    this.line.textContent = text;
    this.line.hidden = text === '';
    if (text !== '') this.lineTimer = setTimeout(() => { this.line.hidden = true; }, LINE_MS);
  }

  dispose(): void {
    clearTimeout(this.lineTimer);
    this.element.remove();
    this.flashElement.remove();
  }
}
