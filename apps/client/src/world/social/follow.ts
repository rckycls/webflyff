// 2026-11-15 (social): following another player, `CWndWorld::m_objidTracking` (docs/2026-11-15-social-research.md §3).
//
//   OnCommand MMI_TRACE            _Interface/WndWorld.cpp:5673-5679          the menu's Follow, not flying: the player
//                                                                            tracked, SetDestObj( it )
//   OnLButtonDown                  WndWorld.cpp:6723, :7055-7066              any press in the world ends it; Z held on a
//                                                                            player, not flying, starts it
//   ControlGround                  _Interface/WndWorldControlPlayer.cpp:385-417  a move or turn key ends it; each step, a
//                                                                            player gone ends it, one more than 4 m away
//                                                                            (3-D, d² > 16) is walked to again
//   OnMoverDeath                   Neuz/DPClient.cpp:2069-2074                the own death or the player's ends it
//   CWndVendor::SetVendor          _Interface/WndVendor.cpp:63-65             a shop window ends it
//
// The walk itself is SetDestObj's (PLAYERSETDESTOBJ, range 0, sent when the destination changes), which the rules end at
// arrival (`ProcessMoveArrival`'s default: ClearDestObj and STOP). In the air ControlGround does not run: in V15 the
// follow waits (`ControlPlayer` hands a flier to `ControlFlying`, WndWorldControlPlayer.cpp:100-103, which never reads
// `m_objidTracking`), and the menu's Follow and Z's click refuse a flier.
//
// 2026-11-30 (fly-follow): CUSTOM, the follow goes on when either player flies (owner: "add a follow while flying"). V15's
// only help in the air is Z's tracking (`MVRF_TRACKING`, ControlFlying :751-773): the nose turns toward the focus
// (`ProcessFlyTracking`, _AIInterface/ActionMoverState2.cpp:274-340) while the player works the thrust (Space). The air
// follow is that tracking toward the player followed, with the thrust worked for the player; so it sends only what a
// player sends there: PLAYERMOVED2 as the thrust starts or stops, PLAYERANGLE for the turns (`PostPlayerAngle`).
//   - both flying: `stepAir`, the tracking and the thrust;
//   - the player followed flying, the own one on the ground: a take-off with a ride from the bag (DOUSEITEM, the ride's
//     own cast, every V15 refusal of `ItemUse.use`), once a flight of theirs; with none or refused, the walk to the ground
//     below them (a point, which the World ends too, where V15's walk to the flier circles under them), said once;
//   - the player followed landed, the own one flying: the flight to them, then a landing (the worn ride used again, as
//     the Land button) within 6 m of them on the ground; the walk then follows on the ground as in V15.

import type { Vec3 } from '@flyffweb/protocol';
import { getDegree } from '../sim/ActionMover';
import { getDegreeX } from '../sim/flightCollision';

/** `D3DXVec3LengthSq( &vDis ) > 16`: farther than 4 m, the walk goes again. */
export const FOLLOW_REARM_SQ = 16;

/**
 * 2026-11-30 (fly-follow): under a flier, the walk to the ground below goes again farther than 4 m on the ground, once
 * the flier moved 2 m from its point, at most every 30 rules steps.
 */
export const BELOW_FAR = 4;
export const BELOW_NEAR = 2;
const BELOW_EVERY = 30;
/** 2026-11-30 (fly-follow): in the air, nearer than 4 m (V15's 16 d²) the thrust stops. */
export const AIR_NEAR = 4;
/** 2026-11-30 (fly-follow): the own flier lands within 6 m on the ground of a player followed who landed. */
export const LAND_XZ = 6;
/**
 * `FRIC_AIR` (`ActionMoverState2.cpp:17`): without thrust a flier keeps `1 - FRIC_AIR` of its move each step, so it glides
 * `COAST_STEPS` times its speed before it stops.
 */
