// Custom (owner 2026-12-21, "Add the wisp effect for dolls ... same category just different look"): the Bear Dolls' charm.

import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { BEAR_DOLL_FIRST, BEAR_DOLL_LAST, CF_CAPES, isBearDollId } from '../src/world/items/cfCapes';
import { NO_WING_GLOW } from '../src/world/items/wingCards';
import type { WingGlowLevel } from '../src/world/items/wingCards';
import { DOLL_MOTES, DOLL_SHAPES, DollGlow, MAX_DOLL_POINTS, dollMotes, moteAt } from '../src/world/render/dollGlow';
import type { MoteAt } from '../src/world/render/dollGlow';

/** `count` cards all of `kind` (1 STR, 2 DEX, 3 INT, 4 STA, 5 golden). */
const cards = (count: number, kind: number): WingGlowLevel => ({ count, mix: [1, 2, 3, 4, 5].map((k) => (k === kind ? count : 0)) });

describe('which capes are Bear Dolls', () => {
  it('exactly the nine rows named Bear Doll', () => {
    const dolls = CF_CAPES.filter((cape) => cape.name.startsWith('Bear Doll')).map((cape) => cape.item);
    expect(dolls).toHaveLength(9);
    expect(dolls).toEqual(Array.from({ length: 9 }, (_, i) => BEAR_DOLL_FIRST + i));
    expect(dolls.at(-1)).toBe(BEAR_DOLL_LAST);
    expect([BEAR_DOLL_FIRST - 1, BEAR_DOLL_FIRST, BEAR_DOLL_LAST, BEAR_DOLL_LAST + 1].map(isBearDollId)).toEqual([false, true, true, false]);
  });
});

describe('the charm\'s motes', () => {
  it('1/4 to 4/4 cards make 4, 7, 11 and 16 of them; none for no cards', () => {
    expect([0, 1, 2, 3, 4, 5].map(dollMotes)).toEqual([0, 4, 7, 11, 16, 16]);
    expect(DOLL_MOTES).toEqual([4, 7, 11, 16]);
    expect(MAX_DOLL_POINTS).toBe(32);
    expect(DOLL_SHAPES).toEqual(['heart', 'paw', 'star', 'sparkle']);
  });

  it('rise from the hip to above the head, in and out of sight, round the body', () => {
    const at: MoteAt = { x: 0, y: 0, z: 0, fade: 0 };
    for (let i = 0; i < 16; i++) {
      let highest = 0, lowest = Infinity, widest = 0;
      for (let t = 0; t < 8; t += 0.05) {
        moteAt(i, t, at);
        highest = Math.max(highest, at.y);
        lowest = Math.min(lowest, at.y);
        widest = Math.max(widest, Math.hypot(at.x, at.z));
        expect(at.fade).toBeGreaterThanOrEqual(0);
        expect(at.fade).toBeLessThanOrEqual(1);
      }
      expect(lowest).toBeLessThan(0.75);
      expect(highest).toBeGreaterThan(1.8);
      expect(highest).toBeLessThan(2.3);
      expect(widest).toBeLessThan(0.8);
    }
  });

  it('are not in step: the motes of one doll start at different heights', () => {
    const at: MoteAt = { x: 0, y: 0, z: 0, fade: 0 };
    const heights = new Set(Array.from({ length: 16 }, (_, i) => Math.round(moteAt(i, 1, at).y * 10)));
    expect(heights.size).toBeGreaterThan(8);
  });
});

describe('DollGlow', () => {
  it('draws nothing with no cards, then more motes with each card, glints at 4/4 only', () => {
    const holder = new Group();
    const doll = new DollGlow(holder);
    doll.set(NO_WING_GLOW);
    doll.step(0.1);
    expect([doll.moteCount, doll.pointCount]).toEqual([0, 0]);
    for (const [count, motes, points] of [[1, 4, 4], [2, 7, 7], [3, 11, 11], [4, 16, 32]] as const) {
      doll.set(cards(count, 1));
      doll.step(0.1);
      expect([doll.moteCount, doll.pointCount]).toEqual([motes, points]);
    }
    expect(holder.children).toHaveLength(1);
    doll.set(NO_WING_GLOW);
    expect([doll.moteCount, doll.pointCount]).toEqual([0, 0]);
  });

  it('shares the motes out among the card kinds as the wing wisps are', () => {
    const doll = new DollGlow(new Group());
    doll.set({ count: 4, mix: [2, 1, 0, 1, 0] }); // 2 STR, 1 DEX, 1 STA
    const kinds = [...doll.moteKinds];
    expect([1, 2, 4].map((kind) => kinds.filter((k) => k === kind).length)).toEqual([8, 4, 4]);
    expect(kinds.some((k) => k === 3 || k === 5 || k === 0)).toBe(false);
  });

  it('moves with time, is given back whole', () => {
    const holder = new Group();
    const doll = new DollGlow(holder);
    doll.set(cards(2, 3));
    doll.step(0.5);
    const first = [...(holder.children[0] as unknown as { geometry: { getAttribute(n: string): { array: Float32Array } } }).geometry.getAttribute('position').array.slice(0, 21)];
    doll.step(0.5);
    const second = [...(holder.children[0] as unknown as { geometry: { getAttribute(n: string): { array: Float32Array } } }).geometry.getAttribute('position').array.slice(0, 21)];
    expect(second).not.toEqual(first);
    doll.release();
    expect(holder.children).toHaveLength(0);
    doll.set(cards(4, 1)); // after release nothing comes back
    doll.step(0.1);
    expect(holder.children).toHaveLength(0);
  });
});
