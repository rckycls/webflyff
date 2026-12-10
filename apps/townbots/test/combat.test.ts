import { describe, expect, it } from 'vitest';
import { pickCombatSkills } from '../src/combat';

type S = { id: number; reqLevel: number; exeTarget: number; evildoing: number; handed: number; linkKind: number; levels: Array<{ skillTime: number }> };
const skill = (id: number, reqLevel: number, exeTarget: number, evildoing: number, handed = 0, linkKind = -1, skillTime = 600_000): S =>
  ({ id, reqLevel, exeTarget, evildoing, handed, linkKind, levels: Array.from({ length: 5 }, () => ({ skillTime })) });
const DATA = new Map<number, S>([
  [1, skill(1, 1, 17, -1)],      // a melee attack from level 1
  [2, skill(2, 20, 17, -1)],     // a stronger one at 20
  [3, skill(3, 40, 4, -1)],      // a magic attack at 40
  [4, skill(4, 30, 11, -1)],     // an area attack: left out
  [5, skill(5, 10, 1, 0)],       // a self buff
  [6, skill(6, 25, 9, 0)],       // a buff on another or oneself
  [7, skill(7, 35, 2, -1)],      // a debuff on the target: not a buff, not an attack
  [8, skill(8, 50, 18, -1, 2)],  // a two-handed range attack
  [9, skill(9, 70, 17, -1)],     // above the level
]);
const slots = (ids: number[], level = 5) => ids.map((skill) => ({ skill, level }));

describe('pickCombatSkills', () => {
  it('takes the learned single-target attacks the level allows, strongest first, at most four', () => {
    const picked = pickCombatSkills(slots([1, 2, 3, 4, 8, 9]), DATA, 55, { handed: undefined, ignoreLevel: false });
    // indexes into the bot's skill list: 8 (L50), 3 (L40), 2 (L20), 1 (L1); 9 is above level 55, 4 an area attack
    expect(picked.attacks.map((i) => [1, 2, 3, 4, 8, 9][i])).toEqual([8, 3, 2, 1]);
  });

  it('leaves out skills not learned, area attacks, and those for other hands', () => {
    const own = [{ skill: 1, level: 0 }, { skill: 2, level: 3 }, { skill: 4, level: 5 }, { skill: 8, level: 5 }];
    const picked = pickCombatSkills(own, DATA, 60, { handed: 1, ignoreLevel: false });
    expect(picked.attacks.map((i) => own[i]!.skill)).toEqual([2]);
  });

  it('takes the buffs a bot casts on itself, at most eight; a Master or Hero ignores the skill levels', () => {
    const own = slots([5, 6, 7, 9]);
    const picked = pickCombatSkills(own, DATA, 30, { handed: undefined, ignoreLevel: false });
    expect(picked.buffs.map((i) => own[i]!.skill)).toEqual([6, 5]);
    expect(pickCombatSkills(own, DATA, 30, { handed: undefined, ignoreLevel: true }).attacks.map((i) => own[i]!.skill)).toEqual([9]);
  });

  it('area skills go to areas, not attacks (2026-12-09, part 2)', () => {
    const own = slots([1, 2, 4, 3]);
    const picked = pickCombatSkills(own, DATA, 55, { handed: undefined, ignoreLevel: false, areaSkills: [4, 2] });
    // strongest first: 4 (L30), then 2 (L20); the rest stay attacks
    expect(picked.areas.map((i) => own[i]!.skill)).toEqual([4, 2]);
    expect(picked.attacks.map((i) => own[i]!.skill)).toEqual([3, 1]);
    // none given: no areas, attacks as before
    const plain = pickCombatSkills(own, DATA, 55, { handed: undefined, ignoreLevel: false });
    expect(plain.areas).toEqual([]);
    expect(plain.attacks.map((i) => own[i]!.skill)).toEqual([3, 2, 1]);
    // an area skill above the level is left out
    expect(pickCombatSkills(own, DATA, 25, { handed: undefined, ignoreLevel: false, areaSkills: [4] }).areas).toEqual([]);
  });
});

