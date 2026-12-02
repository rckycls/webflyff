// @vitest-environment jsdom
// 2026-12-02 (owner: "scale all sizes for mobile to be uniformed in size and position"): the phone's one size rule and one
// place rule for its windows (phoneWindows.ts), and the window frame following them; the HUD's own pieces and the desktop
// as before.
import { afterEach, describe, expect, it } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { WindowFrame, setLayoutBottom } from '../src/world/hud/frame';
import {
  PHONE_MARGIN, PHONE_WINDOW_SCALE, PHONE_WINDOW_SCALES, chosenPhoneWindowScale, phoneWindowScale, phoneWindowSpot, setPhoneWindowSize,
} from '../src/world/hud/phoneWindows';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

function layer(width: number, height: number): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { value: width });
  Object.defineProperty(element, 'clientHeight', { value: height });
  document.body.append(element);
  return element;
}

function phone(on: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, value: (query: string) => ({ matches: on && query.includes('pointer: coarse') }),
  });
}

const scaleOf = (element: HTMLElement): number => Number(/scale\(([\d.]+)\)/.exec(element.style.transform)?.[1] ?? 1);

afterEach(() => {
  setPhoneWindowSize(1);
  delete (window as { matchMedia?: unknown }).matchMedia;
  document.body.replaceChildren();
});

describe('the phone window rule (phoneWindows.ts)', () => {
  it('draws every window at the one scale, smaller only to fit whole with 8 px round it', () => {
    const room = { width: 863, height: 329 };
    expect(phoneWindowScale({ width: 336, height: 300 }, room)).toBe(PHONE_WINDOW_SCALE);
    // too high for the room: as high as it leaves
    expect(phoneWindowScale({ width: 800, height: 440 }, room)).toBeCloseTo((329 - 2 * PHONE_MARGIN) / 440, 5);
    // too wide
    expect(phoneWindowScale({ width: 1200, height: 100 }, room)).toBeCloseTo((863 - 2 * PHONE_MARGIN) / 1200, 5);
    // a room not laid out yet leaves the scale as it is
    expect(phoneWindowScale({ width: 336, height: 300 }, { width: 0, height: 0 })).toBe(PHONE_WINDOW_SCALE);
  });

  it('custom (owner 2026-12-02, "add these 3 as options and make B default"): Window Size Small 0.7, Medium 0.8, Large 0.9', () => {
    expect(PHONE_WINDOW_SCALES).toEqual([0.7, 0.8, 0.9]);
    expect(PHONE_WINDOW_SCALE).toBe(0.8);
    expect(chosenPhoneWindowScale()).toBe(0.8);
    const room = { width: 863, height: 329 };
    setPhoneWindowSize(0);
    expect(phoneWindowScale({ width: 336, height: 300 }, room)).toBe(0.7);
    setPhoneWindowSize(2);
    expect(phoneWindowScale({ width: 336, height: 300 }, room)).toBe(0.9);
    // still no bigger than fits
    expect(phoneWindowScale({ width: 336, height: 400 }, room)).toBeCloseTo((329 - 2 * PHONE_MARGIN) / 400, 5);
  });

  it('puts a window 8 px down across the middle; the bag against the right edge; the others left of it when they fit', () => {
    const room = { width: 863, height: 329 };
    expect(phoneWindowSpot({ width: 263, height: 200 }, room)).toEqual({ x: 300, y: PHONE_MARGIN });
    expect(phoneWindowSpot({ width: 374, height: 235 }, room, 'right')).toEqual({ x: 863 - 8 - 374, y: PHONE_MARGIN });
    // the bag's left edge at 481: a 263 px window in the middle of the 481 px left of it
    expect(phoneWindowSpot({ width: 263, height: 200 }, room, 'center', 481)).toEqual({ x: 109, y: PHONE_MARGIN });
    // a window too wide for that room goes in the middle of the whole room, over the bag
    expect(phoneWindowSpot({ width: 569, height: 313 }, room, 'center', 481)).toEqual({ x: 147, y: PHONE_MARGIN });
  });
});

