// custom (owner 2026-12-21): the transfer scrolls' client rules (items/transferRules.ts), the World's `OnTransferWindow` checks.
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import { TRANSFER_AWAKEN, TRANSFER_PIERCE } from '../src/world/items/newScrolls';
import {
  holdsAwakening, pairRefusal, pierceGroupOf, slotRefusal, socketsOf, transferModeOf, transferRefusal,
} from '../src/world/items/transferRules';
import type { TransferPiece } from '../src/world/items/transferRules';
import { itemProp } from './helpers/ownState';

const AWAKENING = 0x08cfa184b0041400n; // STR +20, Attack Speed +15%, Max. HP +250 (itemTooltip.test.ts)
const SAFE_ONLY = 1n << 61n; // Awakening Protection flag, no lines

const sword = itemProp({ id: 500, name: 'Sword', kind1: 1, kind2: 2, kind3: 3, part: 10 });
const sword2 = itemProp({ id: 501, name: 'Sword 2', kind1: 1, kind2: 2, kind3: 3, part: 10 });
const axe = itemProp({ id: 502, name: 'Axe', kind1: 1, kind2: 2, kind3: 4, part: 10 });
const wand = itemProp({ id: 510, name: 'Wand', kind1: 1, kind2: 3, kind3: 8, part: 10 });
const suit = itemProp({ id: 600, name: 'Suit', kind2: 7, kind3: 18, part: 2 });
const suit2 = itemProp({ id: 601, name: 'Suit 2', kind2: 7, kind3: 18, part: 2 });
const helmet = itemProp({ id: 610, name: 'Helmet', kind2: 7, kind3: 20, part: 6 });
const shield = itemProp({ id: 620, name: 'Shield', kind2: 7, kind3: 16, part: 11 });
const cape = itemProp({ id: 20250, name: 'Wing Cape', kind2: 7, kind3: 21, part: 3 });
const cfCape = itemProp({ id: 20400, name: 'cFlyFF Cape', kind2: 7, kind3: 21, part: 3 });
const cloak = itemProp({ id: 20300, name: 'Plain Cloak', kind2: 7, kind3: 21, part: 3 });
const ring = itemProp({ id: 700, name: 'Ring', kind2: 13, kind3: 25, part: 8 });

let next = 1;
const piece = (prop: WebItemProp, item: Partial<InventoryItem> = {}, worn = false): TransferPiece => {
  const objectId = next++;
  return { objectId, prop, worn, item: { objectId, itemId: prop.id, count: 1, ...item } };
};

describe('transferModeOf', () => {
  it('names the two scrolls and nothing else', () => {
    expect(transferModeOf(TRANSFER_PIERCE)).toBe('pierce');
    expect(transferModeOf(TRANSFER_AWAKEN)).toBe('awaken');
    expect(transferModeOf(20800)).toBeNull();
    expect([TRANSFER_PIERCE, TRANSFER_AWAKEN]).toEqual([20998, 20999]);
  });
});

describe('pierceGroupOf', () => {
  it('weapons (direct and magic), suits and the wing capes; nothing else', () => {
    expect([sword, axe, wand].map(pierceGroupOf)).toEqual(['weapon', 'weapon', 'weapon']);
    expect([suit, suit2].map(pierceGroupOf)).toEqual(['suit', 'suit']);
    expect([cape, cfCape].map(pierceGroupOf)).toEqual(['wing', 'wing']);
    expect([helmet, shield, ring, cloak].map(pierceGroupOf)).toEqual([null, null, null, null]);
  });

  it('wing capes are items 20250-20260 and 20400-20435, as the World\'s IsWingCapeItem', () => {
    const wing = (id: number) => pierceGroupOf({ id, kind2: 7, kind3: 21 });
    expect([20249, 20261, 20399, 20436].map(wing)).toEqual([null, null, null, null]);
    expect([20250, 20260, 20400, 20435].map(wing)).toEqual(['wing', 'wing', 'wing', 'wing']);
  });
});

describe('holdsAwakening', () => {
  it('needs real lines: not an empty item, and not a protection flag alone', () => {
    expect(holdsAwakening(AWAKENING)).toBe(true);
    expect(holdsAwakening(0n)).toBe(false);
    expect(holdsAwakening(undefined)).toBe(false);
    expect(holdsAwakening(SAFE_ONLY)).toBe(false);
  });
});

describe('slotRefusal', () => {
  it('refuses a worn item (unequip first) and an expired one', () => {
    expect(slotRefusal('pierce', piece(sword, {}, true))).toEqual({ tid: 'TID_GAME_EQUIPPUT' });
    expect(slotRefusal('awaken', piece(sword, {}, true))).toEqual({ tid: 'TID_GAME_EQUIPPUT' });
    expect(slotRefusal('pierce', piece(sword, { flag: 0x01 }))).toEqual({ text: 'An expired item cannot be used here.' });
    expect(slotRefusal('pierce', piece(sword, { flag: 0x02 }))).toBeNull(); // a soul-link flag is not expiry
  });

  it('piercing takes weapons, suits and wings, not a shield, a helmet or a plain cloak', () => {
    for (const prop of [sword, wand, suit, cape, cfCape]) expect(slotRefusal('pierce', piece(prop))).toBeNull();
    for (const prop of [shield, helmet, ring, cloak]) expect(slotRefusal('pierce', piece(prop))).toMatchObject({ text: expect.any(String) });
  });

  it('awakening takes a suit, weapon, shield, gauntlet, boots or helmet, not a ring or a cape', () => {
    for (const prop of [sword, wand, suit, helmet, shield]) expect(slotRefusal('awaken', piece(prop))).toBeNull();
    for (const prop of [ring, cape]) expect(slotRefusal('awaken', piece(prop))).toMatchObject({ text: expect.any(String) });
  });
});

