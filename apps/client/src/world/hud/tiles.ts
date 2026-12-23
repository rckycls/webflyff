// The theme's tiled pieces of the controls inside a window, laid as Neuz lays them into the window's surface: the nine
// edit tiles of a text or edit control (WndEditTile00 to 08) and the strip of a tab control (WndTabTile00 to 05, its
// chosen tab WndTabTile10 to 15). The Character window draws both; milestone 2's skill window uses them too.
//
//   CWndBase::AdditionalSkinTexture     _Interface/WndBase.cpp:2524-2619     the nine edit tiles, every 8 px
//   CWndTabCtrl::AdditionalSkinTexture  _Interface/WndControl.cpp:4296-4458  the strip of tabs
//   CWndTabCtrl::OnDraw                 WndControl.cpp:4183-4285             the chosen tab over the strip

import { themeKey, themeUrl } from './art';
import type { UiArt } from './art';

/** `EDIT_HEIGHT` (WndBase.cpp:2575, WndControl.cpp:22): the edit tiles are laid every 8 px both ways. */
export const EDIT = 8;
/** WndEditTile*.tga: 8 x 10, the next row laid over the last 2 px of each but the last. */
const EDIT_TILE_HEIGHT = 10;
/** WndTabTile*.bmp: 8 x 20. */
export const TAB_TILE = 8;
export const TAB_TILE_HEIGHT = 20;

/**
 * A rectangle `columns` by `rows` edit tiles of 8 px filled with the nine pieces of WndEditTile00 to 08, as
 * `CWndBase::AdditionalSkinTexture` lays them (WndBase.cpp:2575-2620): the corners and edges round the middle, each picture
 * 8 x 10 laid every 8 px, so that each row but the last is the top 8 px of its pictures (the next row covers the rest)
 * and the last is all 10. The middle and edge pieces are the same down their height, so a run of them is the picture
 * repeated. Its element goes at the control's top left. `tile` is the control's picture in resdata.inc, whose nine pieces
 * are its name less its last 6 characters, the piece's number in two digits and its extension (`strTile.Left( len - 6 )`,
 * `"%s%02d%s"`, WndBase.cpp:2555-2557): "WndEditTile00.tga" the pieces WndEditTile00 to 08, "WndEditTile200.tga" (the skill
 * window's) WndEditTile200 to 208.
 */
export function editTiles(doc: Document, art: UiArt, columns: number, rows: number, tile = 'WndEditTile00.tga'): HTMLElement {
  const name = (n: number): string => `${tile.slice(0, -6)}${String(n).padStart(2, '0')}${tile.slice(-4)}`;
  const element = doc.createElement('div');
  element.className = 'hud-edit-tiles';
  const xs: Array<[number, number]> = [[0, EDIT], [EDIT, (columns - 2) * EDIT], [(columns - 1) * EDIT, EDIT]];
  const ys: Array<[number, number]> = [[0, EDIT], [EDIT, (rows - 2) * EDIT], [(rows - 1) * EDIT, EDIT_TILE_HEIGHT]];
  ys.forEach(([top, height], row) => {
    xs.forEach(([left, width], column) => {
      if (width <= 0 || height <= 0) return;
      const piece = doc.createElement('div');
      piece.style.left = `${left}px`;
      piece.style.top = `${top}px`;
      piece.style.width = `${width}px`;
      piece.style.height = `${height}px`;
      piece.style.backgroundImage = themeUrl(art, name(row * 3 + column));
      element.append(piece);
    });
  });
  return element;
}

/**
 * custom (owner 2026-12-23, the GM Panel): the nine pieces of WndEditTile00 to 08 round a box laid out by the style sheet, whose
 * size is not known here: the corners as they are, the edges and the middle repeated to its sides. It fills its box.
 */
export function stretchedEditTiles(doc: Document, art: UiArt): HTMLElement {
  const element = doc.createElement('div');
  element.className = 'hud-edit-tiles is-stretched';
  const columns = [`left:0;width:${EDIT}px`, `left:${EDIT}px;right:${EDIT}px`, `right:0;width:${EDIT}px`];
  const rows = [`top:0;height:${EDIT}px`, `top:${EDIT}px;bottom:${EDIT_TILE_HEIGHT}px`, `bottom:0;height:${EDIT_TILE_HEIGHT}px`];
  rows.forEach((row, y) => columns.forEach((column, x) => {
    const piece = doc.createElement('div');
    piece.style.cssText = `${column};${row}`;
    piece.style.backgroundImage = themeUrl(art, `WndEditTile0${y * 3 + x}.tga`);
    element.append(piece);
  }));
  return element;
}

