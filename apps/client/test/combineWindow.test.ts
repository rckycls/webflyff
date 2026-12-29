// @vitest-environment jsdom
// custom (owner 2026-12-29): the Combine window (items/combineWindow.ts): opened by a Combine Stone, the stone in its slot, Main
// and Second by a drop or a double-click, the three boxes of words, the Yes/No box, the packet and its lock, both pieces
// leaving their slots on the answer, and the window closing when the stone stack is used up.

import { afterEach, describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { ITEM_LOCKED } from '@flyffweb/protocol';
import type { ClientText } from '../src/world/gameData';
import { CombineWindow } from '../src/world/items/combineWindow';
import type { CombineHost } from '../src/world/items/combineWindow';
import { itemProp, newVagrant } from './helpers/ownState';

/** One option as `SetParam` packs it: dst << 10 | adj, at bit 8 + 18 * place (DST_STR 1, DST_DEX 2, DST_INT 3). */
const line = (dst: number, adj: number, place = 0): bigint => ((BigInt(dst) << 10n) | BigInt(adj)) << BigInt(8 + 18 * place);
const STR_35 = line(1, 35), DEX_20 = line(2, 20), INT_5 = line(3, 5);

const PROPS = new Map<number, WebItemProp>([
  [5000, itemProp({ id: 5000, kind2: 7, kind3: 18, part: 27, name: 'Casual suit(M)', icon: 'items/suitm.png' })],
  [5001, itemProp({ id: 5001, kind2: 7, kind3: 18, part: 27, name: 'Casual suit(F)', icon: 'items/suitf.png' })],
  [5010, itemProp({ id: 5010, kind2: 7, kind3: 20, part: 26, name: 'Casual beanie(M)', icon: 'items/hat.png' })],
  [500, itemProp({ id: 500, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Sword', icon: 'items/sword.png' })],
  [20787, itemProp({ id: 20787, kind2: 19, kind3: 50, part: -1, name: 'Combine Stone', icon: 'items/cs.png' })],
  [20998, itemProp({ id: 20998, kind2: 19, kind3: 50, part: -1, name: 'Transfer Stone (Piercing)', icon: 'items/tp.png' })],
]);
const texts = new Map<string, ClientText>(Object.entries({
  TID_TOOLTIP_STR: 'STR', TID_TOOLTIP_DEX: 'DEX', TID_TOOLTIP_INT: 'INT',
}).map(([id, text]) => [id, { id, text, color: 0xffffffff }]));

afterEach(() => document.body.replaceChildren());

function rig() {
  const own = newVagrant();
  const put = (objectId: number, itemId: number, extra: object = {}): void => {
    own.inventory!.set(objectId, { objectId, itemId, count: 1, ...extra });
  };
  put(3, 5000, { randomOption: STR_35 }); // a suit, STR +35
  put(4, 5001, { randomOption: DEX_20 }); // a suit, DEX +20
  put(5, 5000, { randomOption: INT_5 }); // a suit, INT +5
  put(6, 5010, { randomOption: STR_35 }); // a hat, STR +35
  put(7, 5000); // a suit with no blessing
  put(8, 5001, { randomOption: DEX_20, flag: ITEM_LOCKED }); // a locked suit, DEX +20
  put(9, 500); // a sword
  put(10, 20787); // a Combine Stone, one
  put(11, 20787, { count: 5 });
  put(12, 20998); // a Transfer Stone
  const reserved = new Map<number, number>();
  const said: string[] = [];
  const sent: number[][] = [];
  let now = 1000;
  const layer = document.createElement('div');
  document.body.append(layer);
  let bagOpened = 0;
  const host: CombineHost = {
    own: () => own, props: PROPS, texts, say: (tid) => void said.push(tid), sayText: (text) => void said.push(text),
    reserve: (id, on) => {
      const n = (reserved.get(id) ?? 0) + (on ? 1 : -1);
      if (n > 0) reserved.set(id, n); else reserved.delete(id);
    },
    reserved: (id) => reserved.get(id) ?? 0,
    openBag: () => { bagOpened++; },
    sendCombine: (stone, main, second) => void sent.push([stone, main, second]),
    now: () => now,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  };
  const window = new CombineWindow(host);
  const win = (): HTMLElement => layer.querySelector<HTMLElement>('.hud-combine')!;
  const box = (): HTMLElement | null => {
    const found = layer.querySelector<HTMLElement>('.hud-combine-confirm');
    return found !== null && found.closest('[hidden]') === null && !found.hidden ? found : null;
  };
  const button = (): HTMLButtonElement => win().querySelector<HTMLButtonElement>('[data-control="WIDC_COMBINE"] button')!;
  return {
    own, host, window, reserved, said, sent, layer, win, box, button, bagOpened: () => bagOpened,
    advance: (ms: number) => { now += ms; },
    control: (id: string) => win().querySelector<HTMLElement>(`[data-control="${id}"]`)!,
    press: () => button().click(),
    yes: () => box()!.querySelector<HTMLElement>('[data-control="WIDC_YES"]')!.click(),
    words: (id: string) => [...win().querySelectorAll(`[data-control="${id}"] .hud-combine-line`)].map((row) => row.textContent),
    /** Each slot's item name, or null: Main, Second, Stone. */
    slots: () => [0, 1, 2].map((n) => win().querySelector<HTMLImageElement>(`[data-slot="${n}"] .hud-res-slot img`)?.alt ?? null),
    slot: (n: number) => win().querySelector<HTMLElement>(`[data-slot="${n}"]`)!,
    held: () => [...reserved.keys()].sort((a, b) => a - b),
    bagChanged: () => { own.inventoryRevision++; window.update(); },
  };
}

describe('CombineWindow (custom 2026-12-29)', () => {
  it('a Combine Stone opens the window with the stone in its slot and the bag open; no other item does', () => {
    const r = rig();
    expect(r.window.open(3)).toBe(false); // a suit
    expect(r.window.open(12)).toBe(false); // a Transfer Stone
    expect(r.window.isOpen).toBe(false);
    expect(r.window.open(10)).toBe(true);
    expect(r.window.isOpen).toBe(true);
    expect(r.bagOpened()).toBe(1);
    expect(r.win().querySelector('.hud-window-title')!.textContent).toBe('Combine');
    expect(['WIDC_STATIC1', 'WIDC_STATIC2', 'WIDC_STATIC3'].map((id) => r.control(id).textContent)).toEqual(['Main', 'Second', 'Stone']);
    expect(r.slots()).toEqual([null, null, 'Combine Stone']);
    expect(r.held()).toEqual([10]);
    expect(r.button().textContent).toBe('Combine');
    expect(r.win().querySelector('[data-control="WIDC_CANCEL"]')!.tagName).toBe('BUTTON');
    expect(r.words('WIDC_MAIN')).toEqual(['No blessing']);
    expect(r.words('WIDC_SECOND')).toEqual(['No blessing']);
    expect(r.words('WIDC_AFTER')).toEqual(['No blessing']);
  });

  it('a second use of a stone while open swaps the stone in the slot', () => {
    const r = rig();
    r.window.open(10);
    expect(r.window.open(11)).toBe(true);
    expect(r.held()).toEqual([11]);
  });

  it('Main takes the first suit, Second the next, a third replaces Second; After holds both lines in order', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(3);
    expect(r.slots()).toEqual(['Casual suit(M)', null, 'Combine Stone']);
    expect(r.words('WIDC_MAIN')).toEqual(['STR +35']);
    expect(r.words('WIDC_AFTER')).toEqual(['STR +35']);
    r.window.take(4);
    expect(r.slots()).toEqual(['Casual suit(M)', 'Casual suit(F)', 'Combine Stone']);
    expect(r.words('WIDC_SECOND')).toEqual(['DEX +20']);
    expect(r.words('WIDC_AFTER')).toEqual(['STR +35', 'DEX +20']);
    r.window.take(5);
    expect(r.words('WIDC_SECOND')).toEqual(['INT +5']);
    expect(r.words('WIDC_AFTER')).toEqual(['STR +35', 'INT +5']);
    expect(r.held()).toEqual([3, 5, 10]); // the second suit let go
  });

  it('a hat beside a suit is refused at the slot, in the chat', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(3);
    r.window.take(6);
    expect(r.slots()).toEqual(['Casual suit(M)', null, 'Combine Stone']);
    expect(r.said).toEqual(['Both pieces must be of the same kind: suit with suit, hat with hat, and so on.']);
  });

  it('refuses at the slot: no blessing, a sword, a worn piece, another stone', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(7);
    expect(r.said.at(-1)).toBe('This piece has no blessing.');
    r.window.take(9);
    expect(r.said.at(-1)).toBe('Only fashion that takes a blessing goes here: a suit, hat, gloves, shoes or cape.');
    r.own.equipmentObjectIds.push(4);
    r.window.take(4);
    expect(r.said.at(-1)).toBe('TID_GAME_EQUIPPUT');
    r.window.takeAt(0, 11); // a Combine Stone on Main
    expect(r.said.at(-1)).toBe('TID_SBEVE_NOTUSEITEM');
    r.window.takeAt(2, 12); // a Transfer Stone on Stone
    expect(r.said.at(-1)).toBe('TID_SBEVE_NOTUSEITEM');
    expect(r.held()).toEqual([10]);
  });

  it('a locked piece is refused in Second, with Main empty or not, and taken in Main', () => {
    const r = rig();
    r.window.open(10);
    r.window.takeAt(1, 8); // Second first, by a drop
    expect(r.said).toEqual(['That item is locked.']);
    r.window.take(3);
    r.window.take(8);
    expect(r.said).toEqual(['That item is locked.', 'That item is locked.']);
    expect(r.slots()).toEqual(['Casual suit(M)', null, 'Combine Stone']);
    r.window.takeAt(0, 8); // a locked piece is kept, not used up
    expect(r.slots()).toEqual(['Casual suit(F)', null, 'Combine Stone']);
  });

  it('a drop on a slot goes to that slot; a right click takes Main or Second out, never the stone', () => {
    const r = rig();
    r.window.open(10);
    r.window.takeAt(1, 4); // Second first
    r.window.takeAt(0, 3);
    expect(r.slots()).toEqual(['Casual suit(M)', 'Casual suit(F)', 'Combine Stone']);
    r.slot(0).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(r.slots()).toEqual([null, 'Casual suit(F)', 'Combine Stone']);
    r.slot(2).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(r.slots()).toEqual([null, 'Casual suit(F)', 'Combine Stone']);
    expect(r.held()).toEqual([4, 10]);
  });

  it('Combine with an empty Second says so, shows no box and sends nothing', () => {
    const r = rig();
    r.window.open(10);
    r.press();
    expect(r.said).toEqual(['Put the piece to keep in the Main slot.']);
    r.window.take(3);
    r.press();
    expect(r.said.at(-1)).toBe('Put the piece to use up in the Second slot.');
    expect(r.box()).toBeNull();
    expect(r.sent).toEqual([]);
  });

  it('Combine asks Yes/No first; No sends nothing; Yes sends the stone, the main and the second once', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(3);
    r.window.take(4);
    r.press();
    expect(r.sent).toEqual([]);
    expect(r.box()!.querySelector('[data-control="WIDC_TEXT1"]')!.textContent).toBe(
      'The second piece and 1 Combine Stone are used up. The main piece gets both blessings. Combine?',
    );
    expect(r.box()!.querySelector('[role="checkbox"]')).toBeNull();
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_NO"]')!.click();
    expect(r.sent).toEqual([]);
    r.press();
    r.yes();
    expect(r.sent).toEqual([[10, 3, 4]]);
    expect(r.box()).toBeNull();
    expect(r.button().disabled).toBe(true);
    // a second press within 2 seconds sends nothing
    r.advance(500);
    r.press();
    expect(r.box()).toBeNull();
    expect(r.sent).toHaveLength(1);
  });

  it('an old World (no answer): after 2 seconds Combine works again and both pieces are still in their slots', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(3);
    r.window.take(4);
    r.press();
    r.yes();
    r.advance(1900);
    r.window.update();
    expect(r.button().disabled).toBe(true);
    r.advance(101);
    r.window.update();
    expect(r.button().disabled).toBe(false);
    expect(r.slots()).toEqual(['Casual suit(M)', 'Casual suit(F)', 'Combine Stone']);
    expect(r.window.isOpen).toBe(true);
  });

  it('the answer: the main piece holds both lines and the second is gone; both slots empty and the window stays open', () => {
    const r = rig();
    r.window.open(11);
    r.window.take(3);
    r.window.take(4);
    r.press();
    r.yes();
    r.own.inventory!.set(3, { objectId: 3, itemId: 5000, count: 1, randomOption: STR_35 | line(2, 20, 1) });
    r.own.inventory!.delete(4);
    r.own.inventory!.get(11)!.count = 4;
    r.bagChanged();
    expect(r.window.isOpen).toBe(true);
    expect(r.slots()).toEqual([null, null, 'Combine Stone']);
    expect(r.words('WIDC_AFTER')).toEqual(['No blessing']);
    expect(r.button().disabled).toBe(false);
    expect(r.held()).toEqual([11]);
  });

  it('the answer with the second piece still in the bag for a frame: both slots empty all the same', () => {
    const r = rig();
    r.window.open(11);
    r.window.take(3);
    r.window.take(4);
    r.press();
    r.yes();
    r.own.inventory!.set(3, { objectId: 3, itemId: 5000, count: 1, randomOption: STR_35 | line(2, 20, 1) });
    r.bagChanged();
    expect(r.slots()).toEqual([null, null, 'Combine Stone']);
    expect(r.held()).toEqual([11]);
  });

  it('closes when the stone stack is used up, and lets go of all it held', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(3);
    r.window.take(4);
    r.own.inventory!.delete(10);
    r.bagChanged();
    expect(r.window.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });

  it('a piece that left the bag leaves its slot; the bag closing closes the window', () => {
    const r = rig();
    r.window.open(10);
    r.window.take(3);
    r.window.take(4);
    r.own.inventory!.delete(4);
    r.bagChanged();
    expect(r.slots()).toEqual(['Casual suit(M)', null, 'Combine Stone']);
    r.window.dismiss();
    expect(r.window.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });

  it('an info button left of the X shows how it works; a second press, the Close of the box and the window closing hide it', () => {
    const r = rig();
    r.window.open(10);
    const help = (): HTMLElement | null => {
      const found = r.layer.querySelector<HTMLElement>('.hud-combine-help');
      return found !== null && !found.hidden ? found : null;
    };
    const info = r.win().querySelector<HTMLButtonElement>(':scope > .hud-window-help')!;
    const close = r.win().querySelector<HTMLElement>(':scope > .hud-window-close')!;
    expect(info.getAttribute('aria-label')).toBe('How it works');
    expect(info.style.backgroundImage).toContain('buttwndhelp');
    // CWndTitleBar::Replace: the buttons of the title bar are 16 px apart, on one line
    expect(parseInt(close.style.left, 10) - parseInt(info.style.left, 10)).toBe(16);
    expect(info.style.top).toBe(close.style.top);
    expect(help()).toBeNull();

    info.click();
    expect(help()!.querySelector('.hud-window-title')!.textContent).toBe('How it works');
    const words = help()!.querySelector('[data-control="WIDC_TEXT1"]')!.textContent!;
    for (const part of [
      'Main', 'Second', 'Combine Stone', 'used up', 'always works', 'its own stats', 'Put the better piece in Main.', 'Same kind', 'one blessing', 'cannot be combined again',
      'not worn', 'locked', 'Scroll of Blessing', 'cards', 'World Boss', 'Coral Isle', 'No shop sells it',
    ]) expect(words).toContain(part);
    // beside the Combine window (4 px right of it), not over it: its info button stays in reach
    const left = (el: HTMLElement): number => parseFloat(el.style.left) || 0;
    expect(left(help()!)).toBe(left(r.win()) + parseInt(r.win().style.width, 10) + 4);
    expect(help()!.style.top).toBe(r.win().style.top);
    expect(r.window.isOpen).toBe(true); // the Combine window stays as it is
    expect(r.slots()).toEqual([null, null, 'Combine Stone']);

    info.click();
    expect(help()).toBeNull();
    info.click();
    help()!.querySelector<HTMLElement>('[data-control="WIDC_CLOSE"]')!.click();
    expect(help()).toBeNull();
    expect(r.window.isOpen).toBe(true);

    info.click();
    r.window.close();
    expect(help()).toBeNull();
    expect(r.reserved.size).toBe(0);
  });
});
