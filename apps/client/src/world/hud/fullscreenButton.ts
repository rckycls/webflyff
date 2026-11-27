// custom (owner 2026-11-27: "can we do a full screen button?"): the full screen button, a FlyffWeb control with no Neuz
// counterpart (Neuz's full screen is a start-up setting). It sits with the window shortcuts at the top right
// (`.hud-mobile-tools`, mobileTools.ts), in a third row under the first of them (Character), on the desktop and the
// phone, and looks as they do: FlyffWeb's own icon (scripts/drawWindowIcons.ts, ownIcons.ts), four corners pointing
// out, or in while the page is in full screen. Under the mouse it shows the shortcuts' tooltip. What a press does is
// ../../fullscreen.ts's.
// 2026-11-27 (owner, "Yes, add it": an iPhone home-screen mode): an iPhone has no full screen for a page; there the
// press tells how to add the game to the Home Screen (`homeScreenHint`), whose app opens without Safari's bars. In such
// an app (any phone's) the button is not shown: there are no bars to take away.

import {
  canFullscreen, isFullscreen, isHomeScreenApp, needsHomeScreen, toggleFullscreen, watchFullscreen,
} from '../../fullscreen';
import type { UiArt } from './art';
import { createTooltip, positionItemDetails } from './itemDetails';
import type { TooltipLine } from '../items/itemTooltip';

/** The icons' UI keys (frameless, as the shortcuts'): out of full screen, and in it. */
export const FULLSCREEN_ICON = 'ui/bare/icon_fullscreen.png';
export const FULLSCREEN_EXIT_ICON = 'ui/bare/icon_fullscreenexit.png';

/** The button's names, which are its tooltip too: out of full screen, and in it. */
export const FULLSCREEN_LABEL = 'Full Screen';
export const FULLSCREEN_EXIT_LABEL = 'Exit Full Screen';

/** What an iPhone's press shows, in the game's message box (256 x 144: three lines). */
export const HOME_SCREEN_HINT = 'Full screen on iPhone: tap Share (or ••• then Share), then Add to Home Screen, '
  + 'and play from the new icon.';

/** What the button does here: the browser's full screen, the iPhone's hint, or nothing (no button). */
export type FullscreenMode = 'fullscreen' | 'homeScreen' | 'none';

/** The button's mode on this page. */
export function fullscreenMode(doc: Document): FullscreenMode {
  const view = doc.defaultView;
  if (view !== null && isHomeScreenApp(view)) return 'none';
  if (canFullscreen(doc)) return 'fullscreen';
  return needsHomeScreen(doc) ? 'homeScreen' : 'none';
}

export interface FullscreenButtonOptions {
  /** Whether the page is played by touch (the landscape lock) or on a PC (Esc held), asked at each press. */
  touch: () => boolean;
  /** Shows `HOME_SCREEN_HINT` (the world's message box). */
  homeScreenHint: (text: string) => void;
}

export class FullscreenButton {
  readonly element: HTMLButtonElement;
  readonly mode: FullscreenMode;
  private readonly icon: HTMLElement;
  private tip: HTMLElement | null = null;
  private readonly stopWatching: () => void;
  /** Both icons, loaded at once: the other one, fetched only at the press, left the button blank a moment. */
  private readonly preloaded: HTMLImageElement[];

  constructor(private readonly art: UiArt, private readonly doc: Document, options: FullscreenButtonOptions) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-fullscreen';
    button.dataset.icon = '';
    const icon = doc.createElement('span');
    icon.className = 'hud-mobile-tool-icon';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    this.mode = fullscreenMode(doc);
    button.hidden = this.mode === 'none';
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') this.showTip(); });
    button.addEventListener('pointerleave', () => this.hideTip());
    button.addEventListener('pointerdown', () => this.hideTip());
    // (a second finger's tap, while the first walks, clicks it too: secondFingerTaps.ts)
    button.addEventListener('click', () => {
      this.hideTip();
      button.blur();
      if (this.mode === 'homeScreen') options.homeScreenHint(HOME_SCREEN_HINT);
      else if (this.mode === 'fullscreen') void toggleFullscreen(doc, options.touch());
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
