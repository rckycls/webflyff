// Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md): the Invite Friends window, from
// the Start menu's Events folder. It is no window of Neuz's; it is built like the Vote window (the V15 tiled frame, the
// edit tile as the link's box, the silver word buttons). What it does is invite/inviteFlow.ts; this is its look:
//
//   the heading   "Invite your friends!" and what each side gets
//   the link      the account's invite link in a read-only box, and Copy
//   the share     four buttons in a row, each network's picture with its name small and bold below (owner: icons over names)
//   the week      the weekly share reward: open, or claimed until Monday
//   the welcome   only for an invited account that has not taken it: its gift and Claim
//   the counts    friends invited, friends who reached the level, rewards this week of 5, and Claim
//   the note      what the last press did, or why the window has nothing to show
//   the button    Close
//
// The phone: the same window with finger-sized buttons over the open bag (style.css, `.hud-invite`).

import { INVITE_TEXTS, InviteFlow } from '../../invite/inviteFlow';
import type { InviteFlowHost, InviteView } from '../../invite/inviteFlow';
import { SHARE_NETWORKS } from '../../invite/inviteShare';
import type { ShareNetwork } from '../../invite/inviteShare';
import type { UiArt } from '../hud/art';
import { textButton } from '../hud/numpad';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { shareIcon } from '../../invite/inviteIcons';

const EDIT = 'WndEditTile00.tga';

export const INVITE_WINDOW_TEXTS = {
  heading: 'Invite your friends!',
  intro: 'A friend who joins by your link gets an APT Capsule (1h). You get an APT Capsule (2h) when they reach level 100.',
  welcome: 'Welcome gift: APT Capsule (1h)',
  loading: 'Loading...',
} as const;

export const INVITE_LAYOUT: ResLayout = {
  title: 'Invite Friends',
  width: 400,
  height: 338,
  controls: [
    { kind: 'custom', id: 'WIDC_HEAD', rect: [8, 6, 384, 22] },
    { kind: 'custom', id: 'WIDC_INTRO', rect: [8, 23, 384, 53] },
    { kind: 'edit', id: 'WIDC_LINK', rect: [8, 58, 318, 78], tile: EDIT, maxLength: 128 },
    // the rows with a word button are 28 high: the phone's finger-sized buttons (style.css) fit them
    { kind: 'custom', id: 'WIDC_COPY', rect: [324, 54, 384, 82] },
    { kind: 'custom', id: 'WIDC_SHARE', rect: [8, 84, 384, 130] },
    { kind: 'custom', id: 'WIDC_SHARELINE', rect: [8, 131, 384, 146] },
    { kind: 'custom', id: 'WIDC_WELCOME', rect: [8, 147, 384, 175] },
    { kind: 'custom', id: 'WIDC_COUNTS', rect: [8, 176, 384, 206] },
    { kind: 'custom', id: 'WIDC_WEEK', rect: [8, 207, 384, 235] },
    { kind: 'custom', id: 'WIDC_NOTE', rect: [8, 236, 384, 266] },
    { kind: 'custom', id: 'WIDC_BUTTONS', rect: [8, 267, 384, 295] },
  ],
};

export class InviteWindow {
  readonly window: ResWindow;
  private readonly flow: InviteFlow;
  private readonly link: HTMLInputElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly shareButtons: HTMLButtonElement[] = [];
  private readonly shareLine: HTMLElement;
  private readonly welcomeButton: HTMLButtonElement;
  private readonly invited: HTMLElement;
  private readonly reached: HTMLElement;
  private readonly week: HTMLElement;
  private readonly friendButton: HTMLButtonElement;
  private readonly note: HTMLElement;

