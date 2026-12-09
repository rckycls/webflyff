// The town roles: wandering between the places players gather (standing 4-20 s, in combat stance now and then, a motion now
// and then), AFK (a place for 2-6 minutes, then another free one), and upgrading by the upgrade NPC (real tries on the bot's own spare
// gear: everyone nearby sees the success or fail sparkle the server sends; each upgrader stands a few metres from the
// NPC on a side of its own). Nobody sits, and a town place another bot of the region holds is never taken
// (`RoleIo.pickPlace`): with none free, or a walk that gets stuck, the bot stays where it is and asks again.
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { BreakClock } from '../habits/breaks';
import type { HabitKind } from '../habits/book';
import type { Behaviour } from '../settings';
import type { Traits } from '../traits';
import { TownWalk } from './route';
import { between } from './types';
import type { RoleIo, RoleRunner, RoleStatus } from './types';

const SEC = 1000;
const MIN = 60 * SEC;
/** The highest upgrade a spare is tried for. */
const MAX_UPGRADE = 10;
/** An upgrade with no answer after this long is over (ms). */
const UPGRADE_ANSWER_MS = 10 * SEC;
/** With every place held by others, or a walk stuck on the way, a bot asks again after this long (ms). */
const NO_PLACE_WAIT_MS = 30 * SEC;
/** An upgrader stands this far from the NPC (m), on a side of its own. */
const UPGRADE_NEAR_M: [number, number] = [2.5, 4];
/** An upgrader stuck on the way within this of the NPC upgrades from there (m). */
const UPGRADE_REACH_M = 8;

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;

/** A wanderer stands this long at a place (ms; 2026-11-24, owner: a bot that walks round is not idle long). */
const SHORT_STOP_MS: [number, number] = [4 * SEC, 20 * SEC];

/**
 * 2026-12-09 (bot service part 2): the town habits of a bot with the behaviour settings: its own traits (its breaks) and
 * the habits' times. A town role given them asks the habit book (`RoleIo.habit`) before a stand break or an AFK stay:
 * one bot per habit in an area (owner: "Dont make more than 1 bot do the same habit at the same time").
 */
export interface TownHabits { traits: Traits; b: Behaviour['habits'] }

/** One habit at a time through the book: the ask, its answer (one that comes after `end` is let go) and the hold. */
class HabitAsk {
  private id = 0;
  private holding = false;
  /** Asked, no answer yet: the bot stands where it is. */
  waiting = false;

  constructor(private readonly io: RoleIo) {}

  ask(habit: HabitKind, at: Vec3, holdMs: number, then: (ok: boolean) => void): void {
    const id = ++this.id;
    this.waiting = true;
    this.io.habit(habit, at, holdMs, (ok) => {
      if (id !== this.id) return;
      this.waiting = false;
      this.holding = ok;
      then(ok);
    });
  }

  /** The habit is over, or the role: the book is told (a hold, or an ask still waiting for its answer). */
  end(): void {
    this.id++;
    if (this.waiting || this.holding) this.io.habitDone();
    this.waiting = false;
    this.holding = false;
  }
}

export class WanderRole implements RoleRunner {
  readonly role = 'wandering' as const;
  private readonly until: number;
  /** The walk to the next place; one that gets stuck ends where the bot is, which idles there instead. */
  private walk: TownWalk | null = null;
  /** Idle at a place until then. */
  private idleUntil = 0;
  /** The place it last walked to: the next is another one (2026-11-24, owner: not idle in one place). */
  private last: Vec3 | null = null;
  /** 2026-12-09 (part 2): with town habits, its stand breaks (the book's word first). */
  private readonly breaks: BreakClock | undefined;
  private readonly hold: HabitAsk;

  constructor(
    private readonly town: readonly Vec3[], private readonly io: RoleIo, duration: () => number, private readonly motions: readonly number[],
    private readonly habits?: TownHabits,
  ) {
    this.until = io.now() + duration();
    this.breaks = habits === undefined ? undefined : new BreakClock(habits.traits.breaksPerHour, io.random, io.now());
    this.hold = new HabitAsk(io);
  }

  tick(): RoleStatus {
    const now = this.io.now();
    if (now >= this.until) {
      this.hold.end();
      return 'done';
    }
    if (this.hold.waiting) return 'running';
    if (this.walk === null) {
      if (now < this.idleUntil) return 'running';
      this.hold.end();
      const place = this.io.pickPlace(this.last === null ? this.town : this.town.filter((p) => p !== this.last));
      if (place === undefined) {
        this.idleUntil = now + NO_PLACE_WAIT_MS;
        return 'running';
      }
      this.walk = new TownWalk(place, this.io);
      this.last = place;
    }
    if (this.walk.tick() !== 'walking') {
      this.walk = null;
      this.arrive(now);
    }
    return 'running';
  }

