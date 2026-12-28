// 2026-12-28 (owner, "Ranger hero skills not working"): what a skill asks of the own MP and FP in Auto Play. A Hero skill's row
// says 9999999 of each, which `CMover::DoUseSkill` (MoverSkill.cpp:731-745, :796-810) reads as "both full", not as a number.

import { describe, expect, it } from 'vitest';
import { paysFor } from '../src/world/autoplay/casterHooks';

const own = (mp: number, fp: number) => ({ mp, fp, maxMp: () => 900, maxFp: () => 1500 });
/** Eye of the Hawk's row (data/skills.json, 240). */
const HAWKEYE = { reqMp: 9_999_999, reqFp: 9_999_999 };

describe('paysFor: whether the own MP and FP pay for a skill', () => {
  it('Eye of the Hawk goes with both full, and not with either short', () => {
    expect(paysFor(own(900, 1500), HAWKEYE)).toBe(true);
    expect(paysFor(own(899, 1500), HAWKEYE)).toBe(false);
    expect(paysFor(own(900, 1499), HAWKEYE)).toBe(false);
  });

  it('any other skill by its numbers; -1 is none', () => {
    expect(paysFor(own(0, 500), { reqMp: -1, reqFp: 500 })).toBe(true);
    expect(paysFor(own(0, 499), { reqMp: -1, reqFp: 500 })).toBe(false);
    expect(paysFor(own(64, 0), { reqMp: 65, reqFp: -1 })).toBe(false);
  });
});
