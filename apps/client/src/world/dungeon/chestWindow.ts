// custom (owner 2026-12-01, the daily dungeon): the chest window, 352 x 220, "Choose a chest". After a clear the World offers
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
//   peeks       owner 2026-12-16, chest peek: VIP1-3 have 1 and VIP4 2 looks into closed chests before the pick (an eye under each one): the
//               chest then shows its kind and what it holds, and picking it gives just that
//
// 2026-12-15: the chests themselves are chestBoard.ts now, which the grade's screen (gradeScreen.ts) shows too. This window is for
// a clear without a grade, a screen closed before the pick, and a player who reconnected.
//
// The pictures are FlyffWeb's own (scripts/drawChestIcons.ts, hud/ownIcons.ts).

import type { DungeonChestPeekState, DungeonChestResult } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import type { ResControl, ResLayout } from '../hud/resWindow';
import { CHESTS, ChestBoard } from './chestBoard';

export { CHEST_SHAKE_MS, MAIL_LINE } from './chestBoard';

const EDIT = 'WndEditTile00.tga';
const WIDTH = 352;

function chestControls(): ResControl[] {
  const controls: ResControl[] = [];
  for (let i = 0; i < CHESTS; i++) {
    const left = 12 + i * 82;
    controls.push({ kind: 'custom', id: `WIDC_CHEST${i}`, rect: [left, 6, left + 70, 112] });
  }
  return controls;
}

const LAYOUT: ResLayout = {
  title: 'Choose a chest',
  width: WIDTH,
  height: 220,
  controls: [
    ...chestControls(),
    { kind: 'static', id: 'WIDC_SECONDS', rect: [12, 114, 328, 132] },
    { kind: 'text', id: 'WIDC_REWARD', rect: [12, 136, 328, 180], tile: EDIT },
  ],
};

/** What the window asks of the dungeon HUD. */
export interface ChestHost {
  /** custom (owner 2026-12-16, chest peek): DUNGEON_CHEST_PEEK. */
  peek(slot: number): void;
  /** DUNGEON_CHEST_PICK. */
  pick(slot: number): void;
}

export class ChestWindow {
  readonly window: ResWindow;
  private readonly board: ChestBoard;

  /** `itemName(id)` is the catalog's name of the item; `say(text)` a line in the chat. */
  constructor(art: UiArt, host: ChestHost, itemName: (itemId: number) => string, say: (text: string) => void, doc: Document = document) {
    const window = new ResWindow(LAYOUT, art, doc);
    this.window = window;
    window.frame.element.classList.add('hud-dungeon-chest');
    window.frame.overBag = true; // a phone: above the open bag and the Dungeons window
    this.board = new ChestBoard(art, {
      place: (i, button, word) => window.setContent(`WIDC_CHEST${i}`, button, word),
      seconds: (text) => window.setText('WIDC_SECONDS', text),
      reward: (text) => window.setText('WIDC_REWARD', text),
      countdown: (seconds) => `${seconds} s`,
      open: () => this.openWindow(),
      done: () => this.close(),
    }, (slot) => host.pick(slot), itemName, say, doc, (slot) => host.peek(slot));
    window.onClose = () => this.board.stop();
  }

  get element(): HTMLElement {
    return this.window.element;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** The offer: four closed chests and `secondsLeft` counting down (it stays open at 0 for the World's random pick). */
  offer(secondsLeft: number): void {
    this.board.offer(secondsLeft);
  }

  /** custom (owner 2026-12-16, chest peek). */
  peeks(state: DungeonChestPeekState): void {
    this.board.peeks(state);
  }

  /** The result: the picked chest's kind at once, shaking for 2 s; then every chest's; the window closes 5 s after that. */
  result(result: DungeonChestResult): void {
    this.board.result(result);
  }

  /** 2026-12-08: `run` once the picked chest has opened; at once when none is opening (the own loot line waits on it). */
  whenRevealed(run: () => void): void {
    this.board.whenRevealed(run);
  }

  close(): void {
    this.window.close();
    this.board.stop();
  }

  dispose(): void {
    this.board.stop();
    this.window.dispose();
  }

  private openWindow(): void {
    if (this.window.isOpen) return;
    const layer = this.window.frame.element.parentElement;
    this.window.open({ x: Math.trunc(((layer?.clientWidth ?? 0) - WIDTH) / 2), y: 90 });
  }
}
