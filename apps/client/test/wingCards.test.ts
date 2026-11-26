// Wing cape cards (custom, owner 2026-11-26): the cards' catalog rows, the glow rule the server shares
// (Source/_Common/WingCapeCards.h), the piercing rules that let a wing cape take them, and the glow drawn on the wings.

import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points } from 'three';
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import {
  IK3_WINGCARD, NO_WING_GLOW, WING_CARDS, WING_CARD_PROPS, isWingCapeId, wingCardOf, wingGlowColour,
  wingGlowFromOption, wingGlowOf, withWingCardStats, withWingCards,
} from '../src/world/items/wingCards';
import type { ItemEtc } from '../src/world/items/itemTooltip';
import { upgradeKindOf, upgradeRefusal } from '../src/world/items/upgradeItems';
import { isPierceAble } from '../src/world/items/upgradeNpcWindows';
import { WingGlow, pulseAt, wingGlowKnobs } from '../src/world/render/wingGlow';

const [STR, DEX, INT, STA] = WING_CARDS.map((card) => card.id) as [number, number, number, number];

const prop = (over: Partial<WebItemProp>): WebItemProp => ({
  id: 1, name: 'x', packMax: 1, kind1: 3, kind2: 0, kind3: 0, handed: -1, part: -1, abilityMin: 0, abilityMax: 0,
  weaponType: -1, attackSpeed: -1, attackRange: -1, destParams: [-1, -1, -1], adjParams: [-1, -1, -1], sfxHit: -1,
  model: null, icon: null, ...over,
} as WebItemProp);
const item = (over: Partial<InventoryItem> = {}): InventoryItem => ({ objectId: 12, itemId: 20251, count: 1, ...over });

const CAPE = prop({ id: 20251, kind1: 2, kind2: 9, kind3: 24, part: 8, model: 'models/item_ridridwinfeather02.glb' });
const CLOAK = prop({ id: 4000, kind1: 2, kind2: 9, kind3: 24, part: 8 });
const SUIT = prop({ id: 502, kind1: 2, kind2: 7, kind3: 18, part: 2 });
const SUIT_CARD = prop({ id: 3204, kind3: 62 });
const WING_CARD = WING_CARD_PROPS[0]!;

describe('the wing cards (wingCards.ts)', () => {
  it('are four cards of their own kind, one stat each, 20290-20293', () => {
    expect(WING_CARDS.map((c) => [c.id, c.stat, c.dst])).toEqual([
      [20290, 'STR', 1], [20291, 'DEX', 2], [20292, 'INT', 3], [20293, 'STA', 4],
    ]);
    expect(WING_CARD_PROPS.every((p) => p.kind3 === IK3_WINGCARD && p.packMax === 99)).toBe(true);
    expect(WING_CARD_PROPS.map((p) => p.name)).toEqual([
      'Wing Card of Strength', 'Wing Card of Dexterity', 'Wing Card of Intelligence', 'Wing Card of Stamina',
    ]);
    expect(wingCardOf(INT)?.kind).toBe(3);
    expect(wingCardOf(3204)).toBeUndefined();
  });

  it('the 11 wing capes are 20250-20260', () => {
    expect([20249, 20250, 20255, 20260, 20261].map(isWingCapeId)).toEqual([false, true, true, true, false]);
  });

  it('are added to a catalog that lacks them, and never replace a converted row', () => {
    const converted = prop({ id: STR, name: 'from the packs' });
    const props = withWingCards(new Map([[STR, converted]]));
    expect(props.get(STR)).toBe(converted);
    expect(props.get(STA)?.name).toBe('Wing Card of Stamina');
    expect(props.size).toBe(4);
  });

  it("add their stats to the tooltip's socket cards", () => {
    const etc: ItemEtc = { setOf: new Map(), piercing: new Map([[3204, [{ dst: 52, adj: 2 }]]]), accessories: new Map() };
    const out = withWingCardStats(etc);
    expect(out.piercing.get(3204)).toEqual([{ dst: 52, adj: 2 }]);
    expect(out.piercing.get(DEX)).toEqual([{ dst: 2, adj: 5 }]);
    expect(etc.piercing.has(DEX)).toBe(false);
  });
});

