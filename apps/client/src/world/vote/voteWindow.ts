// custom (owner 2026-11-26, GTOP100 daily vote; docs/2026-11-26-gtop-vote.md): the Vote window, from the Start menu's
// Extras folder, and by itself once per log-in while no vote was made yet (popUpIfDue). It is no window of Neuz's; it is built like the Redeem Code window (the V15 tiled frame, the edit tile
// as its box, Auto Play's silver word buttons). What it does is voteFlow.ts; this is its look:
//
//   the heading   "Support Our Server!" and the invitation
//   the reward    the reward items' icons, names and counts on the box of words, with the bound line under it
//                 (2026-11-27: two rows more for the two 2-hour scrolls, and 32 px wider, so a long name takes two
//                 lines beside its icon; 2026-11-28, owner "make the item box responsive so it gets bigger if more items
//                 are displayed": the box has a row for every two items the website names, and the window grows or
//                 shrinks with it, everything under the box moving with it: `rewardGrowth`)
//   the state     what the website says: vote, waiting for GTOP100, delayed, not counted, confirmed, the next reward's
//                 time counted down; after a press, what it did (GTOP100 opened, the reward claimed)
//   password      only after a lost session: the box (Enter) and OK
//   the message   a refusal or a problem in red; the GTOP100 link when the browser blocked the tab
//   the buttons   Vote Now, Claim Reward (only once GTOP100 confirmed the vote and the wait is over) and Close
//   the foot      "Daily voting reward: available once every 24 hours after a verified vote."
//
// The phone: the same window with finger-sized buttons over the open bag (style.css, `.hud-vote`).

import type { UiArt } from '../hud/art';
import { textButton } from '../hud/numpad';
import { ResWindow, resRect } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { EDIT as EDIT_PX, editTiles } from '../hud/tiles';
import { VOTE_REWARD_SHOWN, VOTE_TEXTS, VoteFlow } from './voteFlow';
import type { VoteFlowHost, VoteView } from './voteFlow';

const EDIT = 'WndEditTile00.tga';
/** While a wait shows, its line is counted down this often. */
const COUNTDOWN_MS = 30_000;

export interface VoteWindowHost extends VoteFlowHost {
  /** An item's name and icon picture (null: none). */
  item(itemId: number): { name: string; iconUrl: string | null };
}

export const VOTE_LAYOUT: ResLayout = {
  title: 'Vote for OldSkool',
  width: 400,
  height: 328,
  controls: [
    { kind: 'custom', id: 'WIDC_HEAD', rect: [8, 6, 384, 22] },
    { kind: 'custom', id: 'WIDC_INTRO', rect: [8, 23, 384, 53] },
    { kind: 'custom', id: 'WIDC_REWARD', rect: [8, 55, 384, 141], tile: EDIT },
    { kind: 'custom', id: 'WIDC_BOUND', rect: [8, 143, 384, 157] },
    { kind: 'custom', id: 'WIDC_STATE', rect: [8, 160, 384, 206] },
    { kind: 'static', id: 'WIDC_STATIC1', rect: [8, 184, 74, 200], text: 'Password' },
    { kind: 'edit', id: 'WIDC_PASSWORD', rect: [76, 181, 312, 201], tile: EDIT, maxLength: 64 },
    { kind: 'custom', id: 'WIDC_PASSWORD_OK', rect: [318, 180, 384, 202] },
    { kind: 'custom', id: 'WIDC_MESSAGE', rect: [8, 208, 384, 238] },
    { kind: 'custom', id: 'WIDC_BUTTONS', rect: [8, 241, 384, 265] },
    { kind: 'custom', id: 'WIDC_FOOT', rect: [8, 269, 384, 285] },
  ],
};

/** The reward's items go two to a row (style.css `.vote-reward`), each row 24 px (an icon) with 2 px between rows. */
const GIFTS_A_ROW = 2;
const GIFT_ROW_PX = 24 + 2;
/** VOTE_LAYOUT's box is drawn for three rows (the six items of 2026-11-27). */
const LAYOUT_ROWS = 3;

/**
 * How much taller the reward box (and so the window) is for `count` items than VOTE_LAYOUT's three rows: a row for every
 * two items, one row at least; fewer rows make it shorter (negative).
 */
