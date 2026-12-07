// The game always in landscape on a touch screen (2026-11-24, owner: "i want to be able to rotate view in landscape
// without help of phone rotate settings", then "phones should only have landscape mode. no way to go portrait"). A phone
// held upright, its rotation lock on or not, draws the game turned a quarter clockwise (turnRules.ts): the page's <body>
// becomes a landscape frame laid on its side. A phone really on its side, and a PC (whose narrow window keeps the cover of
// landscape.ts), are left as they are.
//
// Everything under the body is turned, and the game, written for a landscape page, must see one:
// - the window's size (`innerWidth`, `innerHeight`, the root's `clientWidth`/`clientHeight`) is the frame's;
// - the points of the browser's own events (`clientX`/`clientY`, `pageX`/`pageY`, `x`/`y`, `movementX`/`movementY` of
//   mouse and pointer events, and of each touch) are said in the frame; the game's own events carry the frame's already;
// - boxes (`getBoundingClientRect`, `getClientRects`) are the frame's, and `elementFromPoint` takes the frame's points;
// - the style sheets' media queries ask the frame's size (`max-width` of the frame is `max-height` of the page), their
//   viewport units are the frame's (`vw` <-> `vh`), their safe-area insets none (the frame stands inside them), and their
//   one-way pans (`touch-action: pan-y`) are swapped, as the browser reads them on the screen; `matchMedia` the same.
// Turning or unturning tells the game with a `resize`, as a turn of the device does.

import { frameSize, frameTransform, hasTurnedMedia, hasTurnedStyle, moveToFrame, rectToFrame, shouldTurn, swapMedia, swapStyle,
  toFrame, toPage, turnBox } from './turnRules';
import type { Box, Insets, TurnBox } from './turnRules';

/** The page's attribute while the game is turned: `<html data-turned>`. */
export const TURNED_ATTRIBUTE = 'data-turned';

/** Whether the game in `doc` is drawn turned now. */
export function isTurned(doc: Document): boolean {
  return doc.documentElement.hasAttribute(TURNED_ATTRIBUTE);
}

/** The box each installed frame covers now (null while not turned), by its document. */
const turnedBoxes = new WeakMap<Document, () => TurnBox | null>();

/**
 * 2026-12-08 (owner, "Item tool tip bug in phone"): the box of the page the turned frame of `doc` covers, null while the
 * game is not turned. For what the body's turn does not reach (the browser's top layer, itemDetails.ts `showOnTop`), so
 * it can be drawn turned the same way (turnRules.ts `topLayerTransform`).
 */
export function turnedBoxOf(doc: Document): TurnBox | null {
  return turnedBoxes.get(doc)?.() ?? null;
}

/** What `installTurnedFrame` gives its owner. */
export interface TurnedFrame {
  /** Looks again (the touch rule changed its mind, a late turn) and turns or unturns the game. */
  update(): void;
  /** Whether the game is drawn turned. */
  turned(): boolean;
  /** Takes every change back: the page as it was. */
  dispose(): void;
}

/** Options for the tests. */
export interface TurnedFrameOptions {
  /** Whether an event is the browser's own (default `isTrusted`): the game's own events carry the frame's points already. */
  trusted?: (event: Event) => boolean;
}

/** How long after a turn of the device it looks again: iOS Safari has given the new size late, with no resize (landscape.ts). */
const LATE_TURN_MS = 300;

/** The body's styles that lay the frame on its side (taken off again as it unturns). */
const BODY_STYLES = ['position', 'left', 'top', 'width', 'height', 'margin', 'overflow', 'transform-origin', 'transform'] as const;

type Undo = () => void;

/** A property's descriptor on `target` or the first of its prototypes that has it. */
function findDescriptor(target: object, name: string): PropertyDescriptor | undefined {
  for (let at: object | null = target; at !== null; at = Object.getPrototypeOf(at) as object | null) {
    const descriptor = Object.getOwnPropertyDescriptor(at, name);
    if (descriptor !== undefined) return descriptor;
  }
  return undefined;
}

