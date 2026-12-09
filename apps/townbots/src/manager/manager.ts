// 2026-12-09 (bot service): the manager, on the main thread. It owns every bot's session: who is online toward the
// target of the hour (`planner.ts`), logins and logouts a few a minute (`Spacer`), the waits after a failure
// (`Backoff`), the admin's commands, and the day's played minutes, deaths, events and hourly counts (`state.ts`). The
// workers run the bots and tell it what happened; it only ever tells them `login`, `logout` or `stop`.
//   - No schedule in the settings: every bot is a vendor (always wanted), 3 logins a minute, a 60 minute ramp.
//   - The target never drops below the number of vendors: the vendors stay on whatever the admin's targets.
//   - Logouts go at the login pace, or faster for a long list (a tenth of the list a minute), so a pause empties the
//     towns over about 10 minutes.
//   - An admin's login or restart goes before the planner's pick (still spaced), and a bot an admin brought in stays in
//     through the pause it came in during.
import type { BotsCommand } from '../control/commands';
import { phDay, phHour, ramped, targetAt } from '../schedule/clock';
import type { BotHabit } from '../schedule/habits';
import { dailyMinutes, dayOff, habitOf, sessionMinutes } from '../schedule/habits';
import type { BotSpec, HabitPlan, PlayHabit, Schedule, TownBotsSettings } from '../settings';
import type { Counted } from '../stock';
import type { FromWorker, ToWorker } from '../worker/protocol';
import { HabitBook } from '../habits/book';
import { plan } from './planner';
import type { BotState, BotView } from './planner';
import { Backoff, Spacer } from './spacing';
import type { BotEvent, SavedState } from './state';

export interface PoolLike {
  send(index: number, msg: ToWorker): void;
  ready(index: number): boolean;
  indexOf(region: string): number;
  regions(index: number): string[];
  count: number;
}

export interface ManagerDeps { now(): number; random(): number; log(line: string): void; pool: PoolLike }

export interface BotsStatus {
  at: string;
  paused: boolean;
  vendorsToo: boolean;
  targets: { peak: number; night: number };
  targetNow: number;
  online: number;
  entering: number;
  total: number;
  load: { cpuPercent: number; mb: number };
  workers: Array<{ index: number; regions: string[]; online: number; ready: boolean; busyPercent: number }>;
  /** 24 rows, Philippine hours. */
  day: Array<{ hour: number; target: number; online: number | null }>;
  bots: Array<{
    account: string; name: string; level: number; job: string; habit: PlayHabit | 'vendor'; region: string;
    role: string; state: BotState; held: boolean; deathsToday: number; playedMinutes: number; sessionEndsAt: string | null;
  }>;
  events: BotEvent[];
}

const MINUTE = 60_000;
const MAX_EVENTS = 500;

/** No schedule: every bot always wanted, the old pace. */
function alwaysOn(count: number): Schedule {
  const all: HabitPlan = { share: 1, dailyMinutes: [1440, 1440], sessionMinutes: [1440, 1440], daysOffPerWeek: [0, 0] };
  return {
    peak: count, night: count, curve: Array.from({ length: 24 }, () => 1), loginsPerMinute: 3, rampMinutes: 60,
    habits: { casual: all, regular: all, heavy: all }, windows: [{ share: 1, from: 0, to: 0 }],
  };
}

interface Bot {
  spec: BotSpec;
  account: string;
  vendor: boolean;
  habit: BotHabit;
  worker: number;
  state: BotState;
  sessionEndsAt: number | undefined;
  /** As its worker last told (a renamed bot), else the roster's. */
  name: string;
  level: number;
  job: string;
  role: string;
}

export class Manager {
  private readonly schedule: Schedule;
  private readonly bots: Bot[];
  private readonly byAccount = new Map<string, Bot>();
  private readonly vendors: number;
  private readonly backoff: Backoff;
  private readonly logins: Spacer;
  private readonly logouts: Spacer;
  private day: string;
  private played = new Map<string, number>();
  private deaths = new Map<string, number>();
  private held = new Set<string>();
  private events: BotEvent[] = [];
  private samples = new Map<number, number>();
  private paused = false;
  private vendorsToo = false;
  private adminTargets: { peak: number; night: number } | undefined;
  private rampFrom: number;
  private minuteAt: number;
  /** Logged in before the planner's pick: an admin's logins and restarts, a vendor's restock relog. */
  private first: string[] = [];
  private readonly restarting = new Set<string>();
  /** Brought in by an admin since the last pause or resume: kept in through a pause. */
  private readonly adminIn = new Set<string>();
  /** The logout pace a long out list set (a tenth of it a minute), until the list is empty. */
  private outPace = 0;
  private readonly busy = new Map<number, number>();
  /** Each bot's last counts and when they were taken: kept while it is out of the game (the refill reads them all). */
  private readonly stock = new Map<string, Counted>();
  /** 2026-12-09 (part 2): the habit book of every worker's bots (one bot per habit per area, a habit a minute). */
  private readonly habits: HabitBook;