export function rewardGrowth(count: number): number {
  const rows = Math.max(1, Math.ceil(count / GIFTS_A_ROW));
  return (rows - LAYOUT_ROWS) * GIFT_ROW_PX;
}

export class VoteWindow {
  readonly window: ResWindow;
  private readonly flow: VoteFlow;
  private readonly password: HTMLInputElement;
  private readonly reward: HTMLElement;
  private readonly state: HTMLElement;
  private readonly message: HTMLElement;
  private readonly voteButton: HTMLButtonElement;
  private readonly claimButton: HTMLButtonElement;
  private readonly okButton: HTMLButtonElement;
  private countdown: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  /** The reward box's growth now (`rewardGrowth`), 0 as VOTE_LAYOUT draws it. */
  private growth = 0;
  private readonly onVisibility = (): void => { if (this.doc.visibilityState === 'visible') this.flow.visible(); };

  constructor(private readonly host: VoteWindowHost, private readonly art: UiArt, private readonly doc: Document = document) {
    const window = new ResWindow(VOTE_LAYOUT, art, doc);
    window.frame.element.classList.add('hud-vote');
    // above the phone's open bag, as the other windows a Start menu line opens
    window.frame.overBag = true;
    this.window = window;

    const head = window.control('WIDC_HEAD');
    head.classList.add('vote-head');
    head.textContent = VOTE_TEXTS.heading;
    const intro = window.control('WIDC_INTRO');
    intro.classList.add('vote-intro');
    intro.textContent = VOTE_TEXTS.intro;
    this.reward = doc.createElement('div');
    this.reward.className = 'vote-reward';
    window.control('WIDC_REWARD').append(this.reward);
    const bound = window.control('WIDC_BOUND');
    bound.classList.add('vote-quiet');
    bound.textContent = VOTE_TEXTS.bound;
    this.state = window.control('WIDC_STATE');
    this.state.classList.add('vote-state');
    this.state.setAttribute('role', 'status');
    this.state.setAttribute('aria-live', 'polite');
    const foot = window.control('WIDC_FOOT');
    foot.classList.add('vote-quiet', 'vote-foot');
    foot.textContent = VOTE_TEXTS.foot;

    this.password = window.input('WIDC_PASSWORD');
    this.password.type = 'password';
    this.password.setAttribute('aria-label', 'Password');
    this.password.autocomplete = 'current-password';
    this.password.addEventListener('keydown', (event) => { if (event.key === 'Enter') void this.sendPassword(); });
    this.okButton = textButton(doc, 'OK', () => void this.sendPassword(), 'ok', 'vote');
    this.okButton.classList.add('auto-word');
    window.control('WIDC_PASSWORD_OK').append(this.okButton);

    // Vote Now opens the tab inside the click itself (voteFlow.ts voteNow): nothing may wait before it
    this.voteButton = textButton(doc, 'Vote Now', () => this.flow.voteNow(), 'vote', 'vote');
    this.claimButton = textButton(doc, 'Claim Reward', () => void this.flow.claim(), 'claim', 'vote');
    const close = textButton(doc, 'Close', () => this.close(), 'close', 'vote');
    for (const b of [this.voteButton, this.claimButton, close]) b.classList.add('auto-word');
    this.voteButton.classList.add('vote-main');
    window.control('WIDC_BUTTONS').append(this.voteButton, this.claimButton, close);

    this.message = window.control('WIDC_MESSAGE');
    this.message.classList.add('vote-message');

    this.flow = new VoteFlow(host, (view) => this.render(view));
    window.onClose = () => this.stopWatching();
    this.render(this.flow.view);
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
    this.doc.addEventListener('visibilitychange', this.onVisibility);
    if (this.countdown === null) this.countdown = setInterval(() => { if (this.flow.view.shown === 'cooldown') this.flow.tick(); }, COUNTDOWN_MS);
    void this.flow.opened();
  }

  /**
   * The log-in (owner 2026-11-26, "Vote should pop up on login if not voted yet"): opens by itself when the website says
   * no vote was made yet, or a confirmed one waits to be claimed (voteFlow.ts dueAtLogin); else nothing shows.
   */
  async popUpIfDue(): Promise<boolean> {
    const due = await this.flow.dueAtLogin();
    // the world may have gone meanwhile (a change of world, a log out), or the player opened it already
    if (!due || this.disposed || this.window.isOpen) return false;
    this.open();
    return true;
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
    this.disposed = true;
    this.stopWatching();
    this.window.dispose();
  }

