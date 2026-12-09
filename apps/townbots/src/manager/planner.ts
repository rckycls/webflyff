// 2026-12-09 (bot service): the manager's sessions, decided from every bot's view and the online target of the moment
// (vendors counted). Pure: no clock, no I/O. The manager feeds `login` and `out` through its spacers, so whatever this
// says, logins and logouts still come a few a minute.
//   - Vendors are always wanted (their shops are their role): never sent out for the target, never kept out but by a
//     pause with "vendors too" or an admin's logout (`held`).
//   - Over the target by more than 2: the sessions nearest their end close early, down to the target.
//   - Under it: one login, picked at random among the vendors that are out and, while the others online are fewer than
//     their share of the target, the others of the first tier that has any: (1) in their usual hours, no day off, time
//     left today; (2) no day off, time left; (3) anyone.
import type { BotHabit } from '../schedule/habits';
import { inWindow } from '../schedule/habits';

export type BotState = 'offline' | 'entering' | 'online' | 'leaving';

export interface BotView {
  account: string;
  vendor: boolean;
  state: BotState;
  habit: BotHabit;
  /** When its session is over (others, online). */
  sessionEndsAt: number | undefined;
  /** Minutes played today, and today's budget. */
  playedToday: number;
  dailyMinutes: number;
  dayOff: boolean;
  /** Its waits after a failure are over (`Backoff.ready`). */
  ready: boolean;
  /** An admin logged it out: it stays out until an admin's login or the next day. */
  held: boolean;
}

/** `target`: the logins fill up to it (ramped after a start or a resume); `keep`: the trim goes down to it, never lower
 * (the target without the ramp, so a ramp holds back the logins and never sends bots out; the target when absent). */
export interface PlanInput { now: number; hour: number; target: number; keep?: number; paused: boolean; vendorsToo: boolean; bots: readonly BotView[] }

export interface Plan { login: string | undefined; out: string[] }

const MARGIN = 2;

export function plan(input: PlanInput, random: () => number): Plan {
  const { bots, now, target } = input;
  const counts = (b: BotView): boolean => b.state === 'online' || b.state === 'entering';
  const free = (b: BotView): boolean => b.state === 'offline' && b.ready && !b.held;
  const vendorsOut = bots.filter((b) => b.vendor && free(b));
  if (input.paused) {
    const out = bots.filter((b) => b.state === 'online' && (!b.vendor || input.vendorsToo)).map((b) => b.account);
    return { login: input.vendorsToo ? undefined : pick(vendorsOut, random), out };
  }
  const online = bots.filter((b) => b.state === 'online' && !b.vendor);
  const out = online.filter((b) => (b.sessionEndsAt ?? Infinity) <= now);
  const counted = bots.filter(counts).length;
  const keep = Math.max(target, input.keep ?? target);
  if (counted > keep + MARGIN) {
    const rest = online.filter((b) => !out.includes(b)).sort((x, y) => (x.sessionEndsAt ?? Infinity) - (y.sessionEndsAt ?? Infinity));
    while (counted - out.length > keep && rest.length > 0) out.push(rest.shift()!);
  }
  let login: string | undefined;
  if (counted < target) {
    const vendors = bots.filter((b) => b.vendor).length;
    const others = bots.filter((b) => !b.vendor && counts(b)).length;
    let pool: BotView[] = [...vendorsOut];
    if (others < target - vendors) {
      const candidates = bots.filter((b) => !b.vendor && free(b));
      const left = (b: BotView): boolean => !b.dayOff && b.playedToday < b.dailyMinutes;
      const tiers = [candidates.filter((b) => left(b) && inWindow(b.habit.window, input.hour)), candidates.filter(left), candidates];
      pool = [...pool, ...(tiers.find((t) => t.length > 0) ?? [])];
    }
    login = pick(pool, random);
  }
  return { login, out: out.map((b) => b.account) };
}

function pick(list: readonly BotView[], random: () => number): string | undefined {
  if (list.length === 0) return undefined;
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))]!.account;
}
