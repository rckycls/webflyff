// 2026-12-02 (owner: "Skill cooldown not showing"): the own skills' cool-downs, `CMover::m_tmReUseDelay` on the client.
//
// Neuz keeps a ready time per skill of `m_aJobSkill` (`Mover.h:525`): the first hit of the own skill (`OnMeleeSkill` /
// `OnMagicSkill` with `nCount == 0`, `IsActiveMover()`, MoverActEvent.cpp:147-162, :637-647) sets it to now plus the
// level's `dwCooldown` (`SetCoolTime`, :451-459; `AddSkillProp`, `__SKILL_0706`), unless that is 0xFFFFFFFF (none).
// `GetReuseDelay` (MoverSkill.cpp:3934-3943) gives the ms left, which the task bar draws over a skill's slot
// (`RenderCollTime`, `RenderRadar( cooldown - delay, cooldown )`, WndTaskBar.cpp:895-898, :968-971, :2819-2842) and the
// skill's tooltip says (`TID_TOOLTIP_COOLTIME`, WndManager.cpp:4274-4286). FlyffWeb had left the cool-downs to the server,
// so nothing was drawn.
//
// Here a timer starts when the server confirms the own skill (USESKILL, whose motion then plays), and the first hit, when
// the client sees it, moves its end to the hit plus the cool-down, as Neuz and the World server count it (a cast's time
// later). The sweep runs from the start to that end. Keyed by skill id, so that a job change's new list cannot shift it.

/** A cool-down that runs: when it was started and when the skill is ready (ms, the caller's clock). */
interface Timer {
  start: number;
  end: number;
}

export class SkillCooldowns {
  private readonly timers = new Map<number, Timer>();

  /** `cooldownMs`: the level's `dwCooldown` of skill `skillId` at `level` (ms), 0 or less for none. */
  constructor(private readonly cooldownMs: (skillId: number, level: number) => number) {}

  /** The server confirmed the own skill `skillId` at `level` (USESKILL): its cool-down runs from `now`. */
  started(skillId: number, level: number, now: number): void {
    const ms = this.cooldownMs(skillId, level);
    if (!(ms > 0)) return;
    this.timers.set(skillId, { start: now, end: now + ms });
  }

  /** The first hit of the own skill (`SetCoolTime`): ready `dwCooldown` after `now`, the sweep kept from its start. */
  hit(skillId: number, level: number, now: number): void {
    const ms = this.cooldownMs(skillId, level);
    if (!(ms > 0)) return;
    const timer = this.timers.get(skillId);
    if (timer === undefined || timer.end <= now) this.timers.set(skillId, { start: now, end: now + ms });
    else timer.end = Math.max(timer.end, now + ms);
  }

  /** `GetReuseDelay`: the ms skill `skillId` still waits at `now`, 0 when it is ready. */
  leftMs(skillId: number, now: number): number {
    const timer = this.timers.get(skillId);
    if (timer === undefined) return 0;
    if (now >= timer.end) {
      this.timers.delete(skillId);
      return 0;
    }
    return timer.end - now;
  }

  /** The share of the cool-down gone (0 to 1) for the slot's sweep (`RenderRadar`), or null when the skill is ready. */
  progress(skillId: number, now: number): number | null {
    if (this.leftMs(skillId, now) <= 0) return null;
    const timer = this.timers.get(skillId)!;
    const total = timer.end - timer.start;
    return total > 0 ? Math.min(1, Math.max(0, (now - timer.start) / total)) : null;
  }
}

/** `TID_TOOLTIP_COOLTIME`'s arguments: `CTimeSpan( delay / 1000 )`'s minutes (of the hour) and seconds. */
export function cooltimeArgs(leftMs: number): [number, number] {
  const seconds = Math.trunc(leftMs / 1000);
  return [Math.trunc(seconds / 60) % 60, seconds % 60];
}