  constructor(settings: TownBotsSettings, saved: SavedState | undefined, private readonly deps: ManagerDeps) {
    this.habits = new HabitBook(() => deps.now());
    const scheduled = settings.schedule !== undefined;
    this.schedule = settings.schedule ?? alwaysOn(settings.bots.length);
    this.bots = settings.bots.map((spec) => ({
      spec, account: spec.account, vendor: !scheduled || spec.role === 'vendor', habit: habitOf(spec.account, this.schedule),
      worker: deps.pool.indexOf(spec.home), state: 'offline' as BotState, sessionEndsAt: undefined,
      name: spec.name, level: spec.level, job: String(spec.job), role: spec.role ?? '',
    }));
    for (const b of this.bots) this.byAccount.set(b.account, b);
    this.vendors = this.bots.filter((b) => b.vendor).length;
    const now = deps.now();
    this.backoff = new Backoff(deps.now);
    this.logins = new Spacer(deps.now, deps.random);
    this.logouts = new Spacer(deps.now, deps.random);
    this.rampFrom = now;
    this.minuteAt = now;
    this.day = phDay(now);
    if (saved !== undefined) {
      this.paused = saved.paused;
      this.vendorsToo = saved.vendorsToo;
      this.adminTargets = saved.targets;
      if (saved.day === this.day) {
        this.played = new Map(Object.entries(saved.played));
        this.deaths = new Map(Object.entries(saved.deaths));
        this.held = new Set(saved.held.filter((a) => this.byAccount.has(a)));
        this.events = saved.events.slice(-MAX_EVENTS);
        this.samples = new Map(saved.samples.map((s) => [s.hour, s.online]));
      }
    }
  }

  tick(): void {
    const now = this.deps.now();
    const day = phDay(now);
    if (day !== this.day) this.newDay(day);
    if (now - this.minuteAt >= MINUTE) {
      const minutes = Math.floor((now - this.minuteAt) / MINUTE);
      this.minuteAt += minutes * MINUTE;
      for (const b of this.bots) {
        if (b.state === 'online' && !b.vendor) this.played.set(b.account, (this.played.get(b.account) ?? 0) + minutes);
      }
      this.samples.set(phHour(now), this.count(this.bots, 'online'));
    }
    const views = this.bots.map((b) => this.view(b, day));
    const p = plan({ now, hour: phHour(now), target: this.targetNow(now), keep: this.goalNow(now), paused: this.paused, vendorsToo: this.vendorsToo, bots: views }, this.deps.random);
    this.sendLogin(p.login, now, day);
    this.sendLogout(p.out);
  }

  onWorker(index: number, msg: FromWorker): void {
    switch (msg.type) {
      case 'log':
        this.deps.log(msg.line);
        return;
      case 'stock':
        for (const [account, held] of Object.entries(msg.bots)) this.stock.set(account, { held, at: msg.at });
        return;
      case 'status':
        this.busy.set(index, msg.busyPercent);
        for (const s of msg.bots) {
          const b = this.byAccount.get(s.account);
          if (b === undefined) continue;
          b.name = s.name;
          b.level = s.level;
          b.job = s.job;
          b.role = s.role;
        }
        return;
      case 'ready':
      case 'stopped':
        return;
      case 'habit':
        this.deps.pool.send(index, { type: 'habitAnswer', id: msg.id, ok: this.habits.ask(msg.account, msg.habit, msg.area, msg.holdMs) });
        return;
      case 'habitDone':
        this.habits.done(msg.account);
        return;
      default:
        break;
    }
    const b = this.byAccount.get(msg.account);
    if (b === undefined) return;
    switch (msg.type) {
      case 'entered':
        b.state = 'online';
        this.backoff.entered(b.account);
        this.deps.log(`${b.name} entered`);
        return;
      case 'enterFailed':
        this.out(b);
        this.backoff.failed(b.account);
        this.deps.log(`${b.name} could not enter: ${msg.message}`);
        this.event(b.name, 'failed', msg.message);
        return;
      case 'left':
        this.out(b);
        this.habits.done(b.account);
        this.deps.log(`${b.name} left the world: ${msg.message}`);
        if (!msg.asked) this.backoff.ended(b.account);
        if (!msg.asked && !msg.relog) this.event(b.name, 'left', msg.message);
        if (this.restarting.delete(b.account)) {
          this.backoff.clear(b.account);
          this.adminIn.add(b.account);
          this.putFirst(b.account);
        } else if (msg.relog) {
          this.putFirst(b.account);
        }
        return;
      case 'event':
        this.event(b.name, msg.kind, msg.detail);
        if (msg.kind === 'died') this.deaths.set(b.account, (this.deaths.get(b.account) ?? 0) + 1);
        return;
    }
  }