/**
 * Puts a getter `make(read)` in place of `target`'s `name` (on `target` itself, over any prototype's), where `read(self)`
 * reads the one it replaces. Nothing when there is no such property (an older browser, jsdom).
 */
function replaceGetter<T>(target: object | undefined, name: string, make: (read: (self: T) => number) => (this: T) => number,
  undo: Undo[]): void {
  if (target === undefined) return;
  const own = Object.getOwnPropertyDescriptor(target, name);
  const found = own ?? findDescriptor(target, name);
  if (found === undefined || (own !== undefined && own.configurable === false)) return;
  const read = found.get !== undefined
    ? (self: T): number => found.get!.call(self) as number
    : (): number => found.value as number;
  Object.defineProperty(target, name, { configurable: true, enumerable: found.enumerable ?? true, get: make(read) });
  undo.push(() => {
    if (own !== undefined) Object.defineProperty(target, name, own);
    else delete (target as Record<string, unknown>)[name];
  });
}

/** Puts `make(original)` in place of the method `target[name]`. */
function replaceMethod<F extends (...args: never[]) => unknown>(target: object | undefined, name: string,
  make: (original: F) => F, undo: Undo[]): void {
  if (target === undefined) return;
  const own = Object.getOwnPropertyDescriptor(target, name);
  const original = (target as Record<string, unknown>)[name];
  if (typeof original !== 'function') return;
  Object.defineProperty(target, name, { configurable: true, writable: true, enumerable: own?.enumerable ?? true, value: make(original as F) });
  undo.push(() => {
    if (own !== undefined) Object.defineProperty(target, name, own);
    else delete (target as Record<string, unknown>)[name];
  });
}

/** A `MediaQueryList` that asks the frame's size while the game is turned (`swapMedia`), the page's otherwise. */
class TurnedQuery extends EventTarget {
  onchange: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null = null;
  private last: boolean;

  constructor(readonly media: string, private readonly plain: MediaQueryList, private readonly swapped: MediaQueryList,
    private readonly turned: () => boolean, private readonly makeEvent: (matches: boolean, media: string) => Event) {
    super();
    this.last = this.matches;
    const check = (): void => this.check();
    plain.addEventListener?.('change', check);
    swapped.addEventListener?.('change', check);
  }

  get matches(): boolean {
    return (this.turned() ? this.swapped : this.plain).matches;
  }

  /** Tells its listeners when the answer changed: the page resized, or the game turned. */
  check(): void {
    const matches = this.matches;
    if (matches === this.last) return;
    this.last = matches;
    const event = this.makeEvent(matches, this.media);
    this.onchange?.call(this as unknown as MediaQueryList, event as MediaQueryListEvent);
    this.dispatchEvent(event);
  }

  addListener(listener: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null): void {
    if (listener !== null) this.addEventListener('change', listener as unknown as EventListener);
  }

  removeListener(listener: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null): void {
    if (listener !== null) this.removeEventListener('change', listener as unknown as EventListener);
  }
}

/** A style sheet's rule that reads differently in the turned frame: its two texts and how each is put. */
interface TurnedRule {
  plain: string;
  swapped: string;
  put(text: string): void;
}

/**
 * Lays the game on its side whenever `isTouch()` and the page is taller than wide, from now and at every resize or turn of
 * the device; `update()` looks again (the touch rule's change). Installed first (main.ts): its `resize` listener runs before
 * the game's, which then read the frame's size.
 */