  private stopWatching(): void {
    this.flow.closed();
    this.doc.removeEventListener('visibilitychange', this.onVisibility);
    if (this.countdown !== null) clearInterval(this.countdown);
    this.countdown = null;
  }

  private async sendPassword(): Promise<void> {
    const text = this.password.value;
    this.password.value = ''; // never kept
    await this.flow.password(text);
  }

  /**
   * The reward box made tall enough for `count` items (`rewardGrowth`): its tiles laid again at the new height, every
   * control under it moved down (or up) as much, and the window as much taller; an open window is fitted and kept in
   * the middle again (`refit`).
   */
  private fitReward(count: number): void {
    const growth = rewardGrowth(count);
    if (growth === this.growth) return;
    this.growth = growth;
    const body = this.window.frame.body;
    const rewardBottom = VOTE_LAYOUT.controls.find((control) => control.id === 'WIDC_REWARD')!.rect[3];
    for (const control of VOTE_LAYOUT.controls) {
      const box = body.querySelector<HTMLElement>(`:scope > [data-control="${control.id}"]`);
      if (box === null) continue;
      const rect = resRect(control.rect);
      if (control.id === 'WIDC_REWARD') {
        const height = rect.height + growth;
        box.style.height = `${height}px`;
        box.querySelector(':scope > .hud-edit-tiles')
          ?.replaceWith(editTiles(this.doc, this.art, Math.trunc(rect.width / EDIT_PX), Math.trunc(height / EDIT_PX), EDIT));
      } else if (rect.top >= rewardBottom) box.style.top = `${rect.top + growth}px`;
    }
    this.window.frame.setSize(VOTE_LAYOUT.width, VOTE_LAYOUT.height + growth);
    if (this.window.isOpen) this.window.frame.refit();
  }

  private line(text: string, className: string): HTMLElement {
    const line = this.doc.createElement('div');
    line.className = className;
    line.textContent = text;
    return line;
  }

  private render(view: VoteView): void {
    const asking = view.step === 'password';
    this.window.control('WIDC_STATIC1').hidden = !asking;
    this.password.closest<HTMLElement>('[data-control]')!.hidden = !asking;
    this.window.control('WIDC_PASSWORD_OK').hidden = !asking;
    this.okButton.disabled = view.step === 'busy';
    this.voteButton.disabled = !view.canVote;
    this.claimButton.disabled = !view.canClaim;

    const reward = view.status !== null && view.status.reward.length > 0 ? view.status.reward : VOTE_REWARD_SHOWN;
    this.fitReward(reward.length);
    this.reward.replaceChildren(...reward.map((stack) => {
      const item = this.host.item(stack.itemId);
      const row = this.doc.createElement('div');
      row.className = 'vote-gift';
      const icon = this.doc.createElement('span');
      icon.className = 'vote-icon';
      if (item.iconUrl !== null) icon.style.backgroundImage = `url(${JSON.stringify(item.iconUrl)})`;
      // 2026-11-27: the name in a box of its own, two lines at most beside the icon (the 2-hour scrolls' are long)
      const name = this.doc.createElement('span');
      name.className = 'vote-gift-name';
      name.textContent = `${item.name} ×${stack.count}`;
      row.title = name.textContent;
      row.append(icon, name);
      return row;
    }));

    this.state.dataset.state = view.step === 'password' ? 'password' : view.shown ?? 'loading';
    this.state.replaceChildren(this.line(view.line, 'vote-state-line'));

    // the line under the state: a refusal in red, else the last press's note in grey
    const parts: Array<Node> = [];
    const note = view.message === null && view.note !== null && !asking;
    this.message.classList.toggle('is-note', note);
    if (view.message !== null) parts.push(this.doc.createTextNode(view.message));
    else if (note) parts.push(this.doc.createTextNode(view.note!));
    if (view.blockedUrl !== null) {
      const link = this.doc.createElement('a');
      link.href = view.blockedUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'vote-link';
      link.textContent = 'Open GTOP100';
      // the link opens the tab itself; the website is told, as for Vote Now
      link.addEventListener('click', () => this.flow.linkUsed());
      parts.push(this.doc.createTextNode(' '), link);
    }
    this.message.replaceChildren(...parts);
    this.message.hidden = parts.length === 0;
  }
}
