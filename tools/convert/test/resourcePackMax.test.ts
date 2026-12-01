import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { applyResourcePackMax } from '../src/data/resourcePackMax';

const item = (id: number, packMax: number): WebItemProp => ({ id, name: `#${id}`, packMax } as WebItemProp);

describe('applyResourcePackMax (2026-12-01 pot stacks)', () => {
  it("takes Resource's dwPackMax for the items whose stack differs, and names them", () => {
    // Lollipop (2800) and First Refresher (2530) stack 9999 in Resource; the client packs say 99
    const catalog = [item(2800, 99), item(2530, 99), item(21, 1)];
    const rows = new Map([[2800, { packMax: 9999 }], [2530, { packMax: 9999 }], [21, { packMax: 1 }]]);
    expect(applyResourcePackMax(catalog, rows)).toEqual([2800, 2530]);
    expect(catalog.map(({ id, packMax }) => [id, packMax])).toEqual([[2800, 9999], [2530, 9999], [21, 1]]);
  });

  it('leaves an item Resource lacks, or gives no usable stack, as it is', () => {
    const catalog = [item(20250, 1), item(2801, 99), item(2802, 99)];
    const rows = new Map([[2801, { packMax: 0 }], [2802, { packMax: Number.NaN }]]);
    expect(applyResourcePackMax(catalog, rows)).toEqual([]);
    expect(catalog.map(({ packMax }) => packMax)).toEqual([1, 99, 99]);
  });

  it('changes nothing a second time', () => {
    const catalog = [item(2800, 99)];
    const rows = new Map([[2800, { packMax: 9999 }]]);
    applyResourcePackMax(catalog, rows);
    expect(applyResourcePackMax(catalog, rows)).toEqual([]);
  });
});