  /** Worker `index` ended: its bots are out (each waits before its next login), and nothing goes to it until it is ready. */
  workerLost(index: number): void {
    let n = 0;
    for (const b of this.bots) {
      if (b.worker !== index || b.state === 'offline') continue;
      n++;
      this.out(b);
      this.habits.done(b.account);
      this.backoff.ended(b.account);
      this.event(b.name, 'left', 'its worker ended');
      if (this.restarting.delete(b.account)) this.putFirst(b.account);
    }
    this.busy.delete(index);
    this.deps.log(`the worker for ${this.deps.pool.regions(index).join(', ')} ended: ${n} bots out`);
  }

  command(c: BotsCommand): { ok: true } | { ok: false; reason: string } {
    switch (c.action) {
      case 'pause':
        this.paused = true;
        this.vendorsToo = c.vendorsToo;
        this.adminIn.clear();
        this.said(c.vendorsToo ? 'pause, the vendors too' : 'pause');
        return { ok: true };
      case 'resume':
        this.paused = false;
        this.vendorsToo = false;
        this.adminIn.clear();
        this.rampFrom = this.deps.now();
        this.said('resume');
        return { ok: true };
      case 'targets':
        this.adminTargets = { peak: c.peak, night: c.night };
        this.said(`targets: peak ${c.peak}, night ${c.night}`);
        return { ok: true };
      default:
        break;
    }
    const list = this.select(c);
    if (list.length === 0) return { ok: false, reason: 'no bot matches' };
    for (const b of list) {
      const a = b.account;
      if (c.action === 'logout') {
        this.held.add(a);
        this.restarting.delete(a);
        this.adminIn.delete(a);
        this.first = this.first.filter((x) => x !== a);
        continue;
      }
      this.held.delete(a);
      if (c.action === 'restart' && b.state !== 'offline') {
        this.restarting.add(a);
        continue;
      }
      this.restarting.delete(a);
      this.backoff.clear(a);
      this.adminIn.add(a);
      if (b.state === 'offline' || b.state === 'leaving') this.putFirst(a);
    }
    this.said(`${c.action} ${list.map((b) => b.name).join(', ')}`);
    return { ok: true };
  }

