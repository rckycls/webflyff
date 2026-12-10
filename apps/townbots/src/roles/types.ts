// What a role sees of its bot (`RoleIo`, which the runner makes from the bot's body) and what it gives back.
import type { HabitKind } from '../habits/book';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import type { FarmState } from '@flyffweb/client/src/world/autoplay/controller';
import type { AutoPlaySettings } from '@flyffweb/client/src/world/autoplay/settings';
import type { Role } from '../settings';

export type RoleStatus = 'running' | 'done';

export interface RoleRunner {
  readonly role: Role;
  /** Called every rules step: the role's next move. `done` once the role is over (time up, or it cannot go on). */
  tick(): RoleStatus;
  /** Mid-fight or mid-upgrade: not a moment to switch. */
  busy(): boolean;
  /** The role is taken away (the bot leaves the world): stop what runs, close what is open. */
  stop(): void;
}

/**
 * 2026-12-09 (bot service part 2): how a bot walks, from its traits: hops while it runs, short stops on the way (now and
 * then a look round), and a stop to watch a real player's fight near it.
 */
export interface WalkStyle {
  /** Hops a minute while it runs (0: none). */
  hopsPerMin: number;
  /** Stops a minute on a walk (1-4 s each). */
  pausesPerMin: number;
  /** Seconds it watches a fight. */
  watchSec: [number, number];
  /** A real player fighting near the bot, to watch (`RoleIo.fightNear`); none: it never watches. */
  watch?(): Vec3 | undefined;
}

export interface RoleIo {
  /** Milliseconds, any origin. */
  now(): number;
  random(): number;
  position(): Vec3 | undefined;
  worldId(): number;
  dead(): boolean;
  hpRatio(): number;
  /** A straight walk to `pos`, as a tap on the ground there. */
  walkTo(pos: Vec3): void;
  /**
   * The places to walk through to reach `target` (`TownGraph.path`: in town, and home from a field along its route),
   * ending with `target`; `skip` starts from the next nearest place instead of the nearest (a walk from it got stuck).
   */
  pathTo(target: Vec3, skip?: number): Vec3[];
  /** A free one of the region's `candidates` (no other bot's place within 8 m), now this bot's; undefined when none is. */
  pickPlace(candidates: readonly Vec3[]): Vec3 | undefined;
  /** The Motion window's Combat Stance, when the bot is not in it. */
  combatStance(): void;
  /** Out of combat stance, when the bot is in it. */
  peaceStance(): void;
  /** A motion of the Motion window, by its `MOT_BASE_*` id. */
  motion(id: number): void;
  /** 2026-12-10 (final review): whether it sits (the SIT flag, set when the World has answered). */
  sitting(): boolean;
  /**
   * 2026-12-10 (final review): SITDOWN (`down`) or STANDUP, as the Motion window's Sit, when the bot may (not hurt,
   * attacking, jumping or in an action: `canToggleSit`) and is not so already; true when sent.
   */
  sit(down: boolean): boolean;
  /** REVIVAL_TO_LODESTAR, as the revive window's button. */
  revive(): void;
  /** The bag by object id. */
  bag(): ReadonlyMap<number, InventoryItem>;
  /** ENCHANT: the item, then the material (`upgradeItems.ts`). */
  sendUpgrade(itemObjectId: number, materialObjectId: number): void;
  vendorOpen(title: string): void;
  vendorRegister(slot: number, objectId: number, count: number, cost: number): void;
  vendorClose(): void;
  /** Whether a real player (not a bot) is fighting a monster within `range` of `center`. */
  playersFightingNear(center: Vec3, range: number): boolean;
  /** The bot cannot do `role` any more (out of stock): the planner stops giving it. */
  onDrop(role: Role): void;
  /** How often the World put the bot back (its own SETPOS, a refused position) so far (2026-11-24). */
  putBacks(): number;
  /**
   * A town walk failed from every start (`TownWalk`): no straight walk gets the bot out of where it stands (2026-11-24,
   * the first run of 120: bots left on fenced grass by the bridge since round 2). It takes its town's Blinkwing.
   */
  trapped(): void;
  /**
   * What the bot's own mover says now, for a stuck walk's log line (2026-11-24, evening: walks stuck though the way is
   * clear): its run a step, its state and flags, whether it has a walk target, dead, frozen.
   */
  moveInfo(): string;
  /** A jump, as the jump key (2026-11-24, owner: jump when stuck and while looking for monsters). */
  jump(): void;
  /** A line in nearby chat on its own death or a captain/boss kill, in its language (2026-11-25; the controller limits it to one a minute). */
  react(kind: 'death' | 'kill'): void;
  log(line: string): void;
  /**
   * 2026-12-09 (part 2): asks the habit book for `habit` where `at` is (its area), held `holdMs`; `answer` is called
   * once (at once, yes, when there is no book). One habit at a time: a new ask lets the bot's old hold go.
   */
  habit(habit: HabitKind, at: Vec3, holdMs: number, answer: (ok: boolean) => void): void;
  /** 2026-12-09 (part 2): the bot's habit is over: its area is free for another bot. */
  habitDone(): void;
  /** 2026-12-09 (part 2): a real player fighting within `range` of the bot: where. */
  fightNear(range: number): Vec3 | undefined;
  /** 2026-12-09 (part 2): how the bot walks (its traits, with the behaviour settings); none: as before. */
  walkStyle?: WalkStyle;
}

/** Auto Play as the farm role drives it (`AutoPlay` and its feed, for one bot). */
export interface FarmControl {
  farm: FarmState;
  start(settings: AutoPlaySettings): boolean;
  /** Every rules step (`WorldScreen.step` calls `autoPlay.step()`). */
  step(): void;
  stop(reason: string): void;
  /** A monster targeted or a fight on (the role does not end mid-fight). */
  fighting(): boolean;
  /** Auto Play looking for a monster (none in reach yet). */
  seeking(): boolean;
  /** How many captain or boss monsters the bot killed since the last call (a real death seen in the world, 2026-11-25). */
  takeBigKills(): number;
}

/** Ground distance (x, z). */
export function groundDistance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

/** A random whole number of ms from `min` to `max`. */
export function between(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min));
}