describe('WindowFrame on a phone', () => {
  it('opens every window at the one scale, 8 px down across the middle, whatever its mobileScale and point', () => {
    phone(true);
    const hud = layer(863, 360);
    setLayoutBottom(hud, 31);
    const quest = new WindowFrame('Quest', art, { width: 336, height: 300 });
    const option = new WindowFrame('Option', art, { width: 400, height: 260, mobileScale: 1, fitWhole: true });
    hud.append(quest.element, option.element);
    quest.open({ x: 20, y: 120 });
    option.open('center');
    for (const frame of [quest, option]) {
      expect(scaleOf(frame.element)).toBe(PHONE_WINDOW_SCALE);
      expect(frame.element.style.getPropertyPriority('transform')).toBe('important');
      expect(frame.element.hasAttribute('data-mobile-window')).toBe(true);
      expect(frame.position.y).toBe(PHONE_MARGIN);
    }
    expect(quest.position.x).toBe(Math.round((863 - 336 * PHONE_WINDOW_SCALE) / 2));
    expect(option.position.x).toBe(Math.round((863 - 400 * PHONE_WINDOW_SCALE) / 2));
  });

  it('moves the others beside the bag as it opens and back to the middle as it closes', () => {
    phone(true);
    const hud = layer(863, 360);
    setLayoutBottom(hud, 31);
    const bag = new WindowFrame('Inventory', art, { width: 468, height: 294 });
    bag.phoneSide = 'right';
    const quest = new WindowFrame('Quest', art, { width: 336, height: 300 });
    hud.append(bag.element, quest.element);
    quest.open('center');
    const middle = quest.position.x;
    bag.open({ x: 0, y: 80 });
    const bagWidth = 468 * PHONE_WINDOW_SCALE;
    expect(bag.position).toEqual({ x: Math.round(863 - 8 - bagWidth), y: PHONE_MARGIN });
    expect(quest.position.x).toBe(Math.round((bag.position.x - 336 * PHONE_WINDOW_SCALE) / 2));
    bag.close();
    expect(quest.position.x).toBe(middle);
  });

  it('redraws an open window at a new Window Size when refitted (the option applied at once), the bag still at the right edge', () => {
    phone(true);
    const hud = layer(863, 360);
    setLayoutBottom(hud, 31);
    const bag = new WindowFrame('Inventory', art, { width: 468, height: 294 });
    bag.phoneSide = 'right';
    const quest = new WindowFrame('Quest', art, { width: 336, height: 200 });
    hud.append(bag.element, quest.element);
    quest.open('center');
    bag.open('center');
    setPhoneWindowSize(0);
    bag.refit();
    quest.refit();
    expect(scaleOf(bag.element)).toBe(0.7);
    expect(scaleOf(quest.element)).toBe(0.7);
    expect(bag.position).toEqual({ x: Math.round(863 - 8 - 468 * 0.7), y: PHONE_MARGIN });
    expect(quest.position.x).toBe(Math.round((bag.position.x - 336 * 0.7) / 2));
    setPhoneWindowSize(2);
    bag.refit();
    expect(scaleOf(bag.element)).toBe(0.9);
    expect(bag.position).toEqual({ x: Math.round(863 - 8 - 468 * 0.9), y: PHONE_MARGIN });
  });

  it('keeps a window the player dragged where it was left', () => {
    phone(true);
    const hud = layer(863, 360);
    const quest = new WindowFrame('Quest', art, { width: 336, height: 300 });
    hud.append(quest.element);
    quest.open('center');
    const title = quest.element.querySelector<HTMLElement>('.hud-window-title')!;
    const at = quest.position;
    title.dispatchEvent(new MouseEvent('pointerdown', { clientX: at.x + 50, clientY: at.y + 5, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: at.x + 10, clientY: at.y + 45, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: at.x + 10, clientY: at.y + 45, button: 0, bubbles: true }));
    const dragged = quest.position;
    expect(dragged).toEqual({ x: at.x - 40, y: at.y + 40 });
    quest.refit();
    expect(quest.position).toEqual(dragged);
    quest.open('center'); // opened again while open: it stays
    expect(quest.position).toEqual(dragged);
  });

  it('leaves the HUD\'s own pieces at their own scale and place', () => {
    phone(true);
    const hud = layer(863, 360);
    const status = new WindowFrame('', art, { width: 200, height: 120, mobileScale: 0.63, phone: 'hud' });
    hud.append(status.element);
    status.open({ x: 0, y: 0 });
    expect(scaleOf(status.element)).toBe(0.63);
    expect(status.element.style.getPropertyPriority('transform')).toBe('');
    expect(status.position).toEqual({ x: 0, y: 0 });
  });

  it('leaves the desktop as Neuz has it: scale 1, the window where it is told', () => {
    phone(false);
    const hud = layer(1280, 720);
    const quest = new WindowFrame('Quest', art, { width: 336, height: 300 });
    hud.append(quest.element);
    quest.open({ x: 20, y: 120 });
    expect(quest.element.style.transform).toBe('');
    expect(quest.element.hasAttribute('data-mobile-window')).toBe(false);
    expect(quest.position).toEqual({ x: 20, y: 120 });
    expect(quest.element.style.getPropertyPriority('left')).toBe('');
  });
});
