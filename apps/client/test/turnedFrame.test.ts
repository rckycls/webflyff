// @vitest-environment jsdom
// The game turned on its side on a touch screen held upright (src/turn/turnedFrame.ts): the body laid on its side, and the
// window's size, the events' points, boxes, `elementFromPoint`, `matchMedia` and the style sheets all said in the frame;
// nothing of it on a PC or a phone really on its side, and all of it taken back as the page turns back.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TURNED_ATTRIBUTE, installTurnedFrame, isTurned } from '../src/turn/turnedFrame';
import type { TurnedFrame } from '../src/turn/turnedFrame';

/** The page's own size, which jsdom does not lay out: the getters the frame reads (and replaces). */
const page = { width: 390, height: 844 };

/** A `matchMedia` for jsdom (which has none): `max-width`, `max-height` and `pointer: coarse` of the page, with change events. */
function fakeMatchMedia(): (query: string) => MediaQueryList {
  return (query: string) => {
    const list = new EventTarget() as EventTarget & { media: string; matches: boolean };
    Object.defineProperty(list, 'media', { value: query });
    Object.defineProperty(list, 'matches', {
      get: () => query.split(' and ').every((part) => {
        const size = /\((max-width|max-height): (\d+)px\)/.exec(part);
        if (size !== null) return (size[1] === 'max-width' ? page.width : page.height) <= Number(size[2]);
        return part.trim() === '(pointer: coarse)';
      }),
    });
    lists.push(list);
    return list as unknown as MediaQueryList;
  };
}
let lists: Array<EventTarget & { media: string }> = [];

/** The page turned to `width` x `height`, as a turn of the device leaves it. */
function turnPage(width: number, height: number): void {
  page.width = width;
  page.height = height;
  window.dispatchEvent(new Event('resize'));
}

/** Where each element stands on the page (jsdom lays nothing out): read by the stubbed `getBoundingClientRect`. */
const placed = new WeakMap<Element, { x: number; y: number; width: number; height: number }>();
let pointsAsked: Array<[number, number]> = [];
const originals = {
  rect: Element.prototype.getBoundingClientRect,
  fromPoint: Document.prototype.elementFromPoint,
};

let frame: TurnedFrame | undefined;
let touch = true;
function install(): TurnedFrame {
  frame = installTurnedFrame(window, () => touch, { trusted: () => true });
  return frame;
}

beforeEach(() => {
  page.width = 390;
  page.height = 844;
  touch = true;
  lists = [];
  pointsAsked = [];
  Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => page.width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => page.height });
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: fakeMatchMedia() });
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const at = placed.get(this) ?? { x: 0, y: 0, width: 0, height: 0 };
    return new DOMRect(at.x, at.y, at.width, at.height);
  };
  Document.prototype.elementFromPoint = function (x: number, y: number) {
    pointsAsked.push([x, y]);
    return document.body;
  };
});