const FRIC_AIR = 0.011;
export const COAST_STEPS = (1 - FRIC_AIR) / FRIC_AIR;
/** The thrust starts only with this much room left past the glide (m), and with the nose within 60° of the player. */
const THRUST_MARGIN = 1.5;
const THRUST_FACING = 0.5;
/** Rules steps between two changes of the thrust (each a PLAYERMOVED2): at most 4 a second. */
export const THRUST_HOLD = 15;
/** Rules steps between two landings asked for (a refused one, over NOFLY land, is silent). */
const LAND_EVERY = 60;
/** Rules steps the take-off waits for its cast (STATEMODE ON), and after the cast for the ride worn (DOEQUIP). */
export const TAKE_OFF_WAIT = 120;
const CAST_END_WAIT = 30;

/** The player followed, as the follow reads it. */
export interface FollowLeader {
  pos: Vec3;
  flying: boolean;
  name: string;
}

/** The own mover on the ground. */
export interface FollowGround {
  pos: Vec3;
  /** The own walk goes to the player followed (`m_idDest`). */
  walkingTo: boolean;
  /** The own mover walks somewhere (`!IsEmptyDest()`). */
  walking: boolean;
  /** `STATE_BASEMOTION_MODE`: an item's cast (the ride's take-off) runs. */
  casting: boolean;
}

/** What the ground follow does. */
export interface FollowGroundActs {
  /** `SetDestObj( id )`, range 0 (`AttackLoop.followTo`). */
  walk(objectId: number): void;
  /** A walk to the ground under `at` (`SetDestPos`, DESTPOS, as a tap on the ground there, with no mark). */
  walkBelow(at: Vec3): void;
  /** A ride of the bag used to take off: 'asked' when its DOUSEITEM went; 'noRide' with none the level allows. */
  takeOff(): 'asked' | 'noRide' | 'refused';
  /** A chat line. */
  say(text: string): void;
}

/** The own flier. */
export interface FollowFlier {
  pos: Vec3;
  /** `m_vDelta`, the move a step. */
  delta: Vec3;
  angle: number;
  angleX: number;
  /** `OBJSTAF_ACC`. */
  accelerating: boolean;
}

/** What the air follow asks of the flier this step. */
export interface FollowAirPlan {
  /** The angles `ProcessFlyTracking` turns toward (`ActionMover.steerTo`). */
  steer: { yawTo: number; pitchTo: number };
  /** The thrust, on or off (`FlightInput.thrust`). */
  thrust: boolean;
}

/** What the air follow does besides. */
export interface FollowAirActs {
  /** The worn ride used again, which lands (the Land button's `ItemUse.use`). */
  land(): void;
  say(text: string): void;
}

export class Follow {
  private tracking: number | null = null;
  /** 2026-11-30 (fly-follow): the player's place at the last air step, for its speed; null on the ground. */
  private leaderWas: Vec3 | null = null;
  private thrustHold = 0;
  /** 'none' until a flight of the player followed asks for a take-off; 'done' once it went or was given up. */
  private takeOff: 'none' | 'asked' | 'done' = 'none';
  private takeOffWait = 0;
  private saidBelow = false;
  private saidLanding = false;
  private landWait = 0;
  /** The point the walk below goes to, and the steps until another may be asked for. */
  private belowAt: Vec3 | null = null;
  private belowWait = 0;

  /** The player followed (`m_objidTracking`), or null. */
  get targetId(): number | null {
    return this.tracking;
  }

  start(objectId: number): void {
    this.reset();
    this.tracking = objectId;
  }

  stop(): void {
    this.reset();
    this.tracking = null;
  }

  private reset(): void {
    this.leaderWas = null;
    this.thrustHold = 0;
    this.takeOff = 'none';
    this.takeOffWait = 0;
    this.saidBelow = false;
    this.saidLanding = false;
    this.landWait = 0;
    this.belowAt = null;
    this.belowWait = 0;
  }

  /**
   * ControlGround's part at `own`: the player followed found by `find`; gone, the follow ends; farther than 4 m, `walk` to it
   * (`SetDestObj( m_objidTracking )`).
   */
  step(own: Vec3, find: (objectId: number) => Vec3 | undefined, walk: (objectId: number) => void): void {
    const id = this.tracking;
    if (id === null) return;
    const at = find(id);
    if (at === undefined) {
      this.tracking = null;
      return;
    }
    if (distanceSq(own, at) > FOLLOW_REARM_SQ) walk(id);
  }

