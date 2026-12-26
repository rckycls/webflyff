// The element glow's rules (custom, owner 2026-12-26, render/elementGlowRules.ts): which held weapons show it and how
// strongly.

import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { handElementLook } from '../src/world/items/weaponFashion';
import { ELEMENT_COLOURS, elementLook } from '../src/world/render/elementGlowRules';

const plain = { referStat1: 0 };
const ultimate = { referStat1: 2 };

describe('elementLook', () => {
  it('no element, an element number past earth, or level 0: none', () => {
    expect(elementLook(plain, { upgrade: 10, element: 0, elementLevel: 5 })).toBeNull();
    expect(elementLook(plain, { upgrade: 10, element: 1, elementLevel: 0 })).toBeNull();
    expect(elementLook(plain, { upgrade: 10, element: 6, elementLevel: 5 })).toBeNull();
  });

  it('the element level sets the step: 1-3, 4-6, 7-9, 10 and up; only the top step pulses', () => {
    const step = (level: number): number => elementLook(plain, { upgrade: 0, element: 1, elementLevel: level })!.step;
    expect([1, 3, 4, 6, 7, 9, 10, 20].map(step)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect(elementLook(plain, { upgrade: 0, element: 2, elementLevel: 10 })!.pulse).toBe(true);
    expect(elementLook(plain, { upgrade: 0, element: 2, elementLevel: 9 })!.pulse).toBe(false);
  });

  it('the upgrade sets the sheen: 0.3 up to +5, 0.14 more a level to 1 at +10, past +10 as +10; an Ultimate always 1', () => {
    const sheen = (upgrade: number, prop = plain): number => elementLook(prop, { upgrade, element: 3, elementLevel: 1 })!.sheen;
    const got = [0, 5, 6, 8, 10, 15].map((u) => sheen(u));
    [0.3, 0.3, 0.44, 0.72, 1, 1].forEach((want, i) => expect(got[i]).toBeCloseTo(want, 5));
    expect(sheen(1, ultimate)).toBe(1);
  });

  it('keeps the element number, 1 fire to 5 earth, each with its colour', () => {
    for (let element = 1; element <= 5; element++) {
      expect(elementLook(plain, { upgrade: 0, element, elementLevel: 1 })!.element).toBe(element);
      expect(ELEMENT_COLOURS[element]).toHaveLength(3);
    }
    expect(ELEMENT_COLOURS[1]![0]).toBeCloseTo(1, 5); // fire 255,120,40
    expect(ELEMENT_COLOURS[2]![2]).toBeCloseTo(1, 5); // water 70,160,255
  });
});

describe('handElementLook', () => {
  const row = (id: number, kind3: number, over: Partial<WebItemProp> = {}): WebItemProp => ({
    id, name: `item ${id}`, kind1: 1, kind2: 2, kind3, handed: 1, part: 10, abilityMin: 1, abilityMax: 1, weaponType: 1,
    attackSpeed: 0.1, attackRange: 1, destParams: [-1, -1, -1], adjParams: [-1, -1, -1], sfxHit: 20, model: 'models/x.glb', icon: null, packMax: 1,
    ...over,
  });
  const sword = row(21, 2);
  // a sword skin: water (2), level 7, +10
  const skin = row(20750, 150, { handed: -1, part: 17, referTarget1: 2, referTarget2: 10 + 100 * 2 + 1000 * 7 });
  const axeSkin = row(20751, 150, { handed: -1, part: 17, referTarget1: 3, referTarget2: 10 + 100 * 2 + 1000 * 7 });
  const fire = { upgrade: 3, element: 1, elementLevel: 10 };

  it('no weapon in the hand: none', () => {
    expect(handElementLook(undefined, fire, undefined)).toBeNull();
  });

  it('the weapon\'s own element with no skin over it', () => {
    expect(handElementLook(sword, fire, undefined)).toEqual({ element: 1, step: 4, sheen: 0.3, pulse: true });
  });

  // owner 2026-12-26: the weapon's glow goes over to the skin worn on it
  it('a skin with no glow of its own shows the weapon\'s element look', () => {
    expect(handElementLook(sword, fire, { ...skin, referTarget2: 0 })).toEqual({ element: 1, step: 4, sheen: 0.3, pulse: true });
  });

  it('a skin with a fixed glow: the weapon\'s element wins, the higher upgrade of the two sets the sheen', () => {
    // fire 10 at +3 under a water 7, +10 skin: fire 10, at the skin's +10
    expect(handElementLook(sword, fire, skin)).toEqual({ element: 1, step: 4, sheen: 1, pulse: true });
    // an Ultimate-style skin (100010): the sheen at its fullest
    expect(handElementLook(sword, fire, { ...skin, referTarget2: 100010 })).toEqual({ element: 1, step: 4, sheen: 1, pulse: true });
    // an Ultimate weapon under a plain skin stays at its fullest
    expect(handElementLook({ ...sword, referStat1: 2 }, fire, { ...skin, referTarget2: 0 })!.sheen).toBe(1);
  });

  it('a weapon with no element under a skin with a fixed element: the skin\'s element', () => {
    expect(handElementLook(sword, { upgrade: 3, element: 0, elementLevel: 0 }, skin)).toEqual({ element: 2, step: 3, sheen: 1, pulse: false });
    expect(handElementLook(sword, { upgrade: 3, element: 0, elementLevel: 0 }, { ...skin, referTarget2: 0 })).toBeNull();
  });

  it('a skin for another weapon type is not shown: the weapon\'s own look', () => {
    expect(handElementLook(sword, fire, axeSkin)!.element).toBe(1);
  });
});
