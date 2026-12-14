// custom (owner 2026-12-12/13): Santa's Christmas Exchange window. V15 has none. The World decides everything (outer repo
// patches/2026-12-14-christmas-exchange.patch, WORLDSERVER/XmasMng.cpp): this window shows the board it sends (XMAS_STATE) and
// asks (world/xmas.ts in the protocol).
//
//   top       how many Ornaments, Holly and Mistletoe the bag holds, and the two times left
//   left      the five offers: the item, its tier, its price (red: not enough) and Trade; the tiers' chances under them
//   right     Re-roll (all five at once; one free a day, they add up), 3 of one kind for 1 of another, the two daily quests
//
// Owner 2026-12-15: a raised pet among the offers is always the perfect one (XmasMng.cpp `MakePerfectPet`), and is named so.
//
// It opens on the World's answer, and closes when the player walks away. One layout for the desktop and the phone (held on
// its side): the phone shows the window fitted whole.

import { XMAS_OFFERS, XmasResult } from '@flyffweb/protocol';
import type { InventoryItem, XmasBoard, XmasOffer, XmasPacket, XmasState, XmasTask } from '@flyffweb/protocol';
import type { WebItemProp, WebPets, WebQuest } from '@flyffweb/formats';
import type { OwnState } from '../OwnState';
import { countOf } from '../autoplay/potions';
import type { UiArt } from '../hud/art';
import { textButton } from '../hud/numpad';
import { ResWindow } from '../hud/resWindow';
import { itemIconOf, petMaxEnergy } from '../pets/petStatus';
import { PetLevel } from '../pets/raisedPet';
import { XMAS_QUESTS } from './xmasData';

export const TIER_NAMES = ['Mini', 'Minor', 'Major', 'Grand'] as const;
/** XMAS_SWAP (XmasMng.cpp): this many of one kind make one of another. */
export const SWAP = 3;
/** The most one press makes (XMAS_MAX_STACK / XMAS_SWAP). */
const MAX_MAKE = 3333;
/** A press waits for its answer this long at most before the buttons work again. */
const LOCK_MS = 3000;

export interface XmasHost {
  own(): OwnState | undefined;
  props: ReadonlyMap<number, WebItemProp>;
  /** The raised pets' table, which says what items are pets. */
  pets?: WebPets;
  send(packet: XmasPacket): void;
  /** A line in the chat. */
  say(text: string): void;
  confirm(text: string, yes: () => void): void;
  /** An item's tooltip by `anchor` (the desktop), or none (nulls). */
  tooltip(item: InventoryItem | null, anchor: HTMLElement | null, within: HTMLElement | null): void;
  /** The phone's item card. */
  card(item: InventoryItem, anchor: HTMLElement): void;
  mobile(): boolean;
  /** Milliseconds, as `performance.now()`. */
  now(): number;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

/** The levels of a perfect pet's five classes, D to S, as `MakePerfectPet` gives them. */
const PERFECT_LEVELS = [1, 3, 5, 7, 9];

/** The item as Santa gives it, for its name, icon and tooltip: a pet's is the perfect one. */
export function rewardItem(itemId: number, count: number, pets: WebPets | undefined): InventoryItem {
  const kind = pets?.kinds.findIndex((k) => k.itemId === itemId) ?? -1;
  if (kind < 0) return { objectId: 0, itemId, count };
  const pet = {
    kind, level: PetLevel.S, exp: 0, energy: petMaxEnergy(PetLevel.S, pets), life: 1, availLevels: [...PERFECT_LEVELS], name: '',
  };
  return { objectId: 0, itemId, count, pet };
}

/** "3d 4h", "4h 10m", "9m". */
export function timeLeft(seconds: number): string {
  const minutes = Math.max(0, Math.ceil(seconds / 60));
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60) % 24;
  if (days > 0) return `${days}d ${hours}h`;
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** What an answer says in the chat; null for one that shows itself. */
export function resultLine(state: XmasState, nameOf: (id: number) => string): string | null {
  switch (state.result) {
    case XmasResult.TRADED: return `Santa gives you ${state.num > 1 ? `${state.num} ` : ''}${nameOf(state.item)}.`;
    case XmasResult.REROLLED: return 'Santa has five new offers.';
    case XmasResult.CONVERTED: return `You get ${state.num} ${nameOf(state.item)}.`;
    case XmasResult.TASK_DONE: return 'Quest done: you get 1 re-roll.';
    case XmasResult.NOT_ENOUGH: return 'You do not have enough for that.';
    case XmasResult.BAG_FULL: return 'Not enough space in the inventory.';
    case XmasResult.NO_REROLL: return 'No re-rolls left. One comes every day, and one for each of Santa\'s quests.';
    case XmasResult.TOO_FAR: return 'You are too far from Santa.';
    case XmasResult.CLOSED: return 'Santa has gone home. Merry Christmas!';
    case XmasResult.STALE: return 'Santa\'s offers have changed. Look again.';
    case XmasResult.BUSY: return 'You cannot do that while you are dead, trading or selling.';
    case XmasResult.TASK_LATER: return 'That quest is not ready yet.';
    case XmasResult.LOADING: case XmasResult.ERROR: return 'Santa cannot find your offers right now. Try again in a moment.';
    default: return null;
  }
}

export class XmasWindow {
  private window: ResWindow | null = null;
  private body!: HTMLElement;
  private npcId = 0;
  private board: XmasBoard | null = null;
  private boardAt = 0;
  private lockedUntil = 0;
  private from = 0;
  private to = 1;
  private make = 1;
  /** What the window last drew that changes without an answer: the bag's counts, the times, the lock. */
  private drawn = '';