  /**
   * 2026-11-30 (fly-follow): a ground step. The player followed on the ground: V15's `step`. Flying (CUSTOM): the take-off
   * once (held still while its cast runs, as a walk would cancel it, `OnStateMode`, DPClient.cpp:12419-12422); else, or
   * after it, the walk below them: to the ground under them farther than 4 m (on the ground), anew once they moved 2 m
   * from that point or the walk ended short, at most every half second. V15's walk to the flier itself (SetDestObj) would
   * never end: its arrival is 3-D (`IsRangeObj`), so the walker circles under them, and the World goes on with it after a
   * stop, as PLAYERBEHAVIOR clears only a point (`ActionForceSet`, `__SYNC_1217`, _Common/MoverParam.cpp:3352-3369); a
   * point (DESTPOS) is reached and ended by both.
   */
  stepGround(own: FollowGround, find: (objectId: number) => FollowLeader | undefined, acts: FollowGroundActs): void {
    const id = this.tracking;
    if (id === null) return;
    const leader = find(id);
    if (leader === undefined) {
      this.stop();
      return;
    }
    this.leaderWas = null;
    if (!leader.flying) {
      this.takeOff = 'none';
      this.saidBelow = false;
      this.saidLanding = false;
      this.belowAt = null;
      this.step(own.pos, () => leader.pos, acts.walk);
      return;
    }
    if (this.takeOff === 'none') {
      const asked = acts.takeOff();
      if (asked === 'asked') {
        this.takeOff = 'asked';
        this.takeOffWait = TAKE_OFF_WAIT;
        acts.say(`Taking off to follow ${leader.name}.`);
        return;
      }
      this.takeOff = 'done';
      this.sayBelow(leader, asked === 'noRide', acts);
    }
    if (this.takeOff === 'asked') {
      if (own.casting) {
        this.takeOffWait = CAST_END_WAIT;
        return;
      }
      if (--this.takeOffWait > 0) return;
      this.takeOff = 'done';
      this.sayBelow(leader, false, acts);
    }
    if (this.belowWait > 0) this.belowWait--;
    const far = groundDistanceSq(own.pos, leader.pos) > BELOW_FAR * BELOW_FAR;
    const moved = this.belowAt === null || groundDistanceSq(this.belowAt, leader.pos) > BELOW_NEAR * BELOW_NEAR;
    if (own.walkingTo || (far && (!own.walking || moved) && this.belowWait === 0)) {
      this.belowAt = [leader.pos[0], leader.pos[1], leader.pos[2]];
      this.belowWait = BELOW_EVERY;
      acts.walkBelow(this.belowAt);
    }
  }

  private sayBelow(leader: FollowLeader, noRide: boolean, acts: FollowGroundActs): void {
    if (this.saidBelow) return;
    this.saidBelow = true;
    acts.say(noRide
      ? `${leader.name} is flying and you have no flying item you can use: you follow on the ground below.`
      : `${leader.name} is flying: you follow on the ground below.`);
  }

  /**
   * 2026-11-30 (fly-follow): CUSTOM, an air step: the tracking toward the player followed and the thrust (`thrustFor`);
   * one who landed is flown to and landed by within 6 m on the ground. Null when there is no follow, or it ended (the
   * player gone from view).
   */
  stepAir(own: FollowFlier, find: (objectId: number) => FollowLeader | undefined, acts: FollowAirActs): FollowAirPlan | null {
    const id = this.tracking;
    if (id === null) return null;
    const leader = find(id);
    if (leader === undefined) {
      this.stop();
      return null;
    }
    // in the air already: a landing (the player's own, or for one who landed) gives no take-off of ours until they land
    this.takeOff = 'done';
    const was = this.leaderWas;
    this.leaderWas = [leader.pos[0], leader.pos[1], leader.pos[2]];
    const leaderDelta: Vec3 = was === null ? [0, 0, 0] : [leader.pos[0] - was[0], leader.pos[1] - was[1], leader.pos[2] - was[2]];
    const steer = steerToward(leader.pos, own.pos);
    if (!leader.flying) {
      if (groundDistanceSq(own.pos, leader.pos) <= LAND_XZ * LAND_XZ) {
        if (!this.saidLanding) {
          this.saidLanding = true;
          acts.say(`${leader.name} landed: you land to follow.`);
        }
        if (--this.landWait <= 0) {
          this.landWait = LAND_EVERY;
          acts.land();
        }
        return { steer, thrust: this.hold(own.accelerating, false) };
      }
    } else {
      this.saidLanding = false;
      this.landWait = 0;
    }
    return { steer, thrust: this.hold(own.accelerating, thrustFor(own, leader.pos, leaderDelta)) };
  }

