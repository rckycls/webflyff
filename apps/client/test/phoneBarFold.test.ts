// @vitest-environment jsdom
// custom (owner 2026-11-30): "For mobile view. Can we add a collapse to left button and expand view for chat and taskbar?
// ... with a left arrow if open and it collapses to the left leaving the button only showing with right arrow to expand"
// (hud/phoneBarFold.ts; the slide itself is style.css's, e2e/phoneBarFold.spec.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { NeuzChat, PHONE_HEIGHT } from '../src/world/hud/neuzChat';
import {
  BAR_FOLD_KEY, FOLD_OBSTACLES, FOLD_TAB_GAP, FOLD_TAB_WIDTH, PhoneBarFold, foldObstacles, foldTabRect, readBarFolded, writeBarFolded,
} from '../src/world/hud/phoneBarFold';
import type { FoldBox, FoldDock } from '../src/world/hud/phoneBarFold';

afterEach(() => { document.body.replaceChildren(); });

/** A Pixel 7 on its side (915 x 412): the bar 403 x 31 at the bottom left, the chat 58 high on it. */
const DOCK: FoldDock = { left: 0, top: 381, width: 403, height: 31 };
const CHAT_TOP = 323;

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

const refusing = {
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('QuotaExceededError'); },
  removeItem: () => { throw new Error('SecurityError'); },
};

function rig(storage = memoryStorage()) {
  const onChange = vi.fn();
  const fold = new PhoneBarFold({ storage, onChange, doc: document });
  const layer = document.createElement('div');
  layer.className = 'world-hud';
  Object.defineProperty(layer, 'clientWidth', { value: 915 });
  Object.defineProperty(layer, 'clientHeight', { value: 412 });
  layer.append(fold.element);
  document.body.append(layer);
  return { fold, layer, storage, onChange, tab: fold.element };
}

describe('the fold kept on the device', () => {
  it("reads '1' as folded, anything else (or nothing) as out", () => {
    expect(readBarFolded(memoryStorage({ [BAR_FOLD_KEY]: '1' }))).toBe(true);
    expect(readBarFolded(memoryStorage({ [BAR_FOLD_KEY]: '0' }))).toBe(false);
    expect(readBarFolded(memoryStorage())).toBe(false);
    expect(readBarFolded(null)).toBe(false);
  });

  it('writes the key while folded and takes it away once out', () => {
    const storage = memoryStorage();
    writeBarFolded(storage, true);
    expect(storage.items.get(BAR_FOLD_KEY)).toBe('1');
    writeBarFolded(storage, false);
    expect(storage.items.has(BAR_FOLD_KEY)).toBe(false);
  });

  it('a storage that refuses (private mode, full) throws nothing: out, and kept for the visit only', () => {
    expect(readBarFolded(refusing)).toBe(false);
    expect(() => writeBarFolded(refusing, true)).not.toThrow();
    expect(() => writeBarFolded(refusing, false)).not.toThrow();
    const { fold, tab } = rig(refusing as unknown as ReturnType<typeof memoryStorage>);
    fold.place(DOCK, CHAT_TOP, () => []);
    tab.click();
    expect(fold.isFolded).toBe(true);
  });
});

