// custom (owner 2026-12-01, the daily dungeon; split from chestWindow.ts 2026-12-15): the four chests of a clear, wherever
// they are shown: the chest window (chestWindow.ts) or the grade's screen (gradeScreen.ts). The buttons and the words under
// them, the seconds, the picked chest's shake, the opening and the VIP peek; the place they are in gives the rest
// (`ChestSurface`). What each step does is told in chestWindow.ts.

import type { ChestKind, DungeonChestResult } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { upgradedName } from './lootLine';

export const CHESTS = 4;
const REVEAL_MS = 5000;
/** VIP perks (owner 2026-12-08): longer, to read what the other chests held. */
const REVEAL_PEEK_MS = 8000;
/** 2026-12-06: how long the picked chest shakes, its kind known, before it opens. */
export const CHEST_SHAKE_MS = 2000;

export const MAIL_LINE = 'Your chest reward was sent by mail.';

const KIND_WORD: Readonly<Record<ChestKind, string>> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' };

/** Where the chests are shown. */
export interface ChestSurface {
  /** Puts chest `i` and its word in their place (once, at the start). */
  place(i: number, button: HTMLButtonElement, word: HTMLElement): void;
  /** The line of the seconds, and the line of the reward. */
  seconds(text: string): void;
  reward(text: string): void;
  /** How the seconds left to pick are said. */
  countdown(seconds: number): string;
  /** Shows the place: an offer came, or a result (with no offer before it for a player who reconnected). */
  open(): void;
  /** The opening has been shown long enough. */
  done(): void;
}

export class ChestBoard {
  private readonly slots: HTMLButtonElement[] = [];
  private readonly words: HTMLElement[] = [];
  private secondsLeft = 0;
  private offered = false;
  private picked = false;
  private revealed = false;
  private timer: number | undefined;
  private doneTimer: number | undefined;
  /** 2026-12-06: the end of the picked chest's shake (its opening). */
  private openTimer: number | undefined;
  /** 2026-12-08: what waits for the opening (the own loot line). */
  private afterReveal: Array<() => void> = [];

