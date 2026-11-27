// custom (owner 2026-11-27: "can we do a full screen button?"): the full screen button, a FlyffWeb control with no Neuz
// counterpart (Neuz's full screen is a start-up setting). It sits with the window shortcuts at the top right
// (`.hud-mobile-tools`, mobileTools.ts), in a third row under the first of them (Character), on the desktop and the
// phone, and looks as they do: FlyffWeb's own icon (scripts/drawWindowIcons.ts, ownIcons.ts), four corners pointing out, or in while the page
// is in full screen. Under the mouse it shows the shortcuts' tooltip. What a press does is ../../fullscreen.ts's; a
// browser that cannot (iPhone Safari) gets no button.

import { canFullscreen, isFullscreen, toggleFullscreen, watchFullscreen } from '../../fullscreen';
import type { UiArt } from './art';
import { createTooltip, positionItemDetails } from './itemDetails';
import type { TooltipLine } from '../items/itemTooltip';

/** The icons' UI keys (frameless, as the shortcuts'): out of full screen, and in it. */
export const FULLSCREEN_ICON = 'ui/bare/icon_fullscreen.png';
export const FULLSCREEN_EXIT_ICON = 'ui/bare/icon_fullscreenexit.png';

/** The button's names, which are its tooltip too: out of full screen, and in it. */
export const FULLSCREEN_LABEL = 'Full Screen';
export const FULLSCREEN_EXIT_LABEL = 'Exit Full Screen';

export class FullscreenButton {
  readonly element: HTMLButtonElement;
  private readonly icon: HTMLElement;
  private tip: HTMLElement | null = null;
  private readonly stopWatching: () => void;
  /** Both icons, loaded at once: the other one, fetched only at the press, left the button blank a moment. */
  private readonly preloaded: HTMLImageElement[];

  /** `touch` says whether the page is played by touch (the landscape lock) or on a PC (Esc held), asked at each press. */
  constructor(private readonly art: UiArt, private readonly doc: Document, private readonly touch: () => boolean) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-fullscreen';
    button.dataset.icon = '';
    const icon = doc.createElement('span');
    icon.className = 'hud-mobile-tool-icon';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    button.hidden = !canFullscreen(doc);
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') this.showTip(); });
    button.addEventListener('pointerleave', () => this.hideTip());
    button.addEventListener('pointerdown', () => this.hideTip());
    // (a second finger's tap, while the first walks, clicks it too: secondFingerTaps.ts)
    button.addEventListener('click', () => {
      this.hideTip();
      button.blur();
      void toggleFullscreen(doc, this.touch());
    });
    this.element = button;
    this.icon = icon;
    this.preloaded = [FULLSCREEN_ICON, FULLSCREEN_EXIT_ICON].map((key) => art.url(key)).filter((url) => url !== '')
      .map((url) => {
        const image = doc.createElement('img');
        image.src = url;
        return image;
      });
    this.refresh();
    this.stopWatching = watchFullscreen(doc, () => {
      this.refresh();
      if (this.tip !== null) this.showTip();
    });
  }

  dispose(): void {
    this.hideTip();
    this.stopWatching();
    this.element.remove();
  }

  /** The icon and the name of the page's state: in full screen, the corners pointing in and "Exit Full Screen". */
  private refresh(): void {
    const full = isFullscreen(this.doc);
    const label = full ? FULLSCREEN_EXIT_LABEL : FULLSCREEN_LABEL;
    this.element.setAttribute('aria-label', label);
    const url = this.art.url(full ? FULLSCREEN_EXIT_ICON : FULLSCREEN_ICON);
    this.icon.style.backgroundImage = url === '' ? 'none' : `url(${JSON.stringify(url)})`;
  }

  /** The shortcuts' tooltip (mobileTools.ts `showTip`): the button's name in black. */
  private showTip(): void {
    this.hideTip();
    const lines: TooltipLine[] = [[{ text: this.element.getAttribute('aria-label') ?? FULLSCREEN_LABEL, color: 0x000000 }]];
    const tip = createTooltip(this.doc, this.art, lines);
    tip.classList.add('hud-taskbar-tooltip', 'hud-shortcut-tooltip');
    this.doc.body.append(tip);
    positionItemDetails(tip, this.element, this.doc);
    this.tip = tip;
  }

  private hideTip(): void {
    this.tip?.remove();
    this.tip = null;
  }
}