  constructor(host: InviteFlowHost, art: UiArt, private readonly doc: Document = document) {
    const window = new ResWindow(INVITE_LAYOUT, art, doc);
    // the Vote window's look (its word buttons, hidden rows and selectable input), and its own on top
    window.frame.element.classList.add('hud-vote', 'hud-invite');
    // above the phone's open bag, as the other windows a Start menu line opens
    window.frame.overBag = true;
    this.window = window;

    const head = window.control('WIDC_HEAD');
    head.classList.add('vote-head');
    head.textContent = INVITE_WINDOW_TEXTS.heading;
    const intro = window.control('WIDC_INTRO');
    intro.classList.add('vote-intro');
    intro.textContent = INVITE_WINDOW_TEXTS.intro;

    this.link = window.input('WIDC_LINK');
    this.link.readOnly = true;
    this.link.setAttribute('aria-label', 'Your invite link');
    this.link.addEventListener('focus', () => this.link.select());
    this.copyButton = this.word('Copy', 'copy', () => void this.flow.copyLink());
    window.control('WIDC_COPY').append(this.copyButton);

    const share = window.control('WIDC_SHARE');
    share.classList.add('invite-share');
    for (const network of SHARE_NETWORKS) {
      const button = this.shareButton(network.id, network.name);
      this.shareButtons.push(button);
      share.append(button);
    }

    this.shareLine = window.control('WIDC_SHARELINE');
    this.shareLine.classList.add('invite-line');
    const welcome = window.control('WIDC_WELCOME');
    welcome.classList.add('invite-row');
    this.welcomeButton = this.word('Claim', 'claim-welcome', () => void this.flow.claim('welcome'));
    welcome.append(this.text(INVITE_WINDOW_TEXTS.welcome, 'invite-row-text'), this.welcomeButton);

    const counts = window.control('WIDC_COUNTS');
    counts.classList.add('invite-counts');
    this.invited = this.text('', 'invite-count');
    this.reached = this.text('', 'invite-count');
    counts.append(this.invited, this.reached);
    const week = window.control('WIDC_WEEK');
    week.classList.add('invite-row');
    this.week = this.text('', 'invite-row-text');
    this.friendButton = this.word('Claim', 'claim-friend', () => void this.flow.claim('friend'));
    week.append(this.week, this.friendButton);

    this.note = window.control('WIDC_NOTE');
    this.note.classList.add('invite-note');
    this.note.setAttribute('role', 'status');
    this.note.setAttribute('aria-live', 'polite');
    window.control('WIDC_BUTTONS').append(this.word('Close', 'close', () => this.close()));

    this.flow = new InviteFlow(host, (view) => this.render(view));
    this.render(this.flow.view());
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** What goes in the windows' layer. */
  get element(): HTMLElement {
    return this.window.element;
  }

  open(): void {
    this.window.open();
    void this.flow.load();
  }

  /** The Start menu line: open it, or close it when it is open. */
  toggle(): void {
    if (this.window.isOpen) this.close();
    else this.open();
  }

  close(): void {
    this.window.close();
  }

  dispose(): void {
    this.window.dispose();
  }

  private word(label: string, name: string, press: () => void): HTMLButtonElement {
    const button = textButton(this.doc, label, press, name, 'invite');
    button.classList.add('auto-word');
    return button;
  }

  private text(words: string, className: string): HTMLElement {
    const element = this.doc.createElement('div');
    element.className = className;
    element.textContent = words;
    return element;
  }

  /** A network's button: its picture, and its name small and bold below. The click itself opens the tab (no wait before it). */
  private shareButton(network: ShareNetwork, name: string): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'invite-share-button';
    button.dataset.share = network;
    button.title = network === 'tiktok' ? 'Copy the link and a caption for TikTok' : `Share on ${name}`;
    button.append(shareIcon(this.doc, network), this.text(name, 'invite-share-name'));
    button.addEventListener('click', () => { void this.flow.share(network); button.blur(); });
    return button;
  }

  private render(view: InviteView): void {
    const status = view.status !== null && view.status.on ? view.status : null;
    const active = view.step === 'shown' && status !== null;
    this.link.value = view.link;
    this.copyButton.disabled = !active;
    for (const button of this.shareButtons) button.disabled = !active;
    this.shareLine.textContent = status === null ? '' : status.shareClaimed ? INVITE_TEXTS.shareDone : INVITE_TEXTS.shareOpen;
    this.shareLine.dataset.state = status?.shareClaimed === true ? 'done' : 'open';
    this.window.control('WIDC_WELCOME').hidden = status?.welcome !== 'open';
    this.welcomeButton.disabled = !active || status.welcome !== 'open';
    this.invited.textContent = status === null ? '' : `Friends invited: ${status.invited}`;
    this.reached.textContent = status === null ? '' : `Reached level ${status.level}: ${status.reached}`;
    this.week.textContent = status === null ? '' : `Rewards this week: ${status.paidThisWeek} of ${status.perWeek}`;
    this.window.control('WIDC_WEEK').hidden = status === null;
    this.friendButton.disabled = !active || status.claimable <= 0;
    this.note.dataset.step = view.step;
    this.note.textContent = view.step === 'loading' ? INVITE_WINDOW_TEXTS.loading : view.note;
  }
}
