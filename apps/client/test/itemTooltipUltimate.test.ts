// @vitest-environment jsdom
// 2026-12-20 (owner, "The ultimate tag is off on every item tooltip"): Icon_Ultimate stands in the name's own line, before the
// name. At a fixed spot over spaces (Neuz's layout) it covered the name's start, and sat half a line low under "[ Equipped ]".
import { describe, expect, it } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { createItemDetails } from '../src/world/hud/itemDetails';
import { itemEtcOf } from '../src/world/items/itemTooltip';
import { WOODEN_SWORD, itemProp } from './helpers/ownState';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const data = { texts: new Map(), itemProps: new Map(), itemEtc: itemEtcOf({ sets: [], piercing: [] }) };
const sword = { ...WOODEN_SWORD, name: 'Ultimate Sword', referStat1: 2, endurance: 100 };
const item = { objectId: 1, itemId: sword.id, count: 1 };

describe('the Ultimate tag in an item tooltip', () => {
  it.each([false, true])('stands right before the name, in its line (equipped: %s)', (equipped) => {
    const box = createItemDetails(document, art, data, item, sword, { flag: 'other', viewer: null, equipped });
    const icon = box.querySelector('.hud-item-tooltip-ultimate')!;
    const line = icon.closest('.hud-item-tooltip-line')!;
    expect(line.textContent).toBe('Ultimate Sword');
    expect(icon.nextElementSibling?.textContent).toBe('Ultimate Sword');
  });
});

// custom (owner 2026-12-20, "Extreme Armor"): the EX tag and its one slot, at +10 only
describe('an Extreme armor\'s tooltip', () => {
  const suit = itemProp({ id: 700, kind1: 2, kind2: 10, kind3: 18, name: 'Nox Suit', endurance: 100 });
  const tip = (abilityOption: number, ultimate: number[]) =>
    createItemDetails(document, art, data, { objectId: 1, itemId: 700, count: 1, abilityOption, ultimate }, suit, { flag: 'other', viewer: null });

  it('has the EX tag before its name and one socket', () => {
    const box = tip(10, [0]);
    const tag = box.querySelector<HTMLImageElement>('.hud-item-tooltip-ultimate')!;
    expect([tag.alt, tag.src.endsWith('ui/icon_extreme.png')]).toEqual(['EX', true]);
    expect(tag.nextElementSibling?.textContent).toBe('Nox Suit');
    expect(box.querySelectorAll('.hud-item-tooltip-socket')).toHaveLength(1);
  });

  it('has neither below +10, nor when it is not Extreme', () => {
    for (const box of [tip(9, [0]), tip(10, [])]) {
      expect(box.querySelector('.hud-item-tooltip-ultimate')).toBeNull();
      expect(box.querySelector('.hud-item-tooltip-socket')).toBeNull();
    }
  });
});

// custom (owner 2026-12-21, "EX up to +15"): the tag and the slots stay on from +10 up to +15; a +15 piece has two
describe('an Extreme armor of +11 to +15\'s tooltip', () => {
  const suit = itemProp({ id: 700, kind1: 2, kind2: 10, kind3: 18, name: 'Nox Suit', endurance: 100 });
  const tip = (abilityOption: number, ultimate: number[]) =>
    createItemDetails(document, art, data, { objectId: 1, itemId: 700, count: 1, abilityOption, ultimate }, suit, { flag: 'other', viewer: null });

  it('has the EX tag and its slot at +12, and two sockets at +15', () => {
    expect(tip(12, [0]).querySelector('.hud-item-tooltip-ultimate')).not.toBeNull();
    expect(tip(12, [0]).querySelectorAll('.hud-item-tooltip-socket')).toHaveLength(1);
    expect(tip(15, [0, 0]).querySelectorAll('.hud-item-tooltip-socket')).toHaveLength(2);
  });
});