describe('wingGlowOf (WingCapeGlowBits, WingCapeCards.h)', () => {
  it('no cards, no glow; empty slots and other ids do not count', () => {
    expect(wingGlowOf([])).toEqual(NO_WING_GLOW);
    expect(wingGlowOf([0, 0, 0, 0])).toEqual(NO_WING_GLOW);
    expect(wingGlowOf([3204, 0])).toEqual(NO_WING_GLOW);
  });

  it('counts the cards, and glows in the kind it holds most of', () => {
    expect(wingGlowOf([STR, 0, 0, 0])).toEqual({ count: 1, kind: 1 });
    expect(wingGlowOf([STR, DEX, DEX, 0])).toEqual({ count: 3, kind: 2 });
    expect(wingGlowOf([INT, INT, INT, STA])).toEqual({ count: 4, kind: 3 });
  });

  it('between kinds held as often, the one put in last (the highest slot)', () => {
    expect(wingGlowOf([STR, DEX])).toEqual({ count: 2, kind: 2 });
    expect(wingGlowOf([DEX, STR])).toEqual({ count: 2, kind: 1 });
    expect(wingGlowOf([STA, INT, STA, INT])).toEqual({ count: 4, kind: 3 });
    expect(wingGlowOf([STR, DEX, INT, STA])).toEqual({ count: 4, kind: 4 });
  });

  it("another player's glow from the cape's equip option: bits 8-11 the count, 12-15 the kind", () => {
    expect(wingGlowFromOption(0)).toEqual(NO_WING_GLOW);
    expect(wingGlowFromOption((3 | (2 << 4)) << 8)).toEqual({ count: 3, kind: 2 });
    // the low byte (an upgrade) and the element bytes do not reach it
    expect(wingGlowFromOption(0xff | (4 << 8) | (4 << 12) | (5 << 16) | (9 << 24))).toEqual({ count: 4, kind: 4 });
    expect(wingGlowFromOption((9 | (7 << 4)) << 8)).toEqual({ count: 4, kind: 0 });
  });

  it('a kind has its colour, gold for none', () => {
    expect(wingGlowColour(1)).toBe(0xff5a3c);
    expect(wingGlowColour(4)).toBe(0x4fb6ff);
    expect(wingGlowColour(0)).toBe(0xffd36b);
  });
});

describe('a wing cape takes the wing cards (IsPierceAble)', () => {
  it('a wing card starts the piercing cursor', () => {
    expect(upgradeKindOf(WING_CARD)).toBe('piercing');
  });

  it('goes into a wing cape with an empty slot, nothing else', () => {
    expect(upgradeRefusal(WING_CARD, CAPE, item({ piercing: [0, 0] }))).toBeNull();
    expect(upgradeRefusal(WING_CARD, CAPE, item({ piercing: [STR, 0, 0, 0] }))).toBeNull();
    expect(upgradeRefusal(WING_CARD, CAPE, item({ piercing: [STR, DEX, INT, STA] }))).toBe('TID_PIERCING_ERROR_NOPIERCING');
    expect(upgradeRefusal(WING_CARD, CAPE, item({ piercing: [] }))).toBe('TID_PIERCING_ERROR_NOPIERCING');
    expect(upgradeRefusal(WING_CARD, SUIT, item({ itemId: 502, piercing: [0] }))).toBe('TID_PIERCING_POSSIBLE_ITEM');
    expect(upgradeRefusal(WING_CARD, CLOAK, item({ itemId: 4000, piercing: [0] }))).toBe('TID_PIERCING_POSSIBLE_ITEM');
  });

  it("a suit card does not go into a wing cape, and a suit's rules are as before", () => {
    expect(upgradeRefusal(SUIT_CARD, CAPE, item({ piercing: [0] }))).toBe('TID_PIERCING_POSSIBLE_ITEM');
    expect(upgradeRefusal(SUIT_CARD, SUIT, item({ itemId: 502, piercing: [0] }))).toBeNull();
  });

  it('opens up to 4 slots at the Piercing NPC; a plain cloak none', () => {
    expect(isPierceAble(CAPE, 0, true)).toBe(true);
    expect(isPierceAble(CAPE, 3, true)).toBe(true);
    expect(isPierceAble(CAPE, 4, true)).toBe(false);
    expect(isPierceAble(CAPE, 4, false)).toBe(true);
    expect(isPierceAble(CLOAK, 0, true)).toBe(false);
  });
});