describe('foldTabRect: the tab at the right of the chat and the bar', () => {
  it("stands at the bar's right edge, from the chat's top to the bar's bottom", () => {
    expect(foldTabRect(DOCK, CHAT_TOP, [])).toEqual({ left: 403, top: 323, width: FOLD_TAB_WIDTH, height: 89 });
  });

  it("is the bar's height while the chat is closed (its X)", () => {
    expect(foldTabRect(DOCK, null, [])).toEqual({ left: 403, top: 381, width: FOLD_TAB_WIDTH, height: 31 });
  });

  it("never covers a control beside the chat: a 667 x 375 phone's first quick slot makes it the bar's height", () => {
    // measured on a 667 x 375 phone: the bar 356 x 28 at the bottom, the chat 58 high, quick slot 6 at 363, 305 (35 px)
    const dock = { left: 0, top: 347, width: 356, height: 28 };
    const slot: FoldBox = { left: 363, top: 305, right: 398, bottom: 340 };
    const rect = foldTabRect(dock, 289, [slot]);
    expect(rect).toEqual({ left: 356, top: 347, width: FOLD_TAB_WIDTH, height: 28 });
    // clear of the slot, with the gap
    expect(rect.top).toBeGreaterThanOrEqual(slot.bottom + FOLD_TAB_GAP);
  });

  it('a control far to the right, above the chat or hidden leaves it whole', () => {
    const far: FoldBox = { left: 555, top: 323, right: 600, bottom: 368 };
    const above: FoldBox = { left: 400, top: 200, right: 440, bottom: 323 - FOLD_TAB_GAP };
    const hidden: FoldBox = { left: 0, top: 0, right: 0, bottom: 0 };
    expect(foldTabRect(DOCK, CHAT_TOP, [far, above, hidden]).height).toBe(89);
  });

  it('a control only just reaching into the gap round the tab counts', () => {
    const near: FoldBox = { left: 403 + FOLD_TAB_WIDTH + FOLD_TAB_GAP - 1, top: 330, right: 470, bottom: 360 };
    expect(foldTabRect(DOCK, CHAT_TOP, [near]).top).toBe(DOCK.top);
  });
});

