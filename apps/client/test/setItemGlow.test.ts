// The glow of a worn armor set (2026-12-15, render/setItemGlow.ts): the set's level, which effects hang where per level,
// and how the effects follow the body, start, change and end (CMover::GetSetItemClient, CreateAbilityOption_SetItemSFX,
// CSfxPartsLinkShoulder).

import { describe, expect, it } from 'vitest';
import { Object3D } from 'three';
import { SET_PARTS, SetItemGlows, setItemLevel, setItemPoints } from '../src/world/render/setItemGlow';
import type { SetBones, SetEffect } from '../src/world/render/setItemGlow';

describe('setItemLevel', () => {
  it('is the smallest upgrade of the body armor, gloves, boots and helmet; no glow under +3', () => {
    expect(SET_PARTS).toEqual([2, 4, 5, 6]);
    expect(setItemLevel([10, 10, 10, 10])).toBe(10);
    expect(setItemLevel([10, 7, 9, 10])).toBe(7);
    expect(setItemLevel([3, 3, 3, 3])).toBe(3);
    expect(setItemLevel([10, 10, 2, 10])).toBe(0);
  });

  it('is 0 when a part is missing or +0, and past +10 draws as +10', () => {
    expect(setItemLevel([10, 10, 10, undefined])).toBe(0);
    expect(setItemLevel([10, 0, 10, 10])).toBe(0);
    expect(setItemLevel([12, 15, 11, 30])).toBe(10);
  });
});

describe('setItemPoints', () => {
  it('has none under +3, and the effect of its level (XI_GEN_ITEM_SETITEM03 to 10)', () => {
    expect(setItemPoints(2)).toEqual([]);
    expect(setItemPoints(11)).toEqual([]);
    for (let level = 3; level <= 10; level++) {
      expect(setItemPoints(level).some((p) => p.xi === 1719 + level - 3)).toBe(true);
    }
  });

  it('+3 the shoulders, +4 the body at 3 times, +5 adds the upper arms, +6 the elbows', () => {
    expect(setItemPoints(3).map((p) => p.link)).toEqual([0, 1]);
    expect(setItemPoints(4)).toEqual([{ xi: 1720, link: 6, offset: 0, scale: [3, 3, 3] }]);
    expect(setItemPoints(5).map((p) => p.link)).toEqual([0, 1, 4, 5]);
    expect(setItemPoints(6).map((p) => p.link)).toEqual([0, 1, 4, 5, 2, 3]);
  });

  it('+7 the hands, +8 and +9 the hand effect on the left hand, +9 the feet, +10 everything and both hand effects', () => {
    expect(setItemPoints(7).map((p) => p.link)).toEqual([0, 1, 4, 5, 2, 3, 8, 9]);
    expect(setItemPoints(8).filter((p) => p.xi === 1735).map((p) => p.link)).toEqual([9]);
    expect(setItemPoints(9).filter((p) => p.link === 26 || p.link === 29).map((p) => p.scale)).toEqual([[1.5, 1.5, 1.5], [1.5, 1.5, 1.5]]);
    expect(setItemPoints(9).filter((p) => p.xi === 1735).map((p) => p.link)).toEqual([9]);
    const ten = setItemPoints(10);
    expect(ten.map((p) => p.link).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 9, 9, 26, 29]);
    expect(ten.find((p) => p.link === 6)!.scale).toEqual([3, 4.5, 3]);
    expect(ten.filter((p) => p.xi === 1735).map((p) => p.link)).toEqual([8, 9]);
  });
});

/** A body of joints 1 m apart in x by bone index, hung under one parent. */
function body(): SetBones & { moved: Object3D[] } {
  const root = new Object3D();
  const joints = new Map<number, Object3D>();
  const joint = (index: number): Object3D | null => {
    if (!joints.has(index)) {
      const o = new Object3D();
      o.position.set(index, 1, 0);
      root.add(o);
      joints.set(index, o);
    }
    return joints.get(index)!;
  };
  return { joint, hands: { right: 40, left: 41 }, moved: [] };
}

function glows(): { glows: SetItemGlows; effects: SetEffect[] } {
  const effects: SetEffect[] = [];
  return { glows: new SetItemGlows((effect) => effects.push(effect)), effects };
}

