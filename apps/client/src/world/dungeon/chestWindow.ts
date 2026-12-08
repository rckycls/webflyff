// custom (owner 2026-12-01, the daily dungeon): the chest window, 352 x 202, "Choose a chest". After a clear the World offers
// four closed chests (DUNGEON_CHEST phase 0) and the player has 15 s to pick one.
//
//   offer(15)   four closed chests (64 x 64, src/icons/chest_*.png) and the seconds; the window stays open at 0 s, waiting for
//               the World's own random pick (it picks for a player who does nothing)
//   a click     the pick (once: the window ignores clicks after), the chosen chest is marked while the World answers
//   result(r)   phase 1 (2026-12-06, owner: "when you click a chest it should show the tier, after 2 seconds open the chest
//               and see what you got"): at once the picked chest, still closed, shows its kind's word and glows in its
//               colour, and shakes for 2 s (no shake for a player who asked for reduced motion: the same 2 s, still);
//               then it opens (its kind's picture), the other three turn over to show theirs, and the line "You got <item
//               name> x<count>." (the mail line "Your chest reward was sent by mail." when the bag was full) is in the window
//               and in the chat; the window closes 5 s after the opening. A result can come with no offer before it (a
//               player who reconnected within the 15 s): the window then opens straight into the shaking chest
//   peek        VIP perks (owner 2026-12-08, VIP3+): a result with `peek` shows, at the opening, what each other chest held
//               under it (the item's name in small type, two lines at most, the full name on hover) instead of its kind's
//               word; the window then stays 8 s. An unknown item (id 0) keeps the kind's word
//
// The pictures are FlyffWeb's own (scripts/drawChestIcons.ts, hud/ownIcons.ts).

import type { ChestKind, DungeonChestResult } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import type { ResControl, ResLayout } from '../hud/resWindow';
import { upgradedName } from './lootLine';

const EDIT = 'WndEditTile00.tga';
const WIDTH = 352;
const CHESTS = 4;
const REVEAL_MS = 5000;
/** VIP perks (owner 2026-12-08): longer, to read what the other chests held. */
const REVEAL_PEEK_MS = 8000;
/** 2026-12-06: how long the picked chest shakes, its kind known, before it opens. */
export const CHEST_SHAKE_MS = 2000;

export const MAIL_LINE = 'Your chest reward was sent by mail.';

const KIND_WORD: Readonly<Record<ChestKind, string>> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' };

function chestControls(): ResControl[] {
  const controls: ResControl[] = [];
  for (let i = 0; i < CHESTS; i++) {
    const left = 12 + i * 82;
    controls.push({ kind: 'custom', id: `WIDC_CHEST${i}`, rect: [left, 6, left + 70, 92] });
  }
  return controls;
}

const LAYOUT: ResLayout = {
  title: 'Choose a chest',
  width: WIDTH,
  height: 202,
  controls: [
    ...chestControls(),
    { kind: 'static', id: 'WIDC_SECONDS', rect: [12, 96, 328, 114] },
    { kind: 'text', id: 'WIDC_REWARD', rect: [12, 118, 328, 162], tile: EDIT },
  ],
};

/** What the window asks of the dungeon HUD. */
export interface ChestHost {
  /** DUNGEON_CHEST_PICK. */
  pick(slot: number): void;
}

export class ChestWindow {
  readonly window: ResWindow;
  private readonly slots: HTMLButtonElement[] = [];
  private readonly words: HTMLElement[] = [];
  private seconds = 0;
  private picked = false;
  private revealed = false;
  private timer: number | undefined;
  private closeTimer: number | undefined;
  /** 2026-12-06: the end of the picked chest's shake (its opening). */
  private openTimer: number | undefined;
  /** 2026-12-08: what waits for the opening (the own loot line). */
  private afterReveal: Array<() => void> = [];

