// Wing cape cards (custom, owner 2026-11-26): the cards' catalog rows, the glow rule the server shares
// (Source/_Common/WingCapeCards.h), the piercing rules that let a wing cape take them, and the glow drawn on the wings.

import { Box3, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Points, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import {
  IK3_WINGCARD, NO_WING_GLOW, WING_CAPE_ICONS, WING_CARDS, WING_CARD_PROPS, isWingCapeId, wingCapeIcon, wingCardOf,
  wingGlowColour, wingGlowFromOption, wingGlowOf, wingMixCode, withWingCardStats, withWingCards,
} from '../src/world/items/wingCards';
import type { WingGlowLevel } from '../src/world/items/wingCards';
import type { ItemEtc } from '../src/world/items/itemTooltip';
import { upgradeKindOf, upgradeRefusal } from '../src/world/items/upgradeItems';
import { isPierceAble } from '../src/world/items/upgradeNpcWindows';
import {
  FLARE_SHAPE, MAX_WISP_POINTS, SPARKLE_EVERY, WISP_SHAPES, WISP_SUB, WingGlow, flareBurst, wispAt, wispKnobs, wispLook,
  wispKinds, wispPath, wispShade,
} from '../src/world/render/wingGlow';

const [STR, DEX, INT, STA, SPEED, ATTACK] = WING_CARDS.map((card) => card.id) as [number, number, number, number, number, number];
/** `count` cards all of `kind` (1 STR, 2 DEX, 3 INT, 4 STA, 5 golden). */
const cards = (count: number, kind: number): WingGlowLevel => ({ count, mix: [1, 2, 3, 4, 5].map((k) => (k === kind ? count : 0)) });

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
  it('are eighteen cards, one stat each, 20290-20297, 20320-20325 and 21592-21595', () => {
    expect(WING_CARDS.map((c) => [c.id, c.stat, c.dst])).toEqual([
      [20290, 'STR', 1], [20291, 'DEX', 2], [20292, 'INT', 3], [20293, 'STA', 4],
      [20294, 'speed', 11], [20295, 'attack', 66], [20296, 'max HP', 52], [20297, 'max MP', 53],
      [20320, 'critical chance', 9], [20321, 'critical damage', 77], [20322, 'attack speed', 51],
      [20323, 'DEF', 72], [20324, 'casting speed', 75], [20325, 'damage to monsters', 79],
      [21592, 'two-hand damage', 86], [21593, 'bow damage', 6], [21594, 'yo-yo damage', 5], [21595, 'magic damage', 62],
    ]);
    // the World Boss ones (owner 2026-12-22): golden, each its own percent
    expect(WING_CARDS.slice(8, 14).map((c) => [c.kind, c.adj])).toEqual([[5, 10], [5, 15], [5, 5], [5, 15], [5, 10], [5, 10]]);
    // the job ones (owner 2026-12-29): golden, and plain damage, not percent
    expect(WING_CARDS.slice(14).map((c) => [c.id, c.kind, c.dst, c.adj])).toEqual([
      [21592, 5, 86, 2400], [21593, 5, 6, 1750], [21594, 5, 5, 2300], [21595, 5, 62, 16000]]);
    expect(WING_CARD_PROPS[14]!.description).toBe('+2,400 two-hand damage when placed in a wing cape. Each card adds golden wisps round the wings.');
    expect(WING_CARD_PROPS.slice(14).some((p) => p.description!.includes('%'))).toBe(false);
    expect(WING_CARD_PROPS[17]!.description).toContain('+16,000 magic damage');
    expect(WING_CARD_PROPS[13]!.description).toContain('+10% damage to monsters');
    expect(WING_CARD_PROPS.every((p) => p.kind3 === IK3_WINGCARD && p.packMax === 9999)).toBe(true);
    expect(WING_CARD_PROPS.map((p) => p.name)).toEqual([
      'Wing Card of Strength', 'Wing Card of Dexterity', 'Wing Card of Intelligence', 'Wing Card of Stamina',
      'Wing Card of Speed', 'Wing Card of Attack', 'Wing Card of Vitality', 'Wing Card of Spirit',
      'Wing Card of Fortune', 'Wing Card of Ruin', 'Wing Card of Haste', 'Wing Card of Guarding', 'Wing Card of Focus',
      'Wing Card of the Hunter',
      'Wing Card of the Warbringer', 'Wing Card of the Sharpshooter', 'Wing Card of the Trickster', 'Wing Card of the Sorcerer',
    ]);
    expect(wingCardOf(INT)?.kind).toBe(3);
    expect(wingCardOf(3204)).toBeUndefined();
  });

  it('the 11 wing capes are 20250-20260', () => {
    expect([20249, 20250, 20255, 20260, 20261].map(isWingCapeId)).toEqual([false, true, true, true, false]);
  });

  it('the 15 capes from Sakura 2.0 (21380-21394) take cards too (owner 2026-12-27)', () => {
    expect([21379, 21380, 21394, 21395].map(isWingCapeId)).toEqual([false, true, true, false]);
  });

  it('the 3 jet black wing capes (20989-20991) take cards too (owner 2026-12-21)', () => {
    expect([20988, 20989, 20990, 20991, 20992].map(isWingCapeId)).toEqual([false, true, true, true, false]);
  });

  it('are added to a catalog that lacks them, and never replace a converted row', () => {
    const converted = prop({ id: STR, name: 'from the packs' });
    const props = withWingCards(new Map([[STR, converted]]));
    expect(props.get(STR)).toBe(converted);
    expect(props.get(STA)?.name).toBe('Wing Card of Stamina');
    expect(props.size).toBe(18);
  });

  // 2026-11-29 (owner, "change the icons for wing cards and also the wing capes add a distinction for inventory icons")
  it('have their own icons, one each, no longer the element cards\'', () => {
    expect(WING_CARDS.map((card) => card.icon)).toEqual([
      'ui/ownitem/wingcard_str.png', 'ui/ownitem/wingcard_dex.png', 'ui/ownitem/wingcard_int.png', 'ui/ownitem/wingcard_sta.png',
      'ui/ownitem/wingcard_speed.png', 'ui/ownitem/wingcard_attack.png', 'ui/ownitem/wingcard_hp.png', 'ui/ownitem/wingcard_mp.png',
      'ui/ownitem/wingcard_critrate.png', 'ui/ownitem/wingcard_critdmg.png', 'ui/ownitem/wingcard_aspd.png',
      'ui/ownitem/wingcard_def.png', 'ui/ownitem/wingcard_cast.png', 'ui/ownitem/wingcard_pve.png',
      'ui/ownitem/wingcard_twohand.png', 'ui/ownitem/wingcard_bow.png', 'ui/ownitem/wingcard_yoyo.png', 'ui/ownitem/wingcard_magic.png',
    ]);
    expect(WING_CARD_PROPS.map((card) => card.icon)).toEqual(WING_CARDS.map((card) => card.icon));
  });

  it("give a wing cape its flying wing's icon marked with the cape, and leave the flying wing's own as it is", () => {
    expect(wingCapeIcon('ui/item/itm_ridridwinfeather01.png')).toBe('ui/ownitem/cape_itm_ridridwinfeather01.png');
    expect(wingCapeIcon('ui/item/itm_ridriddragonfly01.png')).toBe('ui/ownitem/cape_itm_ridriddragonfly01.png');
    expect(wingCapeIcon('ui/item/itm_armclo001.png')).toBe('ui/item/itm_armclo001.png');
    expect(WING_CAPE_ICONS).toHaveLength(9);
    const flyingWing = prop({ id: 5819, icon: 'ui/item/itm_ridridwinfeather01.png' });
    const cape = prop({ id: 20250, icon: 'ui/item/itm_ridridwinfeather01.png', name: 'Feather Wing Cape' });
    const props = withWingCards(new Map([[5819, flyingWing], [20250, cape]]));
    expect(props.get(20250)).toMatchObject({ name: 'Feather Wing Cape', icon: 'ui/ownitem/cape_itm_ridridwinfeather01.png' });
    expect(props.get(5819)).toBe(flyingWing);
    expect(cape.icon).toBe('ui/item/itm_ridridwinfeather01.png');
  });

  it("add their stats to the tooltip's socket cards", () => {
    const etc: ItemEtc = { setOf: new Map(), piercing: new Map([[3204, [{ dst: 52, adj: 2 }]]]), accessories: new Map() };
    const out = withWingCardStats(etc);
    expect(out.piercing.get(3204)).toEqual([{ dst: 52, adj: 2 }]);
    expect(out.piercing.get(DEX)).toEqual([{ dst: 2, adj: 30 }]); // 30 a card (the owner: "make it 30 per card")
    expect(WING_CARD_PROPS[0]!.description).toContain('+30 STR');
    expect(out.piercing.get(SPEED)).toEqual([{ dst: 11, adj: 15 }]);
    expect(WING_CARD_PROPS[6]!.description).toContain('+15% max HP');
    expect(etc.piercing.has(DEX)).toBe(false);
  });
});