/**
 * The tiles of the strip of tabs, from the left, as `CWndTabCtrl::AdditionalSkinTexture` lays them (:4396-4436): a strip
 * `columns` tiles of 8 px long for `tabs` tabs, each tab `columns / tabs` tiles. The first tab starts with tile 0 and the
 * others with tile 4; a tab's last two tiles are 2 and 3, or 2 and 5 at the end of the strip; the rest are 1.
 */
export function tabStripTiles(columns: number, tabs: number): number[] {
  const size = Math.trunc(columns / Math.max(tabs, 1));
  const tiles: number[] = [];
  let start = 0;
  for (let i = 0; i < columns; i++) {
    if (i === start - 2) {
      tiles[i] = 2;
      i++;
      if (i < columns) tiles[i] = i === columns - 1 ? 5 : 3;
    } else if (i === start) {
      tiles[i] = i === 0 ? 0 : 4;
      start += size;
    } else {
      tiles[i] = 1;
    }
  }
  return tiles;
}

/**
 * A tile of the chosen tab: its WndTabTile number, and where it goes along the strip (its width, 8 px but one).
 * 2026-12-02: any piece of a strip (`tabCanvas` paints them; a piece wider than 8 px is its picture repeated).
 */
export interface TabTile {
  index: number;
  left: number;
  width: number;
}

/**
 * The tiles `CWndTabCtrl::OnDraw` draws the chosen tab with over the strip (:4185-4219), for tab `chosen` of `tabs` on a
 * strip `columns` tiles long: tile 10 (11 for a tab not first), 11 stretched to `nSize - 3` tiles (`RenderTextureEx`'s
 * scale), 12, then 13 and 14, or 15 for the last tab.
 */
export function chosenTabTiles(columns: number, tabs: number, chosen: number): TabTile[] {
  const size = Math.trunc(columns / Math.max(tabs, 1));
  const x = TAB_TILE * size * chosen;
  const tiles: TabTile[] = [
    { index: chosen === 0 ? 10 : 11, left: x, width: TAB_TILE },
    { index: 11, left: x + TAB_TILE, width: TAB_TILE * (size - 3) },
    { index: 12, left: x + TAB_TILE * (size - 2), width: TAB_TILE },
  ];
  if (chosen === tabs - 1) tiles.push({ index: 15, left: x + TAB_TILE * (size - 1), width: TAB_TILE });
  else {
    tiles.push({ index: 13, left: x + TAB_TILE * (size - 1), width: TAB_TILE }, { index: 14, left: x + TAB_TILE * size, width: TAB_TILE });
  }
  return tiles;
}

/**
 * 2026-12-02 (owner, "There are lines in the tabs of shops"): `CWndTabCtrl`'s strip fitted to a row `width` px long of
 * `tabs` tabs (the NPC shop's, wider than Neuz's and no multiple of 8): each tab a whole number of px (`width * k / tabs`
 * rounded), laid as `tabStripTiles` lays a tab (0 for the first, 4 the others; 1 between; 2, then 3, or 5 at the strip's
 * end), then the chosen tab over them as `chosenTabTiles` (10, or 11 not first; 11 between; 12, then 13 and 14 over the
 * next tab's start, or 15 at the end). A middle piece is its picture repeated (tiles 1 and 11 are alike in every column).
 */
export function fittedTabPieces(width: number, tabs: number, chosen: number): TabTile[] {
  const n = Math.max(tabs, 1);
  const edge = (k: number): number => Math.round((width * k) / n);
  const middle = (left: number, right: number): number => Math.max(0, right - left - 3 * TAB_TILE);
  const pieces: TabTile[] = [];
  for (let k = 0; k < n; k++) {
    const left = edge(k), right = edge(k + 1);
    pieces.push(
      { index: k === 0 ? 0 : 4, left, width: TAB_TILE },
      { index: 1, left: left + TAB_TILE, width: middle(left, right) },
      { index: 2, left: right - 2 * TAB_TILE, width: TAB_TILE },
      { index: k === n - 1 ? 5 : 3, left: right - TAB_TILE, width: TAB_TILE },
    );
  }
  if (chosen >= 0 && chosen < n) {
    const left = edge(chosen), right = edge(chosen + 1);
    pieces.push(
      { index: chosen === 0 ? 10 : 11, left, width: TAB_TILE },
      { index: 11, left: left + TAB_TILE, width: middle(left, right) },
      { index: 12, left: right - 2 * TAB_TILE, width: TAB_TILE },
    );
    if (chosen === n - 1) pieces.push({ index: 15, left: right - TAB_TILE, width: TAB_TILE });
    else pieces.push({ index: 13, left: right - TAB_TILE, width: TAB_TILE }, { index: 14, left: right, width: TAB_TILE });
  }
  return pieces.filter((piece) => piece.width > 0);
}

const tabPictures = new Map<string, Promise<HTMLImageElement | null>>();

