// The item tooltip on screen (2026-11-05), drawn as Neuz's `CToolTip` draws `PutToolTip_Item`'s text
// (Source/_Interface/tooltip.cpp): the theme's nine `WndTooltipTile00-08.tga` tiles 8 px around the text, the text 3 px in
// and wrapped at 200 px, each run in its colour and style. The lines are `itemTooltip`'s. It no longer says the count,
// which Neuz never prints (the count is on the icon).

import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { OwnState } from '../OwnState';
import { itemTooltip, ultimateSockets, ULTIMATE_NAME_ROOM } from '../items/itemTooltip';
import { showsExSlot } from '../items/exArmorRules'; // custom (owner 2026-12-20): Extreme Armor
import type { TooltipContext, TooltipData, TooltipFlag, TooltipLine, TooltipViewer } from '../items/itemTooltip';
import type { TooltipTax } from '../items/tax';
import { themeKey, themeUrl } from './art';
import type { UiArt } from './art';
import { turnedBoxOf } from '../../turn/turnedFrame';
import { topLayerTransform } from '../../turn/turnRules';

/** An empty equipment slot (`NULL_ID`). */
const NO_ITEM = 0xffffffff;

/**
 * 2026-11-15 (item tooltip gaps): what the world knows that the item tooltip reads beyond the own player: the item's
 * cool-down left (`CCooltimeMgr`), the guild list (`g_GuildMng`), the player names (`CPlayerDataCenter`) and the tax
 * where the player stands (`CTax`). The world screen sets it (`setTooltipWorld`); none of it is there without one.
 */
export interface TooltipWorld {
  cooldownLeft?(itemId: number): number;
  guildName?(guildId: number): string | undefined;
  playerName?(playerId: number): string | undefined;
  tax?(): TooltipTax | null;
  /** 2026-11-19 (VIP perks): the own player's VIP level (0-4), for the NPC shop's VIP price. */
  vipLevel?(): number;
}

let world: TooltipWorld = {};

/** 2026-11-15: the world the tooltips read (`{}` when the world screen goes). */
export function setTooltipWorld(next: TooltipWorld): void {
  world = next;
}

/** 2026-11-19 (VIP perks): the own player's VIP level, 0 without a world screen. */
export function ownVipLevel(): number {
  return world.vipLevel?.() ?? 0;
}

/** custom (owner 2026-11-29, bulk sell): the tax where the own player stands (`CTax`), null without one. */
export function ownTax(): TooltipTax | null {
  return world.tax?.() ?? null;
}

/**
 * The context the own player gives a tooltip: who judges the requirement colours, what is worn, whether this is; 2026-11-09
 * (pets R2) how many of an item the bag holds (`GetItemNumForClient`) and, when given, the own buffs (`hasBuff`); (pets B1)
 * the clock (`time_null()`), a bag item's vis and their end times, and the own buff pet's (`GetVisPetItem`).
 */
