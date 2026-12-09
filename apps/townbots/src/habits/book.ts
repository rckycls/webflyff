// 2026-12-09 (bot service part 2; owner: "Dont make more than 1 bot do the same habit at the same time"): the habit
// book. A bot asks before it starts a habit (stand about, AFK, sit, an emote, an NPC visit, shop browsing, an upgrade)
// in an area of its town or field: one bot per habit per area, and server-wide the same habit starts at most once a
// minute, so no two bots are seen starting the same thing together. A hold ends by itself after its time, when the bot
// says it is done, or when the bot asks for another habit (a bot holds one habit at a time). The manager keeps one
// book for every bot; the workers ask it.

export type HabitKind = 'stand' | 'afk' | 'sit' | 'emote' | 'npc' | 'browse' | 'upgrade';

/** Server-wide, the same habit starts at most this often (ms). */
export const START_GAP_MS = 60_000;

interface Hold { habit: HabitKind; area: string; until: number }

export class HabitBook {
  private readonly holds = new Map<string, Hold>();
  /** When each habit last started (granted asks only). */
  private readonly started = new Map<HabitKind, number>();

  constructor(private readonly now: () => number) {}

  /**
   * Whether `account` may start `habit` in `area` now, holding it `holdMs`. Its old hold is let go either way (it has
   * moved on); a refusal changes nothing else.
   */
  ask(account: string, habit: HabitKind, area: string, holdMs: number): boolean {
    const now = this.now();
    this.holds.delete(account);
    this.purge(now);
    for (const hold of this.holds.values()) if (hold.habit === habit && hold.area === area) return false;
    const last = this.started.get(habit);
    if (last !== undefined && now - last < START_GAP_MS) return false;
    this.holds.set(account, { habit, area, until: now + holdMs });
    this.started.set(habit, now);
    return true;
  }

  /** The bot's habit is over: its area is free at once. */
  done(account: string): void {
    this.holds.delete(account);
  }

  /** How many holds are live. */
  held(): number {
    this.purge(this.now());
    return this.holds.size;
  }

  private purge(now: number): void {
    for (const [account, hold] of this.holds) if (now >= hold.until) this.holds.delete(account);
  }
}