/** A WndTabTile picture, loaded once (null when it cannot be). */
function tabPicture(doc: Document, url: string): Promise<HTMLImageElement | null> {
  let picture = tabPictures.get(url);
  if (picture === undefined) {
    picture = new Promise<HTMLImageElement | null>((resolve) => {
      if (url === '') { resolve(null); return; }
      const image = doc.createElement('img');
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = url;
    });
    tabPictures.set(url, picture);
  }
  return picture;
}

/**
 * 2026-12-02 (owner, "There are lines in the tabs of shops"): a strip's pieces painted in order on one canvas `width` x 20
 * (class `hud-tab-tile`), each at its whole px, a piece wider than 8 px its picture repeated, the later over the earlier,
 * as Neuz renders them into one surface. Each piece was its own element before: at a device pixel ratio that is no whole
 * number (a phone's 2.625, a Windows display at 125 %) or in a window at a fraction of a device pixel, each element's
 * picture drew its edge half-covered and every seam showed as a thin light line. One picture has no seams. `data-tiles`
 * lists the pieces' numbers, for the tests.
 */
export function tabCanvas(doc: Document, art: UiArt, width: number, pieces: readonly TabTile[]): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.className = 'hud-tab-tile';
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = TAB_TILE_HEIGHT;
  canvas.dataset.tiles = pieces.map((piece) => piece.index).join(' ');
  const indices = [...new Set(pieces.map((piece) => piece.index))];
  void Promise.all(indices.map((index) => tabPicture(doc, art.url(themeKey(`WndTabTile${String(index).padStart(2, '0')}.bmp`)))))
    .then((pictures) => {
      if (pictures.every((picture) => picture === null)) return;
      const context = canvas.getContext('2d');
      if (context === null) return;
      context.imageSmoothingEnabled = false;
      const byIndex = new Map(indices.map((index, i) => [index, pictures[i] ?? null]));
      for (const piece of pieces) {
        const picture = byIndex.get(piece.index);
        if (!picture) continue;
        for (let x = 0; x < piece.width; x += TAB_TILE) {
          const w = Math.min(TAB_TILE, piece.width - x);
          context.drawImage(picture, 0, 0, w, TAB_TILE_HEIGHT, piece.left + x, 0, w, TAB_TILE_HEIGHT);
        }
      }
    });
  return canvas;
}

/** 2026-12-02: the pieces of a V15 strip `columns` tiles long: `tabStripTiles`, then `chosenTabTiles` over them. */
export function stripTabPieces(columns: number, tabs: number, chosen: number): TabTile[] {
  return [
    ...tabStripTiles(columns, tabs).map((index, i) => ({ index, left: i * TAB_TILE, width: TAB_TILE })),
    ...chosenTabTiles(columns, tabs, chosen),
  ];
}

/**
 * 2026-11-10 (bank-mail): a whole strip of tabs, `width` px long and 20 px tall, as `CWndTabCtrl` draws it under its pages:
 * the strip's tiles (`tabStripTiles`), the chosen tab's over them (`chosenTabTiles`) and each title over its share, the chosen
 * one black, the others white (`OnDraw`, :4220-4285). A press on a title calls `choose` with its index.
 * 2026-12-02: the tiles on one canvas (`tabCanvas`: no seams between them).
 * custom (owner 2026-12-15, guild-buffs): `fitted` shares the whole width out (`fittedTabPieces`), the titles on the same
 * edges: the guild window's six tabs, which Neuz's 8 px tiles would give 64 px of its 401.
 */
export function tabStrip(
  doc: Document, art: UiArt, width: number, titles: readonly string[], chosen: number, choose?: (tab: number) => void,
  fitted = false,
): HTMLElement {
  const strip = doc.createElement('div');
  strip.className = 'hud-tab-strip';
  strip.style.width = `${width}px`;
  strip.style.height = `${TAB_TILE_HEIGHT}px`;
  const columns = Math.trunc(width / TAB_TILE);
  const drawn = fitted ? width : columns * TAB_TILE;
  const tiles = tabCanvas(doc, art, drawn, fitted
    ? fittedTabPieces(width, titles.length, chosen) : stripTabPieces(columns, titles.length, chosen));
  tiles.style.left = '0px';
  tiles.style.width = `${drawn}px`;
  const share = Math.trunc(columns / Math.max(titles.length, 1)) * TAB_TILE;
  const edge = (k: number): number => (fitted ? Math.round((width * k) / titles.length) : k * share);
  const buttons = titles.map((title, i) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-tab-title';
    button.dataset.tab = String(i);
    button.setAttribute('aria-pressed', String(i === chosen));
    button.textContent = title;
    button.style.left = `${edge(i)}px`;
    button.style.width = `${edge(i + 1) - edge(i)}px`;
    if (choose !== undefined) button.addEventListener('click', () => choose(i));
    return button;
  });
  strip.append(tiles, ...buttons);
  return strip;
}
