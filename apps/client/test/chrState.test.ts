// 2026-12-03 (skill-states, owner: "Sneaker skill is not working", "Dark Illusion not turning invisible"): the parts of a
// mover's parameters the browser now keeps for every mover in view, as Neuz's CMover keeps them for each one
// (`m_adjParamAry[DST_CHRSTATE]`, `m_chgParamAry[DST_SPEED]`), from the World's SETDESTPARAM, RESETDESTPARAM and
// RESETDESTPARAM_SYNC, and from an ADD_OBJ's buffs (`CBuffSkill::Apply` -> `ApplyParam` with no send).

import { describe, expect, it } from 'vitest';
import {
  Chs, NULL_CHGPARAM, applyBuffParams, resetDestParam, resetDestParamSync, setDestParam,
} from '../src/world/sim/chrState';
import type { ChrParams } from '../src/world/sim/chrState';
import { Dst } from '../src/world/sim/params';

const fresh = (): ChrParams => ({ chrState: 0, speedStops: 0 });
/** `RANK_NORMAL`, `RANK_MIDBOSS`, `RANK_SUPER` (`Resource/defineAttribute.h:160-165`). */
const RANK_NORMAL = 2;
const RANK_MIDBOSS = 5;
const RANK_SUPER = 7;

// Level 1 of the skills of `propSkillAdd.csv`, as data/skills.json holds them (-1 for `=`).
const SNEAKER = { destParams: [Dst.SPEED, -1], adjParams: [0, -1], chgParams: [-1, -1] };
const ROOTING = { destParams: [Dst.SPEED, -1], adjParams: [0, -1], chgParams: [0, -1] };
const DARK_ILLUSION = { destParams: [Dst.CHRSTATE, -1], adjParams: [Chs.INVISIBILITY, -1], chgParams: [-1, -1] };
const STONE_FEET = { destParams: [Dst.CHRSTATE, Dst.CHRSTATE], adjParams: [Chs.SETSTONE, Chs.STUN], chgParams: [-1, -1] };
const ICE_ARROW = { destParams: [Dst.SPEED, Dst.CHRSTATE], adjParams: [-2, Chs.SLOW], chgParams: [-1, -1] };
const QUICK_STEP = { destParams: [Dst.SPEED, -1], adjParams: [10, -1], chgParams: [-1, -1] };

describe('the CHS_* bits (Resource/defineAttribute.h:169-192)', () => {
  it('are the header\'s', () => {
    expect(Chs).toEqual({
      STUN: 0x8, DARK: 0x100, INVISIBILITY: 0x400, POISON: 0x800, SLOW: 0x1000, BLEEDING: 0x8000, SILENT: 0x10000,
      LOOT: 0x80000, SETSTONE: 0x100000,
    });
    expect(NULL_CHGPARAM).toBe(0x7fffffff);
  });
});