describe('SetItemGlows', () => {
  it('makes a level\'s effects once, at their bones: 0.15 above the joint (CSfx::Render lifts 0.2, the link drops 0.05), less the offset', () => {
    const { glows: set, effects } = glows();
    const bones = body();
    set.tick([{ objectId: 5, level: 3, bones }]);
    expect(effects).toHaveLength(2);
    expect(effects.map((e) => e.xi)).toEqual([1719, 1719]);
    // the right shoulder is bone 15, the left 11; offset 0.1: 1 + 0.15 - 0.1
    const first = effects[0]!.place()!;
    expect(first.pos[0]).toBe(15);
    expect(first.pos[1]).toBeCloseTo(1.05, 6);
    expect(first.angle).toBe(0);
    expect(effects[1]!.place()!.pos[0]).toBe(11);
    set.tick([{ objectId: 5, level: 3, bones }]);
    expect(effects).toHaveLength(2);
    expect(set.glowing).toBe(2);
  });

  it('the upper arm\'s effect is at 0.6 of the way from the shoulder to the elbow; the hands are the skeleton\'s hand bones', () => {
    const { glows: set, effects } = glows();
    set.tick([{ objectId: 5, level: 10, bones: body() }]);
    const at = (link: number, xi = 1726) => effects[setItemPoints(10).findIndex((p) => p.link === link && p.xi === xi)]!.place()!.pos;
    expect(at(4)[0]).toBeCloseTo(15 + 0.6, 5);
    expect(at(5)[0]).toBeCloseTo(11 + 0.6, 5);
    expect(at(8, 1735)[0]).toBe(40);
    expect(at(9, 1735)[0]).toBe(41);
    expect(at(26)[0]).toBe(26);
    expect(effects[setItemPoints(10).findIndex((p) => p.link === 6)]!.scale).toEqual([3, 4.5, 3]);
  });

  it('a new level ends the old effects and makes the new; a set taken off, a mover not given, or no level ends them', () => {
    const { glows: set, effects } = glows();
    const bones = body();
    set.tick([{ objectId: 5, level: 3, bones }]);
    const before = [...effects];
    set.tick([{ objectId: 5, level: 4, bones }]);
    expect(before.every((e) => !e.whileTrue() && e.place() === null)).toBe(true);
    expect(effects).toHaveLength(3);
    expect(effects[2]!.whileTrue()).toBe(true);
    set.tick([{ objectId: 5, level: 0, bones }]);
    expect(effects[2]!.whileTrue()).toBe(false);
    expect(set.glowing).toBe(0);
    set.tick([{ objectId: 5, level: 6, bones }]);
    expect(set.glowing).toBe(6);
    set.tick([]);
    expect(set.glowing).toBe(0);
  });

  it('a new body (the model made again) makes them again; no body, no effects', () => {
    const { glows: set, effects } = glows();
    set.tick([{ objectId: 5, level: 3, bones: null }]);
    expect(effects).toHaveLength(0);
    const one = body(), two = body();
    set.tick([{ objectId: 5, level: 3, bones: one }]);
    set.tick([{ objectId: 5, level: 3, bones: two }]);
    expect(effects).toHaveLength(4);
    expect(effects.slice(0, 2).every((e) => !e.whileTrue())).toBe(true);
    expect(effects.slice(2).every((e) => e.whileTrue())).toBe(true);
  });

  it('keeps each mover\'s own, and an effect whose joint left the body ends', () => {
    const { glows: set, effects } = glows();
    const a = body(), b = body();
    set.tick([{ objectId: 1, level: 3, bones: a }, { objectId: 2, level: 4, bones: b }]);
    expect(set.glowing).toBe(3);
    set.tick([{ objectId: 2, level: 4, bones: b }]);
    expect(set.glowing).toBe(1);
    expect(effects.filter((e) => e.whileTrue())).toHaveLength(1);
    const j = a.joint(15)!;
    j.removeFromParent();
    expect(effects[0]!.place()).toBeNull();
  });
});

describe('custom (owner 2026-12-21): the glow stops at +10 for an Extreme armor of +11 to +15', () => {
  it('a set of +15 draws as +10, and the lowest piece still decides', () => {
    expect(setItemLevel([15, 15, 15, 15])).toBe(10);
    expect(setItemLevel([15, 12, 11, 13])).toBe(10);
    expect(setItemLevel([15, 7, 12, 13])).toBe(7);
    expect(setItemPoints(setItemLevel([15, 15, 15, 15]))).toEqual(setItemPoints(10));
  });
});