describe('pickCombatSkills: what the World and the field allow (2026-11-24 review)', () => {
  const opts = (weapon?: number, shield = false) => ({ handed: undefined, weapon, shield, ignoreLevel: true });
  const D = new Map<number, S>([
    [244, skill(244, 120, 1, 1, 0, -1, -1)],       // Return: teleports to town, no lasting buff
    [237, skill(237, 120, 1, 1, 0, -1, 10_000)],   // Ultimate Defense: cannot move
    [44, skill(44, 15, 9, 1, 0, 4, -1)],           // Heal: no lasting buff
    [30, skill(30, 10, 1, 0, 0, -1, 20_000)],      // a 20 s buff: too short to keep up
    [49, skill(49, 20, 9, 1, 0, 4, 300_000)],      // a stick buff
    [60, skill(60, 30, 1, 0, 0, 16, 600_000)],     // a shield buff
    [70, skill(70, 40, 17, -1, 0, 3)],             // an axe attack (IK3_AXE 3)
    [71, skill(71, 40, 17, -1, 0, 13)],            // a yoyo or bow attack (IK3_YOBO 13)
    [72, skill(72, 40, 4, -1, 0, 54)],             // a wand or staff attack (IK3_MAGICBOTH 54)
    [73, skill(73, 40, 17, -1, 0, 51)],            // needs an element weapon: left out
  ]);
  const own = [244, 237, 44, 30, 49, 60, 70, 71, 72, 73].map((s) => ({ skill: s, level: 5 }));
  const names = (idx: number[]) => idx.map((i) => own[i]!.skill).sort((a, b) => a - b);

  it('keeps only buffs that last a minute or more, and never Return or Ultimate Defense', () => {
    expect(names(pickCombatSkills(own, D, 129, opts(4)).buffs)).toEqual([49]);
  });

  it('a shield buff only with a shield on', () => {
    expect(names(pickCombatSkills(own, D, 129, opts(4, true)).buffs)).toEqual([49, 60]);
  });

  it('attacks and buffs only for the weapon in hand (a bow takes yoyo-or-bow skills, a staff wand-or-staff ones)', () => {
    expect(names(pickCombatSkills(own, D, 129, opts(3)).attacks)).toEqual([70]);
    expect(names(pickCombatSkills(own, D, 129, opts(12)).attacks)).toEqual([71]);
    expect(names(pickCombatSkills(own, D, 129, opts(7)).attacks)).toEqual([72]);
    expect(names(pickCombatSkills(own, D, 129, opts(3)).buffs)).toEqual([]);
  });

  it('no weapon known: any weapon skill but the element one', () => {
    expect(names(pickCombatSkills(own, D, 129, opts(undefined)).attacks)).toEqual([70, 71, 72]);
  });
});

describe('pickCombatSkills: no NPC event buffs (2026-11-24, the first live run: hunters stood still buffing)', () => {
  it("never picks a skill whose level is '=' (-1): the Vagrant's four event buffs are the NPC's to give, the World refuses them", () => {
    // SI_GEN_EVE_QUICKSTEP .. SI_GEN_EVE_ACCURACY: reqLevel -1, a self buff of an hour, no cost; Auto Play cast them again
    // every 5 s as they never showed, and the hunter never fought
    const data = new Map<number, S>([[1, skill(1, 1, 17, -1)], [317, skill(317, -1, 1, 0, 0, -1, 3_600_000)], [318, skill(318, -1, 1, 0, 0, -1, 3_600_000)], [5, skill(5, 10, 1, 0)]]);
    const own = slots([1, 317, 318, 5]);
    const picked = pickCombatSkills(own, data, 15, { handed: undefined, ignoreLevel: false });
    expect(picked.buffs.map((i) => own[i]!.skill)).toEqual([5]);
    expect(pickCombatSkills(own, data, 15, { handed: undefined, ignoreLevel: true }).buffs.map((i) => own[i]!.skill)).toEqual([5]);
    expect(picked.attacks.map((i) => own[i]!.skill)).toEqual([1]);
  });
});
