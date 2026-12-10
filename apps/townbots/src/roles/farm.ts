// Farming: walk the spot's route out of town, run Auto Play there (no looting, the spot's monsters, the bot's potion
// and skills), and walk back when the role's time is up, when Auto Play stops, or when a real player has been fighting
// at the spot for a minute (the field is theirs). A death: revive at the lodestar, and the role is over.
import type { Vec3 } from '@flyffweb/protocol';
import { defaultSettings } from '@flyffweb/client/src/world/autoplay/settings';
import type { AutoPlaySettings } from '@flyffweb/client/src/world/autoplay/settings';
import { keyHash } from '../persona';
import type { Behaviour, Spot } from '../settings';
import { HabitAsk } from '../habits/ask';
import type { HabitKind } from '../habits/book';
import { BreakClock } from '../habits/breaks';
import type { Hunter } from '../hunt/hunter';
import type { Traits } from '../traits';
import { RouteWalker } from './route';
import type { FarmControl, RoleIo, RoleRunner, RoleStatus } from './types';
import { between } from './types';

const MIN = 60_000;

/** A sitting bot stands up at this HP ratio, when hit, or after this long (ms). */
const SIT_UNTIL_HP = 0.95;
const SIT_MAX_MS = 3 * MIN;
/** The book said no to sitting: it asks again after this long (ms). */
const SIT_AGAIN_MS = 30_000;
/**
 * 2026-12-10 (final review): a sit or a stand-up sent waits this long for the World's answer (the SIT flag) before it is
 * sent again; one refused (hurt, attacking) is tried again at the next step. The Sit toggle played blind stayed seated
 * when the stand-up was refused (hurt: just hit) and sat a bot down whose sit had been refused.
 */
const SIT_RETRY_MS = 2000;
/** An emote's hold (ms), and how long after its level-up or big kill it may still come (ms). */
const EMOTE_MS = 10_000;
const CHEER_WITHIN_MS = 30_000;
/** A break in the field is a stand break this often, else an AFK. */
const STAND_ODDS = 2 / 3;

/**
 * 2026-12-09 (bot service part 2): a hunter's habits in the field (with the behaviour settings and the Hunter): breaks
 * on its own clock, sitting to heal with no potion left, an emote after a level-up or a big kill; each asked of the
 * habit book first (one bot per habit in an area). `hunter`: the Hunter it pauses for them, and its level-ups.
 */
export interface FieldHabits {
  traits: Traits;
  b: Behaviour['habits'];
  hunter(): Pick<Hunter, 'pause' | 'takeLevelUps'> | undefined;
}

/** A real player fighting within this of the spot's centre (m)... */
const PLAYER_NEAR_M = 15;
/** ...for this long: the bot leaves the spot (ms). */
const PLAYER_NEAR_MS = 60_000;
/** Auto Play's limit on chosen kinds. */
const MAX_ONLY = 16;
/** Auto Play's limit on ready skills. */
const MAX_READY = 4;
const MAX_BUFFS = 8;

export interface FarmPlan {
  /** The bot's potion item ids, best first (the first one in the bag is used). */
  potions: number[];
  /** Skill slot indexes Auto Play may use, max 4. */
  readySkills: number[];
  /** Skill slot indexes of the buffs it keeps up on itself, max 8 (2026-11-24: `pickCombatSkills`). */
  buffs: number[];
  /** Its MP and FP potion item ids, best first, for its skills (2026-11-24). */
  mpPotions?: number[];
  fpPotions?: number[];
  /**
   * 2026-11-24: the bot is its party's support: Support mode with these settings once a party mate is in view (it waits
   * at the spot up to a minute for one, then hunts on its own).
   */
  support?: { settings(): AutoPlaySettings['support']; mateInView(): boolean };
}

/**
 * Auto Play's settings for a bot on `spot`: its attack skills in the ready slots, its own buffs kept up, its HP potion
 * (`potion`) below half and its MP (`mp`) and FP (`fp`) potions below 30 % (0: none).
 */
