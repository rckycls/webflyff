// custom (owner 2026-12-08): the chests' green loot line (world/dungeon/lootLine.ts).

import { describe, expect, it } from 'vitest';
import { LOOT_COLOR, LOOT_VIP_COLOR, lootColor, lootLine, upgradedName } from '../src/world/dungeon/lootLine';

describe('lootLine (custom, owner 2026-12-08)', () => {
  it('the own line, an upgraded accessory', () => {
    expect(lootLine({ own: true, name: 'Me', kind: 'bronze', itemName: 'Fire Ring', count: 1, upgrade: 7 }))
      .toBe('You got a Fire Ring +7 from a Bronze Chest');
  });

  it("a member's line, 'an' before a vowel, a stack's count, and an unnamed member", () => {
    expect(lootLine({ own: false, name: 'Friend', kind: 'silver', itemName: 'Earring of Attack', count: 1, upgrade: 12 }))
      .toBe('Friend got an Earring of Attack +12 from a Silver Chest');
    expect(lootLine({ own: false, name: 'Friend', kind: 'gold', itemName: 'Vital Drink 100', count: 5, upgrade: 0 }))
      .toBe('Friend got 5 Vital Drink 100 from a Gold Chest');
    expect(lootLine({ own: false, name: '', kind: 'platinum', itemName: 'Wooden Sword', count: 1, upgrade: 0 }))
      .toBe('A party member got a Wooden Sword from a Platinum Chest');
  });

  it('upgradedName adds "+N" only above 0; the line is the World\'s green', () => {
    expect([upgradedName('Fire Ring', 0), upgradedName('Fire Ring', 20)]).toEqual(['Fire Ring', 'Fire Ring +20']);
    expect(LOOT_COLOR).toBe(0xff00ff00);
  });

  it('2026-12-08 (VIP perks): a VIP line has "[VIP]" and is gold for the others; the own line is plain green', () => {
    expect(lootLine({ own: false, name: 'Friend', kind: 'gold', itemName: 'Fire Ring', count: 1, upgrade: 0, vip: 3 }))
      .toBe('[VIP] Friend got a Fire Ring from a Gold Chest');
    expect(lootLine({ own: true, name: 'Me', kind: 'gold', itemName: 'Fire Ring', count: 1, upgrade: 0, vip: 3 }))
      .toBe('You got a Fire Ring from a Gold Chest');
    expect(lootLine({ own: false, name: 'Friend', kind: 'gold', itemName: 'Fire Ring', count: 1, upgrade: 0, vip: 0 }))
      .toBe('Friend got a Fire Ring from a Gold Chest');
    expect(LOOT_VIP_COLOR).toBe(0xffffd040);
    expect([lootColor(false, 2), lootColor(true, 4), lootColor(false, 0)]).toEqual([LOOT_VIP_COLOR, LOOT_COLOR, LOOT_COLOR]);
  });
});
