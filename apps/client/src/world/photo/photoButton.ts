// custom (owner 2026-12-25, Photo Mode): the Photo Mode button, a FlyffWeb control with no Neuz counterpart. It sits with
// the window shortcuts at the top right (`.hud-mobile-tools`, hud/mobileTools.ts), in the third row beside the full screen
// button, on the desktop and the phone, and looks as they do: FlyffWeb's own icon (scripts/drawWindowIcons.ts,
// hud/ownIcons.ts), a camera. Under the mouse it shows the shortcuts' tooltip.

import type { UiArt } from '../hud/art';
import { createTooltip, positionItemDetails } from '../hud/itemDetails';
import type { TooltipLine } from '../items/itemTooltip';

/** The icon's UI key (frameless, as the shortcuts'). */
export const PHOTO_ICON = 'ui/bare/icon_photo.png';
/** The button's name, which is its tooltip too. */
export const PHOTO_LABEL = 'Photo Mode';

export class PhotoButton {
  readonly element: HTMLButtonElement;
  private tip: HTMLElement | null = null;

  constructor(private readonly art: UiArt, private readonly doc: Document, onPress: () => void) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-photo';
    button.dataset.icon = '';
    button.setAttribute('aria-label', PHOTO_LABEL);
    const icon = doc.createElement('span');
    icon.className = 'hud-mobile-tool-icon';
    icon.setAttribute('aria-hidden', 'true');
    const url = art.url(PHOTO_ICON);
    icon.style.backgroundImage = url === '' ? 'none' : `url(${JSON.stringify(url)})`;
    button.append(icon);
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') this.showTip(); });
    button.addEventListener('pointerleave', () => this.hideTip());
    button.addEventListener('pointerdown', () => this.hideTip());
    button.addEventListener('click', () => {
      this.hideTip();
      button.blur();
      onPress();
    });
    this.element = button;
  }

  dispose(): void {
    this.hideTip();
    this.element.remove();
  }

  /** The shortcuts' tooltip (mobileTools.ts `showTip`): the button's name in black. */
  private showTip(): void {
    this.hideTip();
    const lines: TooltipLine[] = [[{ text: PHOTO_LABEL, color: 0x000000 }]];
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