export function installTurnedFrame(view: Window, isTouch: () => boolean, options: TurnedFrameOptions = {}): TurnedFrame {
  const doc = view.document;
  const trusted = options.trusted ?? ((event: Event): boolean => event.isTrusted);
  const undo: Undo[] = [];
  /** The box the frame covers while turned; null while not. */
  let box: TurnBox | null = null;

  // ---- the page's own size, read before the getters below replace them
  const innerWidth = findDescriptor(view, 'innerWidth');
  const innerHeight = findDescriptor(view, 'innerHeight');
  const readSize = (descriptor: PropertyDescriptor | undefined): number =>
    (descriptor?.get !== undefined ? descriptor.get.call(view) : descriptor?.value) as number ?? 0;
  const pageWidth = (): number => readSize(innerWidth);
  const pageHeight = (): number => readSize(innerHeight);

  // the safe-area insets, read off a probe outside the body (its padding is `env(...)`, which no turn changes); made at the
  // first turn, as everything below: a PC's page and a phone's on its side are never touched
  let probe: HTMLElement | null = null;
  const insets = (): Insets => {
    if (probe === null) {
      probe = doc.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
        + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      doc.documentElement.append(probe);
    }
    const style = view.getComputedStyle(probe);
    const px = (value: string): number => Number.parseFloat(value) || 0;
    return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
  };

  /** The media queries asked from script, the style sheets' rules that read differently turned, and their watcher. */
  const queries = new Map<string, TurnedQuery>();
  const rules: TurnedRule[] = [];
  let sheets: MutationObserver | null = null;
  const putRules = (): void => {
    for (const rule of rules) rule.put(box === null ? rule.plain : rule.swapped);
  };

  let patched = false;
  /** Puts the frame's getters and methods in place of the page's, and reads the style sheets: once, at the first turn. */
  const patch = (): void => {
    if (patched) return;
    patched = true;
    // ---- the window's size
    replaceGetter<Window>(view, 'innerWidth', (read) => function () { return box === null ? read(this) : frameSize(box).width; }, undo);
    replaceGetter<Window>(view, 'innerHeight', (read) => function () { return box === null ? read(this) : frameSize(box).height; }, undo);
    const ElementProto = (view as unknown as { Element?: { prototype: Element } }).Element?.prototype;
    const isRoot = (element: Element): boolean => element === element.ownerDocument?.documentElement;
    replaceGetter<Element>(ElementProto, 'clientWidth', (read) => function () {
      return box !== null && isRoot(this) ? frameSize(box).width : read(this);
    }, undo);
    replaceGetter<Element>(ElementProto, 'clientHeight', (read) => function () {
      return box !== null && isRoot(this) ? frameSize(box).height : read(this);
    }, undo);

    // ---- the points of the browser's events: frame x is the page's y, frame y the page's x across the box
    const MouseProto = (view as unknown as { MouseEvent?: { prototype: MouseEvent } }).MouseEvent?.prototype;
    const pointGetters = (proto: object | undefined, xName: string, yName: string, isTrusted: (self: never) => boolean): void => {
      let readX: ((self: unknown) => number) | undefined;
      let readY: ((self: unknown) => number) | undefined;
      replaceGetter<unknown>(proto, xName, (read) => {
        readX = read;
        return function () {
          return box === null || !isTrusted(this as never) || readY === undefined ? read(this) : toFrame(box, read(this), readY(this)).x;
        };
      }, undo);
      replaceGetter<unknown>(proto, yName, (read) => {
        readY = read;
        return function () {
          return box === null || !isTrusted(this as never) || readX === undefined ? read(this) : toFrame(box, readX(this), read(this)).y;
        };
      }, undo);
    };
    const trustedEvent = (self: Event): boolean => trusted(self);
    pointGetters(MouseProto, 'clientX', 'clientY', trustedEvent);
    pointGetters(MouseProto, 'x', 'y', trustedEvent);
    pointGetters(MouseProto, 'pageX', 'pageY', trustedEvent);
    {
      let readDx: ((self: Event) => number) | undefined;
      let readDy: ((self: Event) => number) | undefined;
      replaceGetter<Event>(MouseProto, 'movementX', (read) => {
        readDx = read;
        return function () { return box === null || !trusted(this) || readDy === undefined ? read(this) : moveToFrame(read(this), readDy(this)).x; };
      }, undo);
      replaceGetter<Event>(MouseProto, 'movementY', (read) => {
        readDy = read;
        return function () { return box === null || !trusted(this) || readDx === undefined ? read(this) : moveToFrame(readDx(this), read(this)).y; };
      }, undo);
    }
    // a touch is always the browser's (the game makes none)
    const TouchProto = (view as unknown as { Touch?: { prototype: Touch } }).Touch?.prototype;
    pointGetters(TouchProto, 'clientX', 'clientY', () => true);
    pointGetters(TouchProto, 'pageX', 'pageY', () => true);

    // ---- boxes and points asked of the page
    const toRect = (rect: Box): DOMRect => {
      const Rect = (view as unknown as { DOMRect?: typeof DOMRect }).DOMRect;
      if (Rect !== undefined) return new Rect(rect.x, rect.y, rect.width, rect.height);
      const { x, y, width, height } = rect;
      return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({ x, y, width, height }) } as DOMRect;
    };
    const turnRect = (rect: DOMRect): DOMRect => (box === null ? rect : toRect(rectToFrame(box, rect)));
    const turnRects = (list: DOMRectList): DOMRectList => {
      if (box === null) return list;
      const rects = Array.from(list, turnRect);
      return Object.assign(rects, { item: (i: number) => rects[i] ?? null }) as unknown as DOMRectList;
    };
    const RangeProto = (view as unknown as { Range?: { prototype: Range } }).Range?.prototype;
    for (const proto of [ElementProto, RangeProto]) {
      replaceMethod<(this: Element | Range) => DOMRect>(proto, 'getBoundingClientRect',
        (original) => function (this: Element | Range) { return turnRect(original.call(this)); }, undo);
      replaceMethod<(this: Element | Range) => DOMRectList>(proto, 'getClientRects',
        (original) => function (this: Element | Range) { return turnRects(original.call(this)); }, undo);
    }
    const DocumentProto = (view as unknown as { Document?: { prototype: Document } }).Document?.prototype;
    replaceMethod<(this: Document, x: number, y: number) => Element | null>(DocumentProto, 'elementFromPoint', (original) => function (x, y) {
      if (box === null) return original.call(this, x, y);
      const at = toPage(box, x, y);
      return original.call(this, at.x, at.y);
    }, undo);
    replaceMethod<(this: Document, x: number, y: number) => Element[]>(DocumentProto, 'elementsFromPoint', (original) => function (x, y) {
      if (box === null) return original.call(this, x, y);
      const at = toPage(box, x, y);
      return original.call(this, at.x, at.y);
    }, undo);

    // ---- media queries asked from script
    const makeEvent = (matches: boolean, media: string): Event => {
      const QueryEvent = (view as unknown as { MediaQueryListEvent?: typeof MediaQueryListEvent }).MediaQueryListEvent;
      if (typeof QueryEvent === 'function') return new QueryEvent('change', { matches, media });
      return Object.assign(new Event('change'), { matches, media });
    };
    replaceMethod<(this: Window, query: string) => MediaQueryList>(view, 'matchMedia', (original) => function (query) {
      const text = String(query);
      if (!hasTurnedMedia(text)) return original.call(this, text);
      let turnedQuery = queries.get(text);
      if (turnedQuery === undefined) {
        turnedQuery = new TurnedQuery(text, original.call(this, text), original.call(this, swapMedia(text)), () => box !== null, makeEvent);
        queries.set(text, turnedQuery);
      }
      return turnedQuery as unknown as MediaQueryList;
    }, undo);

    // ---- the style sheets' rules that read differently turned
    const scanned = new WeakSet<CSSStyleSheet>();
    const scanRules = (list: CSSRuleList): void => {
      for (const rule of Array.from(list)) {
        const media = (rule as Partial<CSSMediaRule>).media;
        if (media !== undefined && typeof media.mediaText === 'string' && hasTurnedMedia(media.mediaText)) {
          const plain = media.mediaText;
          rules.push({ plain, swapped: swapMedia(plain), put: (text) => { media.mediaText = text; } });
        }
        const style = (rule as Partial<CSSStyleRule>).style;
        if (style !== undefined && typeof style.cssText === 'string' && hasTurnedStyle(style.cssText)) {
          const plain = style.cssText;
          rules.push({ plain, swapped: swapStyle(plain), put: (text) => { style.cssText = text; } });
        }
        const inner = (rule as Partial<CSSGroupingRule>).cssRules;
        if (inner !== undefined) scanRules(inner);
      }
    };
    /** Finds the sheets not read yet (one added since, a link just loaded), puts their rules as the game is turned now. */
    const scanSheets = (): void => {
      const from = rules.length;
      for (const sheet of Array.from(doc.styleSheets)) {
        if (scanned.has(sheet)) continue;
        let list: CSSRuleList;
        try {
          list = sheet.cssRules;
        } catch {
          continue; // not loaded yet, or another origin's
        }
        scanned.add(sheet);
        scanRules(list);
      }
      if (box !== null) for (const rule of rules.slice(from)) rule.put(rule.swapped);
    };
    scanSheets();
    // a sheet added later (a style the dev server puts in, a link): the head only, as the game's own nodes change every frame
    sheets = typeof MutationObserver === 'function' ? new MutationObserver((records) => {
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (typeof HTMLLinkElement === 'function' && node instanceof HTMLLinkElement) node.addEventListener('load', scanSheets, { once: true });
        }
      }
      scanSheets();
    }) : null;
    if (doc.head !== null) sheets?.observe(doc.head, { childList: true, subtree: true });
  };

  // ---- laying the body on its side
  const putBody = (): void => {
    const body = doc.body;
    if (box === null) {
      doc.documentElement.removeAttribute(TURNED_ATTRIBUTE);
      doc.documentElement.style.removeProperty('overflow');
      for (const name of BODY_STYLES) body?.style.removeProperty(name);
      return;
    }
    const size = frameSize(box);
    doc.documentElement.setAttribute(TURNED_ATTRIBUTE, '');
    doc.documentElement.style.setProperty('overflow', 'hidden');
    if (body === null) return;
    body.style.setProperty('position', 'fixed');
    body.style.setProperty('left', '0px');
    body.style.setProperty('top', '0px');
    body.style.setProperty('width', `${size.width}px`);
    body.style.setProperty('height', `${size.height}px`);
    body.style.setProperty('margin', '0px');
    body.style.setProperty('overflow', 'hidden');
    body.style.setProperty('transform-origin', '0 0');
    body.style.setProperty('transform', frameTransform(box));
  };

  let lateTurn: ReturnType<typeof setTimeout> | undefined;
  /** Turns or unturns as the page now is; `resizing` when called from the page's own `resize`, which the game hears next. */
  const look = (resizing: boolean): void => {
    const width = pageWidth(), height = pageHeight();
    const next = shouldTurn(width, height, isTouch()) ? turnBox(width, height, insets()) : null;
    const same = next === null ? box === null
      : box !== null && next.left === box.left && next.top === box.top && next.width === box.width && next.height === box.height;
    if (same) return;
    if (next !== null) patch();
    const flipped = (next === null) !== (box === null);
    box = next;
    putBody();
    if (flipped) putRules();
    for (const query of queries.values()) query.check();
    if (!resizing) view.dispatchEvent(new Event('resize'));
  };
  const onResize = (): void => look(true);
  const onTurn = (): void => {
    look(false);
    clearTimeout(lateTurn);
    lateTurn = setTimeout(() => look(false), LATE_TURN_MS);
  };
  // 2026-12-08: the box, for the top layer (`turnedBoxOf`)
  turnedBoxes.set(doc, () => box);
  // in the capture phase: before every listener of the game's on the window
  view.addEventListener('resize', onResize, true);
  view.addEventListener('orientationchange', onTurn, true);
  look(true);

  return {
    update: () => look(false),
    turned: () => box !== null,
    dispose() {
      view.removeEventListener('resize', onResize, true);
      view.removeEventListener('orientationchange', onTurn, true);
      clearTimeout(lateTurn);
      sheets?.disconnect();
      turnedBoxes.delete(doc);
      box = null;
      putBody();
      putRules();
      probe?.remove();
      for (const step of undo.reverse()) step();
    },
  };
}
