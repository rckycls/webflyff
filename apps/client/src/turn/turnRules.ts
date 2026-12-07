// The turned frame's rules (2026-11-24, owner: "phones should only have landscape mode. no way to go portrait"). A touch
// screen held upright draws the game turned a quarter clockwise, as if the phone were on its side with its top to the
// left (the way most players turn a phone): the page's <body> becomes a landscape frame, `box.height` wide and
// `box.width` high, turned onto the screen's box `box` (the page less its safe-area insets). turnedFrame.ts applies these
// to the page; these are the numbers and texts alone.
//
// Frame (x, y) -> page (box.left + box.width - y, box.top + x); page (x, y) -> frame (y - box.top, box.left + box.width - x).

/** The part of the page the turned frame covers, in the page's CSS px (the page's own, untouched coordinates). */
export interface TurnBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A point. */
export interface Point {
  x: number;
  y: number;
}

/** An upright rectangle (as `DOMRect` gives it). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The safe-area insets of the page, in CSS px. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Whether the game is drawn turned: a touch screen whose page is taller than wide (a PC's narrow window keeps its cover). */
export function shouldTurn(width: number, height: number, touch: boolean): boolean {
  return touch && height > width;
}

/** The page's box less its safe-area insets (a notch, the home bar), which the turned frame fills. */
export function turnBox(width: number, height: number, insets: Insets): TurnBox {
  const left = Math.max(0, insets.left), top = Math.max(0, insets.top);
  return {
    left,
    top,
    width: Math.max(1, width - left - Math.max(0, insets.right)),
    height: Math.max(1, height - top - Math.max(0, insets.bottom)),
  };
}

/** The turned frame's size, as the game sees its window: the box's height across, its width down. */
export function frameSize(box: TurnBox): { width: number; height: number } {
  return { width: box.height, height: box.width };
}

/** The CSS transform (from the frame's top left, `transform-origin: 0 0`) that lays the frame onto the box. */
export function frameTransform(box: TurnBox): string {
  return `translate(${box.left + box.width}px, ${box.top}px) rotate(90deg)`;
}

/**
 * 2026-12-08 (owner, "Item tool tip bug in phone"): the CSS transform (from the screen's top left, `transform-origin: 0 0`,
 * the box itself at `left: 0; top: 0`) that draws a box of the browser's top layer, which no turn of the body reaches,
 * where it would be drawn in the turned frame: at the frame's `left`, `top`, turned with the frame, its own transform
 * `own` (about `originX`, `originY` of its box) kept.
 */
export function topLayerTransform(box: TurnBox, left: number, top: number, own = '', originX = 0, originY = 0): string {
  const parts = [frameTransform(box), `translate(${left}px, ${top}px)`];
  if (own !== '' && own !== 'none') {
    if (originX === 0 && originY === 0) parts.push(own);
    else parts.push(`translate(${originX}px, ${originY}px)`, own, `translate(${-originX}px, ${-originY}px)`);
  }
  return parts.join(' ');
}

/** A point of the page (an event's untouched `clientX`, `clientY`) in the frame. */
export function toFrame(box: TurnBox, x: number, y: number): Point {
  return { x: y - box.top, y: box.left + box.width - x };
}

/** A point of the frame (what the game computes) on the page, as `elementFromPoint` wants it. */
export function toPage(box: TurnBox, x: number, y: number): Point {
  return { x: box.left + box.width - y, y: box.top + x };
}

/** A move on the page (`movementX`, `movementY`) as a move in the frame. */
export function moveToFrame(dx: number, dy: number): Point {
  return { x: dy, y: -dx || 0 };
}

/** A page rectangle (a `getBoundingClientRect` of something in the turned frame) as the frame's rectangle. */
export function rectToFrame(box: TurnBox, rect: Box): Box {
  const a = toFrame(box, rect.x, rect.y), b = toFrame(box, rect.x + rect.width, rect.y + rect.height);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

/** A media query's features of the page's size and shape, swapped for the frame: what is the frame's width is the page's height. */
const SIZE_FEATURE = /\b(min-|max-)?(device-)?(width|height)\b/g;
const ORIENTATION = /\b(orientation\s*:\s*)(landscape|portrait)\b/g;
const RATIO = /\b(min-|max-)?(device-)?aspect-ratio(\s*:\s*)(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g;

/**
 * A media query as the frame reads it, asked of the page: `(max-width: 1000px)` of the frame is `(max-height: 1000px)` of
 * the page, a landscape frame is a portrait page, a ratio is the other way up (and a least ratio a most). A query with none
 * of these is returned as it is.
 */
export function swapMedia(query: string): string {
  return query
    .replace(RATIO, (_, prefix = '', device = '', colon: string, a: string, b: string) =>
      `${prefix === 'min-' ? 'max-' : prefix === 'max-' ? 'min-' : ''}${device}aspect-ratio${colon}${b}/${a}`)
    .replace(SIZE_FEATURE, (_, prefix = '', device = '', feature: string) => `${prefix}${device}${feature === 'width' ? 'height' : 'width'}`)
    .replace(ORIENTATION, (_, name: string, value: string) => `${name}${value === 'landscape' ? 'portrait' : 'landscape'}`);
}

/** The viewport units of a CSS value: `100vw` of the frame is `100vh` of the page (and `dvw`, `svw`, `lvw` the same). */
const VIEWPORT_UNIT = /(\d|\.)([dsl]?)v([wh])\b/g;
/** A safe-area inset: the frame already stands inside them, so the game's own are none. */
const SAFE_AREA = /env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*(?:\([^()]*\)[^()]*)*)?\)/g;
/** A one-way pan (`touch-action`): the browser reads it on the screen, so the frame's `pan-y` is the page's `pan-x`. */
const PAN = /\bpan-(x|y|left|right|up|down)\b/g;
const PAN_SWAP: Record<string, string> = { x: 'y', y: 'x', left: 'up', right: 'down', up: 'right', down: 'left' };

/** Whether a rule's declarations hold anything `swapStyle` changes. */
export function hasTurnedStyle(cssText: string): boolean {
  VIEWPORT_UNIT.lastIndex = 0;
  SAFE_AREA.lastIndex = 0;
  PAN.lastIndex = 0;
  return VIEWPORT_UNIT.test(cssText) || SAFE_AREA.test(cssText) || PAN.test(cssText);
}

/** Whether a media query holds anything `swapMedia` changes. */
export function hasTurnedMedia(query: string): boolean {
  return swapMedia(query) !== query;
}

/**
 * A rule's declarations as the turned frame needs them: viewport units across for down (`vw` <-> `vh`), the safe-area
 * insets none (`0px`), one-way pans swapped (`pan-y` <-> `pan-x`: in Chromium a turned box scrolls along its own axes,
 * but `touch-action` is read on the screen's, 2026-11-24 check).
 */
export function swapStyle(cssText: string): string {
  return cssText
    .replace(SAFE_AREA, '0px')
    .replace(VIEWPORT_UNIT, (_, digit: string, kind: string, axis: string) => `${digit}${kind}v${axis === 'w' ? 'h' : 'w'}`)
    .replace(PAN, (_, way: string) => `pan-${PAN_SWAP[way]}`);
}
