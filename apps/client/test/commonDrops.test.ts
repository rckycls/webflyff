import { expect, it } from 'vitest';
import { COMMON_DROP, COMMON_DROP_GLSL, isCommonDrop, isPlainWeapon } from '../src/world/items/commonDrops';

// The same kinds as the World's `IsCommonGroundDrop` (outer repo `_Common/GroundTime.h`, tools/ground-time-test).
const item = (kind1: number, kind2: number, kind3: number, referStat1?: number, id = 1) => ({ id, kind1, kind2, kind3, referStat1 });

it('2026-12-11 (CUSTOM): the common kinds are food, quest items that are not event items, and plain weapons, armour and shields', () => {
  const cases: Array<[string, ReturnType<typeof item> | undefined, boolean]> = [
    ['penya', item(0, 0, 0), false],
    ['food (IK2_FOOD)', item(3, 14, 26), true],
    ['refresher', item(3, 11, 25), true],
    ['vital drink', item(3, 12, 35), true],
    ['quest monster part (IK2_GEM)', item(4, 16, 34), true],
    ['quest item (IK3_QUEST)', item(4, 18, 43), true],
    ['event main item (IK3_EVENTMAIN)', item(4, 18, 42), false],
    ['white weapon', item(1, 2, 2), true],
    ['green weapon', item(1, 2, 2, 1), false],
    ['ultimate weapon', item(1, 2, 2, 2), false],
    ['white suit', item(2, 7, 18), true],
    ['white gauntlet (IK2_ARMORETC)', item(2, 8, 19), true],
    ['green set piece', item(2, 7, 18, 3), false],
    ['shield', item(2, 8, 16), true],
    ['fashion', item(2, 9, 21), false],
    ['ring', item(4, 18, 29), false],
    ['element card', item(4, 18, 37), false],
    ['sunstone', item(4, 18, 0, undefined, 2034), false],
    ['scroll', item(4, 18, 50), false],
    ['unknown item', undefined, false],
  ];
  for (const [name, it_, common] of cases) expect([name, isCommonDrop(it_)]).toEqual([name, common]);
  expect(isPlainWeapon(item(1, 2, 2))).toBe(true);
  expect(isPlainWeapon(item(1, 2, 2, 1))).toBe(false);
  expect(isPlainWeapon(item(2, 7, 18))).toBe(false);
  expect(isPlainWeapon(undefined)).toBe(false);
});

it('2026-12-11 (CUSTOM): smaller, nearer and part grey', () => {
  expect(COMMON_DROP.scale).toBeLessThan(1);
  expect(COMMON_DROP.range).toBeLessThan(40);
  expect(COMMON_DROP_GLSL).toContain('0.50');
  expect(COMMON_DROP_GLSL).toContain('* 0.80');
  expect(COMMON_DROP_GLSL).toMatch(/^outgoingLight = /);
});