export function farmSettings(spot: Spot, potion: number, readySkills: readonly number[], buffs: readonly number[] = [], mp = 0, fp = 0, avoidGiants = true): AutoPlaySettings {
  const s = defaultSettings();
  s.farm = { radius: spot.radius, loot: false, stopAfterMin: 0, avoidGiants, only: spot.kinds.slice(0, MAX_ONLY), center: 'start' };
  s.pots.enabled = potion > 0 || mp > 0 || fp > 0;
  s.pots.rows.hp = { itemIndex: potion, below: 50, on: potion > 0 };
  s.pots.rows.mp = { itemIndex: mp, below: 30, on: mp > 0 };
  s.pots.rows.fp = { itemIndex: fp, below: 30, on: fp > 0 };
  s.skills = { actionSlot: false, ready: readySkills.slice(0, MAX_READY), buffs: buffs.slice(0, MAX_BUFFS).map((index) => ({ kind: 'skill' as const, index })) };
  s.mode = 'farm';
  return s;
}

type Phase = 'out' | 'spreading' | 'waiting' | 'farming' | 'back' | 'reviving' | 'done';

/**
 * 2026-11-24 (owner: hunters of a field did the same things and stood stacked): from the spot's centre each hunter walks
 * to a point of its own this far away (m) and starts Auto Play there, with a radius of its own (the spot's, 0.8 to 1.2
 * times); while Auto Play looks for monsters it jumps now and then (ms between jumps).
 */
const SPREAD_M: [number, number] = [3, 10];
/** 2026-12-02 (owner: "make bots more active in hunting"): 0.9 to 1.3 (was 0.8 to 1.2): fewer waits for a monster. */
const RADIUS_FACTOR: [number, number] = [0.9, 1.3];
const SEEK_JUMP_MS: [number, number] = [5_000, 15_000];
/**
 * 2026-12-09 (part 2: the Hunter, owner: "they just jump a lot on their position"): a hunter that roams its field walks
 * from the centre this share of the spot's radius (bots spread over the whole field) and never jumps while it looks.
 */
const ROAM_SPREAD: [number, number] = [0.3, 0.8];

/** A support waits this long at the spot for a party mate before it hunts on its own (ms; 2026-12-02: 30 s, was 60). */
const MATE_WAIT_MS = 30_000;
/** A support hunting alone looks for a party mate this often (ms), and then switches to Support mode. */
const MATE_CHECK_MS = 30_000;

export class FarmRole implements RoleRunner {
  readonly role = 'farming' as const;
  private phase: Phase = 'out';
  private walker: RouteWalker;
  private farm: FarmControl | undefined;
  private until = Infinity;
  private playerSince: number | null = null;
  /** When Auto Play started at the spot, and how long it ran there (2026-11-24, for the recovery). */
  private farmFrom: number | null = null;
  private farmed = 0;
  private waitUntil = 0;
  /** A support's Auto Play runs Support mode; when it hunts alone, when it looks for a mate next. */
  private supporting = false;
  private mateCheckAt = 0;
  /** Its own Auto Play radius (m), and when it jumps next while Auto Play looks for monsters (0: not looking). */
  private readonly radius: number;
  private jumpAt = 0;
  /** 2026-12-09 (part 2): its field habits: its break clock, the book's hold, the habit it is at, a cheer to come. */
  private readonly breaks: BreakClock | undefined;
  private readonly hold: HabitAsk;
  private resting: { kind: 'break' | 'sit' | 'emote'; until: number } | null = null;
  private cheerBy = 0;
  private sitAgainAt = 0;
  /** 2026-12-10 (final review): when a sit or stand-up may be sent again, and whether it is standing up after a rest. */
  private sitRetryAt = 0;
  private standingUp = false;

  constructor(
    private readonly spot: Spot,
    private readonly route: readonly Vec3[],
    private readonly plan: FarmPlan,
    private readonly io: RoleIo,
    private readonly makeFarm: () => FarmControl,
    private readonly duration: () => number,
    private readonly opts: { roams?: boolean; habits?: FieldHabits } = {},
  ) {
    // through town to the route's start, then the route out, then the spot
    this.walker = new RouteWalker([...io.pathTo(route[0]!), ...route.slice(1), spot.center], io);
    this.radius = Math.max(6, Math.round(spot.radius * (RADIUS_FACTOR[0] + (RADIUS_FACTOR[1] - RADIUS_FACTOR[0]) * io.random())));
    this.breaks = opts.habits === undefined ? undefined : new BreakClock(opts.habits.traits.breaksPerHour, io.random, io.now());
    this.hold = new HabitAsk(io);
  }

