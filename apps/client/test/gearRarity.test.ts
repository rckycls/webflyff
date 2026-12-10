// custom (owner 2026-12-10, docs/superpowers/specs/2026-12-10-gear-rarity-glow-design.md): the inventory's rarity light
// tiers. Ultimate and Unique by the item's own `referStat1`, then Common for what an NPC shop sells, Rare for the rest;
// only weapons, armour and jewellery are marked.

import { describe, expect, it } from 'vitest';
import { gearRarity } from '../src/world/items/gearRarity';

type Prop = Parameters<typeof gearRarity>[0];
const SOLD: ReadonlySet<number> = new Set([61]);

const ULTIMATE: Prop = { id: 20148, kind2: 2, part: 10, referStat1: 2 }; // Lusaka's Sword
const UNIQUE: Prop = { id: 22029, kind2: 2, part: 10, referStat1: 1 }; // Legendary Golden Sword
const SOLD_SWORD: Prop = { id: 61, kind2: 2, part: 10, referStat1: 0 }; // Crimson Sword
const UNSOLD_SWORD: Prop = { id: 136, kind2: 2, part: 10 }; // Clock Slayer

describe('gearRarity', () => {
  it('Ultimate wins over the shop list, and holds without it', () => {
    expect(gearRarity(ULTIMATE, SOLD)).toBe('ultimate');
    expect(gearRarity(ULTIMATE, new Set([20148]))).toBe('ultimate');
    expect(gearRarity(ULTIMATE, undefined)).toBe('ultimate');
  });

  it('Unique wins over the shop list, and holds without it', () => {
    expect(gearRarity(UNIQUE, new Set([22029]))).toBe('unique');
    expect(gearRarity(UNIQUE, undefined)).toBe('unique');
  });

  it('gear a shop sells is Common', () => {
    expect(gearRarity(SOLD_SWORD, SOLD)).toBe('common');
  });

  it('weapons, armour and jewellery no shop sells are Rare', () => {
    expect(gearRarity(UNSOLD_SWORD, SOLD)).toBe('rare');
    expect(gearRarity({ id: 400, kind2: 3, part: 10 }, SOLD)).toBe('rare'); // a staff
    expect(gearRarity({ id: 767, kind2: 8, part: 6 }, SOLD)).toBe('rare'); // Revantu Helmet
    expect(gearRarity({ id: 780, kind2: 7, part: 2 }, SOLD)).toBe('rare'); // a suit
    expect(gearRarity({ id: 2100, kind2: 13, part: 13 }, SOLD)).toBe('rare'); // a ring
  });

  it('without the shop list nothing is Rare', () => {
    expect(gearRarity(UNSOLD_SWORD, undefined)).toBe('common');
  });

  it('cloaks, fashion, the hand and anything not worn get no mark', () => {
    expect(gearRarity({ id: 4701, kind2: 9, part: 8 }, SOLD)).toBeNull(); // a cloak
    expect(gearRarity({ id: 5000, kind2: 10, part: 7 }, SOLD)).toBeNull(); // a fashion hat
    expect(gearRarity({ id: 5100, kind2: 32, part: 6 }, SOLD)).toBeNull(); // a wig
    expect(gearRarity({ id: 11, kind2: 1, part: 10 }, SOLD)).toBeNull(); // the bare hand
    expect(gearRarity({ id: 200, kind2: 14, part: -1 }, SOLD)).toBeNull(); // a potion
    expect(gearRarity({ ...UNSOLD_SWORD, part: -1 }, SOLD)).toBeNull();
  });
});
