// @vitest-environment jsdom
// The item tooltip's place (2026-11-05, the owner: a tooltip far from its item, and a thin one wrapping over many lines
// for the items at the bag's right): measured at its own width before it is placed, then kept on the screen.

import { afterEach, describe, expect, it } from 'vitest';
import { placePhoneCard, positionItemDetails, showOnTop } from '../src/world/hud/itemDetails';

/** A rect of `w` x `h` at (`x`, `y`). */
const rect = (x: number, y: number, w: number, h: number): DOMRect =>
  ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y, toJSON: () => ({}) }) as DOMRect;

/**
 * A tooltip that lays out as a browser would: its natural width (`natural`) and height only when it is measured at its
 * own size (`width: max-content`), else squeezed to `squeezed` x 400 (min-content, wrapped line by line).
 */
function tooltip(natural: { w: number; h: number }, squeezed = 40): HTMLElement {
  const el = document.createElement('div');
  el.style.right = 'calc(100% + 12px)';
  el.getBoundingClientRect = () => {
    const left = parseFloat(el.style.left) || 0, top = parseFloat(el.style.top) || 0;
    return el.style.width === 'max-content' ? rect(left, top, natural.w, natural.h) : rect(left, top, squeezed, 400);
  };
  document.body.append(el);
  return el;
}

const anchor = (x: number, y: number): HTMLElement => {
  const el = document.createElement('button');
  el.getBoundingClientRect = () => rect(x, y, 32, 32);
  document.body.append(el);
  return el;
};

afterEach(() => document.body.replaceChildren());

describe('positionItemDetails', () => {
  it('measures the tooltip at its own width, so an item at the right gets a whole tooltip, kept on the screen', () => {
    Object.assign(window, { innerWidth: 1280, innerHeight: 720 });
    const tip = tooltip({ w: 228, h: 150 });
    positionItemDetails(tip, anchor(1240, 400), document);
    expect(tip.style.width).toBe('max-content');
    expect(tip.style.right).toBe('auto');
    expect(tip.style.left).toBe(`${1280 - 228 - 8}px`);
    // above the item, 10 px clear of it
    expect(tip.style.top).toBe(`${400 - 150 - 10}px`);
  });

  it('under the item when there is no room above, and never past the bottom', () => {
    Object.assign(window, { innerWidth: 1280, innerHeight: 720 });
    const tip = tooltip({ w: 200, h: 150 });
    positionItemDetails(tip, anchor(300, 60), document);
    expect([tip.style.left, tip.style.top]).toEqual(['300px', `${60 + 32 + 10}px`]);
    const tall = tooltip({ w: 200, h: 690 });
    positionItemDetails(tall, anchor(300, 60), document);
    expect(tall.style.top).toBe(`${720 - 690 - 8}px`);
    const taller = tooltip({ w: 200, h: 900 });
    positionItemDetails(taller, anchor(300, 60), document);
    expect(taller.style.top).toBe('8px');
  });
});

/** A popover as Chromium's: `showPopover` opens it (`:popover-open`), or throws when `fails`. */
function popover(fails = false): HTMLElement & { opened: number } {
  const el = Object.assign(document.createElement('div'), { opened: 0 });
  const matches = el.matches.bind(el);
  el.showPopover = () => { if (fails) throw new Error('no'); el.opened++; };
  Object.assign(el, { matches: (selector: string) => (selector === ':popover-open' ? el.opened > 0 : matches(selector)) });
  document.body.append(el);
  return el;
}

describe('showOnTop (2026-12-07: a tooltip in a window was under every window opened after it)', () => {
  it('shows the box as a manual popover, in the top layer, once', () => {
    const box = popover();
    showOnTop(box);
    showOnTop(box);
    expect([box.getAttribute('popover'), box.classList.contains('hud-on-top'), box.opened]).toEqual(['manual', true, 1]);
  });

  it('leaves a box as it was where there are no popovers, or the browser refuses one (it stays shown)', () => {
    const plain = document.createElement('div');
    document.body.append(plain);
    showOnTop(plain);
    expect(plain.hasAttribute('popover')).toBe(false);
    const refused = popover(true);
    showOnTop(refused);
    expect([refused.hasAttribute('popover'), refused.classList.contains('hud-on-top')]).toEqual([false, false]);
  });
});

describe('placePhoneCard (2026-12-07: the phone bag\'s card whole, no scroll bar)', () => {
  /** The bag's window at (`x`, 40), 240 x 300 laid out, drawn at 0.8. */
  function bag(x: number): HTMLElement {
    const el = document.createElement('div');
    Object.defineProperty(el, 'offsetWidth', { value: 240 });
    el.getBoundingClientRect = () => rect(x, 40, 192, 240);
    document.body.append(el);
    return el;
  }
  /** A card `w` x `h` laid out, at its `left`/`top` on the screen (the top layer: no window's scale). */
  function card(w: number, h: number): HTMLElement {
    const el = document.createElement('div');
    Object.defineProperty(el, 'offsetWidth', { value: w });
    Object.defineProperty(el, 'offsetHeight', { value: h });
    Object.defineProperty(el, 'scrollHeight', { value: h });
    el.getBoundingClientRect = () => rect(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0, w, h);
    document.body.append(el);
    return el;
  }

  it('left of the bag at the bag\'s scale, bottoms level, when it fits there', () => {
    Object.assign(window, { innerWidth: 900, innerHeight: 400 });
    const box = card(240, 300);
    placePhoneCard(box, bag(700), document);
    expect(box.style.position).toBe('fixed');
    expect(box.style.transform).toBe('scale(0.8)');
    expect(parseFloat(box.style.left)).toBeCloseTo(700 - 4 - 240 * 0.8);
    expect(parseFloat(box.style.top)).toBeCloseTo(40 + 240 - 6 * 0.8 - 300 * 0.8);
  });

  it('smaller when taller than the screen, its top 8 px down; over the bag\'s right when there is no room left of it', () => {
    Object.assign(window, { innerWidth: 900, innerHeight: 400 });
    const tall = card(240, 600);
    placePhoneCard(tall, bag(700), document);
    expect(tall.style.transform).toBe(`scale(${384 / 600})`);
    expect(tall.style.top).toBe('8px');
    const wide = card(500, 300);
    placePhoneCard(wide, bag(300), document);
    expect(wide.style.transform).toBe('scale(0.8)');
    expect(parseFloat(wide.style.left)).toBeCloseTo(300 + 192 - 12 * 0.8 - 500 * 0.8);
  });
});
