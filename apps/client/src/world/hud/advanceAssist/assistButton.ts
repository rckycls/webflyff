// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). The HUD's Assist icon beside Auto
// Play's: the party picture (Icon_Troupe), a slow blue glow turning round it while the Assist is logged in; hidden while it
// is not. A click (a tap) opens the Advance Assist window, or closes it; closing the window never stops the Assist.
// custom (owner 2026-12-08, "New icon for Advance Assist System"): Advance Assist 3: its own icon, drawn big
// (scripts/drawWindowIcons.ts, icons/big/), the glow kept.

import type { UiArt } from '../art';
import advanceAssistIcon from '../../../icons/big/icon_advanceassist.png';

/** What the icon reads of the Assist. */
export interface AssistButtonModel {
  readonly status: 'off' | 'connecting' | 'picking' | 'connected' | 'reconnecting';
}

export class AssistButton {
  readonly element: HTMLButtonElement;
  private shown = '';

  /** `toggleWindow` opens the Advance Assist window, or closes it while it is open. */
  constructor(_art: UiArt, private readonly model: () => AssistButtonModel | undefined, toggleWindow: () => void,
    doc: Document = document) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-assist-button';
    button.setAttribute('aria-label', 'Advance Assist');
    const icon = doc.createElement('span');
    icon.className = 'hud-assist-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.backgroundImage = `url(${JSON.stringify(advanceAssistIcon)})`;
    button.append(icon);
    button.addEventListener('click', () => { toggleWindow(); button.blur(); });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.hidden = true;
    this.element = button;
    this.refresh();
  }

  /** Shown while the Assist is logged in (or getting back in after a drop); each frame, only a change is drawn. */
  refresh(): void {
    const status = this.model()?.status ?? 'off';
    if (status === this.shown) return;
    this.shown = status;
    const on = status === 'connected' || status === 'reconnecting';
    this.element.hidden = !on;
    this.element.dataset.state = status;
    this.element.title = status === 'reconnecting' ? 'Advance Assist: getting back in' : 'Advance Assist';
  }
}
