// @vitest-environment jsdom
// 2026-11-27 (owner: fps drops): the style sheet's questions about the open windows, as attributes of the world's element
// (world/hud/openWindows.ts), and a write of `hidden` of the value it has, skipped (domWrites.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { skipSameHiddenWrites } from '../src/domWrites';
import { OPEN_WINDOW_MARKS, watchOpenWindows } from '../src/world/hud/openWindows';

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function world(): { world: HTMLElement; hud: HTMLElement; window: (classes: string) => HTMLElement } {
  const world = document.createElement('div');
  world.className = 'world';
  const hud = document.createElement('div');
  hud.className = 'world-hud';
  world.append(hud);
  document.body.append(world);
  const window = (classes: string): HTMLElement => {
    const element = document.createElement('div');
    element.className = `hud-window ${classes}`;
    element.hidden = true;
    hud.append(element);
    return element;
  };
  return { world, hud, window };
}

describe('watchOpenWindows', () => {
  it('marks the world while a window the style sheet asks about is shown, and only then', async () => {
    const { world: w, window } = world();
    const bag = window('hud-inventory');
    const stop = watchOpenWindows(w);
    expect(w.hasAttribute('data-has-inventory')).toBe(false);
    bag.hidden = false;
    await flush();
    expect(w.hasAttribute('data-has-inventory')).toBe(true);
    expect(w.hasAttribute('data-has-inventory-mobile')).toBe(false);
    bag.setAttribute('data-mobile-window', '');
    await flush();
    expect(w.hasAttribute('data-has-inventory-mobile')).toBe(true);
    expect(w.hasAttribute('data-has-quests-inventory-mobile')).toBe(true);
    bag.hidden = true;
    await flush();
    expect(w.hasAttribute('data-has-inventory')).toBe(false);
    expect(w.hasAttribute('data-has-inventory-mobile')).toBe(false);
    stop();
    w.remove();
  });

  it('sees a window put in or taken out, in a layer too, and a class it gains', async () => {
    const { world: w, hud } = world();
    const stop = watchOpenWindows(w);
    const modal = document.createElement('div');
    modal.className = 'hud-modal';
    const village = document.createElement('div');
    village.className = 'hud-select-village';
    modal.append(village);
    hud.append(modal);
    await flush();
    expect(w.hasAttribute('data-has-select-village')).toBe(true);
    expect(w.hasAttribute('data-has-landscape-panels-or-travel')).toBe(true);
    modal.remove();
    await flush();
    expect(w.hasAttribute('data-has-select-village')).toBe(false);
    const jewel = document.createElement('div');
    jewel.className = 'hud-jewel';
    hud.append(jewel);
    await flush();
    expect(w.hasAttribute('data-has-item-windows')).toBe(true);
    jewel.classList.add('hud-resist-item'); // `.hud-jewel:not(.hud-resist-item)`
    await flush();
    expect(w.hasAttribute('data-has-item-windows')).toBe(false);
    stop();
    w.remove();
  });

  it('asks every question the style sheet asks, and the sheet asks no .world:has() any more', () => {
    const css = readFileSync(path.resolve('apps/client/src/style.css'), 'utf8'); // the tests run from the repository's root
    expect(css).not.toContain('.world:has(');
    const asked = new Set([...css.matchAll(/\.world\[data-has-([\w-]+)\]/g)].map((m) => m[1]));
    expect([...asked].sort()).toEqual(OPEN_WINDOW_MARKS.map((m) => m.name).sort());
  });
});

describe('skipSameHiddenWrites', () => {
  it('writes `hidden` only when it changes', async () => {
    skipSameHiddenWrites(HTMLElement.prototype);
    skipSameHiddenWrites(HTMLElement.prototype); // once is enough; twice changes nothing
    const element = document.createElement('div');
    document.body.append(element);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(element, { attributes: true });
    element.hidden = false; // already
    element.hidden = true;
    element.hidden = true; // already
    element.hidden = false;
    await flush();
    observer.disconnect();
    expect(records.map((r) => r.attributeName)).toEqual(['hidden', 'hidden']);
    expect(element.hidden).toBe(false);
    element.remove();
  });
});
