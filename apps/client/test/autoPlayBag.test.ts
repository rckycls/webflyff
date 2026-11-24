import { describe, expect, it } from 'vitest';
import type { InventoryItem } from '@flyffweb/protocol';
import { bagIsFull } from '../src/world/autoplay/bag';

const NULL_ID = 0xffffffff;
const item = (objectId: number): [number, InventoryItem] => [objectId, { objectId, itemId: 1, count: 1 }];

describe('bagIsFull (custom, owner 2026-11-15)', () => {
  it('full when each of the usable bag positions holds an item; the locked and worn slots after them do not count', () => {
    // 2026-11-24 (vip-bag-slots): a regular character's 54 usable places of the 102
    const inv = new Map(Array.from({ length: 54 }, (_, i) => item(i)));
    const slots = [...Array.from({ length: 102 }, (_, i) => i), NULL_ID, NULL_ID];
    expect(bagIsFull(inv, slots, 54)).toBe(true);
    // the same bag with VIP1's 66: twelve more places, empty
    expect(bagIsFull(inv, slots, 66)).toBe(false);
    slots[5] = NULL_ID;
    expect(bagIsFull(inv, slots, 54)).toBe(false);
  });

  it('a position naming an object the bag lacks is free; no bag → not full', () => {
    const inv = new Map(Array.from({ length: 53 }, (_, i) => item(i)));
    expect(bagIsFull(inv, Array.from({ length: 102 }, (_, i) => i), 54)).toBe(false);
    expect(bagIsFull(null, [], 54)).toBe(false);
  });

  it('items in the locked places do not make a full bag less full, nor an empty one full', () => {
    // places 54-101 locked and full, 0-53 with one free: not full (the usable free one is what Add would use)
    const inv = new Map(Array.from({ length: 102 }, (_, i) => item(i)).filter(([id]) => id !== 10));
    expect(bagIsFull(inv, Array.from({ length: 102 }, (_, i) => i), 54)).toBe(false);
  });
});
