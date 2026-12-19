// custom (owner 2026-12-20, "make the x on tooltip on mobile more visible and more accurate to flyff design" and "make the
// buttons more on icons than text like equip, taskbar, lock etc"): the phone item card's close box, the title bars'
// ButtWndExit.tga at twice its size, and its buttons, each an icon (src/icons/actions/, scripts/drawWindowIcons.ts) with
// its name small and bold under it.

import { themeUrl } from './art';
import type { UiArt } from './art';

/** The icon of each card action (`data-item-action`), a key `UiArt.url` knows (ownIcons.ts). */
export const CARD_ACTION_ICONS: Readonly<Record<string, string>> = {
  equip: 'ui/act/equip.png',
  unequip: 'ui/act/unequip.png',
  use: 'ui/act/use.png',
  taskbar: 'ui/act/taskbar.png',
  unlock: 'ui/act/moveout.png', // Move out (of a locked bag place)
  'lock-item': 'ui/act/lock.png',
  'unlock-item': 'ui/act/unlock.png',
  drop: 'ui/act/drop.png',
  trade: 'ui/act/trade.png',
  bank: 'ui/act/bank.png',
  pocket: 'ui/act/pocket.png',
  inventory: 'ui/act/inventory.png',
};

/** `el` (a card button of `action`) as its icon and `label` under it; a button with no icon keeps its words. */
export function dressCardButton(el: HTMLButtonElement, art: UiArt | undefined, action: string, label: string): void {
  el.dataset.itemAction = action;
  const key = CARD_ACTION_ICONS[action];
  if (art === undefined || key === undefined) { el.textContent = label; return; }
  el.classList.add('hud-card-action');
  el.setAttribute('aria-label', label);
  el.title = label;
  const doc = el.ownerDocument;
  const icon = doc.createElement('img'); icon.src = art.url(key); icon.alt = ''; icon.draggable = false;
  const name = doc.createElement('span'); name.textContent = label;
  el.replaceChildren(icon, name);
}

/** The card's close box: the window's own close button (ButtWndExit.tga) when the art is there, else a "×". */
export function cardCloseButton(doc: Document, art: UiArt | undefined, close: () => void): HTMLButtonElement {
  const el = doc.createElement('button');
  el.type = 'button';
  el.className = 'inventory-details-close';
  el.setAttribute('aria-label', 'Close item details');
  if (art !== undefined) {
    el.classList.add('is-window-exit');
    el.style.backgroundImage = themeUrl(art, 'ButtWndExit.tga');
  } else {
    el.textContent = '×';
  }
  el.addEventListener('click', close);
  return el;
}