afterEach(() => {
  frame?.dispose();
  frame = undefined;
  Element.prototype.getBoundingClientRect = originals.rect;
  Document.prototype.elementFromPoint = originals.fromPoint;
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe('turnedFrame', () => {
  it('lays the body on its side on a touch screen held upright: the window is the frame\'s, wider than tall', () => {
    install();
    expect(isTurned(document)).toBe(true);
    expect(document.documentElement.hasAttribute(TURNED_ATTRIBUTE)).toBe(true);
    expect(document.body.style.width).toBe('844px');
    expect(document.body.style.height).toBe('390px');
    expect(document.body.style.transform).toBe('translate(390px, 0px) rotate(90deg)');
    expect(document.body.style.transformOrigin).toBe('0 0');
    expect([window.innerWidth, window.innerHeight]).toEqual([844, 390]);
    expect([document.documentElement.clientWidth, document.documentElement.clientHeight]).toEqual([844, 390]);
  });

  it('leaves a PC and a phone really on its side as they are', () => {
    touch = false;
    const before = {
      clientX: Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'clientX'),
      rect: Element.prototype.getBoundingClientRect,
      media: window.matchMedia,
      width: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
    };
    install();
    expect(isTurned(document)).toBe(false);
    expect(window.innerWidth).toBe(390);
    expect(document.body.style.transform).toBe('');
    // nothing of the page replaced, nothing added to it, until it first turns
    expect(Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'clientX')).toEqual(before.clientX);
    expect(Element.prototype.getBoundingClientRect).toBe(before.rect);
    expect(window.matchMedia).toBe(before.media);
    expect(Object.getOwnPropertyDescriptor(window, 'innerWidth')).toEqual(before.width);
    expect(document.documentElement.childElementCount).toBe(2);
    frame!.dispose();
    touch = true;
    page.width = 844;
    page.height = 390;
    install();
    expect(isTurned(document)).toBe(false);
    expect([window.innerWidth, window.innerHeight]).toEqual([844, 390]);
  });

  it('says the browser\'s pointer, mouse and touch points in the frame, and leaves the game\'s own events as they are', () => {
    // jsdom has no movementX/Y: a pair read off the event, as a browser's
    const moved = (event: MouseEvent): [number, number] => (event as MouseEvent & { moved?: [number, number] }).moved ?? [0, 0];
    const hadMovement = 'movementX' in MouseEvent.prototype;
    if (!hadMovement) {
      Object.defineProperty(MouseEvent.prototype, 'movementX', { configurable: true, get(this: MouseEvent) { return moved(this)[0]; } });
      Object.defineProperty(MouseEvent.prototype, 'movementY', { configurable: true, get(this: MouseEvent) { return moved(this)[1]; } });
    }
    install();
    // a finger at the page's (300, 100): in the frame, 100 across and 390 - 300 = 90 down
    const down = new MouseEvent('pointerdown', { clientX: 300, clientY: 100 });
    expect([down.clientX, down.clientY, down.x, down.y]).toEqual([100, 90, 100, 90]);
    expect([down.pageX, down.pageY]).toEqual([100, 90]);
    // a move to the page's right is up the frame
    const move = Object.assign(new MouseEvent('mousemove', { movementX: 12, movementY: 5 }), hadMovement ? {} : { moved: [12, 5] });
    expect([move.movementX, move.movementY]).toEqual([5, -12]);
    if (typeof Touch === 'function') {
      const finger = new Touch({ identifier: 1, target: document.body, clientX: 300, clientY: 100, pageX: 300, pageY: 100 });
      expect([finger.clientX, finger.clientY, finger.pageX, finger.pageY]).toEqual([100, 90, 100, 90]);
    }
    frame!.dispose();
    // the default: only the browser's own (trusted) events are turned; a script's carries the frame's points already
    frame = installTurnedFrame(window, () => true);
    const own = new MouseEvent('click', { clientX: 100, clientY: 90 });
    expect([own.clientX, own.clientY]).toEqual([100, 90]);
    frame.dispose();
    frame = undefined;
    if (!hadMovement) {
      delete (MouseEvent.prototype as unknown as Record<string, unknown>).movementX;
      delete (MouseEvent.prototype as unknown as Record<string, unknown>).movementY;
    }
  });

  it('says boxes in the frame and takes the frame\'s points in elementFromPoint', () => {
    install();
    const button = document.createElement('button');
    document.body.append(button);
    // a 40 x 20 button at the frame's (100, 50): on the upright page 20 wide and 40 high at (320, 100)
    placed.set(button, { x: 320, y: 100, width: 20, height: 40 });
    const box = button.getBoundingClientRect();
    expect([box.x, box.y, box.width, box.height, box.right, box.bottom]).toEqual([100, 50, 40, 20, 140, 70]);
    expect(document.elementFromPoint(120, 60)).toBe(document.body);
    // the frame's (120, 60) is the page's (390 - 60, 120)
    expect(pointsAsked).toEqual([[330, 120]]);
  });

  it('answers matchMedia for the frame, and tells its listeners as the game turns', () => {
    install();
    const narrow = window.matchMedia('(max-width: 600px)');
    // the frame is 844 wide, though the page is 390
    expect(narrow.matches).toBe(false);
    expect(window.matchMedia('(max-width: 1000px) and (pointer: coarse)').matches).toBe(true);
    // a query of no size is the browser's own
    expect(window.matchMedia('(pointer: coarse)')).toBe(lists.at(-1));
    const changes: boolean[] = [];
    narrow.addEventListener('change', (event) => changes.push((event as MediaQueryListEvent).matches));
    // the touch rule finds a mouse: unturned, the page's 390 is narrow
    touch = false;
    frame!.update();
    expect(narrow.matches).toBe(true);
    expect(changes).toEqual([true]);
  });

  it('swaps the style sheets\' media queries, viewport units, insets and pans while turned, and puts them back', () => {
    const style = document.createElement('style');
    style.textContent = '@media (max-width: 1000px) and (max-height: 400px) { .bar { height: 30vh; touch-action: pan-y; } }\n'
      + '.pad { padding-top: env(safe-area-inset-top); width: min(100vw, 34rem); }\n.plain { color: red; }';
    document.head.append(style);
    install();
    const rules = style.sheet!.cssRules;
    const media = rules[0] as CSSMediaRule;
    expect(media.media.mediaText).toBe('(max-height: 1000px) and (max-width: 400px)');
    expect((media.cssRules[0] as CSSStyleRule).style.getPropertyValue('height')).toBe('30vw');
    expect((media.cssRules[0] as CSSStyleRule).style.getPropertyValue('touch-action')).toBe('pan-x');
    expect((rules[1] as CSSStyleRule).style.getPropertyValue('padding-top')).toBe('0px');
    expect((rules[1] as CSSStyleRule).style.getPropertyValue('width')).toBe('min(100vh, 34rem)');
    expect((rules[2] as CSSStyleRule).style.getPropertyValue('color')).toBe('red');
    // the phone really turned on its side: the page's own rules again
    turnPage(844, 390);
    expect(media.media.mediaText).toBe('(max-width: 1000px) and (max-height: 400px)');
    expect((media.cssRules[0] as CSSStyleRule).style.getPropertyValue('height')).toBe('30vh');
    expect((media.cssRules[0] as CSSStyleRule).style.getPropertyValue('touch-action')).toBe('pan-y');
    expect((rules[1] as CSSStyleRule).style.getPropertyValue('padding-top')).toBe('env(safe-area-inset-top)');
  });

  it('turns back as the phone turns on its side (the game hears the page\'s own resize), and turns again upright', () => {
    install();
    const heard: Array<[number, number]> = [];
    window.addEventListener('resize', () => heard.push([window.innerWidth, window.innerHeight]));
    turnPage(844, 390);
    expect(isTurned(document)).toBe(false);
    expect(document.body.style.transform).toBe('');
    expect(document.documentElement.style.overflow).toBe('');
    turnPage(390, 844);
    expect(isTurned(document)).toBe(true);
    // one resize each, the page's own, read after the frame changed
    expect(heard).toEqual([[844, 390], [844, 390]]);
  });

  it('tells the game with a resize when it turns with no resize of the page, and looks again after a late turn', () => {
    vi.useFakeTimers();
    try {
      touch = false;
      install();
      const heard: Array<[number, number]> = [];
      window.addEventListener('resize', () => heard.push([window.innerWidth, window.innerHeight]));
      touch = true;
      frame!.update();
      expect(heard).toEqual([[844, 390]]);
      // iOS: the turn is said, the size comes late with no resize
      page.width = 844;
      page.height = 390;
      page.width = 390;
      page.height = 844;
      window.dispatchEvent(new Event('orientationchange'));
      expect(heard).toHaveLength(1);
      page.width = 844;
      page.height = 390;
      vi.advanceTimersByTime(300);
      expect(isTurned(document)).toBe(false);
      expect(heard).toEqual([[844, 390], [844, 390]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes everything back as it is disposed', () => {
    install();
    frame!.dispose();
    frame = undefined;
    expect(isTurned(document)).toBe(false);
    expect(window.innerWidth).toBe(390);
    expect(new MouseEvent('click', { clientX: 300, clientY: 100 }).clientX).toBe(300);
    expect(document.body.getAttribute('style') ?? '').toBe('');
  });
});