describe('the glow by card count ("A. Mix", wingGlow.ts)', () => {
  it('grows with each card: light, then halo and pulse, then specks, then a second halo', () => {
    const knobs = [0, 1, 2, 3, 4].map(wingGlowKnobs);
    expect(knobs.map((k) => k.inner)).toEqual([0, 0.15, 0.25, 0.35, 0.5]);
    expect(knobs.map((k) => k.halos.length)).toEqual([0, 0, 1, 1, 2]);
    expect(knobs.map((k) => k.sparkRate)).toEqual([0, 0, 0, 10, 26]);
    expect(knobs.map((k) => k.pulse > 0)).toEqual([false, false, true, true, true]);
    expect(wingGlowKnobs(9)).toBe(wingGlowKnobs(4));
  });

  it('pulses around 1', () => {
    expect(pulseAt(wingGlowKnobs(1), 0.3)).toBe(1);
    const k = wingGlowKnobs(4);
    expect(pulseAt(k, 0)).toBeCloseTo(1);
    expect(pulseAt(k, 1 / (4 * k.pulseSpeed))).toBeCloseTo(1 + k.pulse);
  });
});

/** A cape: a holder with a scene holding one wing mesh (a quad), as moverModels' `wingCape` builds it. */
function cape(): { holder: Group; scene: Group; wing: Mesh; glow: WingGlow } {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  const wing = new Mesh(geometry, new MeshStandardMaterial());
  const scene = new Group();
  scene.add(wing);
  const holder = new Group();
  holder.add(scene);
  holder.updateMatrixWorld(true);
  let seed = 0;
  const random = (): number => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  return { holder, scene, wing, glow: new WingGlow(scene, holder, random) };
}

describe('WingGlow (wingGlow.ts)', () => {
  it('draws nothing with no cards', () => {
    const { scene, glow } = cape();
    glow.set(NO_WING_GLOW);
    glow.step(1);
    expect(glow.haloMeshes).toHaveLength(0);
    expect(glow.speckCount).toBe(0);
    expect(scene.children).toHaveLength(1);
  });

  it('adds halos beside the wing as cards go in, in the kind colour, drawn before the wing', () => {
    const { scene, wing, glow } = cape();
    glow.set({ count: 2, kind: 2 });
    expect(glow.haloMeshes).toHaveLength(1);
    expect(scene.children).toContain(glow.haloMeshes[0]);
    expect(glow.haloMeshes[0]!.renderOrder).toBeLessThan(wing.renderOrder);
    expect(glow.haloMeshes[0]!.geometry).toBe(wing.geometry);
    expect((glow.haloMeshes[0]!.material as MeshBasicMaterial).color.getHex()).toBe(wingGlowColour(2));
    glow.set({ count: 4, kind: 2 });
    expect(glow.haloMeshes).toHaveLength(2);
    glow.set({ count: 4, kind: 1 });
    expect((glow.haloMeshes[1]!.material as MeshBasicMaterial).color.getHex()).toBe(wingGlowColour(1));
    glow.set({ count: 1, kind: 1 });
    expect(glow.haloMeshes).toHaveLength(0);
    expect(scene.children).toEqual([wing]);
    expect(wing.renderOrder).toBe(0);
  });

  it('makes specks from 3 cards on, kept to a limit, and none once the cards are out', () => {
    const { holder, glow } = cape();
    glow.set({ count: 3, kind: 3 });
    glow.step(0.5);
    expect(glow.speckCount).toBe(5);
    expect(holder.children.some((child) => child instanceof Points)).toBe(true);
    glow.set({ count: 4, kind: 3 });
    for (let i = 0; i < 20; i++) glow.step(0.05);
    expect(glow.speckCount).toBeGreaterThan(0);
    expect(glow.speckCount).toBeLessThanOrEqual(64);
    glow.set({ count: 2, kind: 3 });
    expect(glow.speckCount).toBe(0);
  });

  it('lets its halos and specks go with the cape, once', () => {
    const { holder, scene, glow } = cape();
    glow.set({ count: 4, kind: 4 });
    glow.step(0.5);
    glow.release();
    glow.release();
    expect(scene.children).toHaveLength(1);
    expect(holder.children.some((child) => child instanceof Points)).toBe(false);
    glow.set({ count: 4, kind: 4 });
    expect(glow.haloMeshes).toHaveLength(0);
  });
});