export function ownTooltipContext(
  own: OwnState | undefined, item: InventoryItem, flag: TooltipFlag, shopOpen = false,
  hasBuff?: (buffType: number, id: number) => boolean,
): TooltipContext {
  // 2026-11-15: the world's cool-down, names and tax, for every window's tooltip
  const cooldownLeft = world.cooldownLeft?.(item.itemId) ?? 0;
  const lookups: Partial<TooltipContext> = {
    ...(cooldownLeft > 0 ? { cooldownLeft } : {}),
    ...(world.guildName !== undefined ? { guildName: world.guildName.bind(world) } : {}),
    ...(world.playerName !== undefined ? { playerName: world.playerName.bind(world) } : {}),
    ...(world.tax !== undefined ? { tax: world.tax() } : {}),
    ...(world.vipLevel !== undefined ? { vipLevel: world.vipLevel() } : {}),
  };
  if (own === undefined) return { flag, viewer: null, shopOpen, ...lookups };
  const inBag = flag !== 'shop' && own.inventory?.get(item.objectId)?.itemId === item.itemId;
  const keepEnd = inBag ? own.keepEndOf(item.objectId) : undefined;
  const visPet = inBag ? own.visPetOf(item.objectId) : undefined;
  const active = own.visPetItem();
  const activeVisPet = active === undefined ? undefined : own.visPetOf(active.objectId);
  const worn = (part: number): InventoryItem | undefined => {
    const id = own.equipmentObjectIds[part];
    return id === undefined || id === NO_ITEM ? undefined : own.inventory?.get(id);
  };
  const countOf = (itemId: number): number => {
    let count = 0;
    for (const other of own.inventory?.values() ?? []) if (other.itemId === itemId) count += other.count;
    return count;
  };
  return {
    flag, viewer: { sex: own.sex, job: own.job, level: own.level }, worn,
    isWorn: own.equipmentObjectIds.includes(item.objectId), shopOpen, countOf, ...(hasBuff !== undefined ? { hasBuff } : {}),
    now: own.clock(), ...(visPet !== undefined ? { visPet } : {}), ...(activeVisPet !== undefined ? { activeVisPet } : {}),
    ...(keepEnd !== undefined ? { keepEnd } : {}), ...lookups,
  };
}

/**
 * 2026-11-17 (view-equip-options): the context of a View Equipment tooltip (`PutToolTip_Item( ..., APP_QUERYEQUIP )`,
 * WndManager.cpp:6226-6232): the player shown judges the requirement colours, its worn parts count its set pieces and give
 * its set +N, and the item is worn. The world's names are read as for any tooltip; the cool-down is the own player's, not
 * asked here.
 */
export function queryEquipTooltipContext(viewer: TooltipViewer, worn: (part: number) => InventoryItem | undefined): TooltipContext {
  return {
    flag: 'queryEquip', viewer, worn, isWorn: true,
    ...(world.guildName !== undefined ? { guildName: world.guildName.bind(world) } : {}),
    ...(world.playerName !== undefined ? { playerName: world.playerName.bind(world) } : {}),
  };
}

/**
 * 2026-11-09 (pets R2): a tooltip of `lines` in `CToolTip`'s frame (the item tooltip's look), for the windows that put
 * their own text up (`g_toolTip.PutToolTip` with a `CEditString`, the pet window's steps).
 */
export function createTooltip(doc: Document, art: UiArt, lines: readonly TooltipLine[]): HTMLElement {
  const details = doc.createElement('div');
  details.className = 'inventory-details hud-item-tooltip';
  details.setAttribute('role', 'tooltip');
  details.append(tooltipFrame(doc, art), tooltipText(doc, lines));
  return details;
}

/** The nine `WndTooltipTile00-08.tga` tiles: 0 top-left, 1 top, 2 top-right, 3 left, 4 centre, 5 right, 6-8 the bottom. */
function tooltipFrame(doc: Document, art: UiArt): HTMLElement {
  const frame = doc.createElement('div');
  frame.className = 'hud-item-tooltip-frame';
  frame.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 9; i++) {
    const tile = doc.createElement('div');
    tile.style.backgroundImage = themeUrl(art, `WndTooltipTile${String(i).padStart(2, '0')}.tga`);
    frame.append(tile);
  }
  return frame;
}

/** The lines, each run in its colour and style. */
function tooltipText(doc: Document, lines: readonly TooltipLine[]): HTMLElement {
  const text = doc.createElement('div');
  text.className = 'hud-item-tooltip-text';
  for (const line of lines) {
    const row = doc.createElement('div');
    row.className = 'hud-item-tooltip-line';
    for (const run of line) {
      const span = doc.createElement('span');
      span.textContent = run.text;
      span.style.color = css(run.color);
      if (run.bold) span.style.fontWeight = 'bold';
      if (run.strike) span.style.textDecoration = 'line-through';
      row.append(span);
    }
    text.append(row);
  }
  return text;
}

