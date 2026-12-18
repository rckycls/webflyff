// The bag's items in use, drawn faded (`inUse`): the ticket, the summoned raised pet and (custom) the active looter pet.

import { describe, expect, it } from 'vitest';
import { bagInUse, bagInUseKey } from '../src/world/items/bagInUse';

describe('the bag\'s items in use', () => {
  const own = { petSlot: 3, visPetSlot: 7 };

  it('fades the ticket in use and the summoned raised pet (WndItemCtrl.cpp:472-487)', () => {
    expect(bagInUse(12, own, 12)).toBe(true);
    expect(bagInUse(3, own, null)).toBe(true);
  });

  it('fades the active looter pet\'s item (custom, owner 2026-12-19)', () => {
    expect(bagInUse(7, own, null)).toBe(true);
    expect(bagInUse(7, { petSlot: null, visPetSlot: null }, null)).toBe(false);
  });

  it('leaves every other item bright, and with no own numbers nothing', () => {
    expect(bagInUse(5, own, 12)).toBe(false);
    expect(bagInUse(7, undefined, null)).toBe(false);
  });

  it('changes its key when the raised or the looter pet comes or goes, so the bag is redrawn', () => {
    expect(bagInUseKey(own)).not.toBe(bagInUseKey({ ...own, visPetSlot: null }));
    expect(bagInUseKey(own)).not.toBe(bagInUseKey({ ...own, petSlot: null }));
    expect(bagInUseKey(own)).toBe(bagInUseKey({ petSlot: 3, visPetSlot: 7 }));
  });
});
