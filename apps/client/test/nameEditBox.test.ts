// 2026-12-07 (owner's picture: Add Friend's name typed under its box, over OK): a text box laid over a window's edit tiles
// (Add Friend's `.hud-friend-edit`, Change Party Name's `.hud-party-name-edit`) is an `input[type='text']`, which the
// lobby's rule makes at least 48 px tall: the box grew past its 20 px tiles and its text, centred in it, sat below them.
// Each such rule must undo that minimum (as the resource windows' and the chat's always did).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve('apps/client/src'); // the tests run from the repository's root
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

/** The rules `.<...>-edit input { ... }`: a text box over an edit's tiles (the resource windows', the chat's and these two). */
const overTiles = [...css.matchAll(/^(\.[\w-]+-edit input) \{([^}]*)\}/gm)];

describe('a text box over its edit tiles (style.css)', () => {
  it('Add Friend and Change Party Name are among them', () => {
    expect(overTiles.map(([, selector]) => selector)).toEqual(expect.arrayContaining([
      '.hud-friend-edit input', '.hud-party-name-edit input', '.hud-res-edit input', '.neuz-chat-edit input',
    ]));
  });

  it("each undoes the lobby's 48 px minimum, so the box is its tiles' height", () => {
    expect(css).toMatch(/^input\[type='text'\],\s*input\[type='password'\] \{[^}]*min-height: 48px/m);
    for (const [, selector, body] of overTiles) expect([selector, /min-height:\s*0[;\s]/.test(body!)]).toEqual([selector, true]);
  });
});
