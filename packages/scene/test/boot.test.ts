// 2026-11-28 (graphics-presets): the page renderer's settings (boot.ts), Anti-Aliasing being the Video page's.

import { describe, expect, it } from 'vitest';
import { rendererParameters } from '../src/boot';

describe('the page renderer\'s settings', () => {
  it('antialiases by default, as before, on the high-performance GPU', () => {
    expect(rendererParameters()).toEqual({ antialias: true, powerPreference: 'high-performance' });
  });

  it('draws without antialiasing when the page asks (Anti-Aliasing off)', () => {
    expect(rendererParameters({ antialias: false })).toEqual({ antialias: false, powerPreference: 'high-performance' });
  });
});