  busy(): boolean { return false; }

  stop(): void {
    this.hold.end();
  }

  /**
   * At a place. A stand break when its clock says so and the book lets it (2026-12-09, part 2): it stands there its
   * break's time; else (or the book says no: it asks again at a later place) its short stop.
   */
  private arrive(now: number): void {
    if (this.habits === undefined || this.breaks?.due(now) !== true) {
      this.shortStop(now);
      return;
    }
    const b = this.habits.b;
    const holdMs = between(this.io.random, b.stand[0] * MIN, b.stand[1] * MIN);
    this.hold.ask('stand', this.io.position() ?? this.last!, holdMs, (ok) => {
      const t = this.io.now();
      if (!ok) {
        this.shortStop(t);
        return;
      }
      this.io.peaceStance();
      this.idleUntil = t + holdMs;
      this.breaks!.next(this.idleUntil);
    });
  }

  /**
   * 4-20 s (2026-11-24, owner: a bot that walks round is not idle long): plays a friendly motion (1 in 4), takes combat
   * stance (1 in 4), or just stands.
   */
  private shortStop(now: number): void {
    const roll = this.io.random();
    if (roll < 0.25 && this.motions.length > 0) this.io.motion(pick(this.motions, this.io.random));
    else if (roll < 0.5) this.io.combatStance();
    else this.io.peaceStance();
    this.idleUntil = now + between(this.io.random, SHORT_STOP_MS[0], SHORT_STOP_MS[1]);
  }
}

/** An AFK bot stands at one place this long, then moves to another free one (ms; 2026-11-24, owner). */
const AFK_STAY_MS: [number, number] = [2 * MIN, 6 * MIN];

export class AfkRole implements RoleRunner {
  readonly role = 'afk' as const;
  private readonly until: number;
  private walk: TownWalk | null = null;
  private settled = false;
  /** When it moves on to another place (2026-11-24, owner: idle bots not in one place, nor in the same place). */
  private moveAt = Infinity;
  /** The place it stands at, and the one it walks to. */
  private at: Vec3 | null = null;
  private to: Vec3 | null = null;
  /** No free place: asks again then. */
  private askAt = 0;
  private readonly hold: HabitAsk;

  /** `habits` (2026-12-09, part 2): it stays a place only when the habit book lets it, for the habit's AFK time. */
  constructor(private readonly town: readonly Vec3[], private readonly io: RoleIo, duration: () => number, private readonly habits?: TownHabits) {
    this.until = io.now() + duration();
    this.hold = new HabitAsk(io);
  }

  tick(): RoleStatus {
    const now = this.io.now();
    if (now >= this.until) {
      this.hold.end();
      return 'done';
    }
    if (this.hold.waiting) return 'running';
    if (this.settled && now >= this.moveAt) {
      this.settled = false;
      this.hold.end();
    }
    if (this.settled) return 'running';
    if (this.walk === null) {
      if (now < this.askAt) return 'running';
      // moving on: another place than the one it stood at (with none other free, it stays a while longer)
      const place = this.io.pickPlace(this.at === null ? this.town : this.town.filter((p) => p !== this.at));
      if (place === undefined) {
        if (this.at !== null) {
          if (this.habits !== undefined) this.askToStay();
          else {
            this.settled = true;
            this.moveAt = now + between(this.io.random, AFK_STAY_MS[0], AFK_STAY_MS[1]);
          }
          return 'running';
        }
        this.askAt = now + NO_PLACE_WAIT_MS;
        return 'running';
      }
      this.walk = new TownWalk(place, this.io);
      this.to = place;
    }
    const status = this.walk.tick();
    if (status === 'failed') {
      // stuck on the way (against a fence, say): not there for the whole role; another place a while later
      this.walk = null;
      this.askAt = now + NO_PLACE_WAIT_MS;
    } else if (status === 'arrived') {
      this.walk = null;
      this.at = this.to;
      if (this.habits !== undefined) {
        this.askToStay();
        return 'running';
      }
      // there: one in two in combat stance, the rest just standing
      this.stance();
      this.settled = true;
      this.moveAt = now + between(this.io.random, AFK_STAY_MS[0], AFK_STAY_MS[1]);
    }
    return 'running';
  }

