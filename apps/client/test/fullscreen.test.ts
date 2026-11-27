// @vitest-environment jsdom
// custom (owner 2026-11-27): the full screen button's rules (src/fullscreen.ts): which browsers can, in and out, Esc held
// on a PC, the landscape lock on a phone, and every refusal ignored.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { canFullscreen, isFullscreen, toggleFullscreen, watchFullscreen } from '../src/fullscreen';

const stubs: Array<() => void> = [];
function stub(target: object, name: string, value: unknown): void {
  const own = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  stubs.push(() => {
    if (own === undefined) delete (target as Record<string, unknown>)[name];
    else Object.defineProperty(target, name, own);
  });
}

afterEach(() => {
  for (const undo of stubs.splice(0).reverse()) undo();
});

/** A browser with the standard API, whose request puts `<html>` in full screen; the calls in order. */
function standardBrowser(): string[] {
  const calls: string[] = [];
  stub(document, 'fullscreenEnabled', true);
  stub(document, 'fullscreenElement', null);
  stub(document.documentElement, 'requestFullscreen', vi.fn(async (options?: FullscreenOptions) => {
    calls.push(`fullscreen ${options?.navigationUI ?? ''}`);
    stub(document, 'fullscreenElement', document.documentElement);
  }));
  stub(document, 'exitFullscreen', vi.fn(async () => {
    calls.push('exit');
    stub(document, 'fullscreenElement', null);
  }));
  stub(window.navigator, 'keyboard', { lock: vi.fn(async (keys: string[]) => { calls.push(`keyboard ${keys.join()}`); }) });
  stub(window.screen, 'orientation', { lock: vi.fn(async (o: string) => { calls.push(`lock ${o}`); }) });
  return calls;
}

describe('canFullscreen', () => {
  it('a browser with the API, allowed: yes', () => {
    standardBrowser();
    expect(canFullscreen(document)).toBe(true);
  });

  it('iPhone Safari (no requestFullscreen on the page, no webkit one): no', () => {
    stub(document.documentElement, 'requestFullscreen', undefined);
    stub(document, 'fullscreenEnabled', undefined);
    expect(canFullscreen(document)).toBe(false);
  });

  it('a frame not allowed full screen: no', () => {
    standardBrowser();
    stub(document, 'fullscreenEnabled', false);
    expect(canFullscreen(document)).toBe(false);
  });

  it("iPad Safari's webkit names: yes", () => {
    stub(document.documentElement, 'requestFullscreen', undefined);
    stub(document, 'fullscreenEnabled', undefined);
    stub(document.documentElement, 'webkitRequestFullscreen', vi.fn());
    stub(document, 'webkitFullscreenEnabled', true);
    expect(canFullscreen(document)).toBe(true);
  });
});

describe('toggleFullscreen', () => {
  it('a PC: the whole page goes full screen with no browser bar, and Esc is held for the game', async () => {
    const calls = standardBrowser();
    await toggleFullscreen(document, false);
    expect(calls).toEqual(['fullscreen hide', 'keyboard Escape']);
    expect(isFullscreen(document)).toBe(true);
  });

  it('a phone: full screen, then the landscape lock (no keyboard lock)', async () => {
    const calls = standardBrowser();
    await toggleFullscreen(document, true);
    expect(calls).toEqual(['fullscreen hide', 'lock landscape']);
  });

  it('a second press leaves full screen', async () => {
    const calls = standardBrowser();
    await toggleFullscreen(document, false);
    await toggleFullscreen(document, false);
    expect(calls.at(-1)).toBe('exit');
    expect(isFullscreen(document)).toBe(false);
  });

  it('a refused full screen asks for nothing more and does not throw', async () => {
    const calls = standardBrowser();
    stub(document.documentElement, 'requestFullscreen', vi.fn(async () => { throw new TypeError('Permissions check failed'); }));
    await expect(toggleFullscreen(document, true)).resolves.toBeUndefined();
    expect(calls).toEqual([]);
    expect(isFullscreen(document)).toBe(false);
  });

  it('a refused keyboard lock or landscape lock leaves the page in full screen', async () => {
    standardBrowser();
    stub(window.navigator, 'keyboard', { lock: vi.fn(async () => { throw new DOMException('no', 'NotSupportedError'); }) });
    stub(window.screen, 'orientation', { lock: vi.fn(async () => { throw new DOMException('no', 'NotSupportedError'); }) });
    await expect(toggleFullscreen(document, false)).resolves.toBeUndefined();
    expect(isFullscreen(document)).toBe(true);
    await toggleFullscreen(document, false); // out
    await expect(toggleFullscreen(document, true)).resolves.toBeUndefined();
    expect(isFullscreen(document)).toBe(true);
  });

  it('a browser with no Keyboard Lock (Firefox) still goes full screen', async () => {
    const calls = standardBrowser();
    stub(window.navigator, 'keyboard', undefined);
    await toggleFullscreen(document, false);
    expect(calls).toEqual(['fullscreen hide']);
  });

  it("iPad Safari: the webkit names in and out", async () => {
    const calls: string[] = [];
    stub(document.documentElement, 'requestFullscreen', undefined);
    stub(document, 'fullscreenElement', undefined);
    stub(document, 'exitFullscreen', undefined);
    stub(document, 'webkitFullscreenElement', null);
    stub(document.documentElement, 'webkitRequestFullscreen', vi.fn(() => {
      calls.push('webkit fullscreen');
      stub(document, 'webkitFullscreenElement', document.documentElement);
    }));
    stub(document, 'webkitExitFullscreen', vi.fn(() => {
      calls.push('webkit exit');
      stub(document, 'webkitFullscreenElement', null);
    }));
    stub(window.screen, 'orientation', undefined);
    await toggleFullscreen(document, true);
    expect(isFullscreen(document)).toBe(true);
    await toggleFullscreen(document, true);
    expect(calls).toEqual(['webkit fullscreen', 'webkit exit']);
    expect(isFullscreen(document)).toBe(false);
  });
});

describe('watchFullscreen', () => {
  it('hears both names of the change, until stopped', () => {
    const heard = vi.fn();
    const stop = watchFullscreen(document, heard);
    document.dispatchEvent(new Event('fullscreenchange'));
    document.dispatchEvent(new Event('webkitfullscreenchange'));
    stop();
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