  constructor(private readonly host: XmasHost) {}

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /** Santa's press: his offers asked; the answer opens the window. */
  request(npcId: number): void {
    this.npcId = npcId;
    this.host.send({ type: 'xmasOpen', npcId });
  }

  close(): void {
    this.window?.frame.close();
  }

  onState(state: XmasState): void {
    this.lockedUntil = 0;
    const line = resultLine(state, (id) => this.nameOf(id));
    if (line !== null) this.host.say(line);
    if (state.result === XmasResult.TOO_FAR || state.result === XmasResult.CLOSED) { this.close(); return; }
    if (state.board !== null) {
      this.board = state.board;
      this.boardAt = this.host.now();
      if (state.result === XmasResult.OPEN && !this.isOpen) this.show();
    }
    this.draw();
  }

  /** Each frame while open: the bag's counts, the times and the lock's end. */
  frame(): void {
    if (this.isOpen && this.signature() !== this.drawn) this.draw();
  }

  // ---- the presses
  private ask(packet: XmasPacket): void {
    if (this.locked()) return;
    this.lockedUntil = this.host.now() + LOCK_MS;
    this.host.send(packet);
    this.draw();
  }

  private trade(offer: XmasOffer): void {
    const price = offer.price.map((n, i) => (n > 0 ? `${n} ${this.kindName(i)}` : '')).filter((part) => part !== '').join(' + ');
    this.host.confirm(`Trade ${price} for ${this.rewardName(offer)}?`, () =>
      this.ask({ type: 'xmasTrade', npcId: this.npcId, serial: offer.serial }));
  }

  private reroll(): void {
    const board = this.board!;
    const go = (): void => this.ask({ type: 'xmasReroll', npcId: this.npcId, serial: board.offers[0]!.serial });
    const best = Math.max(...board.offers.map((offer) => offer.tier));
    if (best >= 2) this.host.confirm(`You have a ${TIER_NAMES[best]} offer. Replace all five offers?`, go);
    else go();
  }

  private convert(): void {
    this.ask({ type: 'xmasConvert', npcId: this.npcId, from: this.from, to: this.to, count: this.make });
  }

  // ---- what it draws
  private locked(): boolean {
    return this.host.now() < this.lockedUntil;
  }

  private nameOf(id: number): string {
    const name = this.host.props.get(id)?.name ?? `item #${id}`;
    return rewardItem(id, 1, this.host.pets).pet === undefined ? name : `${name} (S, ${PERFECT_LEVELS.join('-')})`;
  }

  private kindName(kind: number): string {
    return this.nameOf(this.board?.kinds[kind] ?? 0);
  }

  private rewardName(offer: XmasOffer): string {
    return `${this.nameOf(offer.item)}${offer.num > 1 ? ` x${offer.num}` : ''}`;
  }

  private held(): number[] {
    const inventory = this.host.own()?.inventory ?? null;
    return (this.board?.kinds ?? []).map((id) => countOf(inventory, id));
  }

