import { describe, expect, it, vi } from 'vitest';
import { pageAntialias, releaseOnPageHide } from '../src/world/page3d';

/** A `pagehide` (a `PageTransitionEvent`, which Node has not): `persisted` when the page goes to the back/forward cache. */
const pageHide = (persisted: boolean): Event => Object.assign(new Event('pagehide'), { persisted });

describe('releaseOnPageHide', () => {
  it('lets the WebGL context go when the page is thrown away (a pagehide not persisted), once', () => {
    const view = new EventTarget();
    const release = vi.fn();
    releaseOnPageHide(view, release);

    view.dispatchEvent(pageHide(false));
    view.dispatchEvent(pageHide(false));

    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases nothing for a page kept in the back/forward cache (persisted), which may be shown again', () => {
    const view = new EventTarget();
    const release = vi.fn();
    releaseOnPageHide(view, release);

    view.dispatchEvent(pageHide(true));

    expect(release).not.toHaveBeenCalled();
  });
});

describe('2026-11-28 (graphics-presets): the page renderer\'s Anti-Aliasing', () => {
  const storage = (value: object | null): Pick<Storage, 'getItem'> => ({ getItem: () => (value === null ? null : JSON.stringify(value)) });
  const view = (touch: boolean): { matchMedia: Window['matchMedia'] } =>
    ({ matchMedia: ((query: string) => ({ matches: touch && query === '(pointer: coarse)' })) as unknown as Window['matchMedia'] });

  it('a first visit: a PC antialiases (Best Looking), a phone does not (Balanced)', () => {
    expect(pageAntialias(storage(null), view(false))).toBe(true);
    expect(pageAntialias(storage(null), view(true))).toBe(false);
  });

  it('follows the kept Anti-Aliasing', () => {
    expect(pageAntialias(storage({ graphics: 'custom', antiAliasing: true }), view(true))).toBe(true);
    expect(pageAntialias(storage({ graphics: 'custom', antiAliasing: false }), view(false))).toBe(false);
  });
});