describe('wingGlowOf (WingCapeGlowBits, WingCapeCards.h)', () => {
  it('no cards, no glow; empty slots and other ids do not count', () => {
    expect(wingGlowOf([])).toEqual(NO_WING_GLOW);
    expect(wingGlowOf([0, 0, 0, 0])).toEqual(NO_WING_GLOW);
    expect(wingGlowOf([3204, 0])).toEqual(NO_WING_GLOW);
  });

  it('counts the cards of each kind (STR, DEX, INT, STA), at most 4', () => {
    expect(wingGlowOf([STR, 0, 0, 0])).toEqual({ count: 1, mix: [1, 0, 0, 0, 0] });
    expect(wingGlowOf([SPEED, ATTACK, STR, 0])).toEqual({ count: 3, mix: [1, 0, 0, 0, 2] }); // the golden ones together
    expect(wingGlowOf([STR, DEX, DEX, 0])).toEqual({ count: 3, mix: [1, 2, 0, 0, 0] });
    expect(wingGlowOf([INT, INT, INT, STA])).toEqual({ count: 4, mix: [0, 0, 3, 1, 0] });
    expect(wingGlowOf([STA, INT, DEX, STR])).toEqual({ count: 4, mix: [1, 1, 1, 1, 0] });
    expect(wingGlowOf([STR, STR, STR, STR, DEX])).toEqual({ count: 4, mix: [4, 0, 0, 0, 0] });
  });

  it('a mix code a mix, 0 to 69, counted as WingCardMixCode (WingCapeCards.h) counts them', () => {
    const codes = new Set<number>();
    for (let a = 0; a <= 4; a++)
      for (let b = 0; a + b <= 4; b++)
        for (let c = 0; a + b + c <= 4; c++) for (let d = 0; a + b + c + d <= 4; d++) codes.add(wingMixCode([a, b, c, d]));
    expect(codes.size).toBe(70);
    expect(Math.max(...codes)).toBe(69);
    // the C++ loops: STA rising fastest, then INT, DEX, STR
    expect(wingMixCode([0, 0, 0, 0])).toBe(0);
    expect(wingMixCode([0, 0, 0, 1])).toBe(1);
    expect(wingMixCode([0, 0, 0, 4])).toBe(4);
    expect(wingMixCode([0, 0, 1, 0])).toBe(5);
    expect(wingMixCode([0, 1, 0, 0])).toBe(15);
    expect(wingMixCode([1, 0, 0, 0])).toBe(35);
    expect(wingMixCode([4, 0, 0, 0])).toBe(69);
    expect(wingMixCode([3, 3, 0, 0])).toBe(0); // more than 4: none
    // the golden cards' mixes come after those 70, which a World without them packs the same
    expect(wingMixCode([0, 0, 0, 0, 1])).toBe(70);
    expect(wingMixCode([0, 0, 0, 0, 4])).toBe(125);
    for (let code = 1; code <= 125; code++) expect(wingMixCode(wingGlowFromOption(code << 8).mix)).toBe(code);
  });

  it("another player's cards from the cape's equip option: bits 8-15 the mix code", () => {
    expect(wingGlowFromOption(0)).toEqual(NO_WING_GLOW);
    expect(wingGlowFromOption(wingMixCode([2, 1, 0, 1]) << 8)).toEqual({ count: 4, mix: [2, 1, 0, 1, 0] });
    expect(wingGlowFromOption(wingMixCode([0, 0, 3, 0]) << 8)).toEqual({ count: 3, mix: [0, 0, 3, 0, 0] });
    // the low byte (an upgrade) and the element bytes do not reach it
    expect(wingGlowFromOption(0xff | (wingMixCode([1, 1, 1, 1]) << 8) | (5 << 16) | (9 << 24))).toEqual({ count: 4, mix: [1, 1, 1, 1, 0] });
    expect(wingGlowFromOption(200 << 8)).toEqual(NO_WING_GLOW); // past the last code
  });

  it('a kind has its colour, gold for none', () => {
    expect(wingGlowColour(1)).toBe(0xff5a3c);
    expect(wingGlowColour(4)).toBe(0x4fb6ff);
    expect(wingGlowColour(5)).toBe(0xffd36b);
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

describe('the wisps by card count (wingGlow.ts)', () => {
  it('2, 4, 7 then 12 wisps, a little bigger and longer-tailed each card; none with no cards', () => {
    expect(wispKnobs(0)).toBeNull();
    expect([1, 2, 3, 4].map((n) => wispKnobs(n)!.count)).toEqual([2, 4, 7, 12]);
    const sizes = [1, 2, 3, 4].map((n) => wispKnobs(n)!.size);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(wispKnobs(9)).toBe(wispKnobs(4));
    const max = wispKnobs(4)!;
    expect(12 * (1 + (max.trail - 1) * WISP_SUB + 1 + Math.ceil(max.trail / SPARKLE_EVERY))).toBeLessThanOrEqual(MAX_WISP_POINTS);
    expect([1, 2, 3, 4].map((n) => wispKnobs(n)!.fancy)).toEqual([false, false, false, true]); // the show is the max's
  });

  it('at 4/4 each of the 12 heads its own shape and shade; each wing all six shapes in all three shades', () => {
    const looks = Array.from({ length: 12 }, (_, i) => wispLook(i));
    expect(new Set(looks.map((l) => `${l.shape}/${l.shade}`)).size).toBe(12);
    for (const side of [0, 1]) {
      const mine = looks.filter((_, i) => i % 2 === side);
      expect(new Set(mine.map((l) => l.shape)).size).toBe(WISP_SHAPES.length);
      expect(new Set(mine.map((l) => l.shade)).size).toBe(3);
    }
  });

  it('mixed cards share the wisps by their cards, each wing a mix; one kind all its colour', () => {
    const count = (kinds: number[], kind: number) => kinds.filter((k) => k === kind).length;
    const mixed = wispKinds([2, 1, 0, 1], 12); // 4/4: 2 STR, 1 DEX, 1 STA
    expect([1, 2, 3, 4].map((k) => count(mixed, k))).toEqual([6, 3, 0, 3]);
    for (const side of [0, 1]) {
      const wing = mixed.filter((_, i) => i % 2 === side); // the wisps go by turns on each wing
      expect(new Set(wing)).toEqual(new Set([1, 2, 4]));
    }
    const each = wispKinds([1, 1, 1, 1], 12);
    expect([1, 2, 3, 4].map((k) => count(each, k))).toEqual([3, 3, 3, 3]);
    for (const side of [0, 1]) expect(new Set(each.filter((_, i) => i % 2 === side)).size).toBe(4);
    expect([1, 2, 3, 4].map((k) => count(wispKinds([2, 1, 0, 0], 7), k))).toEqual([5, 2, 0, 0]); // 3/4: 4.7 and 2.3
    expect(new Set(wispKinds([0, 2, 0, 0], 4))).toEqual(new Set([2]));
    expect(count(wispKinds([2, 0, 0, 0, 2], 12), 5)).toBe(6); // half red, half gold
    expect(wispKinds([0, 0, 0, 0], 3)).toEqual([0, 0, 0]);
  });

  it('each 4/4 flare bursts once a turn of its own, the wisps not all at once', () => {
    for (const w of [0, 1, 4, 11]) {
      const steps = Array.from({ length: 600 }, (_, i) => flareBurst(i / 60, w));
      expect(Math.max(...steps)).toBeGreaterThan(0.9);
      expect(steps.filter((b) => b > 0).length).toBeLessThan(steps.length / 3); // a flash, mostly dark between
      const starts = steps.filter((b, i) => b > 0 && (i === 0 || steps[i - 1] === 0)).length;
      expect(starts).toBeGreaterThanOrEqual(2);
      expect(starts).toBeLessThanOrEqual(5);
    }
    for (let i = 0; i < 120; i++) { // the first 2 s: a few at a time
      expect(Array.from({ length: 12 }, (_, w) => flareBurst(i / 60, w)).filter((burst) => burst > 0).length).toBeLessThanOrEqual(4);
    }
  });

  it('the shades are the same card colour: pale nearer white, deep with its weaker channels pressed down', () => {
    for (const card of WING_CARDS) {
      const colour = new Color(card.colour);
      const [pale, bright, deep] = [0, 1, 2].map((shade) => wispShade(colour, shade, new Color()));
      const top = (c: Color) => [c.r, c.g, c.b].indexOf(Math.max(c.r, c.g, c.b));
      const low = (c: Color) => Math.min(c.r, c.g, c.b);
      expect([top(pale!), top(bright!), top(deep!)]).toEqual([top(colour), top(colour), top(colour)]);
      expect(bright!.equals(colour)).toBe(true);
      expect(low(pale!)).toBeGreaterThan(low(colour));
      expect(low(deep!)).toBeLessThan(low(colour));
    }
  });

  it('the wisps go by turns on each wing, round loops beside it, in and out through its plane', () => {
    const box = new Box3(new Vector3(-1, 0, -0.1), new Vector3(1, 1, 0.1));
    expect([0, 1, 2, 3].map((i) => wispPath(i).side)).toEqual([1, -1, 1, -1]);
    const right = wispPath(0), left = wispPath(1), at = new Vector3();
    const xs = [], zs = [];
    for (let t = 0; t < right.period; t += 0.05) {
      wispAt(right, t, 1, box, at);
      xs.push(at.x);
      zs.push(at.z);
      expect(at.y).toBeGreaterThan(-0.3);
      expect(at.y).toBeLessThan(1.3);
    }
    expect(Math.min(...xs)).toBeGreaterThan(0); // the right wing's wisp stays on the right
    expect(Math.min(...zs)).toBeLessThan(0); // behind the wing and in front of it
    expect(Math.max(...zs)).toBeGreaterThan(0);
    expect(wispAt(left, 0, 1, box, at).x).toBeLessThan(0);
    // a turn brings it back
    const a = wispAt(right, 0.3, 1, box, new Vector3()), b = wispAt(right, 0.3 + right.period, 1, box, new Vector3());
    expect(a.distanceTo(b)).toBeLessThan(1e-6);
  });
});

/** A cape: a holder with a scene holding one wing mesh (a 2 x 1 quad), as moverModels' `wingCape` builds it. */
function cape(): { holder: Group; scene: Group; glow: WingGlow } {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  const scene = new Group();
  scene.add(new Mesh(geometry, new MeshStandardMaterial()));
  const holder = new Group();
  holder.add(scene);
  holder.updateMatrixWorld(true);
  return { holder, scene, glow: new WingGlow(scene, holder) };
}

const pointsOf = (holder: Group): Points | undefined => holder.children.find((child): child is Points => child instanceof Points);

describe('WingGlow: the wisps (wingGlow.ts)', () => {
  it('draws nothing with no cards, and never lights the wings themselves', () => {
    const { holder, scene, glow } = cape();
    glow.set(NO_WING_GLOW);
    glow.step(1);
    expect(glow.wispCount).toBe(0);
    expect(pointsOf(holder)).toBeUndefined();
    glow.set(cards(4, 1));
    glow.step(1 / 60);
    expect(scene.children).toHaveLength(1);
    expect((scene.children[0] as Mesh).material).toBeInstanceOf(MeshStandardMaterial);
  });

  it('adds wisps as cards go in, each growing a tail up to its length', () => {
    const { holder, glow } = cape();
    glow.set(cards(1, 2));
    expect(glow.wispCount).toBe(2);
    glow.step(1 / 60);
    expect(glow.pointCount).toBe(2); // two heads
    for (let i = 0; i < 40; i++) glow.step(1 / 60);
    expect(glow.pointCount).toBe(2 * (1 + (wispKnobs(1)!.trail - 1) * WISP_SUB)); // a head, and WISP_SUB dots a step
    glow.set(cards(3, 2));
    expect(glow.wispCount).toBe(7);
    glow.set(cards(4, 2));
    for (let i = 0; i < 40; i++) glow.step(1 / 60);
    expect(glow.wispCount).toBe(12);
    expect(glow.flareCount).toBe(12); // and at 4/4 a flare a head, and the sparkle dust
    expect(glow.sparkleCount).toBeGreaterThanOrEqual(12 * Math.floor((wispKnobs(4)!.trail - 1) / SPARKLE_EVERY));
    expect(glow.pointCount).toBe(12 * (1 + (wispKnobs(4)!.trail - 1) * WISP_SUB) + glow.flareCount + glow.sparkleCount);
    glow.set(cards(2, 2));
    expect(glow.wispCount).toBe(4);
    expect(pointsOf(holder)).toBeDefined();
  });

  it('heads in a paler card colour, tails in the colour, fading to the end', () => {
    const { holder, glow } = cape();
    glow.set(cards(1, 1));
    for (let i = 0; i < 40; i++) glow.step(1 / 60);
    const colours = pointsOf(holder)!.geometry.getAttribute('color');
    const red = wingGlowColour(1);
    const headR = colours.getX(0), headB = colours.getZ(0);
    expect(headB).toBeGreaterThan((red & 0xff) / 255); // paler: mixed with white
    expect(headR).toBeGreaterThan(headB);
    const trail = wispKnobs(1)!.trail;
    expect(colours.getX(1)).toBeGreaterThan(colours.getX((trail - 1) * WISP_SUB));
  });

  it('below 4/4 round heads in one colour, no flares, no dust; at 4/4 six spinning shapes in three shades, flares, and dust', () => {
    const { holder, glow } = cape();
    glow.set(cards(3, 1));
    for (let i = 0; i < 40; i++) glow.step(1 / 60);
    const geometry = () => pointsOf(holder)!.geometry;
    const shapes = () => Array.from({ length: glow.pointCount }, (_, n) => geometry().getAttribute('shape').getX(n));
    expect(new Set(shapes())).toEqual(new Set([0]));
    expect(glow.sparkleCount).toBe(0);
    expect(glow.flareCount).toBe(0);
    glow.set(cards(4, 1));
    for (let i = 0; i < 60; i++) glow.step(1 / 60);
    const perWisp = 1 + (wispKnobs(4)!.trail - 1) * WISP_SUB;
    const heads = Array.from({ length: 12 }, (_, w) => w * perWisp);
    const colours = geometry().getAttribute('color');
    expect(new Set(heads.map((n) => geometry().getAttribute('shape').getX(n))).size).toBe(WISP_SHAPES.length);
    expect(new Set(heads.map((n) => colours.getY(n).toFixed(3))).size).toBe(3); // three shades
    for (const n of heads) expect(colours.getX(n)).toBeGreaterThan(colours.getZ(n)); // all red
    const spin = heads.map((n) => geometry().getAttribute('spin').getX(n));
    glow.step(1 / 60);
    expect(heads.some((n, i) => geometry().getAttribute('spin').getX(n) !== spin[i])).toBe(true);
    // after the heads and tails a flare a head, then the dust: sparkles, stars and glints (small flares)
    const flares = 12 * perWisp, dust = flares + 12;
    expect(glow.pointCount).toBe(dust + glow.sparkleCount);
    const shape = (n: number) => geometry().getAttribute('shape').getX(n);
    for (let n = flares; n < dust; n++) expect(shape(n)).toBe(FLARE_SHAPE);
    const dustShapes = new Set(Array.from({ length: glow.sparkleCount }, (_, i) => shape(dust + i)));
    expect(dustShapes).toEqual(new Set([1, 4, FLARE_SHAPE]));
  });

  it('mixed cards: each wisp in its own card colour, heads, tails and flares alike', () => {
    const { holder, glow } = cape();
    glow.set({ count: 4, mix: [2, 1, 0, 1] });
    for (let i = 0; i < 60; i++) glow.step(1 / 60);
    const colours = pointsOf(holder)!.geometry.getAttribute('color');
    const perWisp = 1 + (wispKnobs(4)!.trail - 1) * WISP_SUB;
    const strongest = (n: number) => {
      const rgb = [colours.getX(n), colours.getY(n), colours.getZ(n)];
      return rgb.indexOf(Math.max(...rgb));
    };
    const heads = Array.from({ length: 12 }, (_, w) => strongest(w * perWisp));
    // red (STR) strongest in r, green (DEX) in g, blue (STA) in b
    expect([0, 1, 2].map((c) => heads.filter((h) => h === c).length)).toEqual([6, 3, 3]);
    for (let w = 0; w < 12; w++) expect(strongest(w * perWisp + 1)).toBe(heads[w]); // its tail
    for (let w = 0; w < 12; w++) expect(strongest(12 * perWisp + w)).toBe(heads[w]); // its flare
    // a change of mix alone changes the colours
    glow.set({ count: 4, mix: [0, 0, 4, 0] });
    glow.step(1 / 60);
    expect(glow.current.mix).toEqual([0, 0, 4, 0, 0]);
    expect(strongest(0)).toBe(2); // violet: blue strongest
  });

  it("keeps a tail where the wisp was in the world: the wearer's move leaves it behind; a long jump starts it again", () => {
    const { holder, glow } = cape();
    glow.set(cards(1, 3));
    for (let i = 0; i < 20; i++) glow.step(1 / 60);
    holder.position.x += 0.5; // the wearer moves 0.5 m in a frame
    holder.updateMatrixWorld(true);
    glow.step(1 / 60);
    const positions = pointsOf(holder)!.geometry.getAttribute('position');
    // the step before (WISP_SUB dots back) is 0.5 m back, in the holder's space
    expect(positions.getX(WISP_SUB)).toBeLessThan(positions.getX(0) - 0.3);
    holder.position.x += 10; // a teleport
    holder.updateMatrixWorld(true);
    glow.step(1 / 60);
    expect(glow.pointCount).toBe(2); // two heads, their tails started again
  });

  it('lets its wisps go with the cape, once', () => {
    const { holder, glow } = cape();
    glow.set(cards(4, 4));
    glow.step(0.1);
    glow.release();
    glow.release();
    expect(pointsOf(holder)).toBeUndefined();
    glow.set(cards(4, 4));
    glow.step(0.1);
    expect(glow.wispCount).toBe(0);
  });
});