describe('pairRefusal', () => {
  it('refuses the same item', () => {
    const a = piece(sword);
    expect(pairRefusal('pierce', a, a)).toEqual({ text: 'From and To must be two different items.' });
  });

  it('piercing: any weapon to any weapon, suit to suit, wings to wings, nothing across', () => {
    expect(pairRefusal('pierce', piece(sword), piece(wand))).toBeNull();
    expect(pairRefusal('pierce', piece(sword), piece(axe))).toBeNull();
    expect(pairRefusal('pierce', piece(suit), piece(suit2))).toBeNull();
    expect(pairRefusal('pierce', piece(cape), piece(cfCape))).toBeNull();
    expect(pairRefusal('pierce', piece(sword), piece(suit))).not.toBeNull();
    expect(pairRefusal('pierce', piece(suit), piece(cape))).not.toBeNull();
    expect(pairRefusal('pierce', piece(cape), piece(sword))).not.toBeNull();
  });

  it('awakening: the same item kind3 only (sword to sword, axe to axe, helmet to helmet, suit to suit, shield to shield)', () => {
    expect(pairRefusal('awaken', piece(sword), piece(sword2))).toBeNull();
    expect(pairRefusal('awaken', piece(suit), piece(suit2))).toBeNull();
    expect(pairRefusal('awaken', piece(sword), piece(axe))).not.toBeNull();
    expect(pairRefusal('awaken', piece(sword), piece(wand))).not.toBeNull();
    expect(pairRefusal('awaken', piece(helmet), piece(suit))).not.toBeNull();
    expect(pairRefusal('awaken', piece(shield), piece(helmet))).not.toBeNull();
    expect(pairRefusal('awaken', piece(shield), piece(itemProp({ id: 621, kind2: 7, kind3: 16, part: 11 })))).toBeNull();
  });
});

describe('transferRefusal', () => {
  it('names the missing piece first', () => {
    expect(transferRefusal('pierce', null, null)).toEqual({ text: 'Put the item to take the piercing from in the From slot.' });
    expect(transferRefusal('awaken', null, piece(sword))).toEqual({ text: 'Put the item to take the awakening from in the From slot.' });
    expect(transferRefusal('pierce', piece(sword, { piercing: [1] }), null)).toEqual({ text: 'Put the item to give it to in the To slot.' });
  });

  it('piercing: From needs a slot (empty or not); then it goes', () => {
    expect(transferRefusal('pierce', piece(sword), piece(wand))).toEqual({ text: 'The From item has no piercing slots.' });
    expect(transferRefusal('pierce', piece(sword, { piercing: [0] }), piece(wand))).toBeNull();
    expect(transferRefusal('pierce', piece(sword, { piercing: [301, 302] }), piece(wand, { piercing: [303] }))).toBeNull();
    expect(transferRefusal('pierce', piece(sword, { piercing: [301] }), piece(suit))).not.toBeNull();
    expect(socketsOf({ piercing: [5, 0] } as InventoryItem)).toEqual([5, 0]);
    expect(socketsOf({} as InventoryItem)).toEqual([]);
  });

  it('piercing needs no awakening and ignores it', () => {
    expect(transferRefusal('pierce', piece(sword, { piercing: [301], randomOption: AWAKENING }), piece(wand))).toBeNull();
  });

  it('awakening: From needs real lines; the protection flag alone is not an awakening', () => {
    expect(transferRefusal('awaken', piece(sword), piece(sword2))).toEqual({ text: 'The From item has no awakening.' });
    expect(transferRefusal('awaken', piece(sword, { randomOption: SAFE_ONLY }), piece(sword2))).toEqual({ text: 'The From item has no awakening.' });
    expect(transferRefusal('awaken', piece(sword, { randomOption: AWAKENING }), piece(sword2))).toBeNull();
    expect(transferRefusal('awaken', piece(sword, { randomOption: AWAKENING }), piece(sword2, { randomOption: AWAKENING }))).toBeNull();
    expect(transferRefusal('awaken', piece(sword, { randomOption: AWAKENING }), piece(axe))).not.toBeNull();
  });

  it('a worn or expired piece in either slot is refused, From or To', () => {
    const full = { piercing: [301], randomOption: AWAKENING };
    expect(transferRefusal('pierce', piece(sword, full, true), piece(wand))).toEqual({ tid: 'TID_GAME_EQUIPPUT' });
    expect(transferRefusal('pierce', piece(sword, full), piece(wand, {}, true))).toEqual({ tid: 'TID_GAME_EQUIPPUT' });
    expect(transferRefusal('awaken', piece(sword, { ...full, flag: 1 }), piece(sword2))).toMatchObject({ text: expect.stringContaining('expired') });
    expect(transferRefusal('awaken', piece(sword, full), piece(sword2, { flag: 1 }))).toMatchObject({ text: expect.stringContaining('expired') });
  });

  it('the same item twice is refused', () => {
    const a = piece(sword, { piercing: [301], randomOption: AWAKENING });
    expect(transferRefusal('pierce', a, a)).toEqual({ text: 'From and To must be two different items.' });
    expect(transferRefusal('awaken', a, a)).toEqual({ text: 'From and To must be two different items.' });
  });
});
