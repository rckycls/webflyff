import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { ItemEtc } from '../src/world/items/itemTooltip';
import { S_CARDS, withSCards, withSCardStats } from '../src/world/items/sCards';

const aCard = (id: number): WebItemProp => ({ id, name: `A ${id}`, kind3: 63, packMax: 9999, icon: 'ui/item/a.png' }) as WebItemProp;

describe('the S weapon cards (sCards.ts, owner 2026-12-22)', () => {
  it('are five, 20261-20265, one above each A card, +21 and +6', () => {
    expect(S_CARDS.map((c) => [c.id, c.from, c.params.map((p) => [p.dst, p.adj])])).toEqual([
      [20261, 26597, [[1, 21], [77, 6]]],
      [20262, 26601, [[3, 21], [75, 6]]],
      [20263, 26605, [[11, 21], [24, 120]]],
      [20264, 26609, [[2, 21], [9, 6]]],
      [20265, 26613, [[4, 21]]],
    ]);
  });

  it("are copies of their A card with their own name and icon, added only where the A card is", () => {
    const own = aCard(20262);
    const props = withSCards(new Map([[26597, aCard(26597)], [20262, own], [26601, aCard(26601)]]));
    expect(props.get(20261)).toMatchObject({ id: 20261, name: 'Fire Card (S)', kind3: 63, packMax: 9999, icon: 'ui/ownitem/scard_fire.png' });
    expect(props.get(20261)!.description).toContain('STR +21');
    expect(props.get(20262)).toBe(own); // a converted row wins
    expect(props.has(20263)).toBe(false);
  });

  it("add their stats to the tooltip's socket cards", () => {
    const etc: ItemEtc = { setOf: new Map(), piercing: new Map(), accessories: new Map() };
    const out = withSCardStats(etc);
    expect(out.piercing.get(20263)).toEqual([{ dst: 11, adj: 21 }, { dst: 24, adj: 120 }]);
    expect(etc.piercing.size).toBe(0);
  });
});