  tick(): RoleStatus {
    if (this.phase === 'done') return 'done';
    if (this.io.dead() && this.phase !== 'reviving') {
      this.endHabit();
      this.farm?.stop('died');
      this.io.revive();
      this.phase = 'reviving';
      return 'running';
    }
    switch (this.phase) {
      case 'reviving':
        if (!this.io.dead()) this.phase = 'done';
        break;
      case 'out': {
        const status = this.walker.tick();
        if (status === 'arrived') {
          if (this.plan.support !== undefined && !this.plan.support.mateInView()) {
            this.waitUntil = this.io.now() + MATE_WAIT_MS;
            this.phase = 'waiting';
          } else if (this.plan.support !== undefined) this.startFarming();
          else this.spread();
        }
        else if (status === 'failed') this.phase = 'done';
        break;
      }
      case 'spreading':
        // at its own point, or stuck on the way to it: Auto Play from where it stands
        if (this.walker.tick() !== 'walking') this.startFarming();
        break;
      case 'waiting':
        if (this.plan.support?.mateInView() === true || this.io.now() >= this.waitUntil) this.startFarming();
        break;
      case 'farming':
        this.farmStep();
        break;
      case 'back': {
        const status = this.walker.tick();
        if (status !== 'walking') this.phase = 'done';
        break;
      }
    }
    return this.phase === 'done' ? 'done' : 'running';
  }

  /** How long Auto Play ran at the spot (ms): 0 when the walk out failed or Auto Play would not start. */
  farmedMs(): number {
    return this.farmed + (this.farmFrom === null ? 0 : this.io.now() - this.farmFrom);
  }

  busy(): boolean {
    return this.phase === 'farming' && this.farm?.fighting() === true;
  }

  /** 2026-12-02: Auto Play runs at the spot (its party's leader keeps the party skills on then). */
  hunting(): boolean {
    return this.phase === 'farming';
  }

  stop(): void {
    this.endHabit();
    if (this.farm?.farm === 'running') this.farm.stop('role ended');
    if (this.farmFrom !== null) this.farmed += this.io.now() - this.farmFrom;
    this.farmFrom = null;
    this.phase = 'done';
  }

  private startFarming(): void {
    const bag = this.io.bag();
    const held = (ids: readonly number[] | undefined): number => (ids ?? []).find((id) => [...bag.values()].some((item) => item.itemId === id && item.count > 0)) ?? 0;
    const potion = held(this.plan.potions);
    const farm = this.makeFarm();
    this.farm = farm;
    const settings = farmSettings({ ...this.spot, radius: this.radius }, potion, this.plan.readySkills, this.plan.buffs, held(this.plan.mpPotions), held(this.plan.fpPotions));
    this.supporting = this.plan.support?.mateInView() === true;
    if (this.supporting) {
      settings.mode = 'support';
      settings.support = this.plan.support!.settings();
    }
    this.mateCheckAt = this.io.now() + MATE_CHECK_MS;
    if (!farm.start(settings)) {
      this.io.log('Auto Play would not start here: back to town');
      this.goBack();
      return;
    }
    this.until = this.io.now() + this.duration();
    this.farmFrom = this.io.now();
    this.phase = 'farming';
  }

  /** From the spot's centre to a point of its own in the field (`SPREAD_M`). */
  private spread(): void {
    const r = this.io.random, c = this.spot.center;
    const [lo, hi] = this.opts.roams === true ? [ROAM_SPREAD[0] * this.spot.radius, ROAM_SPREAD[1] * this.spot.radius] : SPREAD_M;
    const d = lo + (hi - lo) * r(), angle = 2 * Math.PI * r();
    this.walker = new RouteWalker([[c[0] + Math.cos(angle) * d, c[1], c[2] + Math.sin(angle) * d]], this.io);
    this.phase = 'spreading';
  }