/** `#RRGGBB` of a tooltip colour. */
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** The tooltip of `item` (`prop` its row of propItem.txt, undefined for an item the catalog lacks). */
export function createItemDetails(
  doc: Document, art: UiArt, data: TooltipData, item: InventoryItem, prop: WebItemProp | undefined, ctx: TooltipContext,
): HTMLElement {
  const details = doc.createElement('div');
  // 2026-11-15: a comparison tooltip is its own kind of box, so the page's one "Item details" stays one
  details.className = ctx.equipped === true ? 'inventory-compare hud-item-tooltip hud-item-tooltip-sub' : 'inventory-details hud-item-tooltip';
  details.setAttribute('role', 'group');
  details.setAttribute('aria-label', ctx.equipped === true ? 'Equipped item details' : 'Item details');
  const lines: TooltipLine[] = prop === undefined
    ? [[{ text: `Unknown item #${item.itemId}`, color: 0x2e70a9, bold: true }]]
    : itemTooltip(item, prop, data, ctx);
  details.append(tooltipFrame(doc, art), tooltipText(doc, lines));
  const sockets = prop === undefined ? null : ultimateSockets(item, prop);
  if (sockets !== null) {
    const [icon, ...row] = ultimateMarks(doc, art, data, sockets, showsExSlot(item, prop!));
    tagName(details, icon!);
    details.append(...row);
  }
  return details;
}

/**
 * 2026-12-20 (owner, "The ultimate tag is off on every item tooltip"): the tag stands in the name's own line, where Neuz's
 * spaces held its room. At Neuz's fixed spot it covered the name's start, and sat half a line low under "[ Equipped ]".
 */
function tagName(details: HTMLElement, icon: HTMLElement): void {
  const name = [...details.querySelectorAll('.hud-item-tooltip-line > span')]
    .find((span) => span.textContent!.startsWith(ULTIMATE_NAME_ROOM));
  if (name === undefined) return;
  name.textContent = name.textContent!.slice(ULTIMATE_NAME_ROOM.length);
  name.before(icon);
}

/**
 * 2026-11-10: an Ultimate item's marks (`CToolTip`, tooltip.cpp:745-780): Icon_Ultimate.dds (`tagName` places it), and
 * with open sockets a 36 px band at the bottom, a WndChgElemItem.bmp a socket every 38 px, each with its jewel's icon.
 */
function ultimateMarks(doc: Document, art: UiArt, data: TooltipData, sockets: readonly number[], ex: boolean): HTMLElement[] {
  // custom (owner 2026-12-20): an Extreme armor's tag is the Ultimate tag's design in the Platinum colour (icon_extreme.png)
  const icon = doc.createElement('img');
  icon.className = 'hud-item-tooltip-ultimate';
  icon.src = art.url(ex ? 'ui/icon_extreme.png' : themeKey('Icon_Ultimate.dds'));
  icon.alt = ex ? 'EX' : '';
  if (sockets.length === 0) return [icon];
  const row = doc.createElement('div');
  row.className = 'hud-item-tooltip-sockets';
  for (const jewel of sockets) {
    const socket = doc.createElement('div');
    socket.className = 'hud-item-tooltip-socket';
    socket.style.backgroundImage = themeUrl(art, 'WndChgElemItem.bmp');
    const prop = jewel === 0 ? undefined : data.itemProps.get(jewel);
    if (prop?.icon) {
      const img = doc.createElement('img');
      img.src = art.url(prop.icon);
      img.alt = prop.name;
      socket.append(img);
      socket.dataset.jewel = String(jewel);
    }
    row.append(socket);
  }
  return [icon, row];
}

/**
 * 2026-11-15: the comparison tooltips of the worn items `worn` (`PutToolTipParts` with TOOL_TIP_SWITCH_SUB1 and SUB2,
 * WndManager.cpp:6499-6539): each the worn item's tooltip with the same flag as the main one, "[ Equipped ]" on top.
 */
