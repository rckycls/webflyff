// custom (owner 2026-12-23, "a window where items randomly show up or I send them items through there and they can claim
// it"): the VIP Drops window, from Start -> Events and from the gift icon (vipDropsIcon.ts). No window of Neuz's; V15's look:
// the tiled frame, the edit tiles as the box, START's picture for the buttons. What it does is vipDropsFlow.ts.
//
//   the items   an icon each, its name small and bold under it, who it is from or its rarity, the time left, and Claim;
//               an account without VIP sees what can drop, locked
//   the foot    the next drop, what the last press did, See VIP (without VIP) and Close; the password after a lost session

import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { ResWindow } from '../hud/resWindow';
import { stretchedEditTiles } from '../hud/tiles';
import { DROP_TEXTS, VipDropsFlow } from './vipDropsFlow';
import type { DropCard, DropsFlowHost } from './vipDropsFlow';

/** The times are looked at this often while the window is open. */
const TICK_MS = 5_000;
/** A random drop's rarity, by its number; 0 came from a GM. */
export const RARITY_NAMES: readonly string[] = ['From GM', 'Common', 'Uncommon', 'Rare'];

export interface VipDropsHost extends DropsFlowHost {
  item(itemId: number): { name: string; iconUrl: string | null };
  /** The Support / VIP page, in a tab of its own. */
  seeVip(): void;
  /** How many items wait to be claimed: the gift icon. */
  onWaiting(count: number): void;
}

export class VipDropsWindow {
  readonly flow: VipDropsFlow;
  private readonly window: ResWindow;
  private readonly head: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly next: HTMLElement;
  private readonly message: HTMLElement;
  private readonly passwordRow: HTMLElement;
  private readonly password: HTMLInputElement;
  private readonly vipButton: HTMLButtonElement;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The items as last drawn: they are made again only when one changes, so a press never loses its button. */
  private drawn = '';

  constructor(private readonly host: VipDropsHost, private readonly art: UiArt, private readonly doc: Document = document) {
    const window = new ResWindow({
      title: 'VIP Drops', width: 400, height: 352, controls: [{ kind: 'custom', id: 'WIDC_BODY', rect: [8, 6, 376, 312] }],
    }, art, doc);
    window.frame.element.classList.add('hud-vip-drops');
    window.frame.overBag = true; // above the phone's open bag
    this.window = window;

    this.head = this.el('p', 'drops-head');
    this.grid = this.el('div', 'drops-grid');
    this.grid.setAttribute('role', 'list');
    this.next = this.el('span', 'drops-next');
    this.message = this.el('p', 'drops-message');
    this.message.setAttribute('role', 'status');
    this.password = doc.createElement('input');
    this.password.type = 'password';
    this.password.autocomplete = 'current-password';
    this.password.maxLength = 64;
    this.password.setAttribute('aria-label', 'Password');
    this.password.addEventListener('keydown', (event) => { if (event.key === 'Enter') void this.sendPassword(); });
    this.passwordRow = this.el('div', 'drops-password', this.el('span', 'drops-field', stretchedEditTiles(doc, art), this.password),
      this.button('OK', 'ok', () => void this.sendPassword()));
    this.vipButton = this.button('See VIP', 'see-vip', () => host.seeVip());
    window.control('WIDC_BODY').append(
      this.head, this.el('div', 'drops-box', stretchedEditTiles(doc, art), this.grid), this.passwordRow, this.message,
      this.el('div', 'drops-foot', this.next, this.vipButton, this.button('Close', 'close', () => this.close())),
    );

    this.flow = new VipDropsFlow(host, () => this.render());
    window.onClose = () => this.shut();
    this.render();
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** What goes in the windows' layer. */
  get element(): HTMLElement {
    return this.window.element;
  }

  toggle(): void {
    if (this.window.isOpen) { this.close(); return; }
    this.window.open();
    this.timer ??= setInterval(() => this.flow.tick(), TICK_MS);
    void this.flow.opened();
  }

  close(): void {
    this.window.close();
  }

  dispose(): void {
    this.flow.stop();
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.window.dispose();
  }

  private shut(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.password.value = '';
    this.flow.closed();
  }

  private async sendPassword(): Promise<void> {
    const text = this.password.value;
    this.password.value = ''; // never kept
    await this.flow.password(text);
  }

  private render(): void {
    const view = this.flow.view;
    this.host.onWaiting(this.flow.waiting);
    this.head.textContent = view.head;
    this.next.textContent = view.next;
    this.passwordRow.hidden = view.step !== 'password';
    this.vipButton.hidden = view.vip || view.step === 'loading' || view.step === 'password';
    this.message.hidden = view.message === null;
    this.message.textContent = view.message?.text ?? '';
    this.message.classList.toggle('is-bad', view.message?.bad === true);
    const cards = JSON.stringify([view.cards, view.step === 'loading', view.vip]);
    if (cards !== this.drawn) {
      this.drawn = cards;
      const top = this.grid.scrollTop;
      this.grid.replaceChildren(...view.cards.map((card) => this.card(card)),
        ...(view.cards.length === 0 && view.vip ? [this.el('p', 'drops-empty', DROP_TEXTS.empty)] : []));
      this.grid.scrollTop = top;
    }
    for (const button of this.grid.querySelectorAll<HTMLButtonElement>('button')) button.disabled = view.step !== 'shown';
  }

  private card(card: DropCard): HTMLElement {
    const { name, iconUrl } = this.host.item(card.itemId);
    const icon = this.el('span', 'drops-icon');
    if (iconUrl !== null) icon.style.backgroundImage = `url(${JSON.stringify(iconUrl)})`;
    if (card.count > 1) icon.append(this.el('small', '', String(card.count)));
    const from = this.el('span', 'drops-from', RARITY_NAMES[card.rarity] ?? '');
    from.dataset.rarity = String(card.rarity);
    const cell = this.el('div', 'drops-card', icon, this.el('b', '', name), from);
    cell.setAttribute('role', 'listitem');
    cell.dataset.state = card.state;
    cell.title = card.count > 1 ? `${name} x${card.count}` : name;
    if (card.left !== null) cell.append(this.el('span', 'drops-left', `${card.left} left`));
    if (card.state === 'claimed') cell.append(this.el('span', 'drops-done', 'Claimed'));
    if (card.state === 'open') {
      const id = card.id!;
      const claim = this.button('Claim', `claim-${id}`, () => void this.flow.claim(id));
      claim.setAttribute('aria-label', `Claim ${name}`);
      cell.append(claim);
    }
    return cell;
  }

  private button(label: string, name: string, press: () => void): HTMLButtonElement {
    const button = wordButton(this.doc, this.art, 'ButtStart.bmp', label, { left: 0, top: 0, width: 72, height: 20 }, 64, press);
    button.classList.add('drops-word');
    button.dataset.drops = name;
    return button;
  }

  private el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
    const element = this.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.append(...children);
    return element;
  }
}
