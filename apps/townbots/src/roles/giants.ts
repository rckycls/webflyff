// Giant hunters (2026-11-25): walk a circuit of giant spots. At a spot with a live giant no real player fights, run Auto
// Play there (avoidGiants off, the giant's kind only, no looting); once it is dead rest 2-6 minutes in town (sitting, on
// a point of its own a few metres from where the walk home ended: every route starts at the lodestar), then the next
// spot. No live giant (or one a real player fights: Auto Play will not pick or keep it, `claims`) and the bot moves on
// after 20-40 s. Between spots it walks home along the spot's route and out along the next one. A walk out that gets
// stuck has already turned back (`RouteWalker`): the next spot then; two in a row and the role ends `stuck` (the
// controller sends the bot home with its town's Blinkwing).
import type { Vec3 } from '@flyffweb/protocol';
import type { Spot } from '../settings';
import { farmSettings } from './farm';
import type { FarmPlan, SpotBook } from './farm';
import { RouteWalker } from './route';
import type { FarmControl, RoleIo, RoleRunner, RoleStatus } from './types';
import { between } from './types';

/** No giant to fight at a spot: the bot waits this long (ms) before the next spot. */
const NO_GIANT_MS: [number, number] = [20_000, 40_000];
/** After a kill the bot rests this long (ms)... */
const REST_MS: [number, number] = [2 * 60_000, 6 * 60_000];
/** ...on a point this far from where its walk home ended (m), as a hunter spreads in its field (`FarmRole`). */
const REST_SPREAD_M: [number, number] = [3, 10];
/** Not fighting for this long after a fight began: the giant is dead (or was let go) (ms). */
const FIGHT_OVER_MS = 3_000;
/** Walks out in a row that get stuck before the role ends. */
const WALK_FAILS_STUCK = 2;

export interface GiantExtras {
  /** The region's routes by name (`Spot.route`); a spot with none is reached by a town walk to its centre. */
  routes?: Readonly<Record<string, readonly Vec3[]>>;
  plan?: FarmPlan;
  /** The bot's key in the spot book. */
  key: string;
}

type Phase = 'out' | 'farming' | 'back' | 'settling' | 'resting' | 'reviving' | 'done';

export class GiantRole implements RoleRunner {
  readonly role = 'giants' as const;
  private phase: Phase = 'out';
  private walker: RouteWalker | undefined;
  private index = 0;
  private spot: Spot | undefined;
  private route: readonly Vec3[] = [];
  private readonly key: string;
  private readonly plan: FarmPlan;
  private waitUntil = 0;
  private fightSince = 0;
  private idleSince = 0;
  private engaged = false;
  private restUntil = 0;
  /** Walks out in a row that got stuck, and whether the role ended for that. */
  private walkFails = 0;
  private ended = false;

  constructor(
    private readonly spots: readonly Spot[],
    private readonly book: SpotBook,
    private readonly io: RoleIo,
    private readonly control: FarmControl,
    private readonly until: () => number,
    private readonly extras: GiantExtras,
  ) {
    this.key = extras.key;
    this.plan = extras.plan ?? { potions: [], readySkills: [], buffs: [] };
    this.index = Math.min(spots.length - 1, Math.floor(io.random() * spots.length));
    this.nextSpot();
  }

  tick(): RoleStatus {
    if (this.phase === 'done') return 'done';
    if (this.io.dead() && this.phase !== 'reviving') {
      this.control.stop('died');
      this.io.revive();
      this.phase = 'reviving';
      return 'running';
    }
    switch (this.phase) {
      case 'reviving':
        if (!this.io.dead()) this.finish();
        break;
      case 'out': {
        if (this.timeUp()) { this.finish(); break; }
        const status = this.walker!.tick();
        if (status === 'arrived') {
          this.walkFails = 0;
          this.startFarming();
        } else if (status === 'failed') this.walkFailed();
        break;
      }
      case 'farming':
        this.farmStep();
        break;
      case 'back': {
        const status = this.walker!.tick();
        if (status === 'walking') break;
        if (this.timeUp()) this.finish();
        else if (this.restUntil > this.io.now()) this.toRest();
        else this.nextSpot();
        break;
      }
      case 'settling':
        // at its own point, or stuck on the way to it: it rests where it stands
        if (this.timeUp()) { this.finish(); break; }
        if (this.walker!.tick() === 'walking') break;
        this.io.peaceStance();
        this.io.sit();
        this.phase = 'resting';
        break;
      case 'resting':
        if (this.timeUp()) this.finish();
        else if (this.io.now() >= this.restUntil) this.nextSpot();
        break;
    }
    return (this.phase as Phase) === 'done' ? 'done' : 'running';
  }