describe('PhoneBarFold: the tab', () => {
  it('has no tab on a desktop (no dock): hidden, and the layer not marked', () => {
    const { fold, layer, tab } = rig();
    expect(tab.hidden).toBe(true);
    fold.place(null, null, () => []);
    expect(tab.hidden).toBe(true);
    expect(layer.dataset.barFold).toBeUndefined();
    expect(fold.tabRect).toBeNull();
  });

  it('on a phone stands at their right with ◀ (open), the layer marked open', () => {
    const { fold, layer, tab } = rig();
    fold.place(DOCK, CHAT_TOP, () => []);
    expect(tab.hidden).toBe(false);
    expect(tab.dataset.arrow).toBe('left');
    expect(tab.getAttribute('aria-label')).toBe('Hide chat and task bar');
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    expect(tab.querySelector('path')!.getAttribute('d')).toBe('M9 0 L1 7 L9 14 Z');
    expect(tab.style.left).toBe('403px');
    expect(tab.style.top).toBe('323px');
    expect(tab.style.height).toBe('89px');
    expect(layer.dataset.barFold).toBe('open');
  });

  it('a tap folds them: ▶ at the left edge, the layer marked folded, kept on the device; a tap brings them back', () => {
    const { fold, layer, tab, storage, onChange } = rig();
    fold.place(DOCK, CHAT_TOP, () => []);
    tab.click();
    expect(fold.isFolded).toBe(true);
    expect(tab.dataset.arrow).toBe('right');
    expect(tab.getAttribute('aria-label')).toBe('Show chat and task bar');
    expect(tab.getAttribute('aria-expanded')).toBe('false');
    expect(tab.querySelector('path')!.getAttribute('d')).toBe('M1 0 L9 7 L1 14 Z');
    expect(tab.style.left).toBe('0px');
    expect(tab.style.top).toBe('323px');
    expect(layer.dataset.barFold).toBe('folded');
    expect(storage.items.get(BAR_FOLD_KEY)).toBe('1');
    expect(onChange).toHaveBeenLastCalledWith(true);
    tab.click();
    expect(fold.isFolded).toBe(false);
    expect(tab.dataset.arrow).toBe('left');
    expect(tab.style.left).toBe('403px');
    expect(layer.dataset.barFold).toBe('open');
    expect(storage.items.has(BAR_FOLD_KEY)).toBe(false);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('starts folded where the device folded them the last time', () => {
    const { fold, layer, tab } = rig(memoryStorage({ [BAR_FOLD_KEY]: '1' }));
    expect(fold.isFolded).toBe(true);
    fold.place(DOCK, CHAT_TOP, () => []);
    expect(tab.dataset.arrow).toBe('right');
    expect(tab.style.left).toBe('0px');
    expect(layer.dataset.barFold).toBe('folded');
  });

  it('unfold brings them back (the chat opened by Enter or a button) and is nothing while they are out', () => {
    const { fold, onChange } = rig(memoryStorage({ [BAR_FOLD_KEY]: '1' }));
    fold.place(DOCK, CHAT_TOP, () => []);
    fold.unfold();
    expect(fold.isFolded).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
    fold.unfold();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('a desktop again (a touch laptop let go, a turned tablet): the tab hidden and the mark taken off, the choice kept', () => {
    const { fold, layer, tab } = rig();
    fold.place(DOCK, CHAT_TOP, () => []);
    tab.click();
    fold.place(null, null, () => []);
    expect(tab.hidden).toBe(true);
    expect(layer.dataset.barFold).toBeUndefined();
    expect(fold.isFolded).toBe(true);
    fold.place(DOCK, CHAT_TOP, () => []);
    expect(layer.dataset.barFold).toBe('folded');
  });

  it('reads the controls only when the bar or the chat moved (each frame calls it)', () => {
    const { fold } = rig();
    const obstacles = vi.fn(() => []);
    fold.place(DOCK, CHAT_TOP, obstacles);
    fold.place(DOCK, CHAT_TOP, obstacles);
    fold.place({ ...DOCK }, CHAT_TOP, obstacles);
    expect(obstacles).toHaveBeenCalledTimes(1);
    fold.place(DOCK, null, obstacles);
    expect(obstacles).toHaveBeenCalledTimes(2);
  });
});

describe('foldObstacles: the controls round Attack, in the layer', () => {
  it('reads the quick slots, Attack, Jump, Walk / Run, the S button, AUTO and the flight buttons; a hidden one is an empty box', () => {
    expect(FOLD_OBSTACLES).toBe('.hud-quick-slot, .hud-attack, .hud-jump, .hud-gait, .hud-action-trigger, .hud-auto-button, .hud-flight-button');
    const layer = document.createElement('div');
    const slots = document.createElement('div');
    const slot = document.createElement('button');
    slot.className = 'hud-quick-slot';
    slots.append(slot);
    const attack = document.createElement('button');
    attack.className = 'hud-attack';
    const other = document.createElement('button');
    other.className = 'hud-taskbar-start';
    layer.append(slots, attack, other);
    document.body.append(layer);
    // jsdom lays nothing out: the offsets as a browser gives them, the slot's holder at the layer's origin
    const offsets = (element: HTMLElement, parent: Element | null, left: number, top: number, width: number, height: number) => {
      Object.defineProperty(element, 'offsetParent', { value: parent });
      Object.defineProperty(element, 'offsetLeft', { value: left });
      Object.defineProperty(element, 'offsetTop', { value: top });
      Object.defineProperty(element, 'offsetWidth', { value: width });
      Object.defineProperty(element, 'offsetHeight', { value: height });
    };
    offsets(slots, layer, 0, 0, 667, 375);
    offsets(slot, slots, 363, 305, 35, 35);
    offsets(attack, null, 0, 0, 0, 0);
    expect(foldObstacles(layer)).toEqual([
      { left: 363, top: 305, right: 398, bottom: 340 },
      { left: 0, top: 0, right: 0, bottom: 0 },
    ]);
    expect(foldObstacles(null)).toEqual([]);
  });
});

describe("NeuzChat.dockedTop: the docked chat's top, for the tab", () => {
  const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

  it("is the chat's top on the bar while docked and open; null on a desktop or closed", () => {
    const chat = new NeuzChat({ send: vi.fn(), onFocus: vi.fn(), ownName: () => 'Webby', art });
    const layer = document.createElement('div');
    Object.defineProperty(layer, 'clientWidth', { value: 915 });
    Object.defineProperty(layer, 'clientHeight', { value: 412 });
    layer.append(...chat.elements);
    document.body.append(layer);
    chat.show();
    expect(chat.dockedTop).toBeNull();
    chat.dock({ left: 0, top: 381, width: 403 });
    // its bottom on the bar's top (PHONE_HEIGHT high, drawn at its scale: 1 here, as jsdom matches no phone rule)
    expect(chat.frame.size.height).toBe(PHONE_HEIGHT);
    expect(chat.dockedTop).toBe(chat.frame.position.y);
    expect(chat.dockedTop! + chat.frame.scaledSize.height).toBeCloseTo(381, 0);
    // closed with its X
    chat.element.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click();
    expect(chat.dockedTop).toBeNull();
    chat.dock(null);
    chat.open();
    expect(chat.dockedTop).toBeNull();
    chat.dispose();
  });
});