export function createComparison(
  doc: Document, art: UiArt, data: TooltipData, worn: readonly InventoryItem[], context: (item: InventoryItem) => TooltipContext,
): HTMLElement[] {
  return worn.map((item) => createItemDetails(doc, art, data, item, data.itemProps.get(item.itemId), { ...context(item), equipped: true }));
}

/**
 * 2026-11-15: the main tooltip and its comparison tooltips on the desktop (`CToolTip`'s sub 1 and sub 2, tooltip.cpp:
 * 432-499): each right of the one before (`left + width + 16` between the text rects, so the frames touch), each above
 * the slot by its own height (their bottoms level), the main one pulled left when the row would leave the screen (V15's
 * fixed 224 / 470; here the row's own width), and one with no room above put as `positionItemDetails` puts it.
 */
export function positionItemComparison(
  main: HTMLElement, subs: readonly HTMLElement[], anchorElement: HTMLElement, doc: Document,
): void {
  const boxes = [main, ...subs];
  // 2026-12-07: over every window (`showOnTop`), before they are measured
  for (const box of boxes) showOnTop(box);
  for (const box of boxes) place(box, { left: '0px', top: '0px', right: 'auto', width: 'max-content' });
  const anchor = anchorElement.getBoundingClientRect(), view = doc.defaultView;
  const screenWidth = view?.innerWidth ?? 1280, screenHeight = view?.innerHeight ?? 720;
  fitToScreenHeight(boxes, screenHeight);
  const sizes = boxes.map((box) => {
    const rect = box.getBoundingClientRect();
    return { width: rect.width || 230, height: rect.height || 80, originX: rect.left, originY: rect.top };
  });
  const total = sizes.reduce((sum, size) => sum + size.width, 0);
  let x = anchor.left;
  if (x + total + 8 > screenWidth) x = screenWidth - total - 8;
  x = Math.max(8, x);
  boxes.forEach((box, i) => {
    const { width, height, originX, originY } = sizes[i]!;
    let y = anchor.top - height - 10;
    if (y < 8) y = Math.min(anchor.bottom + 10, screenHeight - height - 8);
    place(box, { left: x - originX + 'px', top: Math.max(8, y) - originY + 'px' });
    x += width;
  });
}

/**
 * 2026-12-07 (owner: an item's tooltip under the bank, trade or shop window): `box` (an item tooltip, or the phone bag's
 * row of them) shown in the browser's top layer (a manual popover), above every window. Neuz draws its tooltip after
 * every window (`CWndManager`'s `g_toolTip`); here a tooltip in a window was under every window opened after it, as a
 * window is its own stacking context. In the top layer it stays where it is in the page (its window's CSS and events
 * still reach it) but is drawn over all of it, placed against the screen; so this is called before it is placed. A
 * browser without popovers (Safari before 17) keeps it as it was.
 */
export function showOnTop(box: HTMLElement): void {
  if (typeof box.showPopover !== 'function' || !box.isConnected) return;
  try {
    if (box.getAttribute('popover') === 'manual' && box.matches(':popover-open')) return;
    box.setAttribute('popover', 'manual');
    box.showPopover();
    box.classList.add('hud-on-top');
    keepTurned(box);
  } catch {
    leaveTop(box);
  }
}

/** `box` back from the top layer (before it is put in another box: a popover moved in the page is hidden). */
export function leaveTop(box: HTMLElement): void {
  box.removeAttribute('popover');
  box.classList.remove('hud-on-top');
  box.style.removeProperty(TURNED_PLACE);
}

/** The custom property style.css draws a box of the top layer with while the game is turned (`keepTurned`). */
const TURNED_PLACE = '--hud-turned-place';

/** `styles` written on `box`'s style (its place, said in the game's frame), and the box kept turned with the game. */
function place(box: HTMLElement, styles: Partial<Record<'position' | 'left' | 'top' | 'right' | 'bottom' | 'width' | 'maxHeight'
  | 'transform' | 'transformOrigin', string>>): void {
  Object.assign(box.style, styles);
  keepTurned(box);
}