  busy(): boolean { return false; }

  stop(): void {
    this.hold.end();
  }

  /** One in two in combat stance, the rest just standing. */
  private stance(): void {
    if (this.io.random() < 0.5) this.io.combatStance();
    else this.io.peaceStance();
  }

  /**
   * 2026-12-09 (part 2): asks the book for an AFK stay where it stands: yes, it stays the habit's time; no, it stands a
   * wanderer's short stop and walks on to ask elsewhere.
   */
  private askToStay(): void {
    const b = this.habits!.b;
    const holdMs = between(this.io.random, b.afk[0] * MIN, b.afk[1] * MIN);
    this.hold.ask('afk', this.io.position() ?? this.at!, holdMs, (ok) => {
      const t = this.io.now();
      this.settled = true;
      if (ok) {
        this.stance();
        this.moveAt = t + holdMs;
      } else {
        this.io.peaceStance();
        this.moveAt = t + between(this.io.random, SHORT_STOP_MS[0], SHORT_STOP_MS[1]);
      }
    });
  }
}

export class UpgradeRole implements RoleRunner {
  readonly role = 'upgrading' as const;
  private readonly until: number;
  private walk: TownWalk | null = null;
  private arrived = false;
  private nextTry = Infinity;
  /** Where it stands: a few metres from the NPC, on a side of its own, so that upgraders do not stand on top of each other. */
  private readonly standAt: Vec3;
  /** The try waiting for its answer: the spare as it was, the material's count, when it was sent. */
  private pending: { spare: InventoryItem; material: InventoryItem; at: number } | null = null;

  constructor(
    private readonly npcPos: Vec3,
    private readonly items: { materials: readonly number[]; spares: readonly number[] },
    private readonly io: RoleIo,
    duration: () => number,
  ) {
    this.until = io.now() + duration();
    const angle = io.random() * 2 * Math.PI;
    const off = UPGRADE_NEAR_M[0] + io.random() * (UPGRADE_NEAR_M[1] - UPGRADE_NEAR_M[0]);
    this.standAt = [npcPos[0] + Math.cos(angle) * off, npcPos[1], npcPos[2] + Math.sin(angle) * off];
  }

  tick(): RoleStatus {
    const now = this.io.now();
    if (this.pending !== null) {
      if (this.answered(now)) this.pending = null;
      return 'running';
    }
    if (now >= this.until) return 'done';
    if (!this.arrived) {
      this.walk ??= new TownWalk(this.standAt, this.io);
      let status = this.walk.tick();
      if (status === 'failed') {
        const pos = this.io.position();
        if (pos !== undefined && Math.hypot(pos[0] - this.npcPos[0], pos[2] - this.npcPos[2]) <= UPGRADE_REACH_M) status = 'arrived';
        else {
          this.io.log('cannot reach the upgrade NPC: another role');
          return 'done';
        }
      }
      if (status !== 'arrived') return 'running';
      this.arrived = true;
      this.nextTry = now + between(this.io.random, MIN, 3 * MIN);
      return 'running';
    }
    if (now < this.nextTry) return 'running';
    const bag = [...this.io.bag().values()];
    const spare = bag.filter((it) => this.items.spares.includes(it.itemId) && (it.abilityOption ?? 0) < MAX_UPGRADE)
      .sort((a, b) => (a.abilityOption ?? 0) - (b.abilityOption ?? 0))[0];
    const material = bag.find((it) => this.items.materials.includes(it.itemId) && it.count > 0);
    if (spare === undefined || material === undefined) {
      this.io.log('upgrade stock used up: refill');
      this.io.onDrop('upgrading');
      return 'done';
    }
    this.io.sendUpgrade(spare.objectId, material.objectId);
    this.pending = { spare: { ...spare }, material: { ...material }, at: now };
    this.nextTry = now + between(this.io.random, MIN, 3 * MIN);
    return 'running';
  }

  busy(): boolean {
    return this.pending !== null;
  }

  stop(): void {}

  /** The spare's upgrade changed or it broke, the material was used, or the answer is overdue. */
  private answered(now: number): boolean {
    const p = this.pending!;
    const bag = this.io.bag();
    const spare = bag.get(p.spare.objectId);
    const material = bag.get(p.material.objectId);
    return spare === undefined || (spare.abilityOption ?? 0) !== (p.spare.abilityOption ?? 0)
      || material === undefined || material.count !== p.material.count || now - p.at > UPGRADE_ANSWER_MS;
  }
}
