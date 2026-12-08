// custom (owner 2026-12-08, "Using Advance Assist should cost 100K penya per minute, add disclaimer before login"):
// Advance Assist 3. The Yes/No box every Log in of the Advance Assist window opens first (the form's and "Log in as
// <account>"): what the Assist costs and whose penya pays (advanceAssist.ts `assistCostText`; since owner 2026-12-08,
// "Advance assist cost: Non vip 100k per minute / Vip 1 80k / Vip 2 60k / Vip 3 40k / Vip 4 free", the main's own minute
// price only, free for VIP 4). Yes logs in; No, or nothing,
// logs in nothing. A V15 message box: a tiled text box over ButtYes.tga / ButtNo.tga (as APP_RESURRECTION's), modal (no
// press or key reaches anything else while it is open), no close button, and Escape never closes it.

import type { UiArt } from '../art';
import type { ModalBackdrop } from '../modal';
import { ResWindow } from '../resWindow';
import type { ResLayout } from '../resWindow';

const WIDTH = 320;
/** As the resurrection's box: across the middle, 70 px down. */
const TOP = 70;

export const ASSIST_COST_CONFIRM: ResLayout = {
  title: 'Advance Assist', width: WIDTH, height: 196, modal: true,
  frame: { closeButton: false },
  controls: [
    { kind: 'text', id: 'WIDC_TEXT1', rect: [14, 12, 306, 136], tile: 'WndEditTile00.tga' },
    { kind: 'button', id: 'WIDC_NO', rect: [186, 146, 258, 166], picture: 'ButtNo.tga', label: 'No', quarter: 72 },
    { kind: 'button', id: 'WIDC_YES', rect: [62, 146, 134, 166], picture: 'ButtYes.tga', label: 'Yes', quarter: 72 },
  ],
};

export class AssistCostConfirm {
  readonly window: ResWindow;
  private onYes: (() => void) | null = null;

  constructor(art: UiArt, doc: Document = document) {
    const window = new ResWindow(ASSIST_COST_CONFIRM, art, doc);
    window.frame.element.classList.add('hud-assist-cost-confirm');
    window.frame.escapeCloses = false;
    window.button('WIDC_YES').addEventListener('click', () => this.reply(true));
    window.button('WIDC_NO').addEventListener('click', () => this.reply(false));
    this.window = window;
  }

  /** The modal backdrop with the window in it: what goes in the windows' layer. */
  get element(): HTMLElement {
    return this.window.element;
  }

  get modal(): ModalBackdrop {
    return this.window.modal!;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** Shows `text`; Yes runs `yes` once. A box already open is asked again with the newest. */
  ask(text: string, yes: () => void): void {
    this.onYes = yes;
    this.window.setText('WIDC_TEXT1', text);
    if (this.isOpen) return;
    this.window.open({ x: Math.max(0, Math.trunc((this.modal.layerWidth - WIDTH) / 2)), y: TOP });
  }

  /** Closes it with no answer: nothing logs in. */
  close(): void {
    this.onYes = null;
    this.window.close();
  }

  dispose(): void {
    this.onYes = null;
    this.window.dispose();
  }

  private reply(yes: boolean): void {
    if (!this.isOpen) return;
    const run = this.onYes;
    this.onYes = null;
    this.window.close();
    if (yes) run?.();
  }
}