/**
 * 2026-12-08 (owner, "Item tool tip bug in phone"): the top layer (`showOnTop`) is drawn against the screen, which no turn
 * of the body reaches: on a phone held upright, the game laid on its side (turnedFrame.ts), the bag's card and every
 * item tooltip stood upright, at the frame's numbers read on the screen, and mostly off it. While the game is turned, a
 * box on top is drawn through the frame's own turn (turnRules.ts `topLayerTransform`, which style.css puts in place of
 * its own place: `html[data-turned] .hud-on-top[popover]`), so its `left`, `top` and `transform`, written in the frame as
 * everything here writes them, land where the body would draw them, and its boxes (`getBoundingClientRect`, said in the
 * frame) read as they would there. Called after each change of them, before the box is measured.
 */
function keepTurned(box: HTMLElement): void {
  const turn = box.classList.contains('hud-on-top') ? turnedBoxOf(box.ownerDocument) : null;
  if (turn === null) {
    box.style.removeProperty(TURNED_PLACE);
    return;
  }
  const { left, top, transform, transformOrigin } = box.style;
  const own = transform.trim();
  const [originX, originY] = own === '' || own === 'none' ? [0, 0] : originOf(transformOrigin, box);
  box.style.setProperty(TURNED_PLACE,
    topLayerTransform(turn, Number.parseFloat(left) || 0, Number.parseFloat(top) || 0, own, originX, originY));
}

/** A `transform-origin` written on `box` (px, % or words; none is its middle, as CSS's own), in px of its box. */
function originOf(text: string, box: HTMLElement): [number, number] {
  const words = text.trim().split(/\s+/).filter((word) => word !== '');
  const size = [box.offsetWidth, box.offsetHeight] as const;
  const at = (word: string | undefined, axis: 0 | 1): number => {
    if (word === undefined || word === 'center') return size[axis] / 2;
    if (word === 'left' || word === 'top') return 0;
    if (word === 'right' || word === 'bottom') return size[axis];
    if (word.endsWith('%')) return (Number.parseFloat(word) / 100) * size[axis];
    return Number.parseFloat(word) || 0;
  };
  return [at(words[0], 0), at(words[1], 1)];
}

/**
 * The phone bag's card: `box`, its tooltip with its close box and buttons, or the row of it and the comparison tooltips
 * (2026-11-15, side by side, bottoms level), for `bag` (the bag's window).
 *
 * 2026-12-07 (owner: "the item tooltip for mobile ... in one whole display ... without scrollers. Maybe make the font
 * smaller"): it no longer scrolls inside the bag's height (2026-12-03); it is shown whole above every window
 * (`showOnTop`), at the bag's scale, drawn smaller when it would be taller than the screen or wider than its room, so
 * every line and button shows with no scroll bar. It stands left of the bag when it fits there, clear of every item (the
 * bag is at the screen's right), else over the bag's right as before; its bottom level with the bag's, moved up no
 * higher than 8 px under the screen's top.
 */