  busy(): boolean {
    return this.phase === 'farming' && this.control.fighting();
  }

  /** The role ended because its walks out got stuck twice in a row (the controller then sends the bot home). */
  stuck(): boolean {
    return this.ended;
  }

  stop(): void {
    if (this.control.farm === 'running') this.control.stop('role ended');
    this.book.release(this.key);
    this.phase = 'done';
  }

  private timeUp(): boolean {
    return this.until() <= 0;
  }

  private finish(): void {
    this.book.release(this.key);
    this.phase = 'done';
  }

  /**
   * A walk out got stuck; the walker turned back to where it began, so no walk home along the route (that would start
   * at the route's far end). The next spot; the second in a row ends the role.
   */
  private walkFailed(): void {
    if (++this.walkFails >= WALK_FAILS_STUCK) {
      this.ended = true;
      this.finish();
      return;
    }
    this.nextSpot();
  }

  /** The next spot of the circuit with room for this bot; walk out to it. With none free, wait a while at home. */
  private nextSpot(): void {
    this.book.release(this.key);
    for (let i = 0; i < this.spots.length; i++) {
      const spot = this.spots[(this.index + i) % this.spots.length]!;
      if (this.book.take(this.key, 0, [spot.id]) === undefined) continue;
      this.index = (this.index + i + 1) % this.spots.length;
      this.spot = spot;
      this.route = this.extras.routes?.[spot.route] ?? [];
      const way = this.route.length > 0 ? [...this.io.pathTo(this.route[0]!), ...this.route.slice(1), spot.center] : this.io.pathTo(spot.center);
      this.walker = new RouteWalker(way, this.io);
      this.phase = 'out';
      return;
    }
    // every spot is full: stand a while, then look again
    this.restUntil = this.io.now() + between(this.io.random, NO_GIANT_MS[0], NO_GIANT_MS[1]);
    this.phase = 'resting';
  }

  /** Home after a kill: to a point of its own a few metres off (the hunters of a region share the routes' start), to sit. */
  private toRest(): void {
    const at = this.io.position();
    if (at === undefined) {
      this.phase = 'resting';
      return;
    }
    const r = this.io.random;
    const d = REST_SPREAD_M[0] + (REST_SPREAD_M[1] - REST_SPREAD_M[0]) * r(), angle = 2 * Math.PI * r();
    this.walker = new RouteWalker([[at[0] + Math.cos(angle) * d, at[1], at[2] + Math.sin(angle) * d]], this.io);
    this.phase = 'settling';
  }

  private startFarming(): void {
    const spot = this.spot!;
    const bag = this.io.bag();
    const held = (ids: readonly number[] | undefined): number => (ids ?? []).find((id) => [...bag.values()].some((item) => item.itemId === id && item.count > 0)) ?? 0;
    const settings = farmSettings(spot, held(this.plan.potions), this.plan.readySkills, this.plan.buffs, held(this.plan.mpPotions), held(this.plan.fpPotions), false);
    if (!this.control.start(settings)) {
      this.io.log('Auto Play would not start at a giant: next spot');
      this.goBack();
      return;
    }
    const now = this.io.now();
    this.engaged = false;
    this.idleSince = now;
    this.waitUntil = now + between(this.io.random, NO_GIANT_MS[0], NO_GIANT_MS[1]);
    this.phase = 'farming';
  }

  private farmStep(): void {
    const control = this.control;
    control.step();
    for (let n = control.takeBigKills(); n > 0; n--) this.io.react('kill');
    const now = this.io.now();
    if (control.farm !== 'running') {
      this.goBack();
      return;
    }
    if (control.fighting()) {
      this.engaged = true;
      this.fightSince = now;
      return;
    }
    if (this.engaged) {
      // the giant is dead (or a real player's: Auto Play let it go): rest, then on
      if (now - this.fightSince >= FIGHT_OVER_MS) {
        control.stop('giant down');
        this.restUntil = now + between(this.io.random, REST_MS[0], REST_MS[1]);
        this.goBack();
      }
    } else if (now >= this.waitUntil || this.timeUp()) {
      // no live giant here that it may fight
      control.stop('no giant here');
      this.goBack();
    }
  }

  /** From the spot (where it farmed) home along its route backwards. */
  private goBack(): void {
    if (this.control.farm === 'running') this.control.stop('leaving the spot');
    this.walker = new RouteWalker(this.route, this.io, { reverse: true });
    this.phase = 'back';
  }
}
