// 2026-12-02 (owner: "Skill cooldown not showing"): the own skills' cool-downs, `m_tmReUseDelay` (MoverActEvent.cpp:451-459,
// MoverSkill.cpp:3934-3943), and the skill tooltip's "Waiting Time for reuse" (WndManager.cpp:4274-4286).

import type { WebSkill } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { skillTooltip } from '../src/world/hud/skillWindow';
import { SkillCooldowns, cooltimeArgs } from '../src/world/skills/skillCooldowns';

/** Guard (128): 60 s at every level; Clean Hit (1): none (-1, dwCooldown 0xFFFFFFFF). */
const COOLDOWNS = new Map([[128, [60_000, 60_000]], [1, [-1, -1]]]);
const cooldowns = (): SkillCooldowns => new SkillCooldowns((id, level) => COOLDOWNS.get(id)?.[level - 1] ?? 0);

describe('SkillCooldowns (m_tmReUseDelay)', () => {
  it('runs from the server word for the level cool-down, its share gone growing, then ready', () => {
    const timers = cooldowns();
    expect(timers.progress(128, 0)).toBeNull();
    timers.started(128, 1, 1000);
    expect(timers.progress(128, 1000)).toBe(0);
    expect(timers.progress(128, 16_000)).toBeCloseTo(0.25);
    expect(timers.leftMs(128, 16_000)).toBe(45_000);
    expect(timers.progress(128, 61_000)).toBeNull();
    expect(timers.leftMs(128, 61_000)).toBe(0);
  });

  it('the first hit moves the end to the hit plus the cool-down (SetCoolTime), the sweep kept from its start', () => {
    const timers = cooldowns();
    timers.started(128, 2, 0);
    timers.hit(128, 2, 1000);
    expect(timers.leftMs(128, 1000)).toBe(60_000);
    expect(timers.progress(128, 30_500)).toBeCloseTo(0.5);
    // a hit with no word before it starts one of its own
    const alone = cooldowns();
    alone.hit(128, 1, 500);
    expect(alone.progress(128, 500)).toBe(0);
  });

  it('a skill with no cool-down (dwCooldown 0xFFFFFFFF, read as -1) never cools', () => {
    const timers = cooldowns();
    timers.started(1, 1, 0);
    timers.hit(1, 1, 10);
    expect(timers.progress(1, 20)).toBeNull();
    expect(timers.leftMs(1, 20)).toBe(0);
  });

  it("the tooltip's time is CTimeSpan's minutes and seconds", () => {
    expect(cooltimeArgs(45_000)).toEqual([0, 45]);
    expect(cooltimeArgs(479_999)).toEqual([7, 59]);
    expect(cooltimeArgs(500)).toEqual([0, 0]);
  });
});

describe("skillTooltip's cool time (PutToolTip_Skill, WndManager.cpp:4274-4286)", () => {
  const GUARD = {
    id: 128, name: 'Guard', description: 'Raises defense.', reqLevel: 15, reqSkills: [],
    levels: [{ reqMp: 20, reqFp: -1, cooldown: 60_000, skillCount: -1 }],
  } as unknown as WebSkill;
  const texts = new Map([
    ['TID_GAME_BASESKILLLEVEL', { text: 'Character Level: %d' }],
    ['TID_TOOLTIP_COOLTIME', { text: 'Waiting Time for reuse: %.2d:%.2d' }],
  ]);
  const own = { level: 20, skills: [] };

  it('says the time left after the description while the skill cools down, nothing once it is ready', () => {
    const lines = skillTooltip(GUARD, 1, true, own, new Map([[128, GUARD]]), texts, 65_000);
    expect(lines.at(-1)).toEqual({ text: 'Waiting Time for reuse: 01:05', color: 0xffffffff });
    expect(lines.at(-2)!.text).toBe('Raises defense.');
    const ready = skillTooltip(GUARD, 1, true, own, new Map([[128, GUARD]]), texts);
    expect(ready.at(-1)!.text).toBe('Raises defense.');
  });
});