  private times(): { drops: string; close: string } {
    const gone = (this.host.now() - this.boardAt) / 1000, board = this.board!;
    const drops = board.dropsLeft - gone;
    return {
      drops: drops > 0 ? `Drops end in ${timeLeft(drops)}` : 'Drops have ended',
      close: `Santa leaves in ${timeLeft(board.closeLeft - gone)}`,
    };
  }

  private signature(): string {
    if (this.board === null) return '';
    const { drops, close } = this.times();
    return `${this.held().join()}|${drops}|${close}|${this.locked()}`;
  }

  private show(): void {
    const { doc, art } = this.host.ui;
    if (this.window === null) {
      const window = new ResWindow({
        title: 'Christmas Exchange', width: 640, height: 348,
        controls: [{ kind: 'custom', id: 'WIDC_BODY', rect: [6, 6, 622, 310] }],
        frame: this.host.mobile() ? { mobileScale: 1, fitWhole: true } : undefined,
      }, art, doc);
      window.frame.element.classList.add('hud-xmas');
      window.frame.element.toggleAttribute('data-phone', this.host.mobile());
      window.frame.overBag = true;
      window.frame.rememberAs = 'APP_XMAS_EXCHANGE';
      window.onClose = () => this.host.tooltip(null, null, null);
      this.body = window.control('WIDC_BODY');
      this.window = window;
    }
    const layer = this.host.ui.layer();
    if (layer !== null && this.window.element.parentElement !== layer) layer.append(this.window.element);
    this.make = 1;
    this.window.open();
  }

  private draw(): void {
    if (this.window === null || this.board === null || !this.isOpen) return;
    this.host.tooltip(null, null, null);
    this.drawn = this.signature();
    const board = this.board, held = this.held(), locked = this.locked();
    this.body.replaceChildren(
      this.drawTop(held),
      this.el('div', 'xmas-left', ...board.offers.slice(0, XMAS_OFFERS).map((offer) => this.drawOffer(offer, held, locked)),
        this.el('div', 'xmas-odds', 'Chances: ', ...TIER_NAMES.flatMap((name, i) => [
          ...(i > 0 ? [' · '] : []), this.tier(i, `${name} ${board.chances[i] ?? 0}%`)]))),
      this.el('div', 'xmas-right', this.drawReroll(board, locked), this.drawConvert(held, locked),
        this.el('div', 'xmas-box xmas-tasks', this.el('b', '', 'Daily quests: 1 re-roll each'),
          ...board.tasks.map((task, i) => this.drawTask(task, i, locked)))),
    );
  }

  private drawTop(held: readonly number[]): HTMLElement {
    const { drops, close } = this.times();
    return this.el('div', 'xmas-top',
      this.el('div', 'xmas-held', ...held.map((count, i) => {
        const chip = this.el('span', 'xmas-kind', this.icon(this.board!.kinds[i]!, 24), `${this.kindName(i)} `, this.el('b', '', String(count)));
        chip.dataset.held = String(i);
        this.tip(chip, this.board!.kinds[i]!, 1);
        return chip;
      })),
      this.el('div', 'xmas-times', this.el('span', '', drops), this.el('span', '', close)));
  }

  private drawOffer(offer: XmasOffer, held: readonly number[], locked: boolean): HTMLElement {
    const name = this.rewardName(offer);
    const picture = this.el('span', 'xmas-reward', this.icon(offer.item, 32));
    this.tip(picture, offer.item, offer.num);
    const words = this.el('span', 'xmas-name', name);
    words.title = name;
    const enough = offer.price.every((need, i) => (held[i] ?? 0) >= need);
    const row = this.el('div', 'xmas-offer', picture,
      this.el('div', 'xmas-words', this.el('div', 'xmas-line', words, this.tier(offer.tier, TIER_NAMES[offer.tier] ?? '')),
        this.el('div', 'xmas-price', ...offer.price.flatMap((need, i) => {
          if (need <= 0) return [];
          const have = held[i] ?? 0;
          const part = this.el('span', have >= need ? 'xmas-cost' : 'xmas-cost is-short', this.icon(this.board!.kinds[i]!, 20), String(need));
          part.title = `${need} ${this.kindName(i)} (you have ${have})`;
          return [part];
        }))),
      this.button('Trade', 'trade', enough && !locked, () => this.trade(offer)));
    row.dataset.tier = String(offer.tier);
    return row;
  }

