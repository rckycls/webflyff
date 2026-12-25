// 2026-11-29 (owner: "check why ipads and tablets look like this"): a tablet showed the computer's HUD (bar, chat, windows,
// the buffs at a third of the screen) with the phone's touch buttons over it. The phone's layout was a touch screen up to
// 1000 px wide (`(max-width: 1000px) and (pointer: coarse)`, in the style sheets and the windows' code), the touch buttons
// any touch screen (`watchTouch`), and every tablet is wider (an iPad 1180 or 1366, an Android tablet 1280). The phone's
// layout now reaches 1600 px (a 13" iPad Pro's 1376, a Galaxy Tab Ultra's 1480, a Windows tablet at 125%'s 1536): this
// keeps every phone rule on the one cut-off, so that no part of the HUD is left at the old one.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve('apps/client/src'); // the tests run from the repository's root

function filesUnder(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return filesUnder(file, ext);
    return ext.test(name) && !/\.test\.ts$/.test(name) ? [file] : [];
  });
}

/** Each `(max-width: N px)` of a query that also asks `(pointer: coarse)`, with its file. */
function coarseWidths(): Array<{ file: string; width: number; query: string }> {
  const found: Array<{ file: string; width: number; query: string }> = [];
  for (const file of filesUnder(SRC, /\.(css|ts)$/)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\(max-width:\s*(\d+)px\)[^{'"`\n]*\(pointer:\s*coarse\)/g)) {
      found.push({ file: path.relative(SRC, file), width: Number(match[1]), query: match[0] });
    }
  }
  return found;
}

describe('the phone layout reaches tablets (2026-11-29)', () => {
  it('every phone rule of a touch screen is up to 1600 px wide; the smaller phones\' own rules stay below 1000', () => {
    const widths = coarseWidths();
    expect(widths.length).toBeGreaterThan(80);
    const wrong = widths.filter(({ width }) => width >= 1000 && width !== 1600);
    expect(wrong).toEqual([]);
    // the narrow phones' (599, 730) are steps inside the phone's layout, not cut-offs of their own
    expect(widths.filter(({ width }) => width < 1000).map(({ width }) => width).sort()).toEqual([599, 730, 760]) /* 760: the arena result line (2026-12-23) */;
  });

  it("the computer's chat width answers the same cut-off", () => {
    const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
    expect(css).toContain('@media (min-width: 1601px), (pointer: fine)');
    expect(css).not.toMatch(/min-width:\s*1001px/);
  });
});
