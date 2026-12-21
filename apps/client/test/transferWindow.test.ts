// @vitest-environment jsdom
// custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows (items/transferWindow.ts): opened by their
// scroll, the scroll in its row, From and To by a drop or a double-click, the boxes of words, the Yes/No box, the packet
// and its lock, and the window closing when the scroll stack is used up.

import { afterEach, describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { ClientText } from '../src/world/gameData';
import { TransferWindows } from '../src/world/items/transferWindow';
import type { TransferHost } from '../src/world/items/transferWindow';
import { itemProp, newVagrant } from './helpers/ownState';

const SWORD_AWAKENING = 0x08cfa184b0041400n; // STR +20, Attack Speed +15%, Max. HP +250 (itemTooltip.test.ts)
const PROPS = new Map<number, WebItemProp>([
  [500, itemProp({ id: 500, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Sword', icon: 'items/sword.png' })],
  [501, itemProp({ id: 501, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Blade', icon: 'items/blade.png' })],
  [502, itemProp({ id: 502, kind1: 1, kind2: 2, kind3: 4, part: 10, name: 'Axe', icon: 'items/axe.png' })],
  [600, itemProp({ id: 600, kind2: 7, kind3: 18, part: 2, name: 'Suit', icon: 'items/suit.png' })],
  [610, itemProp({ id: 610, kind2: 8, kind3: 0, part: 8, name: 'Cloth', icon: 'items/cloth.png' })],
  [20250, itemProp({ id: 20250, kind2: 7, kind3: 21, part: 3, name: 'Wing Cape', icon: 'items/cape.png' })],
  [301, itemProp({ id: 301, kind2: 10, kind3: 0, part: -1, name: 'Ruby Card', icon: 'items/ruby.png' })],
  [302, itemProp({ id: 302, kind2: 10, kind3: 0, part: -1, name: 'Sapphire Card', icon: 'items/sapphire.png' })],
  [20998, itemProp({ id: 20998, kind2: 19, kind3: 50, part: -1, name: 'Scroll of Transfer Piercing', icon: 'items/tp.png' })],
  [20999, itemProp({ id: 20999, kind2: 19, kind3: 50, part: -1, name: 'Scroll of Transfer Awakening (Same Kind)', icon: 'items/ta.png' })],
]);
const texts = new Map<string, ClientText>(Object.entries({
  TID_TOOLTIP_STR: 'STR', TID_TOOLTIP_ATKSPEED: 'Attack Speed', TID_TOOLTIP_MAXHP: 'Max. HP',
}).map(([id, text]) => [id, { id, text, color: 0xffffffff }]));

afterEach(() => document.body.replaceChildren());

function rig() {
  const own = newVagrant();
  const put = (objectId: number, itemId: number, extra: object = {}): void => {
    own.inventory!.set(objectId, { objectId, itemId, count: 1, ...extra });
  };
  put(3, 500, { piercing: [301, 0, 302] }); // a sword with three sockets, two cards
  put(4, 501); // a blade, no sockets
  put(5, 600, { piercing: [301] }); // a suit with a card
  put(6, 20998); // a Scroll of Transfer Piercing, one
  put(7, 20999); // a Scroll of Transfer Awakening, one
  put(8, 500, { randomOption: SWORD_AWAKENING }); // an awakened sword
  put(9, 501, { randomOption: 0n }); // a blade, not awakened
  put(10, 502, { randomOption: SWORD_AWAKENING }); // an awakened axe
  put(11, 610); // cloth
  put(12, 20998, { count: 5 });
  put(13, 20250, { piercing: [302, 302] }); // a wing cape
  put(14, 501, { piercing: [0] }); // a blade with one empty socket
  const reserved = new Map<number, number>();
  const said: string[] = [];
  const sent: number[][] = [];
  let now = 1000;
  const layer = document.createElement('div');
  document.body.append(layer);
  let bagOpened = 0;
  const host: TransferHost = {
    own: () => own, props: PROPS, texts, say: (tid) => void said.push(tid), sayText: (text) => void said.push(text),
    reserve: (id, on) => {
      const n = (reserved.get(id) ?? 0) + (on ? 1 : -1);
      if (n > 0) reserved.set(id, n); else reserved.delete(id);
    },
    reserved: (id) => reserved.get(id) ?? 0,
    openBag: () => { bagOpened++; },
    sendTransfer: (scroll, from, to) => void sent.push([scroll, from, to]),
    now: () => now,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  };
  const windows = new TransferWindows(host);
  const win = (): HTMLElement => layer.querySelector<HTMLElement>('.hud-transfer')!;
  const box = (): HTMLElement | null => {
    const found = layer.querySelector<HTMLElement>('.hud-transfer-confirm');
    return found !== null && found.closest('[hidden]') === null && !found.hidden ? found : null;
  };
  return {
    own, host, windows, reserved, said, sent, layer, win, box, bagOpened: () => bagOpened,
    advance: (ms: number) => { now += ms; },
    control: (id: string) => win().querySelector<HTMLElement>(`[data-control="${id}"]`)!,
    press: () => win().querySelector<HTMLButtonElement>('[data-control="WIDC_TRANSFER"] button')!.click(),
    words: (id: string) => [...win().querySelectorAll(`[data-control="${id}"] .hud-transfer-line`)].map((line) => line.textContent),
    icons: () => [...win().querySelectorAll<HTMLImageElement>('.hud-res-slot img')].map((img) => img.alt),
    bagChanged: () => { own.inventoryRevision++; windows.update(); },
  };
}

describe('TransferWindows (custom 2026-12-21)', () => {
  it('a Scroll of Transfer Piercing opens the piercing window with the scroll in its row and the bag open', () => {
    const r = rig();
    expect(r.windows.open(3)).toBe(false); // a sword is no scroll
    expect(r.windows.isOpen).toBe(false);
    expect(r.windows.open(6)).toBe(true);
    expect(r.windows.pierce.isOpen).toBe(true);
    expect(r.windows.awaken.isOpen).toBe(false);
    expect(r.bagOpened()).toBe(1);
    expect(r.win().querySelector('.hud-window-title')!.textContent).toBe('Transfer Piercing');
    expect(['WIDC_STATIC1', 'WIDC_STATIC2', 'WIDC_STATIC3'].map((id) => r.control(id).textContent)).toEqual(['Scroll', 'From', 'To']);
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing']);
    expect([...r.reserved.keys()]).toEqual([6]);
    expect(r.win().querySelector('[data-control="WIDC_TRANSFER"] button')!.textContent).toBe('Transfer');
    expect(r.win().querySelector('[data-control="WIDC_CANCEL"]')!.tagName).toBe('BUTTON');
  });

  it('a Scroll of Transfer Awakening opens the awakening window, and opening one closes the other', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.open(7);
    expect(r.windows.pierce.isOpen).toBe(false);
    expect(r.windows.awaken.isOpen).toBe(true);
    expect(r.layer.querySelector('.hud-transfer-awaken .hud-window-title')!.textContent).toBe('Transfer Awakening');
    expect([...r.reserved.keys()]).toEqual([7]); // the first one let its scroll go
  });

  it('From takes the first item, To the next, a third replaces To; the boxes show what each holds', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(3);
    expect(r.words('WIDC_FROM')).toEqual(['Piercing slots: 3', 'Ruby Card', '(empty slot)', 'Sapphire Card']);
    expect(r.words('WIDC_TO')).toEqual([]);
    r.windows.take(4);
    expect(r.words('WIDC_TO')).toEqual(['No piercing slots']);
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing', 'Sword', 'Blade']);
    r.windows.take(14);
    expect(r.words('WIDC_TO')).toEqual(['Piercing slots: 1', '(empty slot)']);
    expect([...r.reserved.keys()].sort((a, b) => a - b)).toEqual([3, 6, 14]); // the blade let go
  });

  it('refuses at the slot, in the chat: a cloth, a worn item, a suit beside a sword, another scroll', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(11); // cloth: not a piercing kind
    expect(r.said).toEqual(['Piercing moves only between two weapons, two suits or two wings.']);
    r.own.equipmentObjectIds.push(4);
    r.windows.take(4);
    expect(r.said.at(-1)).toBe('TID_GAME_EQUIPPUT');
    r.windows.take(3);
    r.windows.take(5); // a suit beside a sword
    expect(r.said.at(-1)).toBe('Both items must be of the same kind: two weapons, two suits or two wings.');
    r.windows.take(7); // the other scroll
    expect(r.said.at(-1)).toBe('TID_SBEVE_NOTUSEITEM');
    expect([...r.reserved.keys()].sort((a, b) => a - b)).toEqual([3, 6]);
  });

  it('a drop on a slot goes to that slot; a right click takes From or To out, never the scroll', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.pierce.takeAt(2, 4); // To first, by a drop
    r.windows.pierce.takeAt(1, 3);
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing', 'Sword', 'Blade']);
    r.windows.pierce.takeAt(0, 7); // not this window's scroll
    expect(r.said).toEqual(['TID_SBEVE_NOTUSEITEM']);
    const slot = (n: number): HTMLElement => r.win().querySelector<HTMLElement>(`[data-slot="${n}"]`)!;
    slot(1).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing', 'Blade']);
    slot(0).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing', 'Blade']);
    expect([...r.reserved.keys()].sort((a, b) => a - b)).toEqual([4, 6]);
  });

  it('Transfer with a piece missing, or From with no slot, says so and sends nothing', () => {
    const r = rig();
    r.windows.open(6);
    r.press();
    expect(r.said).toEqual(['Put the item to take the piercing from in the From slot.']);
    r.windows.take(4); // the blade has no sockets
    r.windows.take(3);
    r.windows.pierce.takeAt(1, 4);
    r.windows.pierce.takeAt(2, 14);
    r.press();
    expect(r.said.at(-1)).toBe('The From item has no piercing slots.');
    expect(r.box()).toBeNull();
    expect(r.sent).toEqual([]);
  });

  it('Transfer asks Yes/No first, in words that say To is replaced and From emptied; No sends nothing; Yes sends the three ids', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(3);
    r.windows.take(4);
    r.press();
    expect(r.sent).toEqual([]);
    expect(r.box()!.querySelector('[data-control="WIDC_TEXT1"]')!.textContent).toBe(
      "Move the piercing of Sword to Blade? Blade's own piercing is replaced and Sword is left with none. It uses 1 Scroll of Transfer Piercing.",
    );
    expect(r.box()!.textContent).not.toContain("Don't ask");
    expect(r.box()!.querySelector('[role="checkbox"]')).toBeNull();
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_NO"]')!.click();
    expect(r.sent).toEqual([]);
    r.press();
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_YES"]')!.click();
    expect(r.sent).toEqual([[6, 3, 4]]);
    expect(r.box()).toBeNull();
    expect(r.windows.pierce.isOpen).toBe(true); // stays open
    // a second press waits for the answer
    r.press();
    expect(r.box()).toBeNull();
    expect(r.sent).toHaveLength(1);
  });

  it('the answer (From changed) frees Transfer; the boxes refresh from the bag; Transfer works again after 2 s without one', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(3);
    r.windows.take(4);
    r.press();
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_YES"]')!.click();
    const button = r.win().querySelector<HTMLButtonElement>('[data-control="WIDC_TRANSFER"] button')!;
    expect(button.disabled).toBe(true);
    // the World's answer: the blade has the sockets, the sword none
    r.own.inventory!.set(3, { objectId: 3, itemId: 500, count: 1 });
    r.own.inventory!.set(4, { objectId: 4, itemId: 501, count: 1, piercing: [301, 0, 302] });
    r.bagChanged();
    expect(button.disabled).toBe(false);
    expect(r.words('WIDC_FROM')).toEqual(['No piercing slots']);
    expect(r.words('WIDC_TO')).toEqual(['Piercing slots: 3', 'Ruby Card', '(empty slot)', 'Sapphire Card']);
  });

  it('a lock with no answer ends after 2 seconds', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(3);
    r.windows.take(4);
    r.press();
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_YES"]')!.click();
    r.advance(1900);
    r.windows.update();
    expect(r.win().querySelector<HTMLButtonElement>('[data-control="WIDC_TRANSFER"] button')!.disabled).toBe(true);
    r.advance(200);
    r.windows.update();
    expect(r.win().querySelector<HTMLButtonElement>('[data-control="WIDC_TRANSFER"] button')!.disabled).toBe(false);
  });

  it('closes when the scroll stack is used up, and let go of all it held', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(3);
    r.windows.take(4);
    r.own.inventory!.delete(6);
    r.bagChanged();
    expect(r.windows.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });

  it('stays open while a stack of 5 is used down, and an item that left the bag leaves its slot', () => {
    const r = rig();
    r.windows.open(12);
    r.windows.take(3);
    r.windows.take(4);
    r.own.inventory!.get(12)!.count = 4;
    r.own.inventory!.delete(4);
    r.bagChanged();
    expect(r.windows.isOpen).toBe(true);
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing', 'Sword']);
  });

  it('wings to wings: a cape goes in beside a cape only', () => {
    const r = rig();
    r.own.inventory!.set(15, { objectId: 15, itemId: 20250, count: 1 });
    r.windows.open(6);
    r.windows.take(13);
    r.windows.take(15);
    expect(r.icons()).toEqual(['Scroll of Transfer Piercing', 'Wing Cape', 'Wing Cape']);
    r.press();
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_YES"]')!.click();
    expect(r.sent).toEqual([[6, 13, 15]]);
  });

  it('the awakening window: the lines in the box, "Not awakened" for a plain item, the words of the box', () => {
    const r = rig();
    r.windows.open(7);
    r.windows.take(8);
    r.windows.take(9);
    expect(r.words('WIDC_FROM')).toEqual(['STR +20', 'Attack Speed +15%', 'Max. HP +250']);
    expect(r.words('WIDC_TO')).toEqual(['Not awakened']);
    expect(r.win().querySelector('.hud-window-title')!.textContent).toBe('Transfer Awakening');
    r.press();
    expect(r.box()!.querySelector('[data-control="WIDC_TEXT1"]')!.textContent).toBe(
      "Move the awakening of Sword to Blade? Blade's own awakening is replaced and Sword is left with none. It uses 1 Scroll of Transfer Awakening (Same Kind).",
    );
    r.box()!.querySelector<HTMLElement>('[data-control="WIDC_YES"]')!.click();
    expect(r.sent).toEqual([[7, 8, 9]]);
  });

  it('awakening: a sword with an axe is refused at the slot; From with no awakening is refused at the press', () => {
    const r = rig();
    r.windows.open(7);
    r.windows.take(8);
    r.windows.take(10); // an awakened axe beside an awakened sword
    expect(r.said).toEqual(['Awakening moves only between items of the same kind (sword to sword, helmet to helmet, suit to suit, and so on).']);
    r.windows.take(11); // cloth: not awakenable
    expect(r.said.at(-1)).toBe('Only a suit, weapon, shield, gauntlet, boots or helmet holds an awakening.');
    r.windows.pierce.close();
    r.windows.awaken.close();
    r.windows.open(7);
    r.windows.take(9); // From: a blade with no awakening
    r.windows.take(4);
    r.press();
    expect(r.said.at(-1)).toBe('The From item has no awakening.');
    expect(r.sent).toEqual([]);
  });

  it('closing the window lets everything go, and the bag it opened stays for a desktop', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.take(3);
    r.windows.take(4);
    r.windows.dismiss();
    expect(r.windows.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });

  it('a second use of a scroll while open swaps the Scroll row\'s stack', () => {
    const r = rig();
    r.windows.open(6);
    r.windows.open(12);
    expect([...r.reserved.keys()]).toEqual([12]);
  });
});