export function placePhoneCard(box: HTMLElement, bag: HTMLElement, doc: Document): void {
  const view = doc.defaultView;
  const screenWidth = view?.innerWidth ?? 800, screenHeight = view?.innerHeight ?? 360;
  const at = bag.getBoundingClientRect();
  const bagScale = bag.offsetWidth > 0 && at.width > 0 ? at.width / bag.offsetWidth : 1;
  showOnTop(box);
  place(box, {
    position: 'fixed', left: '0px', top: '0px', right: 'auto', bottom: 'auto', maxHeight: 'none', transform: '', transformOrigin: '0 0',
  });
  box.style.setProperty('--compare-max-height', 'none');
  // measured at 0 0 at its whole size: where a fixed box starts (the screen's corner, or a scaled window's without the top
  // layer) and the scale it is drawn at there (1, or that window's)
  const rect = box.getBoundingClientRect();
  const width = box.offsetWidth, height = Math.max(box.offsetHeight, box.scrollHeight);
  if (width <= 0 || height <= 0) return;
  const k = rect.width > 0 ? rect.width / width : 1;
  const tall = Math.min(bagScale, (screenHeight - 16) / height);
  const beside = width * tall <= at.left - 12;
  const scale = beside ? tall : Math.min(tall, (screenWidth - 16) / width);
  const right = beside ? at.left - 4 : Math.min(at.right - 12 * bagScale, screenWidth - 8);
  const x = Math.max(8, right - width * scale);
  const y = Math.max(8, Math.min(at.bottom - 6 * bagScale, screenHeight - 8) - height * scale);
  place(box, {
    left: `${(x - rect.left) / k}px`, top: `${(y - rect.top) / k}px`, transform: Math.abs(scale / k - 1) < 0.001 ? '' : `scale(${scale / k})`,
  });
}

/**
 * 2026-12-03 (owner: "Inventory tool tip cannot close and going over the screen"): tooltips taller than the screen (a +10
 * set piece with cards and awakenings, a pet) drawn smaller, all of them by one scale from their top left, so every line
 * shows within the screen less 8 px above and below. Each is measured at its whole height: the desktop's CSS cut one off
 * at the screen's height (`overflow: hidden`), its last lines lost. A mouse tooltip takes no pointer, so it cannot scroll.
 */
function fitToScreenHeight(boxes: readonly HTMLElement[], screenHeight: number): void {
  let fit = 1;
  for (const box of boxes) {
    place(box, { transform: '', transformOrigin: '', maxHeight: 'none' });
    // the box's drawn height to its layout height: the scale of the window it is in (1 on the desktop)
    const drawn = box.getBoundingClientRect().height, layout = box.offsetHeight;
    const k = layout > 0 && drawn > 0 ? drawn / layout : 1;
    const whole = Math.max(box.scrollHeight, layout) * k;
    if (whole > 0) fit = Math.min(fit, (screenHeight - 16) / whole);
  }
  if (fit >= 1 || !(fit > 0)) return;
  for (const box of boxes) place(box, { transform: `scale(${fit})`, transformOrigin: '0 0' });
}

/**
 * Where Neuz puts an item tooltip (`CToolTip::PutToolTip`'s position 0, tooltip.cpp:406-490): above the hovered slot,
 * 10 px clear of it, moved in when it would leave the screen (below the slot when there is no room above).
 */
export function positionItemDetails(details: HTMLElement, anchorElement: HTMLElement, doc: Document): void {
  // 2026-11-05 (the owner: a tooltip away from its item, and a thin one wrapping over many lines at the bag's right): it
  // is measured at its own width at the screen's top left first. Measured where the CSS first puts it (past the left
  // edge), it shrank to its narrowest word, and its place and height were worked out from that size.
  // 2026-12-07: over every window (`showOnTop`), before it is measured
  showOnTop(details);
  place(details, { left: '0px', top: '0px', right: 'auto', width: 'max-content' });
  const view = doc.defaultView;
  const screenWidth = view?.innerWidth ?? 1280, screenHeight = view?.innerHeight ?? 720;
  fitToScreenHeight([details], screenHeight);
  const anchor = anchorElement.getBoundingClientRect(), rect = details.getBoundingClientRect();
  // a fixed box under a moved or scaled window starts at that window's corner, not the screen's: measured here, at 0 0
  const originX = rect.left, originY = rect.top;
  const width = rect.width || 230, height = rect.height || 80;
  let x = anchor.left, y = anchor.top - height - 10;
  if (x + width + 8 > screenWidth) x = screenWidth - width - 8;
  if (y < 8) y = Math.min(anchor.bottom + 10, screenHeight - height - 8);
  place(details, { left: Math.max(8, x) - originX + 'px', top: Math.max(8, y) - originY + 'px' });
}