  private farmStep(): void {
    const farm = this.farm!;
    farm.step();
    const bigKills = farm.takeBigKills();
    for (let n = bigKills; n > 0; n--) this.io.react('kill');
    const now = this.io.now();
    this.habitStep(farm, now, bigKills);
    // looking for monsters: a jump now and then (owner 2026-11-24); never for a hunter that roams (2026-12-09)
    if (!farm.seeking() || this.opts.roams === true) this.jumpAt = 0;
    else if (this.jumpAt === 0) this.jumpAt = now + between(this.io.random, SEEK_JUMP_MS[0], SEEK_JUMP_MS[1]);
    else if (now >= this.jumpAt) {
      this.io.jump();
      this.jumpAt = now + between(this.io.random, SEEK_JUMP_MS[0], SEEK_JUMP_MS[1]);
    }
    if (this.io.playersFightingNear(this.spot.center, PLAYER_NEAR_M)) this.playerSince ??= now;
    else this.playerSince = null;
    const playerTookIt = this.playerSince !== null && now - this.playerSince >= PLAYER_NEAR_MS;
    if (farm.farm !== 'running') {
      this.goBack();
    } else if (this.plan.support !== undefined && !this.supporting && now >= this.mateCheckAt && !farm.fighting()) {
      // a support that started alone: once a mate is in view, it supports
      this.mateCheckAt = now + MATE_CHECK_MS;
      if (this.plan.support.mateInView()) {
        farm.stop('its party is here');
        if (this.farmFrom !== null) this.farmed += now - this.farmFrom;
        this.farmFrom = null;
        const until = this.until;
        this.startFarming();
        this.until = until;
      }
    } else if ((now >= this.until || playerTookIt) && !farm.fighting()) {
      if (playerTookIt) this.io.log(`a player is fighting at ${this.spot.id}: leaving it to them`);
      farm.stop(playerTookIt ? 'a player is fighting here' : 'time to go');
      this.goBack();
    }
  }

  /**
   * 2026-12-09 (part 2): the field habits, when not fighting: an emote due (a level-up or a big kill, at its social
   * odds), else sitting (HP below `sitBelow`, no HP potion), else a break its clock says is due; each only when the book
   * says yes, the Hunter paused for it (it still fights what hits it).
   */
  private habitStep(farm: FarmControl, now: number, bigKills: number): void {
    if (this.standingUp) {
      // up once the World says so and no sit sent is still on its way
      if (this.io.dead() || (!this.io.sitting() && now >= this.sitRetryAt)) this.standingUp = false;
      else this.sitTo(false, now);
    }
    const h = this.opts.habits;
    if (h === undefined || farm.farm !== 'running') return;
    const hunter = h.hunter();
    if (hunter === undefined) return;
    if (hunter.takeLevelUps() + bigKills > 0 && this.io.random() < h.traits.social) this.cheerBy = now + CHEER_WITHIN_MS;
    if (this.hold.waiting) return;
    if (this.resting !== null) {
      const r = this.resting;
      // sitting, it stands up when hit, at 95 % HP or after 3 minutes; a break or an emote lasts its time
      if (r.kind === 'sit' ? farm.fighting() || this.io.hpRatio() >= SIT_UNTIL_HP || now >= r.until : now >= r.until) this.endHabit();
      else if (r.kind === 'sit') this.sitTo(true, now);
      return;
    }
    if (farm.fighting()) return;
    const b = h.b;
    if (now < this.cheerBy && b.emote.length > 0) {
      this.cheerBy = 0;
      const motion = b.emote[Math.min(b.emote.length - 1, Math.floor(this.io.random() * b.emote.length))]!;
      this.begin(hunter, 'emote', 'emote', EMOTE_MS, (ok) => { if (ok) this.io.motion(motion); });
    } else if (this.io.hpRatio() * 100 < b.sitBelow && now >= this.sitAgainAt && !this.holdsPotion()) {
      this.begin(hunter, 'sit', 'sit', SIT_MAX_MS, (ok) => {
        if (ok) {
          this.standingUp = false;
          this.sitRetryAt = 0;
          this.sitTo(true, this.io.now());
        } else this.sitAgainAt = this.io.now() + SIT_AGAIN_MS;
      });
    } else if (this.breaks?.due(now) === true) {
      const stand = this.io.random() < STAND_ODDS;
      const [lo, hi] = stand ? b.stand : b.afk;
      const holdMs = between(this.io.random, lo * MIN, hi * MIN);
      // taken, the next from its end; refused, skipped: the next from now
      this.begin(hunter, 'break', stand ? 'stand' : 'afk', holdMs, (ok) => { const t = this.io.now(); this.breaks!.next(ok ? t + holdMs : t); });
    }
  }

  /** Asks the book for `habit` where the bot stands; on yes the Hunter pauses for `holdMs`; `then` either way. */
  private begin(hunter: Pick<Hunter, 'pause'>, kind: 'break' | 'sit' | 'emote', habit: HabitKind, holdMs: number, then: (ok: boolean) => void): void {
    this.hold.ask(habit, this.io.position() ?? this.spot.center, holdMs, (ok) => {
      if (ok) {
        hunter.pause(true);
        this.resting = { kind, until: this.io.now() + holdMs };
      }
      then(ok);
    });
  }