  private drawReroll(board: XmasBoard, locked: boolean): HTMLElement {
    return this.el('div', 'xmas-box xmas-reroll',
      this.el('div', 'xmas-line', this.el('b', '', `Re-rolls: ${board.rerolls}`),
        this.button('Re-roll all', 'reroll', board.rerolls > 0 && !locked, () => this.reroll())),
      this.el('div', 'xmas-note', 'Five new offers. One free re-roll a day, unused ones add up.'));
  }

  /** 3 of one kind for 1 of another: the two kinds, how many, and the press. */
  private drawConvert(held: readonly number[], locked: boolean): HTMLElement {
    const most = Math.min(MAX_MAKE, Math.floor((held[this.from] ?? 0) / SWAP));
    this.make = Math.max(1, Math.min(this.make, most));
    const pick = (chosen: number, name: string, press: (kind: number) => void): HTMLElement =>
      this.el('span', 'xmas-pick', ...this.board!.kinds.map((id, kind) => {
        const button = this.button('', `${name}-${kind}`, true, () => { press(kind); this.draw(); });
        button.className = 'xmas-kind-button';
        button.setAttribute('aria-pressed', String(kind === chosen));
        button.title = this.kindName(kind);
        button.append(this.icon(id, 24));
        return button;
      }));
    const step = (label: string, name: string, to: number): HTMLButtonElement =>
      this.button(label, name, to >= 1 && to <= most && to !== this.make, () => { this.make = to; this.draw(); });
    return this.el('div', 'xmas-box xmas-convert', this.el('b', '', `Swap ${SWAP} for 1 of another`),
      this.el('div', 'xmas-line',
        // choosing the other side's kind moves that side on, so the two are never the same
        pick(this.from, 'from', (kind) => { if (kind === this.to) this.to = this.from; this.from = kind; this.make = 1; }),
        this.el('span', 'xmas-arrow', '→'),
        pick(this.to, 'to', (kind) => { if (kind === this.from) { this.from = this.to; this.make = 1; } this.to = kind; })),
      this.el('div', 'xmas-line',
        step('−', 'less', this.make - 1), this.el('span', 'xmas-count', `${this.make * SWAP} → ${this.make}`), step('+', 'more', this.make + 1),
        step('Max', 'most', most), this.button('Swap', 'convert', most >= 1 && !locked, () => this.convert())));
  }

  private drawTask(task: XmasTask, index: number, locked: boolean): HTMLElement {
    const quest: WebQuest | undefined = XMAS_QUESTS.find((q) => q.id === task.quest);
    const title = (quest?.title ?? `Quest #${task.quest}`).replace(/^Christmas: /, '');
    const labels = ['Take', `${task.count}/${task.need}`, 'Turn in', 'Tomorrow', 'Over'] as const;
    const name = this.el('span', 'xmas-name', title);
    name.title = quest?.states[0] ?? title;
    const row = this.el('div', 'xmas-line xmas-task', name,
      this.button(labels[task.state], `task-${index}`, (task.state === 0 || task.state === 2) && !locked, () =>
        this.ask({ type: 'xmasTask', npcId: this.npcId, task: index })));
    row.dataset.state = String(task.state);
    return row;
  }

  // ---- small parts
  private el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
    const element = this.host.ui.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.append(...children);
    return element;
  }

  private button(label: string, name: string, enabled: boolean, press: () => void): HTMLButtonElement {
    const button = textButton(this.host.ui.doc, label, press, name, 'xmas');
    button.classList.add('auto-word');
    button.disabled = !enabled;
    return button;
  }

  private tier(tier: number, text: string): HTMLElement {
    const tag = this.el('span', 'xmas-tier', text);
    tag.dataset.tier = String(tier);
    return tag;
  }

  private icon(id: number, size: number): HTMLElement {
    const prop = this.host.props.get(id);
    const img = this.host.ui.doc.createElement('img');
    const key = itemIconOf(rewardItem(id, 1, this.host.pets), prop);
    if (key) img.src = this.host.ui.art.url(key);
    img.alt = '';
    img.width = size;
    img.height = size;
    img.draggable = false;
    return img;
  }

  /** The item's own tooltip: under the mouse, or a phone's tap. */
  private tip(box: HTMLElement, id: number, count: number): void {
    const item = rewardItem(id, count, this.host.pets);
    box.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') this.host.tooltip(item, box, this.window!.frame.element);
    });
    box.addEventListener('pointerleave', () => this.host.tooltip(null, null, null));
    box.addEventListener('click', () => { if (this.host.mobile()) this.host.card(item, box); });
  }
}
