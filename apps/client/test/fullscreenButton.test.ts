// @vitest-environment jsdom
// custom (owner 2026-11-27): the full screen button (hud/fullscreenButton.ts): its name and icon follow the page in and
// out of full screen, both icons load at once, and a browser that cannot gets no button.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FULLSCREEN_EXIT_ICON, FULLSCREEN_EXIT_LABEL, FULLSCREEN_ICON, FULLSCREEN_LABEL, FullscreenButton,
} from '../src/world/hud/fullscreenButton';
import type { UiArt } from '../src/world/hud/art';

const stubs: Array<() => void> = [];
function stub(target: object, name: string, value: unknown): void {
  const own = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  stubs.push(() => {
    if (own === undefined) delete (target as Record<string, unknown>)[name];
    else Object.defineProperty(target, name, own);
  });
}

const made: FullscreenButton[] = [];
afterEach(() => {
  for (const button of made.splice(0)) button.dispose();
  for (const undo of stubs.splice(0).reverse()) undo();
});

const art = { url: (key: string) => `/${key}`, sheets: null } as unknown as UiArt;

function make(): FullscreenButton {
  const button = new FullscreenButton(art, document, () => false);
  document.body.append(button.element);
  made.push(button);
  return button;
}

describe('FullscreenButton', () => {
  it('out of full screen: "Full Screen", the corners pointing out; in it: "Exit Full Screen", pointing in', () => {
    stub(document, 'fullscreenEnabled', true);
    stub(document.documentElement, 'requestFullscreen', vi.fn(async () => {}));
    stub(document, 'fullscreenElement', null);
    const { element } = make();
    const icon = element.querySelector<HTMLElement>('.hud-mobile-tool-icon')!;
    expect(element.hidden).toBe(false);
    expect(element.getAttribute('aria-label')).toBe(FULLSCREEN_LABEL);
    expect(icon.style.backgroundImage).toContain(FULLSCREEN_ICON);
    stub(document, 'fullscreenElement', document.documentElement);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(element.getAttribute('aria-label')).toBe(FULLSCREEN_EXIT_LABEL);
    expect(icon.style.backgroundImage).toContain(FULLSCREEN_EXIT_ICON);
  });

  it('a press asks for full screen', () => {
    const request = vi.fn(async () => {});
    stub(document, 'fullscreenEnabled', true);
    stub(document.documentElement, 'requestFullscreen', request);
    stub(document, 'fullscreenElement', null);
    make().element.click();
    expect(request).toHaveBeenCalledOnce();
  });

  it('both icons are asked for at once', () => {
    stub(document, 'fullscreenEnabled', true);
    stub(document.documentElement, 'requestFullscreen', vi.fn(async () => {}));
    const asked: string[] = [];
    const url = vi.fn((key: string) => { asked.push(key); return `/${key}`; });
    made.push(new FullscreenButton({ url, sheets: null } as unknown as UiArt, document, () => false));
    expect(asked).toEqual(expect.arrayContaining([FULLSCREEN_ICON, FULLSCREEN_EXIT_ICON]));
  });

  it('no button where the browser cannot (iPhone Safari)', () => {
    stub(document, 'fullscreenEnabled', undefined);
    stub(document.documentElement, 'requestFullscreen', undefined);
    expect(make().element.hidden).toBe(true);
  });
});