  /** The habit is over (its time, the role's end, a death, the walk home): a sitting bot stands, the Hunter hunts again, the hold goes. */
  private endHabit(): void {
    if (this.resting !== null) {
      if (this.resting.kind === 'sit' && !this.io.dead()) {
        this.standingUp = true;
        this.sitRetryAt = 0;
        this.sitTo(false, this.io.now());
      }
      this.opts.habits?.hunter()?.pause(false);
      this.resting = null;
    }
    this.hold.end();
  }

  /** Down or up as `down` says: sent when it may and is not so already, again after 2 s while the World has not done it. */
  private sitTo(down: boolean, now: number): void {
    if (this.io.sitting() === down || now < this.sitRetryAt) return;
    if (this.io.sit(down)) this.sitRetryAt = now + SIT_RETRY_MS;
  }

  /** Whether it holds one of its HP potions. */
  private holdsPotion(): boolean {
    const bag = [...this.io.bag().values()];
    return this.plan.potions.some((id) => bag.some((it) => it.itemId === id && it.count > 0));
  }

  private goBack(): void {
    this.endHabit();
    if (this.farmFrom !== null) this.farmed += this.io.now() - this.farmFrom;
    this.farmFrom = null;
    this.walker = new RouteWalker(this.route, this.io, { reverse: true });
    this.phase = 'back';
  }
}

/**
 * 2026-12-09 (bot service part 2): a bot's favourite field, a fixed pick by its key among the spots that fit its level
 * (a hunter's own spots, `only`: one that fits when there is one, else any of them, as `SpotBook.take`); none fits: none.
 */
export function favouriteSpot(spots: readonly Spot[], key: string, level: number, only?: readonly string[]): string | undefined {
  const mine = spots.filter((spot) => only === undefined || only.includes(spot.id));
  const fits = mine.filter((spot) => level >= spot.minLevel && level <= spot.maxLevel);
  const pool = fits.length > 0 || only === undefined ? fits : mine;
  return pool.length === 0 ? undefined : pool[keyHash(`${key}:field`) % pool.length]!.id;
}

/**
 * The field spots and who farms where: at most a spot's `max` bots on it, the spot fitting the bot's level. A hunter
 * (2026-11-24) is given only its own spots (`only`): one that fits its level if there is one, else any of them.
 */
export class SpotBook {
  /** Who holds which spot, and for how many bots (a party holds room for all its members). */
  private readonly taken = new Map<string, { spot: string; weight: number }>();

  constructor(private readonly spots: readonly Spot[], private readonly random: () => number = Math.random) {}

  /** 2026-12-09 (part 2): `prefer`, the bot's favourite spot: given when it is one the bot may have now (room, its level). */
  take(bot: string, level: number, only?: readonly string[], weight = 1, prefer?: string): Spot | undefined {
    this.release(bot);
    // a party bigger than a spot takes the whole spot (when it is free)
    const room = this.spots.filter((spot) => (only === undefined || only.includes(spot.id)) && this.count(spot.id) + Math.min(weight, spot.max) <= spot.max);
    const fits = room.filter((spot) => level >= spot.minLevel && level <= spot.maxLevel);
    const free = fits.length > 0 || only === undefined ? fits : room;
    if (free.length === 0) return undefined;
    const favourite = prefer === undefined ? undefined : free.find((spot) => spot.id === prefer);
    if (favourite !== undefined) {
      this.taken.set(bot, { spot: favourite.id, weight: Math.min(weight, favourite.max) });
      return favourite;
    }
    const least = Math.min(...free.map((spot) => this.count(spot.id)));
    const choices = free.filter((spot) => this.count(spot.id) === least);
    const spot = choices[Math.min(choices.length - 1, Math.floor(this.random() * choices.length))]!;
    this.taken.set(bot, { spot: spot.id, weight: Math.min(weight, spot.max) });
    return spot;
  }

  release(bot: string): void {
    this.taken.delete(bot);
  }

  private count(spotId: string): number {
    let n = 0;
    for (const held of this.taken.values()) if (held.spot === spotId) n += held.weight;
    return n;
  }
}