  /** `pick` is DUNGEON_CHEST_PICK; `itemName(id)` the catalog's name of the item; `say(text)` a line in the chat. */
  constructor(private readonly art: UiArt, private readonly surface: ChestSurface, private readonly pick: (slot: number) => void,
    private readonly itemName: (itemId: number) => string, private readonly say: (text: string) => void,
    private readonly doc: Document = document) {
    for (let i = 0; i < CHESTS; i++) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'hud-dungeon-chest-slot';
      button.dataset.chest = String(i);
      button.setAttribute('aria-label', `Chest ${i + 1}`);
      button.addEventListener('click', () => this.click(i));
      const word = doc.createElement('span');
      word.className = 'hud-dungeon-chest-word';
      word.dataset.chestWord = String(i);
      surface.place(i, button, word);
      this.slots.push(button);
      this.words.push(word);
    }
    this.show('closed', -1, []);
  }

  /** The seconds left of an offer not answered yet; null when there is none. */
  get waiting(): number | null {
    return this.offered && !this.picked ? this.secondsLeft : null;
  }

  /** The offer: four closed chests and `secondsLeft` counting down (it stays open at 0 for the World's random pick). */
  offer(secondsLeft: number): void {
    this.stop();
    this.offered = true;
    this.picked = false;
    this.revealed = false;
    this.secondsLeft = Math.max(0, secondsLeft);
    this.show('closed', -1, []);
    this.surface.reward('');
    this.drawSeconds();
    this.surface.open();
    this.schedule();
  }

  /**
   * The result: the picked chest's kind at once, shaking for 2 s; then every chest's kind, the picked one framed, the
   * reward line; `done` 5 s after that.
   */
  result(result: DungeonChestResult): void {
    this.stop();
    this.picked = true;
    this.revealed = true;
    const kind = result.kinds[result.picked] ?? 'bronze';
    this.show('closed', result.picked, []);
    const slot = this.slots[result.picked];
    if (slot !== undefined) {
      slot.dataset.tier = kind;
      slot.classList.add('is-shaking');
      this.words[result.picked]!.textContent = KIND_WORD[kind];
    }
    this.surface.reward('');
    this.surface.seconds(`${KIND_WORD[kind]} chest! Opening...`);
    this.surface.open();
    this.openTimer = (this.doc.defaultView ?? window).setTimeout(() => {
      this.openTimer = undefined;
      this.reveal(result);
    }, CHEST_SHAKE_MS);
  }

  /** The opening: every chest's kind (the others turn over), the reward line; `done` 5 s later. */
  private reveal(result: DungeonChestResult): void {
    this.show('open', result.picked, result.kinds);
    this.slots.forEach((slot, i) => {
      slot.classList.remove('is-shaking');
      slot.classList.toggle('is-opening', i === result.picked);
      slot.classList.toggle('is-flipping', i !== result.picked);
    });
    // 2026-12-08: the item with its +N; the chat's line is the green loot line (DUNGEON_LOOT), so only the mail line is said
    const lines = [`You got ${upgradedName(this.itemName(result.itemId), result.upgrade)} x${result.count}.`];
    if (result.mailed) {
      lines.push(MAIL_LINE);
      this.say(MAIL_LINE);
    }
    this.surface.reward(lines.join(' '));
    const peeking = this.showPeek(result);
    this.flushReveal();
    this.surface.seconds('');
    this.doneTimer = (this.doc.defaultView ?? window).setTimeout(() => {
      this.doneTimer = undefined;
      this.surface.done();
    }, peeking ? REVEAL_PEEK_MS : REVEAL_MS);
  }

  /** VIP perks (owner 2026-12-08): the other chests' items under them; true when there was a peek. */
  private showPeek(result: DungeonChestResult): boolean {
    if (result.peek.length !== CHESTS) return false;
    result.peek.forEach((item, i) => {
      if (i === result.picked || item.itemId === 0) return;
      const name = upgradedName(this.itemName(item.itemId), item.upgrade);
      const caption = item.count > 1 ? `${item.count} ${name}` : name;
      const word = this.words[i]!;
      word.textContent = caption;
      word.title = caption;
      word.classList.add('is-peek');
    });
    return true;
  }

  /** 2026-12-08: `run` once the picked chest has opened; at once when none is opening (the own loot line waits on it). */
  whenRevealed(run: () => void): void {
    if (this.openTimer === undefined) run();
    else this.afterReveal.push(run);
  }

  private flushReveal(): void {
    for (const run of this.afterReveal.splice(0)) run();
  }

  private click(slot: number): void {
    if (this.picked || this.revealed) return;
    this.picked = true;
    this.slots[slot]!.classList.add('is-picked');
    this.drawSeconds();
    this.pick(slot);
  }

  /** The four chests: closed ones, or each kind's picture and word with `picked` framed. */
  private show(mode: 'closed' | 'open', picked: number, kinds: readonly ChestKind[]): void {
    for (let i = 0; i < CHESTS; i++) {
      const slot = this.slots[i]!;
      const kind = mode === 'open' ? kinds[i] ?? 'bronze' : 'closed';
      slot.dataset.kind = kind;
      slot.style.backgroundImage = `url("${this.art.url(`ui/chest_${kind}.png`)}")`;
      slot.classList.toggle('is-picked', i === picked);
      slot.classList.remove('is-shaking', 'is-opening', 'is-flipping');
      if (mode === 'closed') delete slot.dataset.tier;
      const word = this.words[i]!;
      word.textContent = mode === 'open' ? KIND_WORD[kinds[i] ?? 'bronze'] : '';
      word.classList.remove('is-peek'); // VIP perks (owner 2026-12-08)
      word.removeAttribute('title');
    }
  }

  private drawSeconds(): void {
    this.surface.seconds(this.picked ? 'Opening...' : this.surface.countdown(this.secondsLeft));
  }

  private schedule(): void {
    const view = this.doc.defaultView ?? window;
    this.timer = view.setTimeout(() => {
      this.timer = undefined;
      if (this.revealed) return;
      if (this.secondsLeft > 0) this.secondsLeft -= 1;
      this.drawSeconds();
      // at 0 the chests wait: the World picks at random for a player who did not
      if (this.secondsLeft > 0) this.schedule();
    }, 1000);
  }

  /** Lets every timer and the offer go; the line that waited for the opening comes now. */
  stop(): void {
    this.offered = false;
    const view = this.doc.defaultView ?? window;
    if (this.timer !== undefined) view.clearTimeout(this.timer);
    if (this.doneTimer !== undefined) view.clearTimeout(this.doneTimer);
    if (this.openTimer !== undefined) view.clearTimeout(this.openTimer);
    this.timer = undefined;
    this.doneTimer = undefined;
    this.openTimer = undefined;
    this.flushReveal(); // closed during the shake: the waiting line still comes
  }
}
