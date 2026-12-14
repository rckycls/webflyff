import type { WebSkill } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { withCustomSkillTimes } from '../src/world/skills/customSkillTimes';

// 2026-12-15 (owner): Stone Hand's buff lasts 5 minutes on the server; the client packs still say 9 s.
describe('the skill times the server changed', () => {
  it("gives every level of Stone Hand 5 minutes and leaves other skills' times", () => {
    const skill = (id: number, ms: number) => ({ id, levels: [{ skillTime: ms }, { skillTime: ms }] }) as unknown as WebSkill;
    const [stonehand, other] = withCustomSkillTimes([skill(113, 9000), skill(48, 9000)]);
    expect(stonehand!.levels.map((l) => l.skillTime)).toEqual([300000, 300000]);
    expect(other!.levels.map((l) => l.skillTime)).toEqual([9000, 9000]);
  });
});
