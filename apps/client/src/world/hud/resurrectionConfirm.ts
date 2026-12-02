// 2026-12-02 (resurrection-confirm, owner: "Can you check about assist ressurection? It seems like its not working"): the
// box an Assist's Resurrection opens on the dead player, `CWndResurrectionConfirm`. The World raises the dead player only on
// their Yes (RESURRECTION_OK); the browser had no box and never answered, so a web player was never raised.
//
//   resdata.inc APP_RESURRECTION          Resource/resdata.inc:22185-22231   "WndTile03.tga" tiled, 288 x 144, titled
//                                                                           "Resurrection Confirm Window"
//                                                                           (IDS_RESDATA_INC_002542); WIDC_STATIC1 22,18-250,38
//                                                                           and WIDC_STATIC2 78,40-186,60 (002544, 002546);
//                                                                           WIDC_BUTTON1 "ButtYes.tga" 44,68-116,88, WIDC_BUTTON2
//                                                                           "ButtNo.tga" 160,68-232,88
//   CWndResurrectionConfirm::Initialize     _Interface/WndField.cpp:12795-12799  WBS_MODAL
//   ::OnInitialUpdate                       WndField.cpp:12783-12794         the title bar's buttons hidden; across the middle,
//                                                                           70 px down (over the revive window)
//   ::OnChildNotify                         WndField.cpp:12814-12836         Yes: SendResurrectionOK; No (and the hidden close
//                                                                           button, 10000): SendResurrectionCancel; each closes it
//   CDPClient::OnResurrectionMessage        Neuz/DPClient.cpp:3346-3353       opens it, unless it is open
//   CDPClient::OnRevival, OnRevivalLodestar, OnRevivalLodelight  DPClient.cpp:3496-3544  the own revival closes it, no answer
//
// WBS_MODAL: while it is open nothing else takes a press or a key (`ModalBackdrop`); it stands over the revive window's
// backdrop, as it is put after it in the windows' layer. A world change takes it away with the HUD (WorldScreen's teardown).

import type { OwnEvent } from '../OwnState';
import type { UiArt } from './art';
import { ResWindow } from './resWindow';
import type { ResLayout } from './resWindow';
import type { ModalBackdrop } from './modal';

const WIDTH = 288;
/** `CPoint point( ( rectRoot.right - rectWindow.Width() ) / 2, 70 )` (WndField.cpp:12790-12793). */
const TOP = 70;

/** APP_RESURRECTION (resdata.inc:22185-22231) with its texts (resData.txt.txt). */
export const RESURRECTION_CONFIRM: ResLayout = {
  title: 'Resurrection Confirm Window', width: WIDTH, height: 144, modal: true,
  // m_wndTitleBar.SetVisible( FALSE ) (:12787): the caption is drawn, with no close button
  frame: { closeButton: false },
  controls: [
    { kind: 'static', id: 'WIDC_STATIC1', rect: [22, 18, 250, 38], text: 'Another player is trying to resurrect you.' },
    { kind: 'static', id: 'WIDC_STATIC2', rect: [78, 40, 186, 60], text: 'Do you want to be resurrected?' },
    { kind: 'button', id: 'WIDC_BUTTON2', rect: [160, 68, 232, 88], picture: 'ButtNo.tga', label: 'No', quarter: 72 },
    { kind: 'button', id: 'WIDC_BUTTON1', rect: [44, 68, 116, 88], picture: 'ButtYes.tga', label: 'Yes', quarter: 72 },
  ],
};

/**
 * The resurrection's confirm box. Its `element` (the modal backdrop with the window in it) goes in the windows' layer after
 * the revive window's; `play` opens it for the own `resurrectionAsked` and closes it, with no answer, for the own `revived`.
 * Yes calls `answer(true)` (RESURRECTION_OK), No `answer(false)` (RESURRECTION_CANCEL); each closes it, once.
 */
export class ResurrectionConfirm {
  readonly window: ResWindow;

  constructor(art: UiArt, private readonly answer: (yes: boolean) => void, doc: Document = document) {
    const window = new ResWindow(RESURRECTION_CONFIRM, art, doc);
    window.frame.element.classList.add('hud-resurrection-confirm');
    // a modal window: Escape never reaches it (CNeuzApp::MsgProc), and it is not one Escape may close
    window.frame.escapeCloses = false;
    window.button('WIDC_BUTTON1').addEventListener('click', () => this.reply(true));
    window.button('WIDC_BUTTON2').addEventListener('click', () => this.reply(false));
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

  /** `OnResurrectionMessage`: shows it across the middle of the layer, 70 px down, unless it is open. */
  open(): void {
    if (this.isOpen) return;
    const width = this.modal.layerWidth;
    this.window.open({ x: Math.max(0, Math.trunc((width - WIDTH) / 2)), y: TOP });
  }

  /** Closes it with no answer (the own revival, `OnRevival*`). */
  close(): void {
    this.window.close();
  }

  /** What the own events do to it: RESURRECTION_MESSAGE opens it, a revival of any kind closes it. */
  play(events: readonly OwnEvent[]): void {
    for (const event of events) {
      if (event.kind === 'resurrectionAsked') this.open();
      else if (event.kind === 'revived') this.close();
    }
  }

  /** Closes it, and takes it off its layer (the world is gone). */
  dispose(): void {
    this.window.dispose();
  }

  /** Yes or No: the answer once, and the box closes (`Destroy()`, :12818-12831). */
  private reply(yes: boolean): void {
    if (!this.isOpen) return;
    this.window.close();
    this.answer(yes);
  }
}