  /** The thrust `want`ed, unless it changed within `THRUST_HOLD` steps (`now` it is as it is). */
  private hold(now: boolean, want: boolean): boolean {
    if (this.thrustHold > 0) this.thrustHold--;
    if (want === now || this.thrustHold > 0) return now;
    this.thrustHold = THRUST_HOLD;
    return want;
  }

  /** `OnMoverDeath`: the own player or the one followed died. */
  died(victimId: number, ownObjectId: number | undefined): void {
    if (victimId === this.tracking || victimId === ownObjectId) this.stop();
  }
}

/** The angles from `from` to `to` as Z's tracking takes them (`AttackLoop.toggleTracking`): the yaw in -180..180. */
export function steerToward(to: Vec3, from: Vec3): { yawTo: number; pitchTo: number } {
  const yaw = getDegree(to, from);
  return { yawTo: yaw > 180 ? yaw - 360 : yaw, pitchTo: getDegreeX(to, from) };
}

/**
 * 2026-11-30 (fly-follow): the thrust that brings the flier to 4 m of `to`, moving `toDelta` a step: on while its glide
 * (`COAST_STEPS` times the speed it closes at) ends short of the 4 m, with the nose within 60° of `to` to start and in
 * front to go on; off nearer, or with the player behind (the tracking turns it first). A flier at rest gets it farther
 * than 4 m whatever its nose: `ProcessFlyMove` returns before the tracking for a flier with no move and no thrust
 * (ActionMoverState2.cpp:348-350), so the nose would never turn.
 */
export function thrustFor(own: FollowFlier, to: Vec3, toDelta: Vec3): boolean {
  const off: Vec3 = [to[0] - own.pos[0], to[1] - own.pos[1], to[2] - own.pos[2]];
  const d = Math.hypot(off[0], off[1], off[2]);
  if (d <= AIR_NEAR) return false;
  if (own.delta[0] === 0 && own.delta[1] === 0 && own.delta[2] === 0) return true;
  const dir: Vec3 = [off[0] / d, off[1] / d, off[2] / d];
  const closing = (own.delta[0] - toDelta[0]) * dir[0] + (own.delta[1] - toDelta[1]) * dir[1] + (own.delta[2] - toDelta[2]) * dir[2];
  const glide = closing > 0 ? closing * COAST_STEPS : 0;
  const facing = dotNose(own.angle, own.angleX, dir);
  const room = d - AIR_NEAR;
  return own.accelerating ? glide < room && facing >= 0 : glide + THRUST_MARGIN < room && facing >= THRUST_FACING;
}

/** The nose's direction (`ProcessFlyMove`'s thrust: x sin, y -sin of the pitch, z -cos), dotted with `dir`. */
function dotNose(angle: number, angleX: number, dir: Vec3): number {
  const yaw = (angle * Math.PI) / 180, pitch = (angleX * Math.PI) / 180;
  return Math.sin(yaw) * Math.cos(pitch) * dir[0] - Math.sin(pitch) * dir[1] - Math.cos(yaw) * Math.cos(pitch) * dir[2];
}

function distanceSq(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

function groundDistanceSq(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0], dz = a[2] - b[2];
  return dx * dx + dz * dz;
}