  status(load: { cpuPercent: number; mb: number }): BotsStatus {
    const now = this.deps.now();
    const t = this.targets();
    const curve = this.schedule.curve;
    return {
      at: new Date(now).toISOString(),
      paused: this.paused,
      vendorsToo: this.vendorsToo,
      targets: t,
      targetNow: this.targetNow(now),
      online: this.count(this.bots, 'online'),
      entering: this.count(this.bots, 'entering'),
      total: this.bots.length,
      load,
      workers: Array.from({ length: this.deps.pool.count }, (_, index) => ({
        index,
        regions: this.deps.pool.regions(index),
        online: this.count(this.bots.filter((b) => b.worker === index), 'online'),
        ready: this.deps.pool.ready(index),
        busyPercent: this.busy.get(index) ?? 0,
      })),
      day: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        target: Math.max(this.vendors, Math.round(t.night + (t.peak - t.night) * (curve[hour] ?? 0))),
        online: this.samples.get(hour) ?? null,
      })),
      bots: this.bots.map((b) => ({
        account: b.account, name: b.name, level: b.level, job: b.job, habit: b.vendor ? 'vendor' : b.habit.habit,
        region: b.spec.home, role: b.role, state: b.state, held: this.held.has(b.account),
        deathsToday: this.deaths.get(b.account) ?? 0, playedMinutes: this.played.get(b.account) ?? 0,
        sessionEndsAt: b.sessionEndsAt === undefined ? null : new Date(b.sessionEndsAt).toISOString(),
      })),
      events: [...this.events],
    };
  }

  saved(): SavedState {
    return {
      day: this.day,
      played: Object.fromEntries(this.played),
      deaths: Object.fromEntries(this.deaths),
      held: [...this.held],
      paused: this.paused,
      vendorsToo: this.vendorsToo,
      ...(this.adminTargets === undefined ? {} : { targets: { ...this.adminTargets } }),
      events: [...this.events],
      samples: [...this.samples].map(([hour, online]) => ({ hour, online })),
    };
  }

  /** What every bot held of its supplies at its last count (since this program started), and when it was counted. */
  stockOf(): Map<string, Counted> {
    return new Map(this.stock);
  }

  private targets(): { peak: number; night: number } {
    return this.adminTargets ?? { peak: this.schedule.peak, night: this.schedule.night };
  }

  /** The hour's target, never below the vendors' count. */
  private goalNow(now: number): number {
    return Math.max(this.vendors, targetAt(now, this.targets(), this.schedule.curve));
  }

  /** The goal, ramped after a start or a resume: the logins fill up to it (the trim keeps the goal, 2026-12-09 review). */
  private targetNow(now: number): number {
    return ramped(this.goalNow(now), now - this.rampFrom, this.schedule.rampMinutes);
  }

  private view(b: Bot, day: string): BotView {
    return {
      account: b.account,
      vendor: b.vendor,
      state: b.state,
      habit: b.habit,
      sessionEndsAt: b.sessionEndsAt,
      playedToday: this.played.get(b.account) ?? 0,
      dailyMinutes: b.vendor ? Infinity : dailyMinutes(b.habit, this.schedule, day),
      dayOff: b.vendor ? false : dayOff(b.habit, day),
      ready: this.backoff.ready(b.account) && this.deps.pool.ready(b.worker),
      held: this.held.has(b.account),
    };
  }

  private sendLogin(picked: string | undefined, now: number, day: string): void {
    if (!this.logins.due(this.schedule.loginsPerMinute)) return;
    this.first = this.first.filter((a) => {
      const b = this.byAccount.get(a)!;
      return b.state !== 'online' && b.state !== 'entering' && !this.held.has(a);
    });
    const firstIn = this.first.find((a) => {
      const b = this.byAccount.get(a)!;
      const wanted = !this.paused || this.adminIn.has(a) || (b.vendor && !this.vendorsToo);
      return wanted && b.state === 'offline' && this.backoff.ready(a) && this.deps.pool.ready(b.worker);
    });
    const account = firstIn ?? picked;
    if (account === undefined) return;
    const b = this.byAccount.get(account)!;
    this.first = this.first.filter((a) => a !== account);
    b.state = 'entering';
    b.sessionEndsAt = undefined;
    if (!b.vendor) {
      const left = dailyMinutes(b.habit, this.schedule, day) - (this.played.get(account) ?? 0);
      b.sessionEndsAt = now + Math.max(15, Math.min(sessionMinutes(b.habit, this.schedule, this.deps.random), left)) * MINUTE;
    }
    this.deps.pool.send(b.worker, { type: 'login', account });
    this.logins.mark();
  }

  private sendLogout(planned: readonly string[]): void {
    const out = this.bots.filter((b) => b.state === 'online' && (this.held.has(b.account) || this.restarting.has(b.account)));
    for (const a of planned) {
      const b = this.byAccount.get(a)!;
      if (b.state === 'online' && !out.includes(b) && !(this.paused && this.adminIn.has(a))) out.push(b);
    }
    if (out.length === 0) {
      this.outPace = 0;
      return;
    }
    this.outPace = Math.max(this.outPace, out.length / 10);
    if (!this.logouts.due(Math.max(this.schedule.loginsPerMinute, this.outPace))) return;
    const b = out[0]!;
    b.state = 'leaving';
    this.deps.pool.send(b.worker, { type: 'logout', account: b.account });
    this.logouts.mark();
  }

  private select(c: { accounts: string[] } | { region: string } | { hunters: true }): Bot[] {
    if ('accounts' in c) return c.accounts.map((a) => this.byAccount.get(a)).filter((b): b is Bot => b !== undefined);
    if ('region' in c) return this.bots.filter((b) => b.spec.home === c.region);
    return this.bots.filter((b) => b.spec.role === 'hunter' || b.spec.role === 'giants');
  }

  private out(b: Bot): void {
    b.state = 'offline';
    b.sessionEndsAt = undefined;
    this.adminIn.delete(b.account);
  }

  private putFirst(account: string): void {
    if (!this.first.includes(account)) this.first.push(account);
  }

  private count(bots: readonly Bot[], state: BotState): number {
    return bots.filter((b) => b.state === state).length;
  }

  private event(name: string, kind: BotEvent['kind'], detail: string): void {
    this.events.push({ at: new Date(this.deps.now()).toISOString(), name, kind, detail });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  /** An admin's command: in the events and the log. */
  private said(detail: string): void {
    this.event('admin', 'command', detail);
    this.deps.log(`the admin: ${detail}`);
  }

  private newDay(day: string): void {
    this.day = day;
    this.played.clear();
    this.deaths.clear();
    this.held.clear();
    this.events = [];
    this.samples.clear();
  }
}