describe('SETDESTPARAM / RESETDESTPARAM on any mover (CMover::SetDestParam, ResetDestParam, MoverParam.cpp:2471-2731)', () => {
  it('DST_CHRSTATE turns bits on (|=) and off (&= ~); NULL_ID is no state', () => {
    const p = fresh();
    setDestParam(p, Dst.CHRSTATE, Chs.INVISIBILITY, NULL_CHGPARAM);
    setDestParam(p, Dst.CHRSTATE, Chs.SILENT, NULL_CHGPARAM);
    setDestParam(p, Dst.CHRSTATE, -1, NULL_CHGPARAM);
    expect(p.chrState).toBe(Chs.INVISIBILITY | Chs.SILENT);
    resetDestParam(p, Dst.CHRSTATE, Chs.INVISIBILITY);
    expect(p.chrState).toBe(Chs.SILENT);
    resetDestParam(p, Dst.CHRSTATE, Chs.SILENT | Chs.STUN);
    expect(p.chrState).toBe(0);
  });

  it("Sneaker's DST_SPEED with no adjustment and a change stops the mover, one count each; its end lets it go", () => {
    const p = fresh();
    setDestParam(p, Dst.SPEED, 0, -1); // Sneaker: chg `=` (NULL_ID)
    expect(p.speedStops).toBe(1);
    setDestParam(p, Dst.SPEED, 0, 0); // Rooting: chg 0
    expect(p.speedStops).toBe(2);
    // OnEndSkillState's ResetDestParam( DST_SPEED, 0 ) under __SPEED_SYNC_0108: RESETDESTPARAM_SYNC with the total
    resetDestParamSync(p, Dst.SPEED, 0);
    expect(p.speedStops).toBe(1);
    resetDestParam(p, Dst.SPEED, 0);
    expect(p.speedStops).toBe(0);
    resetDestParamSync(p, Dst.SPEED, 0);
    expect(p.speedStops).toBe(0);
  });

  it('a DST_SPEED adjustment (Quick Step, a slow) or no change (NULL_CHGPARAM) is no stop', () => {
    const p = fresh();
    setDestParam(p, Dst.SPEED, 10, NULL_CHGPARAM);
    setDestParam(p, Dst.SPEED, -10, -1);
    setDestParam(p, Dst.SPEED, 0, NULL_CHGPARAM);
    expect(p.speedStops).toBe(0);
    setDestParam(p, Dst.SPEED, 0, -1);
    resetDestParam(p, Dst.SPEED, 10); // an adjustment's end leaves the stop
    resetDestParamSync(p, Dst.SPEED, 10);
    expect(p.speedStops).toBe(1);
  });

  it('other parameters change neither', () => {
    const p = fresh();
    setDestParam(p, Dst.STR, Chs.STUN, -1);
    resetDestParam(p, Dst.STR, 0);
    expect(p).toEqual(fresh());
  });
});

describe("an ADD_OBJ's buff applied (CBuffSkill::Apply -> CMover::ApplyParam, MoverActEvent.cpp:205-433, no send)", () => {
  it('Sneaker and Rooting stop the mover, but not a RANK_MIDBOSS or RANK_SUPER one (:415-428)', () => {
    for (const params of [SNEAKER, ROOTING]) {
      const p = fresh();
      expect(applyBuffParams(p, params, RANK_NORMAL)).toEqual({ stun: false });
      expect(p.speedStops).toBe(1);
    }
    for (const rank of [RANK_MIDBOSS, RANK_SUPER]) {
      const p = fresh();
      applyBuffParams(p, SNEAKER, rank);
      expect(p.speedStops).toBe(0);
    }
  });

  it("Dark Illusion's CHS_INVISIBILITY is SetDarkCover's bit", () => {
    const p = fresh();
    expect(applyBuffParams(p, DARK_ILLUSION, RANK_NORMAL)).toEqual({ stun: false });
    expect(p.chrState).toBe(Chs.INVISIBILITY);
  });

  it("Stone Feet sets CHS_SETSTONE and stuns (SetStun), but no stun for a RANK_SUPER or RANK_MIDBOSS (MoverParam.cpp:2033-2034)", () => {
    const p = fresh();
    expect(applyBuffParams(p, STONE_FEET, RANK_NORMAL)).toEqual({ stun: true });
    expect(p.chrState).toBe(Chs.SETSTONE | Chs.STUN);
    const boss = fresh();
    expect(applyBuffParams(boss, STONE_FEET, RANK_SUPER)).toEqual({ stun: false });
    expect(boss.chrState).toBe(Chs.SETSTONE);
  });

  it("Ice Arrow's slow sets CHS_SLOW (not on a RANK_MIDBOSS) and stops nothing; Quick Step changes neither", () => {
    const p = fresh();
    applyBuffParams(p, ICE_ARROW, RANK_NORMAL);
    expect(p).toEqual({ chrState: Chs.SLOW, speedStops: 0 });
    const mid = fresh();
    applyBuffParams(mid, ICE_ARROW, RANK_MIDBOSS);
    expect(mid).toEqual(fresh());
    const quick = fresh();
    applyBuffParams(quick, QUICK_STEP, RANK_NORMAL);
    expect(quick).toEqual(fresh());
  });

  it('a level with no parameters, or none known, changes nothing', () => {
    const p = fresh();
    expect(applyBuffParams(p, {}, RANK_NORMAL)).toEqual({ stun: false });
    expect(p).toEqual(fresh());
  });
});
