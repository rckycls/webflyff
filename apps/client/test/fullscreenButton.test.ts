// @vitest-environment jsdom
// custom (owner 2026-11-27): the full screen button (hud/fullscreenButton.ts): its name and icon follow the page in and
// out of full screen, both icons load at once; an iPhone's press tells how to add the game to the Home Screen; in the
// Home Screen app, and in a browser that has neither, there is no button.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FULLSCREEN_EXIT_ICON, FULLSCREEN_EXIT_LABEL, FULLSCREEN_ICON, FULLSCREEN_LABEL, FullscreenButton, HOME_SCREEN_HINT,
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

function make(homeScreenHint: (text: string) => void = () => {}, withArt: UiArt = art): FullscreenButton {
  const button = new FullscreenButton(withArt, document, { touch: () => false, homeScreenHint });
  document.body.append(button.element);
  made.push(button);
  return button;
}

/** A browser with the full screen API (a PC, Android, an iPad). */
function fullscreenBrowser(request: () => Promise<void> = vi.fn(async () => {})): void {
  stub(document, 'fullscreenEnabled', true);
  stub(document.documentElement, 'requestFullscreen', request);
  stub(document, 'fullscreenElement', null);
}

/** Safari on an iPhone: no full screen for a page, `navigator.standalone` false (in Safari) or true (Home Screen app). */
function iPhone(standalone: boolean): void {
  stub(document, 'fullscreenEnabled', undefined);
  stub(document.documentElement, 'requestFullscreen', undefined);
  stub(document, 'webkitFullscreenEnabled', undefined);
  stub(document.documentElement, 'webkitRequestFullscreen', undefined);
  stub(window.navigator, 'standalone', standalone);
}

describe('FullscreenButton', () => {
  it('out of full screen: "Full Screen", the corners pointing out; in it: "Exit Full Screen", pointing in', () => {
    fullscreenBrowser();
    const button = make();
    const icon = button.element.querySelector<HTMLElement>('.hud-mobile-tool-icon')!;
    expect(button.mode).toBe('fullscreen');
    expect(button.element.hidden).toBe(false);
    expect(button.element.getAttribute('aria-label')).toBe(FULLSCREEN_LABEL);
    expect(icon.style.backgroundImage).toContain(FULLSCREEN_ICON);
    stub(document, 'fullscreenElement', document.documentElement);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(button.element.getAttribute('aria-label')).toBe(FULLSCREEN_EXIT_LABEL);
    expect(icon.style.backgroundImage).toContain(FULLSCREEN_EXIT_ICON);
  });

  it('a press asks for full screen', () => {
    const request = vi.fn(async () => {});
    fullscreenBrowser(request);
    make().element.click();
    expect(request).toHaveBeenCalledOnce();
  });

  it('both icons are asked for at once', () => {
    fullscreenBrowser();
    const asked: string[] = [];
    make(() => {}, { url: (key: string) => { asked.push(key); return `/${key}`; }, sheets: null } as unknown as UiArt);
    expect(asked).toEqual(expect.arrayContaining([FULLSCREEN_ICON, FULLSCREEN_EXIT_ICON]));
  });

  it("an iPhone in Safari: the button shows, and a press tells how to add the game to the Home Screen", () => {
    iPhone(false);
    const hint = vi.fn();
    const button = make(hint);
    expect(button.mode).toBe('homeScreen');
    expect(button.element.hidden).toBe(false);
    expect(button.element.getAttribute('aria-label')).toBe(FULLSCREEN_LABEL);
    button.element.click();
    expect(hint).toHaveBeenCalledWith(HOME_SCREEN_HINT);
    expect(HOME_SCREEN_HINT).toContain('Add to Home Screen');
  });

  it('the Home Screen app (an iPhone\'s, or a phone\'s in full screen display mode): no button', () => {
    iPhone(true);
    expect(make().element.hidden).toBe(true);
    for (const undo of stubs.splice(0).reverse()) undo();
    fullscreenBrowser();
    stub(window, 'matchMedia', (query: string) => ({ matches: query.includes('display-mode: fullscreen') }));
    expect(make().mode).toBe('none');
  });

  it('a browser with neither (not an iPhone, no full screen): no button', () => {
    stub(document, 'fullscreenEnabled', undefined);
    stub(document.documentElement, 'requestFullscreen', undefined);
    expect('standalone' in window.navigator).toBe(false);
    expect(make().element.hidden).toBe(true);
  });
});