  /** `itemName(id)` is the catalog's name of the item; `say(text)` a line in the chat. */
  constructor(private readonly art: UiArt, private readonly host: ChestHost, private readonly itemName: (itemId: number) => string,
    private readonly say: (text: string) => void, private readonly doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    window.frame.element.classList.add('hud-dungeon-chest');
    window.frame.overBag = true; // a phone: above the open bag and the Dungeons window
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
      window.setContent(`WIDC_CHEST${i}`, button, word);
      this.slots.push(button);
      this.words.push(word);
    }
    window.onClose = () => this.stop();
    this.window = window;
    this.show('closed', -1, []);
  }

  get element(): HTMLElement {
    return this.window.element;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** The offer: four closed chests and `secondsLeft` counting down (it stays open at 0 for the World's random pick). */
  offer(secondsLeft: number): void {
    this.stop();
    this.picked = false;
    this.revealed = false;
    this.seconds = Math.max(0, secondsLeft);
    this.show('closed', -1, []);
    this.window.setText('WIDC_REWARD', '');
    this.drawSeconds();
    this.openWindow();
    this.schedule();
  }

  /**
   * The result: the picked chest's kind at once, shaking for 2 s; then every chest's kind, the picked one framed, the
   * reward line; the window closes itself 5 s after that.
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
    this.window.setText('WIDC_REWARD', '');
    this.window.setText('WIDC_SECONDS', `${KIND_WORD[kind]} chest! Opening...`);
    this.openWindow();
    this.openTimer = (this.doc.defaultView ?? window).setTimeout(() => {
      this.openTimer = undefined;
      this.reveal(result);
    }, CHEST_SHAKE_MS);
  }

  /** The opening: every chest's kind (the others turn over), the reward line here and in the chat; closed 5 s later. */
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
    this.window.setText('WIDC_REWARD', lines.join(' '));
    const peeking = this.showPeek(result);
    this.flushReveal();
    this.window.setText('WIDC_SECONDS', '');
    this.closeTimer = (this.doc.defaultView ?? window).setTimeout(() => {
      this.closeTimer = undefined;
      this.close();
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

  close(): void {
    this.window.close();
    this.stop();
  }

  /** 2026-12-08: `run` once the picked chest has opened; at once when none is opening (the own loot line waits on it). */
  whenRevealed(run: () => void): void {
    if (this.openTimer === undefined) run();
    else this.afterReveal.push(run);
  }

  private flushReveal(): void {
    for (const run of this.afterReveal.splice(0)) run();
  }

  dispose(): void {
    this.stop();
    this.window.dispose();
  }

  private click(slot: number): void {
    if (this.picked || this.revealed) return;
    this.picked = true;
    this.slots[slot]!.classList.add('is-picked');
    this.drawSeconds();
    this.host.pick(slot);
  }

  private openWindow(): void {
    if (this.window.isOpen) return;
    const layer = this.window.frame.element.parentElement;
    this.window.open({ x: Math.trunc(((layer?.clientWidth ?? 0) - WIDTH) / 2), y: 90 });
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
    this.window.setText('WIDC_SECONDS', this.picked ? 'Opening...' : `${this.seconds} s`);
  }

  private schedule(): void {
    const view = this.doc.defaultView ?? window;
    this.timer = view.setTimeout(() => {
      this.timer = undefined;
      if (this.revealed) return;
      if (this.seconds > 0) this.seconds -= 1;
      this.drawSeconds();
      // at 0 the window waits: the World picks at random for a player who did not
      if (this.seconds > 0) this.schedule();
    }, 1000);
  }

  private stop(): void {
    const view = this.doc.defaultView ?? window;
    if (this.timer !== undefined) view.clearTimeout(this.timer);
    if (this.closeTimer !== undefined) view.clearTimeout(this.closeTimer);
    if (this.openTimer !== undefined) view.clearTimeout(this.openTimer);
    this.timer = undefined;
    this.closeTimer = undefined;
    this.openTimer = undefined;
    this.flushReveal(); // closed during the shake: the waiting line still comes
  }
}
