import type { FlightReport, MoveReport, Vec3 } from '@flyffweb/protocol';
import { NO_CEILING, collideMove, overHeight, processUnderCollision } from './collision';
import type { Ground } from './collision';
import { Chs, Mvrf } from './chrState';
import type { ChrParams } from './chrState';
import { ActMsg, AniLoop, Ik3, Mop, Mta, Mti, ObjSta, ObjStaF } from './constants';
import { dot, normalize, vecLength } from './d3dx';
import { flightActMsg, flightStates, flyMove } from './flight';
import type { FlightRide, FlightState } from './flight';
import { collideFly, forcedSet2, halfForcedSet } from './flightCollision';

/**
 * The part of `CMover` the ground rules move: its position, its angle and its speed. Positions are D3D coordinates
 * and the angle FlyFF degrees, as the C++ holds them. `ActionMover` keeps this object and changes it in place, as
 * `CActionMover` changes its `m_pMover`.
 */
export interface MoverBody {
  /**
   * `m_vPos`, floats. The constructor, each step and `forceSet` put a new array here; writing into it in place (as
   * `SetPos` does) is fine, as the rules keep their own copy of the last position.
   */
  pos: Vec3;
  /** `m_fAngle`, always as `CObj::SetAngle` stores it (`wrapAngle`): the `ActionMover` wraps the one it is given. */
  angle: number;
  /** `CMover::GetSpeed( m_pActMover->m_fSpeed )` (`MoverParam.cpp:3248`): how far a run goes in one step. */
  speed: number;
  /**
   * `CMover::IsPlayer()`: only a player takes the falling state (`ActionMoverCollision.cpp:314-317`), swings at its
   * attack speed (`ProcessAniSpeed`) and ends a swing as a player (`_ProcessStateAttack`). Default `false`.
   */
  isPlayer?: boolean;
  /**
   * Piece 7 M5: an `OBJTYPE_FLYING` mover (`propMover.txt`'s `dwFlying` 1, `IsFlyingNPC`): it keeps the ground's states,
   * but runs along its pitch (`AngleToVector( angle, -angleX, speed )`), turns its pitch with TURNMOVE, does not fall
   * and collides as a flier (Decision 6). Default `false`.
   */
  flying?: boolean;
  /**
   * 2026-11-29 (owner, custom: "make looter pets ignore collisions and go thru them"): a pick-up pet's mover (`dwAI`
   * AII_PET, the World's `CAIPet`; buff pets too), which the patched World's `ProcessCollisionGround` no longer tests
   * against the objects (patches/2026-11-29-pet-through-objects.patch, in place of `bColl = TRUE;`). Its move on the
   * ground skips `processCollision`; the land's NOWALK and NOMOVE still stop it, and the height part is unchanged, as
   * on the server. Default `false`: players, monsters, NPCs and raised pets collide.
   */
  throughObjects?: boolean;
  /**
   * 2026-12-07 (monster-fixes): `__JEFF_11_6`'s returning NPC, `pMover->IsNPC() && pMover->GetSpeedFactor() > 1.9F`
   * (`ActionMoverCollision.cpp:332-339`): a monster chasing (factor 2) or going home (2.66) lands where it is, without
   * the slide down a steep face. Its owner (`WorldState`, from the ADD_OBJ's factor and SET_SPEED_FACTOR) sets it.
   * Default `false`.
   */
  returning?: boolean;
}

/** Piece 7 M5: what a flying step gave its owner (`ProcessFlyMove` and `ProcessCollisionFly`). */
export interface FlightStep {
  /** `g_nFlySpeed`, the speed the own flier's HUD shows. */
  speedShown: number;
  /** The move drifted (Neuz's dust). */
  drift: boolean;
  /** Tracking turned the flier (`PostPlayerAngle`). */
  turned: boolean;
  /** The state was empty and the flier stood (`SendPlayerMoved2` for the own one, `ActionMover.cpp:222-230`). */
  stood: boolean;
  /** NOFLY land, or a world without flight: the ride comes off (`UnequipRide`). */
  unequip: boolean;
  /** `HATTR_DIE` land. */
  died: boolean;
}

/** `m_dwMotion = -1` in a `DWORD` (`CMover::Init`, `Mover.cpp:228`, and `ActionForceSet`): no motion yet. */
const NO_MOTION = 0xffffffff;

/**
 * `CObj::SetAngle` (`Source/_Common/Obj.cpp:662-664`): the angle as `m_fAngle` stores it, in 65536 steps a circle:
 * `(float)( (360.0/65536) * ((int)(fAngle*(65536/360.0)) & 65535) )`. The `int` cast truncates toward zero and the
 * mask wraps a negative angle or one of 360 or more into 0..360; the parameter is a `float`.
 */
export function wrapAngle(angle: number): number {
  return Math.fround((360 / 65536) * (Math.trunc(Math.fround(angle) * (65536 / 360)) & 65535));
}

/**
 * The C++ keeps positions, deltas, angles and speeds in `float`s (`D3DXVECTOR3`, `FLOAT`), and over a few seconds
 * that moves a mover measurably differently from doubles (5.9 cm in 10 s at x = 7000). So every store into one of
 * them, and every product, sum or constant on the way, is rounded to a float here. One float operation done in
 * doubles and then rounded gives the float result exactly (a double has more than twice a float's precision);
 * `sinf`/`cosf` are taken as the rounded double `sin`/`cos`, which a C runtime may miss by one unit in rare cases.
 */
const f32 = Math.fround;

/** `D3DXToRadian( degree )`: `(degree) * (D3DX_PI / 180.0f)` with `D3DX_PI` `3.141592654f` (`d3dx9math.h:28-31`). */
const RADIANS_PER_DEGREE = f32(f32(3.141592654) / 180);
const radians = (degrees: number): number => f32(degrees * RADIANS_PER_DEGREE);
/** `D3DXToDegree( radian )`: `(radian) * (180.0f / D3DX_PI)`. */
const DEGREES_PER_RADIAN = f32(180 / f32(3.141592654));

/** `0.005f`, the fall a step adds to `m_vDelta.y` (`ActionMover.cpp:294`). */
const GRAVITY = f32(0.005);
/** `SEC1 * 10` of `IsAttackMode` (`Mover.cpp:9229`): `SEC1` is the client's `PROCESS_COUNT`, 60 (`timer.h:133-141`). */
const ATTACK_MODE_STEPS = 60 * 10;
/** `0.001f`, the height change that takes a mover off the ground (`ActionMover.cpp:284`). */
const MOVED_HEIGHT = f32(0.001);
/** `-0.1f`: falling faster than this takes the falling state (`ActionMoverCollision.cpp:308`). */
const FALLING_SPEED = f32(-0.1);
/** `pPos->y + 1.0f` (`ActionMoverCollision.cpp:292`): the ground is looked for from 1 over the feet down. */
const UNDER_FROM = 1;
/** `1.5f` (:368-382): the head, which a ceiling stops; then `m_vDelta.y = -0.01f`. */
const HEAD_HEIGHT = 1.5;
const CEILING_BOUNCE = f32(-0.01);
/** `__FIX_COLLISION` (:225-232): a slid move longer than `0.15f` a step becomes the mover's delta. */
const FIX_COLLISION_LENGTH = f32(0.15);
/** `__FIX_COLLISION` (`ActionMover.cpp:322-327`): an outside force weaker than this (squared) stops; else it keeps 0.9 of itself. */
const DELTA_E_STOP = f32(0.01);
const DELTA_E_FRICTION = f32(0.9);
/** The knock-back of a forced death: `DoDamageFly( attacker's angle, 145.0f, 0.25f )` (`ActionMoverMsg.cpp:959`). */
const DIE_FLY_ANGLE_Y = 145;
const DIE_FLY_POWER = f32(0.25);
/** The knock-back of a hit: `DoDamageFly( attacker's angle, 145.0f, 0.18f )` (`Neuz/DPClient.cpp:1919`). */
const HIT_FLY_ANGLE_Y = 145;
const HIT_FLY_POWER = f32(0.18);
/** `m_vDelta.y = 0.04f`: the bounce of a knocked-flying mover as it lands (`__BS_FIXED_KNOCKBACK`, `ActionMoverState.cpp:492-496`). */
const LANDING_BOUNCE = f32(0.04);
/** `AF_GENERIC`, what a swing answers on the client: it never rolls the hit, the server does (`ActionMoverMsg.cpp:698-700`). */
const AF_GENERIC = 1;
/** `MAX_ACTMSG` (`Action.h:10`): `CActMsgq` is a ring of 0xff entries, one always empty, so it keeps 254. */
const MELEE_QUEUE_SIZE = 0xff - 1;
/** `pModel->m_nFrameMax * 0.65f` (`ActionMoverState.cpp:614`): the share of its frames a melee skill's motion plays. */
const MELEE_SKILL_CUT = f32(0.65);
/** `pModel->m_nPause = 4` (`ActionMoverState.cpp:656-658`, the client's only): a melee skill's hit holds the model 4 steps. */
const MELEE_SKILL_PAUSE = 4;
/**
 * The groups of states whose states are copied, in `ProcessAction`'s order (`ActionMover.cpp:241-274`); the look and
 * action ones are not.
 */
const STATE_GROUPS: readonly number[] = [
  ObjSta.MOVE_ALL, ObjSta.TURN_ALL, ObjSta.JUMP_ALL, ObjSta.ATK_ALL, ObjSta.DMG_ALL,
  ObjSta.ACTION_ALL, // 2026-12-03 (skill-states): the stun's state (ActionMover.cpp:271-273)
];
/** `OBJSTA_NOT_STAND` (`MoverMsg.h:22`): `OBJSTA_MOVE_ALL & ~OBJSTA_STAND`, which the stun's state compares with. */
const NOT_STAND = 0xfe;
/** The swings of a melee combo, `OBJMSG_ATK1` to `OBJMSG_ATK4`, and their states and motions. */
const SWINGS: ReadonlyMap<number, { state: number; motion: number }> = new Map([
  [ActMsg.ATK1, { state: ObjSta.ATK1, motion: Mti.ATK1 }],
  [ActMsg.ATK2, { state: ObjSta.ATK2, motion: Mti.ATK2 }],
  [ActMsg.ATK3, { state: ObjSta.ATK3, motion: Mti.ATK3 }],
  [ActMsg.ATK4, { state: ObjSta.ATK4, motion: Mti.ATK4 }],
]);
const isSwing = (state: number): boolean =>
  state === ObjSta.ATK1 || state === ObjSta.ATK2 || state === ObjSta.ATK3 || state === ObjSta.ATK4;
/** Piece 7 M2: the states a player plays at its attack speed (`ProcessAniSpeed`, `Mover.cpp:3088-3097`), the shots with the swings. */
const atAttackSpeed = (state: number): boolean =>
  isSwing(state) || state === ObjSta.ATK_MAGIC1 || state === ObjSta.ATK_RANGE1;
/** Piece 7 M2: the states a player plays at its casting speed (`GetCastingAniSpeed`, `Mover.cpp:3098-3102`). */
const atCastingSpeed = (state: number): boolean =>
  state === ObjSta.ATK_CASTING1 || state === ObjSta.ATK_CASTING2 || state === ObjSta.ATK_MAGICSKILL;
/** The cast motions' option (`ActionMoverMsg.cpp:806`, `ActionMoverState.cpp:694`, :709): as they are, no weapon set. */
const CAST_OPTION = Mop.SWDFORCE | Mop.NO_TRANS | Mop.FIXED;
/** `m_nCastingTime = nParam3 * 4` (`ActionMoverMsg.cpp:788`): the server's ticks of 1/15 s in ticks of 1/60. */
const CASTING_TICKS = 4;

/**
 * `MAGICATKMSG` (`Action.h:197-205`): a wand's or a bow's shot another mover's MAGIC_ATTACK or RANGE_ATTACK asked for
 * while it was busy (`m_qMagicAtkMsg.AddTail`, `DPClient.cpp:3849`, :3870); `param2` 0 is the wand's, anything else the
 * bow's, whose `dwItemID` is `param3` (`CMagicAtkMsgq::Process`, `ActionMover.cpp:72-75`).
 */
export interface KeptMagicAttack {
  msg: number;
  targetId: number;
  param2: number;
  param3: number;
  power: number;
  sfxHitId: number;
}

const copy = (v: Vec3): Vec3 => [v[0], v[1], v[2]];
const toFloats = (v: Vec3): Vec3 => [f32(v[0]), f32(v[1]), f32(v[2])];

/**
 * `m_vDelta.x = sinf( fTheta ) * s; m_vDelta.z = -cosf( fTheta ) * s;` in floats, the move of `FMOVE` and `BMOVE`
 * (`ActionMoverState.cpp:212-230`, `:256-257`) and of `PresupposePos` (`ActionMover.cpp:377-387`, whose `sin`/`cos`
 * of a `float` are the float overloads).
 */
function moveDelta(out: Vec3, theta: number, s: number): void {
  out[0] = f32(f32(Math.sin(theta)) * s);
  out[2] = f32(-f32(Math.cos(theta)) * s);
}

/**
 * Piece 7 M5: `AngleToVector( &vDelta, fAngXZ, fAngH, fSpeed )` (`Source/_Common/xUtil3D.h:25-35`) in floats: the move
 * along the yaw `angleXZ` and the pitch `angleH` (a flying NPC passes `-angleX`); also a raised pet's two sides (pets R1).
 */
export function angleToVector(out: Vec3, angleXZ: number, angleH: number, speed: number): void {
  const xz = radians(angleXZ);
  const h = radians(angleH);
  const dist = f32(f32(Math.cos(-h)) * speed);
  out[0] = f32(f32(Math.sin(xz)) * dist);
  out[2] = f32(-f32(Math.cos(xz)) * dist);
  out[1] = f32(-f32(Math.sin(-h)) * speed);
}

/** The `s` of `moveDelta` for a move state: `fSpeed` running, `fSpeed/4.0f` walking, `-fSpeed/5.0f` backward. */
function moveSpeed(moveState: number, walk: boolean, speed: number): number | undefined {
  if (moveState === ObjSta.FMOVE) return walk ? f32(speed / 4) : speed;
  if (moveState === ObjSta.BMOVE) return f32(-speed / 5);
  return undefined;
}

/**
 * `GetDegree` (`Source/_Common/Obj.h:288-304`): the angle from `src` to `dest` on the ground, from the dot product
 * with `VelocityToVec( 0.0f, 1.0f )`, (0, 0, -1): `acosf`, then 360 minus it when x is negative. A swing faces its
 * target by it, and a walk to a point or a mover turns toward it (`moverRules.ts`).
 */
export function getDegree(dest: Vec3, src: Vec3): number {
  const dir = normalize([f32(dest[0] - src[0]), 0, f32(dest[2] - src[2])]);
  const degree = f32(f32(Math.acos(dot([0, 0, -1], dir))) * DEGREES_PER_RADIAN);
  return dir[0] < 0 ? f32(360 - degree) : degree;
}

/**
 * What `CMover::SetMotion` (`Mover.cpp:4821-4902`) reads of a mover to pick the motion set it plays in combat: the
 * item of its active hand (`GetActiveHandItemProp()`: the right hand's, or the bare hand's `II_WEA_HAN_HAND`, IK3_HAND,
 * when it is empty) and who holds it.
 */
export interface MotionHand {
  /** The item's `dwItemKind3` (`Ik3`). */
  kind3: number;
  /** `dwHanded == HD_TWO`. */
  twoHanded: boolean;
  /** `IsDualWeapon()`: a weapon in each hand (a shield is none). */
  dual: boolean;
  /** One of the four master bodies (`bMasterPlayer`, :4853-4856): no dual set, and a yoyo or bow plays +200. */
  master: boolean;
  /** A Psykeeper, or its master or hero: a wand plays `MTI_STAND_11`'s set, not `MTI_STAND_02`'s (:4885-4890). */
  psykeeper: boolean;
}

/**
 * `CMover::SetMotion` (`Source/_Common/Mover.cpp:4822-4902`): the motion whose file a mover plays for the `MTI_*`
 * motion `motion` (`m_dwMotion` keeps the plain one, :4919). With `OBJSTAF_COMBAT` in `stateFlag` and no `MOP_FIXED` in
 * `option`, a player body plays the set of the weapon in its hand: dual weapons +900; a one-handed sword +200, a
 * two-handed one +800; an axe +500, +800 two-handed; a stick +400; a staff `+MTI_STAND_05`; a knuckle +700; a wand
 * `+MTI_STAND_02` (a Psykeeper's `+MTI_STAND_11`); a yoyo `+MTI_STAND_14`; a bow `+MTI_STAND_13`; anything else, the bare
 * hand included, +200. `hand` is null for a mover with no set: a monster or NPC, whose hand is a virtual item
 * (`IK3_VIRTUAL`, none of the cases, and not a player), or a player disguised as another mover (:4845-4851). A player
 * whose item has no row in the catalog is given the bare hand's set (Neuz, with no row, would not change its motion,
 * :4825-4839).
 */
export function motionFor(motion: number, hand: MotionHand | null, stateFlag: number, option = 0): number {
  if ((stateFlag & ObjStaF.COMBAT) === 0 || (option & Mop.FIXED) !== 0 || hand === null) return motion;
  if (hand.dual && !hand.master) return motion + 900;
  switch (hand.kind3) {
    case Ik3.YOYO: return motion + (hand.master ? 200 : Mti.STAND_14);
    case Ik3.BOW: return motion + (hand.master ? 200 : Mti.STAND_13);
    case Ik3.SWD: return motion + (hand.twoHanded ? 800 : 200);
    case Ik3.AXE: return motion + (hand.twoHanded ? 800 : 500);
    case Ik3.WAND: return motion + (hand.psykeeper ? Mti.STAND_11 : Mti.STAND_02);
    case Ik3.CHEERSTICK: return motion + 400;
    case Ik3.STAFF: return motion + Mti.STAND_05;
    case Ik3.KNUCKLEHAMMER: return motion + 700;
    default: return motion + 200;
  }
}

/** An attack kept for later (`ACTMSG`, `Action.h:61-69`): the message and its parameters. */
interface KeptAttack {
  msg: number;
  param1: number;
  param2: number;
  param3: number;
}

/**
 * The skill a mover is using: `m_oaAct == OBJACT_USESKILL` and its `m_nAParam`s, as `CMover::DoUseSkill` sets them once
 * the skill's motion has started (`SetActParam( OBJACT_USESKILL, dwSkill, idFocusObj )` and `m_nAParam[3] = nLevel`,
 * `MoverSkill.cpp:840-846`): the skill's ID (`SI_*`), its target's object ID and the level it is used at.
 */
export interface SkillAct {
  skill: number;
  targetId: number;
  level: number;
}

/**
 * `m_pModel->m_fFrameCurrent` and `m_nFrameMax`: the frame the model's motion is at and how many it has (the `.ani`'s
 * `m_nMaxFrame`, `CModelObject::LoadMotion`).
 */
export interface ModelFrame {
  current: number;
  max: number;
}

/**
 * `CActionMover` on the ground (`Source/_AIInterface/ActionMover*.cpp`): the action messages that change a mover's
 * state, and the step that moves it by that state, 60 times a second. Neuz moves every mover with these rules
 * between the server's messages, so a copy that keeps them moves others as their own clients do.
 *
 * Copied: the messages in `ActMsg` (`ProcessActMsg1`); the states `STAND`, `FMOVE`, `BMOVE`, `SIT`, `LTURN` and
 * `RTURN` (`ProcessState1`), and `SJUMP1` through `SJUMP4`, the jump, fall and landing;
 * `ProcessCollisionGround`, with the collision rules of `collision.ts`; `PresupposePos`; `CMover::ActionForceSet`.
 * Combat (Piece 4): the melee swings `ATK1` to `ATK4` with their hit frames, pause and end (`_ProcessStateAttack`), the
 * attacks kept while busy (`m_qMeleeAtkMsg`), the flinch (`SetDamagedMotion`), the knock-back flight and fall
 * (`OBJSTA_DMG_FLY`, `DMG_DIE`, `DMG_LIVE`, with the outside force `m_vDeltaE`), death, combat mode, and the animation
 * speed (`CMover::ProcessAniSpeed`); and the melee skills (`OBJMSG_MELEESKILL`, `ProcessStateMeleeSkill`), with the skill
 * in use (`skillAct`). The model's side of it (its frame, `IsEndFrame`, `IsAttrHit`) is its owner's, who sets the hooks;
 * `m_nPause` is kept here (`paused`), where both the rules and the model read it.
 * 2026-12-03 (skill-states): the stun (`OBJMSG_STUN`, `OBJSTA_STUN`), and the `MVRF_NOMOVE`, `MVRF_NOATTACK` and
 * `CHS_LOOT` blocks, with the mover's `CHS_*` bits (`chrState`) and `m_dwFlag`'s bans (`flag`) kept here (`chrState.ts`).
 * Left out: flying (`IsFly`, flying NPCs), collecting, the magic skills' casting, and the world's edge
 * (`CWorld::ClipX`/`ClipZ`); `__Y_INTERFACE_VER3` (strafing) and `__X15` are off in Neuz's build. Positions, deltas and
 * speeds are floats (`f32`).
 */
export class ActionMover implements ChrParams {
  /** `m_dwState`: `OBJSTA_*` bits. */
  state = 0;
  /**
   * 2026-12-03 (skill-states): `CMover::m_adjParamAry[ DST_CHRSTATE ]`, the mover's `CHS_*` bits (stunned, invisible,
   * held in place ...), and `m_chgParamAry[ DST_SPEED ]` as a count of the stops that make `GetSpeed` 0 (`chrState.ts`).
   */
  chrState = 0;
  speedStops = 0;
  /** 2026-12-03 (skill-states): `CMover::m_dwFlag`'s bans, `MVRF_NOMOVE`, `MVRF_NOATTACK`, `MVRF_NOUSERITEM` (`Mvrf`). */
  flag = 0;
  /** `m_dwStateFlag`: `OBJSTAF_*` bits. */
  stateFlag = 0;
  /** `CMover::m_dwMotion`: the `MTI_*` motion set last (without the weapon's set: `motionFor`). */
  motion = NO_MOTION;
  /** `CMover::m_dwMotionOption` (`MOP_*`). */
  motionOption = 0;
  /**
   * How many times `SetMotion` has set a motion. Each time the model loads it and starts it from its first frame
   * (`CModelObject::LoadMotion` → `InitAnimate`, `ModelObject.cpp:579`, `Model.h:125-136`), the same motion set again
   * included, so this, not `motion`, tells the model's owner when to start it.
   */
  motionSets = 0;
  /** `m_pModel->m_nLoop` (`ANILOOP_*`), which `CModel::InitAnimate` starts at `ANILOOP_LOOP`. */
  loop: number = AniLoop.LOOP;
  /** `m_nMotionEx`. */
  motionEx = -1;
  /** `m_vDelta`: the movement per step. */
  delta: Vec3 = [0, 0, 0];
  /** `m_vDeltaE`: the outside force, a knock-back's flight; it is added to the delta each step and fades (`ProcessAction`). */
  deltaE: Vec3 = [0, 0, 0];
  /**
   * `CMover::m_fAniSpeed`: how fast the model's motion plays, 1.0 but for a player's swing, which plays at its attack
   * speed (`ProcessAniSpeed`, set at each step and as a swing starts). The model's owner reads it at each frame move.
   */
  aniSpeed = 1;
  /**
   * CUSTOM (pet walk): the animation speed of a mover that walks forward on the ground in walk mode (`OBJSTAF_WALK`),
   * null for the C++'s 1.0. Only the raised pet has one: its models play the same clip for walk and run.
   */
  walkAniSpeed: number | null = null;
  /**
   * `m_pModel->m_nPause`: the steps the model's motion still holds still (`CModel::FrameMove` does nothing while it is
   * above 0, `Model.cpp:15-16`). `pause` sets it; a swing counts it down, a step at a time; a new motion clears it.
   */
  paused = 0;
  /** `m_idTarget`: the mover a swing hits, its object ID; null for `NULL_ID`. */
  targetId: number | null = null;
  /** `m_objidHit`: the mover a swing was started at, which the own character's combo goes on with; null for `NULL_ID`. */
  hitId: number | null = null;
  /**
   * `CMover::m_nAtkCnt` (`Mover.h:584`): 1 as a swing starts (`ActionMoverMsg.cpp:685`), then one more each step
   * (`CMover::Process`, `Mover.cpp:3872-3873`); 0 for a mover that never swung. The client never clears it (its only
   * clearing, in `DoDie`, is the server's: `Mover.cpp:5133-5182`). `isAttackMode` reads it.
   */
  atkCnt = 0;
  /**
   * The skill the mover uses (`m_oaAct == OBJACT_USESKILL` and its `m_nAParam`s), or null (`OBJACT_NONE`): its owner sets
   * it as the skill's motion starts (`CMover::DoUseSkill`), a melee skill's end clears it (`OnActEndMeleeSkill`,
   * `ClearActParam`), and so does the own character's next skill command (`CMD_SetUseSkill`, `MoverMsg.cpp:418`).
   */
  skillAct: SkillAct | null = null;
  /** Piece 7 M5: `CObj::m_fAngX`, the pitch (positive nose down), which `SetAngleX` keeps as it is given. */
  angleX = 0;
  /** Piece 7 M5: `m_fAccPower`, the thrust, and `m_fTurnAngle`, the turn a step of a flier. */
  accPower = 0;
  turnAngle = 0;
  /** Piece 7 M5: `CMover::m_nFuel` (-1 until a ride gives it its `dwFFuelReMax`) and `m_tmAccFuel`, the turbo's. */
  fuel = -1;
  accFuel = 0;
  /** Piece 7 M5: the worn ride's flight columns (`m_dwRideItemIdx`'s prop), and its item id; null on the ground. */
  ride: FlightRide | null = null;
  rideItemId: number | null = null;
  /** Piece 7 M5: what the last flying step gave; null after a step on the ground. */
  flight: FlightStep | null = null;
  /** Piece 7 M5: the world's `fly` (`CWorld::m_bFly`). Its owner, the world, sets it. */
  worldFly: () => boolean = () => true;
  /** Piece 7 M5: `CanCollisionFly`: the own player, or a mover with no destination. The rules set it. */
  canCollideFly: () => boolean = () => true;
  /** Piece 7 M5: the own flier's tracking (Z): the target's yaw and pitch from it, or null. Its owner sets it. */
  tracking: () => { yawTo: number; pitchTo: number } | null = () => null;
  /**
   * 2026-11-30 (fly-follow): CUSTOM, the follow's tracking (social/follow.ts): the angles the own flier turns toward this
   * step, before Z's; null when it does not follow. The world screen sets it at each flight step.
   */
  steerTo: { yawTo: number; pitchTo: number } | null = null;

  /**
   * `m_pModel->IsEndFrame()`: whether the motion has played to its end. No model plays it here, so by default every
   * motion has ended at once (sitting down takes one step); whoever plays the motions can answer from the animation.
   */
  isEndFrame: () => boolean = () => true;
  /**
   * 2026-11-14 (motion window): `IsActiveMover() && g_WndMng.m_pWndWorld->m_bLButtonDown`: the own player's mouse button (or
   * finger) held on the world, which lets a held or looping motion go (`ActionMoverState.cpp:52-60`). False for any other.
   */
  lButtonDown: () => boolean = () => false;
  /**
   * `m_pModel->IsAttrHit()` (`ModelObject.h:280-286`, `CMotion::IsAttrHit`, `Bone.h:162-169`): the hit frame that the
   * model's last frame move went past, as its index in the motion's hit frames, or -1. By default -1: no model, no hits.
   */
  isAttrHit: () => number = () => -1;
  /**
   * Piece 7 M2: `m_pModel->IsAttrQuake()` (`ModelObject.h:304`, `CMotion::IsAttrQuake`, `Bone.h:178-185`): whether
   * the model's last frame move went past a frame marked `MA_QUAKE`. By default false: no model.
   */
  isAttrQuake: () => boolean = () => false;
  /**
   * `m_pModel->m_fFrameCurrent` and `m_nFrameMax` of the motion the rules set, which a melee skill's end reads; null while
   * the motion's file loads (no frame yet, so no end). By default frame 0 of 0: no model, so the motion is over at once,
   * as `isEndFrame` says.
   */
  modelFrame: () => ModelFrame | null = () => ({ current: 0, max: 0 });
  /** `CMover::ClearDest` (`Mover.h:1008`), which `STOP` calls. The destination is not kept here: its owner sets this. */
  clearDest: () => void = () => {};
  /**
   * `CMover::OnActDrop` (`MoverActEvent.cpp:1908-1977`), which `ProcessCollisionGround` calls when the mover starts to
   * fall (`ActionMoverCollision.cpp:306-319`), before the step puts it where it went. Its owner sets this.
   */
  onActDrop: () => void = () => {};
  /** `CMover::OnActEndJump4` (`MoverActEvent.cpp:2089`), which `CAction::OnEndJumpState` calls as a landing ends. */
  onEndJump4: () => void = () => {};
  /**
   * `prj.GetMover( id )` as the rules ask it: the rules of the mover in view with that object ID, or undefined
   * (`IsValidObj` fails). A swing needs its target, and a forced death its attacker. Its owner sets this.
   */
  findMover: (objectId: number) => ActionMover | undefined = () => undefined;
  /**
   * `CMover::m_nHitPoint`, which `IsLive` (`Mover.h:1222`) and the end of a fall (`OBJSTA_DMG_DIE`) read. Its owner sets
   * this; by default 0, so that the dead state alone tells life.
   */
  hitPoint: () => number = () => 0;
  /** DST_JUMPING, added to native jump velocity in thousandths. */
  jumpBonus: () => number = () => 0;
  /**
   * `CMover::GetAttackSpeed()` (`MoverAttack.cpp:159-192`, `params.ts`' `attackSpeed`): a player's. Its owner sets this
   * (the world for another player, from its job, right-hand item, DEX and level; the attack loop for the own one).
   */
  attackSpeed: () => number = () => 1;
  /**
   * `CMover::OnAttackMelee( dwState, pHitObj )` (`MoverActEvent.cpp:1592-1726`), which `_ProcessStateAttack` calls as the
   * model passes a hit frame of a swing (`ActionMoverState.cpp:1080-1090`), while its target (`targetId`) is in view and
   * alive: `hitIndex` is the hit frame's index in the motion's hit frames, `state` the swing's `OBJSTA_ATK*`. Its owner
   * makes the hit (`OnDamage`: the victim's spark, flinch and shake) and pauses the model (`pause`).
   */
  onHit: (hitIndex: number, state: number) => void = () => {};
  /**
   * Called as a swing's motion has played to its end and its state was reset (`_ProcessStateAttack`,
   * `ActionMoverState.cpp:809-814` for a player, `:938-944` for a monster), with the state it ended. The own
   * character's combo (`:815-846`: the next swing, by level, while auto-attacking) is its owner's.
   */
  onAttackEnd: (state: number) => void = () => {};
  /**
   * `CMover::OnMeleeSkill( 0, m_nMotionHitCount )` (`MoverActEvent.cpp:72-164`), which `ProcessStateMeleeSkill` calls as
   * the model passes a hit frame of a melee skill's motion (`ActionMoverState.cpp:651-654`), whatever its target:
   * `hitCount` is the hits of this motion before this one. Its owner makes the skill's hit (from `skillAct`); the model's
   * 4 steps' hold is the rules' own.
   */
  onMeleeSkill: (hitCount: number) => void = () => {};
  /**
   * Piece 7 M2: `CMover::OnAttackMagic()` and `CMover::OnAttackRange()` (`MoverActEvent.cpp:773-880`, :672-767), which
   * `ProcessStateAttackMagic` and `ProcessStateAttackRange` call at a hit frame of the wand's and the bow's shot
   * (`ActionMoverState.cpp:1135-1182`; the bow's only at a target in view and alive). Their owner makes the missile.
   */
  onAttackMagic: () => void = () => {};
  onAttackRange: () => void = () => {};
  /**
   * Piece 7 M2: a player's swing past a quake frame (`pModel->IsAttrQuake()`, `_ProcessStateAttack`,
   * `ActionMoverState.cpp:1040-1078`), tested before its hit frame: its owner throws the yoyo of a yoyo's swing.
   */
  onAttackQuake: () => void = () => {};
  /**
   * Piece 7 M2: `CMover::OnMagicSkill( 0, nCount )` (`MoverActEvent.cpp:475-666`), which `ProcessStateMagicSkill` calls at
   * the shot motion's hit frame with the hits so far, and with 0 for each of Water Ball's later shots (`m_nShootCnt`,
   * `ActionMoverState.cpp:740-747`). Its owner, the world, makes the skill's shot or applies it.
   */
  onMagicSkill: (hitCount: number) => void = () => {};
  /**
   * Piece 7 M2: `GetCastingAniSpeed()` (`MoverAttack.cpp:195-203`): clamp( 1 + DST_SPELL_RATE / 100, 0.1, 2.0 ), which the
   * cast states play at. 1 for a mover whose spell rate is not known (another player's).
   */
  castingSpeed: () => number = () => 1;
  /** Piece 7 M2: the `nSkillCount` of a skill's level (`AddSkillProp`): Water Ball's shots; 0 or less is one. */
  skillCountOf: (skill: number, level: number) => number = () => 0;
  /**
   * Piece 7 M2: the own mover holds a wand or a bow (`GetWeaponItem()`, `IK3_WAND` or `IK3_BOW`): its `OBJMSG_ATK1` to
   * `ATK4` are refused, -2 (`ActionMoverMsg.cpp:608-616`). The attack loop sets it for the own mover; nobody else's.
   */
  rangedHand: () => boolean = () => false;
  /**
   * Piece 7 M2: `CMover::DoAttackMagic` or `DoAttackRange` (`MoverSkill.cpp:3201-3380`) for a kept shot
   * (`CMagicAtkMsgq::Process`, `ActionMover.cpp:59-93`): 1 started, 0 busy, -1 refused. Its owner, the world, sets it.
   */
  doKeptMagicAttack: (kept: KeptMagicAttack) => number = () => -1;
  /** The C runtime's `rand()`, 0 to `RAND_MAX` (32767, MSVC's), for `random( n )` (`xUtil.h:28`): `rand() % n`. */
  rand: () => number = () => Math.floor(Math.random() * 32768);

  /** `m_bGround`: 1 standing on the ground, 2 landed on a face steep enough to slide off. */
  private ground = 0;
  /** `m_bMove`: this step moves in x or z, or an outside force is on. */
  private moved = false;
  /** `m_vDeltaAccu`: the step's movement (`m_vDelta`), which the collision step adds. */
  private deltaAccu: Vec3 = [0, 0, 0];
  /** `m_vPosLast`: where the last step put the mover, a copy of its own (`ActionMover.cpp:192`). */
  private posLast: Vec3 = [0, 0, 0];
  /** `m_qMeleeAtkMsg` (`Action.h:274`): the swings a MELEE_ATTACK asked for while the mover was busy. */
  private readonly keptAttacks: KeptAttack[] = [];
  /** Piece 7 M2: `m_qMagicAtkMsg` (`Action.h:275`): the shots kept while the mover was busy, the same ring of 254. */
  private readonly keptMagic: KeptMagicAttack[] = [];
  /** `m_nMotionHitCount` (`ActionMover.h:92`): the hit frames a melee skill's motion has passed. */
  private motionHitCount = 0;
  /** Piece 7 M2: `m_nCount`, one a step (`ActionMover.cpp:331`), from 0 at a cast's start; `m_nCastingTime`; `m_nShootCnt`. */
  private count = 0;
  private castingTime = 0;
  private shootCount = 0;

  constructor(readonly body: MoverBody) {
    body.pos = toFloats(body.pos);
    body.angle = wrapAngle(body.angle);
  }

  /** Piece 7 M5: the body's position and angle, as `FlightState` names them. */
  get pos(): Vec3 {
    return this.body.pos;
  }
  set pos(v: Vec3) {
    this.body.pos = v;
  }
  get angle(): number {
    return this.body.angle;
  }
  set angle(v: number) {
    this.body.angle = v;
  }

  /** Piece 7 M5: `IsFly()` with a known ride: the flight rules move it. */
  isFlying(): boolean {
    return (this.stateFlag & ObjStaF.FLY) !== 0 && this.ride !== null;
  }

  /** This mover as the flight rules see it; only while it has a ride. */
  private get flier(): FlightState {
    return this as unknown as FlightState;
  }

  /** `CMover::SetMotion`, for the flight rules (`FlightState.playMotion`). */
  playMotion(motion: number, loop: number, option: number): void {
    this.setMotion(motion, loop, option);
  }

  /**
   * Piece 7 M5: `OBJMSG_MODE_FLY` as a worn ride sends it (`MoverEquip.cpp:1823`, `nParam3` 1: no test), in
   * `ProcessActMsg1` (`ActionMoverMsg.cpp:1044-1104`): the flying flag, a fuel of -1 filled from the ride, every state
   * ended, and the ride (`SetRide`). The focus, the camera and the skill bar are the own mover's owner's.
   */
  modeFly(rideItemId: number, ride: FlightRide, fuelMax: number): void {
    this.stateFlag = (this.stateFlag | ObjStaF.FLY) >>> 0;
    if (this.fuel === -1) this.fuel = fuelMax;
    this.clearState();
    this.setRide(rideItemId, ride);
  }

  /**
   * Piece 7 M5: `OBJMSG_MODE_GROUND` from a ride taken off (`nParam3` 1, `ActionMoverMsg2.cpp:271-307`): no flying, no
   * thrust, every state ended, the pitch level and no ride. The fall (`delta.y`) is kept.
   */
  modeGround(): void {
    this.stateFlag = (this.stateFlag & ~(ObjStaF.FLY | ObjStaF.ACC)) >>> 0;
    this.clearState();
    this.angleX = 0;
    this.ride = null;
    this.rideItemId = null;
  }

  /** Piece 7 M5: `CMover::SetRide`: the ride a flier sits on, as an ADD_OBJ of a flier names it. */
  setRide(rideItemId: number, ride: FlightRide): void {
    this.rideItemId = rideItemId;
    this.ride = ride;
  }

  /**
   * Piece 7 M5: `CMover::ActionForceSet2`'s mover part (`MoverParam.cpp:3366-3387`): the position, the angle and the
   * pitch, `ForcedSet2` (refused, keeping the state, when it would flip flying), and the motion. True when `ForcedSet2`
   * took the state, which is when it calls `DefaultSet`.
   */
  forceSet2(r: FlightReport): boolean {
    this.body.pos = toFloats(r.pos);
    this.body.angle = wrapAngle(r.angle);
    this.angleX = f32(r.angleX);
    const took = forcedSet2(this.flier, r, (this.stateFlag & ObjStaF.FLY) !== 0);
    if (took) this.motionEx = r.motionEx;
    this.motion = NO_MOTION;
    this.setMotion(r.motion, r.loop, r.motionOption);
    return took;
  }

  /** Piece 7 M5: `CMover::HalfForceSet`'s mover part (`MoverParam.cpp:3389-3399`): the place, the angles and the move. */
  halfForceSet(r: Pick<FlightReport, 'pos' | 'delta' | 'angle' | 'angleX' | 'accPower' | 'turnAngle'>): void {
    this.body.pos = toFloats(r.pos);
    this.body.angle = wrapAngle(r.angle);
    this.angleX = f32(r.angleX);
    halfForcedSet(this.flier, r as FlightReport);
  }

  /**
   * `CActionMover::SendActMsg` (`ActionMover.cpp:337`) on the ground: true when `ProcessActMsg1` returns 1 (a swing
   * returns `AF_GENERIC`, 1). The parameters are `nParam1` to `nParam3`; where the C++ passes a `CMover*` (the attacker
   * of `DIE`), its object ID.
   */
  sendActMsg(msg: number, ...params: number[]): boolean {
    return this.actMsgError(msg, ...params) === 1;
  }

  /** Piece 7 M2: `SendActMsg`'s own answer, which `DoAttackMagic` and `DoAttackRange` return: 1 started, 0 busy, below 0 refused. */
  actMsgError(msg: number, ...params: number[]): number {
    if (this.stateFlag & ObjStaF.FLY) return this.processActMsg2(msg, params[0] ?? 0, params[1] ?? 0, params[2] ?? 0, params[3] ?? 0);
    return this.processActMsg1(msg, params[0] ?? 0, params[1] ?? 0, params[2] ?? 0);
  }

  /**
   * Piece 7 M5: `ProcessActMsg2` (`ActionMoverMsg2.cpp:30-357`), a flier's messages: MODE_GROUND (`modeGround`), DIE
   * (:223-259), and the rest the flight rules' (`flightActMsg`). Without a known ride nothing is done.
   */
  private processActMsg2(msg: number, param1: number, param2: number, param3: number, param4: number): number {
    if (msg === ActMsg.MODE_GROUND) {
      this.modeGround();
      return 1;
    }
    if (this.ride === null) return 0;
    if (msg === ActMsg.ATK1) return this.swingInAir(param1); // :138-173
    if (msg === ActMsg.ATK_MAGIC1) return this.shotInAir(param1); // :174-203
    if (msg === ActMsg.DIE) {
      flightActMsg(this.flier, ActMsg.STAND);
      this.resetState(ObjSta.TURN_ALL);
      this.setState(ObjSta.DMG_ALL, ObjSta.DEAD);
      this.delta[0] = this.delta[2] = 0;
      this.setMotion(Mti.DIE1, AniLoop.CONT);
      return 1;
    }
    return flightActMsg(this.flier, msg, param1, param2, param3, param4);
  }

  /** Joystick air control: change horizontal travel while preserving the native jump and vertical velocity. */
  steerJump(angle: number | null): boolean {
    const jumping = this.state & ObjSta.JUMP_ALL;
    if (jumping !== ObjSta.SJUMP1 && jumping !== ObjSta.SJUMP2 && jumping !== ObjSta.SJUMP3) return false;
    if ((this.state & (ObjSta.ATK_ALL | ObjSta.DMG_ALL | ObjSta.ACTION_ALL)) || (this.stateFlag & ObjStaF.FLY)) return false;
    const move = angle === null ? ObjSta.STAND : ObjSta.FMOVE;
    const facing = angle === null ? this.body.angle : wrapAngle(angle);
    if ((this.state & ObjSta.MOVE_ALL) === move && (this.state & ObjSta.TURN_ALL) === 0 && this.body.angle === facing) return false;
    this.body.angle = facing;
    this.setState(ObjSta.MOVE_ALL, move);
    this.setState(ObjSta.TURN_ALL, 0);
    if (angle === null) {
      this.delta[0] = this.delta[2] = 0;
    } else {
      moveDelta(this.delta, radians(facing), moveSpeed(move, (this.stateFlag & ObjStaF.WALK) !== 0, f32(this.body.speed))!);
    }
    return true;
  }

  /** Desktop A/D air turns use the ordinary turn states/rate, keeping the jump's existing travel mode. */
  turnJump(direction: number): boolean {
    const jumping = this.state & ObjSta.JUMP_ALL;
    if (jumping !== ObjSta.SJUMP1 && jumping !== ObjSta.SJUMP2 && jumping !== ObjSta.SJUMP3) return false;
    if ((this.state & (ObjSta.ATK_ALL | ObjSta.DMG_ALL | ObjSta.ACTION_ALL)) || (this.stateFlag & ObjStaF.FLY)) return false;
    const turn = direction < 0 ? ObjSta.LTURN : direction > 0 ? ObjSta.RTURN : 0;
    if ((this.state & ObjSta.TURN_ALL) === turn) return false;
    this.setState(ObjSta.TURN_ALL, turn);
    return true;
  }

  /**
   * `CDPClient::OnMeleeAttack` (`Neuz/DPClient.cpp:3802-3815`) on its mover: the swing starts now, or, while the mover is
   * busy (`ProcessActMsg1` answers 0), is kept for the end of its swing (`m_qMeleeAtkMsg.AddTail`, `Action.cpp:230-237`:
   * none past 254). True when it started. The own character's are never kept: the server sends a MELEE_ATTACK to the
   * others only. A message this copy does not take (a monster's special attack) does nothing and is not kept, where it
   * would stand in the way of the rest.
   */
  meleeAttack(msg: number, targetId: number, param2 = 0, param3 = 0): boolean {
    const result = this.processActMsg1(msg, targetId, param2, param3);
    if (result === 0 && SWINGS.has(msg) && this.keptAttacks.length < MELEE_QUEUE_SIZE) {
      this.keptAttacks.push({ msg, param1: targetId, param2, param3 });
    }
    return result > 0;
  }

  /**
   * Piece 7 M2: `m_qMagicAtkMsg.AddTail( ... )` (`DPClient.cpp:3849`, :3870): another mover's shot that `DoAttackMagic` or
   * `DoAttackRange` found it busy for (0), for the end of its attack (`onEndAttackState`). None past 254 (`MAX_ACTMSG`).
   */
  keepMagicAttack(kept: KeptMagicAttack): void {
    if (this.keptMagic.length < MELEE_QUEUE_SIZE) this.keptMagic.push({ ...kept });
  }

  /**
   * `CMover::SetDamagedMotion( pAttacker, dwAtkFlags )` (`Source/_Common/MoverAttack.cpp:2016-2064`) for a blow of a
   * hit frame, whose flags are `AF_GENERIC` on the client (`ActionMoverMsg.cpp:699`): a mover knocked flying is left
   * alone; any other takes the flinch state, and its motion, `MTI_DMG1 + random( 2 )`, unless it jumps, swings or is in
   * an action, which keep their motion with the state. The flying branch (`AF_FLYING`) is the DAMAGE message's, and the
   * hero skills' casting (`__LEGEND`, :2038-2046) needs skills.
   */
  setDamaged(): void {
    if (this.state & ObjSta.DMG_FLY_ALL) return;
    this.resetState(ObjSta.JUMP_ALL);
    this.setState(ObjSta.DMG_ALL, ObjSta.DMG);
    if (this.state & (ObjSta.JUMP_ALL | ObjSta.ATK_ALL)) return;
    if (this.state & ObjSta.ACTION_ALL) return;
    this.motion = NO_MOTION;
    // Piece 7 M5: a flier flinches on its ride (MoverAttack.cpp:2055-2059)
    if (this.stateFlag & ObjStaF.FLY) {
      if (this.ride !== null) this.setMotion(this.ride.motion + Mta.FDMG1, AniLoop.ONE_PLAY, Mop.FIXED | Mop.NO_TRANS);
      return;
    }
    this.setMotion(Mti.DMG1 + (this.rand() % 2), AniLoop.ONE_PLAY);
  }

  /** `pModel->m_nPause = ticks` (`OnAttackMelee`, `MoverActEvent.cpp:1693-1701`): the model holds still for `ticks` steps. */
  pause(ticks: number): void {
    this.paused = ticks;
  }

  /**
   * `if( IsSit() ) ResetState( OBJSTA_MOVE_ALL )`, what a hit does to a sitting mover (`CDPClient::OnDamage`,
   * `Neuz/DPClient.cpp:1789-1790`, and `OnDamageMsgC`, `ActionMoverDmg.cpp:62-63`): its sitting state ends, and with it
   * the sitting flag (`resetState`).
   */
  unsit(): void {
    if (this.stateFlag & ObjStaF.SIT) this.resetState(ObjSta.MOVE_ALL);
  }

  /**
   * The knock-back of a DAMAGE with `AF_FLYING` on its victim, the attacker being in view (`CDPClient::OnDamage`,
   * `Neuz/DPClient.cpp:1910-1921`): unless the state is `OBJSTA_STUN` and nothing else (`GetState() != OBJSTA_STUN`, which
   * nearly always holds), the mover takes `OBJSTA_DMG_FLY` with `MTI_DMGFLY` held on its last frame, and is pushed the
   * way its attacker faces (`attackerAngle`), `DoDamageFly( fAngle, 145.0f, 0.18f )`. True where it was; the attacker's
   * `OBJMSG_STOP`, between the motion and the push in the C++ and with no bearing on either, is the caller's.
   */
  knockFlying(attackerAngle: number): boolean {
    if (this.state === ObjSta.STUN) return false;
    this.setState(ObjSta.DMG_ALL, ObjSta.DMG_FLY);
    this.setMotion(Mti.DMGFLY, AniLoop.CONT);
    this.doDamageFly(attackerAngle, HIT_FLY_ANGLE_Y, HIT_FLY_POWER);
    return true;
  }

  /**
   * A level up's motion (`CDPClient::OnSetLevel`, `Neuz/DPClient.cpp:3349-3350`, and `CMover::SetExperience`,
   * `MoverParam.cpp:1725-1726`): `MTI_LEVELUP`, once and as it is (`ANILOOP_1PLAY`, `MOP_FIXED`), when the state has a
   * standing bit. `IsState` is a bitwise test (`Action.h:307`), so `OBJSTA_SIT` (3) and `OBJSTA_BMOVE` (5) pass it too.
   */
  levelUpMotion(): void {
    if (this.state & (ObjSta.STAND | ObjSta.STAND2)) this.setMotion(Mti.LEVELUP, AniLoop.ONE_PLAY, Mop.FIXED);
  }

  /** `CAction::IsDie()` (`Action.h:310`): in a dead state. */
  isDie(): boolean {
    return (this.state & ObjSta.DIE_ALL) !== 0;
  }

  /**
   * `CMover::IsAttackMode()` (`Mover.cpp:9226-9233`, `__VER >= 9`): fighting, a swing started less than `SEC1 * 10` steps
   * ago (`SEC1` is the client's `PROCESS_COUNT`, 60 steps a second: 10 s, `timer.h:133-141`).
   */
  isAttackMode(): boolean {
    return this.atkCnt !== 0 && this.atkCnt < ATTACK_MODE_STEPS;
  }

  /**
   * One step of `CMover::Process` (`Source/_Common/Mover.cpp:3802-3906`) after `ProcessMove`: `ProcessPreAction`,
   * `ProcessAniSpeed`, `ProcessAction` (the states), `ProcessCollision` (`ProcessCollisionGround`,
   * `ActionMoverCollision.cpp:127-389`: the move against the objects and the land, then the height), then `SetPos`
   * only if there is land there (`GetWorld()->GetLandscape( vPos )`, a `terrainHeight` that is not null); otherwise the
   * mover stays where it was. The model's frame move (`:3862`), between the states and the collision, is its owner's,
   * after this. Where the move ends on no land the height part is skipped (the C++ measures it from no land, then does
   * not place the mover). Every mover on the ground collides alike (`collideMove`), but a pick-up pet goes through the
   * objects (`MoverBody.throughObjects`, 2026-11-29). Without `ground` nothing is in the way and the mover keeps its
   * height, as on a flat floor.
   *
   * `collided` is `ProcessCollision`'s answer where the mover was placed, for `OnActCollision` (`Mover.cpp:3899-3905`):
   * the move met an object (`CWorld::ProcessCollision`, which tests the objects only: steep land slides the mover in
   * the height part and is no collision), or the head a ceiling (:378-382).
   */
  step(ground?: Ground): { collided: boolean } {
    this.flight = null;
    if (this.stateFlag & ObjStaF.FLY) return this.ride === null ? { collided: false } : this.stepFly(ground);
    const pos = toFloats(this.body.pos);
    this.deltaAccu = [0, 0, 0];
    this.processAniSpeed();
    this.processAction(pos);
    this.count++; // m_nCount++, at the end of ProcessAction (ActionMover.cpp:331)
    if (this.atkCnt > 0) this.atkCnt++; // Mover.cpp:3872-3873, after the actions
    if (this.body.flying) return this.collideFlying(pos, ground);
    const dy = this.deltaAccu[1]; // vDelta, the function's own copy of m_vDeltaAccu (:131)
    let collided = false; // fResult
    if (this.moved) {
      const { hit, move } = collideMove(pos, this.deltaAccu, ground, this.body.throughObjects !== true);
      collided = hit;
      // __FIX_COLLISION (:225-232); the height below still goes by vDelta
      if (hit && vecLength(move) > FIX_COLLISION_LENGTH) {
        this.deltaAccu[1] = this.delta[1] = 0;
        this.delta[0] = move[0];
        this.delta[2] = move[2];
      }
    }
    const onLand = (): boolean => ground === undefined || ground.terrainHeight(pos[0], pos[2]) !== null;
    let placed = onLand();
    if (placed) {
      if (this.processHeight(pos, dy, ground)) collided = true;
      placed = onLand(); // a slide may have moved it
    }
    this.posLast = copy(pos);
    if (placed) this.body.pos = pos;
    return { collided: placed && collided };
  }

  /**
   * Piece 7 M5: `OBJMSG_ATK1` in the air (`ActionMoverMsg2.cpp:138-173`): at a target in view and alive, the combat flag,
   * the swing's state and the ride's `MTA_FATK1` once. The own mover's range test (3 m) and its MELEE_ATTACK2 are the
   * attack loop's, which sends ATK1 only in range and the packet when this starts it.
   */
  private swingInAir(targetId: number): number {
    if ((this.state & ObjSta.ATK_ALL) === ObjSta.ATK1) return 0;
    this.hitId = targetId;
    this.targetId = targetId;
    const target = this.findMover(targetId);
    if (target === undefined || target.isDie()) return -2;
    this.stateFlag = (this.stateFlag | ObjStaF.COMBAT) >>> 0;
    this.setState(ObjSta.ATK_ALL, ObjSta.ATK1);
    this.setMotion(this.ride!.motion + Mta.FATK1, AniLoop.ONE_PLAY, Mop.NO_TRANS | Mop.SWDFORCE | Mop.FIXED);
    return 1;
  }

  /** Piece 7 M5: `OBJMSG_ATK_MAGIC1` in the air (:174-203): the wand's shot, standing still in the air to fire it. */
  private shotInAir(targetId: number): number {
    if (this.state & ObjSta.ACTION_ALL) return 0;
    if (this.state & ObjSta.ATK_ALL) return 0;
    if (this.findMover(targetId) === undefined) return -1;
    if (this.state & ObjSta.DMG_ALL) this.resetState(ObjSta.DMG_ALL);
    this.targetId = targetId;
    this.stateFlag = (this.stateFlag | ObjStaF.COMBAT) >>> 0;
    flightActMsg(this.flier, ActMsg.STOP_TURN);
    flightActMsg(this.flier, ActMsg.STAND);
    this.setState(ObjSta.ATK_ALL, ObjSta.ATK_MAGIC1);
    this.setMotion(this.ride!.motion + Mta.FATK1, AniLoop.ONE_PLAY, Mop.NO_TRANS | Mop.SWDFORCE | Mop.FIXED);
    return 1;
  }

  /**
   * Piece 7 M5: `_ProcessStateAttack2` (`ActionMoverState2.cpp:555-600`): the air swing ends with its motion; a paused
   * model counts a step off; one past a hit frame hits its target (`onHit`) and holds 5 steps for a player. The wand's
   * shot is `ProcessStateAttackMagic`, as on the ground.
   */
  private processStateAttack2(): void {
    const atk = this.state & ObjSta.ATK_ALL;
    if (atk === ObjSta.ATK1) {
      if (this.isEndFrame()) this.resetState(ObjSta.ATK_ALL);
      if (this.paused > 0) {
        this.paused--;
        return;
      }
      const hit = this.isAttrHit();
      if (hit < 0) return;
      const target = this.hitId === null ? undefined : this.findMover(this.hitId);
      if (target === undefined || target.isDie()) return;
      this.onHit(hit, ObjSta.ATK1);
      this.paused = this.body.isPlayer ? 5 : 0;
    } else if (atk === ObjSta.ATK_MAGIC1) {
      if (this.isEndFrame()) this.resetState(ObjSta.ATK_ALL);
      if (this.isAttrHit() >= 0) this.onAttackMagic();
    }
  }

  /**
   * Piece 7 M5: a flier's step (`CMover::Process`, `Mover.cpp:3802-3906`): `ProcessAction`'s flying part
   * (`ActionMover.cpp:210-334`: an empty state stands, else `ProcessState2` for the move, turn and look groups, and the
   * hurt states; `ProcessFlyMove` in place of gravity; the outside force), then `ProcessCollisionFly` and `SetPos`.
   * The attack states are Task 11's. Without `ground` the move is added as it is.
   */
  private stepFly(ground: Ground | undefined): { collided: boolean } {
    const s = this.flier;
    this.body.pos = toFloats(this.body.pos);
    this.deltaAccu = [0, 0, 0];
    this.processAniSpeed();
    let stood = false;
    if (this.state === 0) {
      flightActMsg(s, ActMsg.STAND);
      stood = true;
    } else {
      flightStates(s);
      if (this.state & ObjSta.ATK_ALL) this.processStateAttack2();
      // ProcessState2's OBJSTA_DMG: the flinch ends with its motion (ActionMoverState2.cpp:530-533)
      if ((this.state & ObjSta.DMG_ALL) === ObjSta.DMG && this.isEndFrame()) this.resetState(ObjSta.DMG_ALL);
    }
    // m_bGround (ActionMover.cpp:276-285): a move, or a height change since the last step, takes the flier off the ground,
    // so that a landing falls
    const e = this.deltaE;
    this.moved = this.delta[0] !== 0 || this.delta[2] !== 0 || e[0] !== 0 || e[1] !== 0 || e[2] !== 0;
    if (this.delta[1] !== 0 || this.moved) this.ground = 0;
    else if (Math.abs(f32(this.body.pos[1] - this.posLast[1])) > MOVED_HEIGHT) this.ground = 0;
    const moved = flyMove(s, this.steerTo ?? this.tracking());
    this.addOutsideForce();
    this.count++;
    if (this.atkCnt > 0) this.atkCnt++;
    let result = { collided: false, unequip: false, died: false };
    if (ground) {
      result = collideFly(s, this.deltaAccu, ground, this.worldFly(), this.canCollideFly());
    } else {
      const p = this.body.pos;
      for (let i = 0; i < 3; i++) p[i] = f32(p[i]! + this.deltaAccu[i]!);
    }
    this.posLast = copy(this.body.pos);
    this.flight = { ...moved, stood, unequip: result.unequip, died: result.died };
    return { collided: result.collided };
  }

  /**
   * Piece 7 M5: a flying monster's collision (`ProcessCollisionFly`, as `IsFly() || dwFlying == 1` asks,
   * `ActionMover.cpp:176-191`), `pos` being where its step starts.
   */
  private collideFlying(pos: Vec3, ground: Ground | undefined): { collided: boolean } {
    this.body.pos = pos;
    let collided = false;
    if (ground) {
      collided = collideFly(this.flier, this.deltaAccu, ground, this.worldFly(), this.canCollideFly()).collided;
    } else {
      for (let i = 0; i < 3; i++) pos[i] = f32(pos[i]! + this.deltaAccu[i]!);
    }
    this.posLast = copy(this.body.pos);
    return { collided };
  }

  /**
   * `CActionMover::PresupposePos` (`ActionMover.cpp:355-439`): where the mover will be `frames` steps on if its move
   * and turn states stay. Its own float angle turns by 4 and wraps at 360, without `SetAngle`. The world's edge
   * (`ClipX`/`ClipZ`) is left out, and `m_nCorr` is its caller's (`SimMover.nCorr`).
   */
  presuppose(frames: number): { pos: Vec3; delta: Vec3; angle: number } {
    const v = toFloats(this.body.pos);
    let f = f32(this.body.angle);
    const moveState = this.state & ObjSta.MOVE_ALL;
    const turnState = this.state & ObjSta.TURN_ALL;
    const s = moveSpeed(moveState, (this.stateFlag & ObjStaF.WALK) !== 0, f32(this.body.speed));
    const vDelta: Vec3 = [0, f32(this.delta[1]), 0];
    for (let i = 0; i < frames; i++) {
      if (s !== undefined) moveDelta(vDelta, radians(f), s);
      if (turnState === ObjSta.LTURN) {
        f = f32(f + 4);
        if (f > 360) f = f32(f - 360);
      } else if (turnState === ObjSta.RTURN) {
        f = f32(f - 4);
        if (f < 0) f = f32(f + 360);
      }
      v[0] = f32(v[0] + vDelta[0]);
      v[2] = f32(v[2] + vDelta[2]);
    }
    return { pos: v, delta: vDelta, angle: f };
  }

  /**
   * `CMover::ActionForceSet` (`Source/_Common/MoverParam.cpp:3321-3339`): the mover takes a reported move as it is.
   * Its first lines (`m_uRemnantCorrFrm = 0`, `ClearDestPos`, `ClearDestAngle`) and `DefaultSet`'s `m_fCrrSpd = 0`
   * belong to the correction and the destination, which the caller keeps (`moverRules.ts`). True when `ForcedSet`
   * took the state, which is when it calls `DefaultSet`.
   */
  forceSet(m: MoveReport): boolean {
    this.body.pos = toFloats(m.pos);
    this.body.angle = wrapAngle(m.angle);
    // CActionMover::ForcedSet (ActionMoverMsg.cpp:35-60): it does not take a change into or out of flying or sitting
    const from = this.stateFlag;
    const to = m.stateFlag;
    const took = (from & ObjStaF.FLY) === (to & ObjStaF.FLY) && (from & ObjStaF.SIT) === (to & ObjStaF.SIT);
    if (took) {
      this.delta = toFloats(m.delta);
      this.state = m.state >>> 0;
      this.stateFlag = to >>> 0;
      this.motionEx = m.motionEx;
    }
    this.motion = NO_MOTION;
    this.setMotion(m.motion, m.loop, m.motionOption);
    return took;
  }

  /**
   * What `CDPClient::SendPlayerBehavior` (`Neuz/DPClient.cpp:10113`) sends: `GetPos()`, `m_vDelta`, `GetAngle()` and
   * the state. PLAYERMOVED (`SendPlayerMoved`, :10081) sends the same with `presuppose(MAX_CORR_SIZE_45)`'s position,
   * delta and angle in their place.
   */
  report(tick: bigint): MoveReport {
    return {
      pos: copy(this.body.pos), delta: copy(this.delta), angle: this.body.angle, state: this.state,
      stateFlag: this.stateFlag, motion: this.motion, motionEx: this.motionEx, loop: this.loop,
      motionOption: this.motionOption, tick,
    };
  }

  /**
   * `CMover::ProcessAniSpeed` (`Mover.cpp:3084-3145`; its live branch is `__VER < 9`'s, the same): a player swinging or
   * shooting (Piece 7 M2: ATK_MAGIC1, ATK_RANGE1, :3088-3097) plays at its attack speed, any other mover, and a player doing
   * anything else, at 1.0. (The casting states, at `GetCastingAniSpeed`, are skills'.)
   */
  private processAniSpeed(): void {
    const atk = this.state & ObjSta.ATK_ALL;
    this.aniSpeed = !this.body.isPlayer ? 1 : atAttackSpeed(atk) ? this.attackSpeed() : atCastingSpeed(atk) ? this.castingSpeed() : 1;
    if (this.walkAniSpeed !== null && (this.stateFlag & ObjStaF.WALK) !== 0 && (this.state & ObjSta.MOVE_ALL) === ObjSta.FMOVE) {
      this.aniSpeed = this.walkAniSpeed; // CUSTOM (pet walk)
    }
  }

  /** `CActionMover::ProcessAction` (`ActionMover.cpp:210-334`) on the ground; `vPos` is the position the step starts at. */
  private processAction(vPos: Vec3): void {
    this.delta[0] = this.delta[2] = 0;
    if (this.state === 0) {
      this.processActMsg1(ActMsg.STAND, 0, 0, 0);
    } else {
      const speed = f32(this.body.speed);
      for (let i = 0; i < STATE_GROUPS.length; i++) {
        const group = STATE_GROUPS[i]!;
        if (this.state & group) this.processState1(this.state & group, speed);
      }
    }
    const e = this.deltaE;
    this.moved = this.delta[0] !== 0 || this.delta[2] !== 0 || e[0] !== 0 || e[1] !== 0 || e[2] !== 0;
    if (this.delta[1] !== 0 || this.moved) this.ground = 0;
    else if (Math.abs(f32(vPos[1] - this.posLast[1])) > MOVED_HEIGHT) this.ground = 0;
    // gravity, except while vanishing after death, and for a flying monster (bFly, ActionMover.cpp:216-218, :290)
    if (!this.body.flying && (this.state & ObjSta.DMG_ALL) !== ObjSta.DISAPPEAR && this.ground !== 1) {
      this.delta[1] = f32(this.delta[1] - GRAVITY);
      if (this.delta[1] < -0.5) this.delta[1] = -0.5;
    }
    this.addOutsideForce();
  }

  /** The end of `ProcessAction` (:300-327): the outside force joins the delta, the step's move is kept, the force fades. */
  private addOutsideForce(): void {
    const e = this.deltaE;
    if (this.isDie()) e[0] = e[1] = e[2] = 0;
    // the outside force joins the delta (m_vDelta += m_vDeltaE), then fades, unless the mover is knocked flying
    for (let i = 0; i < 3; i++) {
      this.delta[i] = f32(this.delta[i]! + e[i]!);
      this.deltaAccu[i] = f32(this.deltaAccu[i]! + this.delta[i]!);
    }
    if ((this.state & ObjSta.DMG_FLY) === 0) {
      if (dot(e, e) < DELTA_E_STOP) e[0] = e[1] = e[2] = 0;
      for (let i = 0; i < 3; i++) e[i] = f32(e[i]! * DELTA_E_FRICTION);
    }
  }

  /**
   * The height part of `CActionMover::ProcessCollisionGround` (`ActionMoverCollision.cpp:276-388`), `dy` being the
   * step's fall or rise. Coming down, `ProcessUnderCollision` gives the height of the objects and terrain under the
   * mover, and the point a steep face slides it to; going up, the ceiling is `GetOverHeightForPlayer` for a player and
   * `GetOverHeight` for others (`__BOUND_BOX_COLLISION`, :364-373). Falling fast enough calls `onActDrop`. Landing on
   * ships is left out. `__JEFF_11_6`'s returning NPC (a speed factor over 1.9, `MoverBody.returning`, 2026-12-07) lands
   * without the slide (:332-339). True where the head met a ceiling (`fResult = TRUE`, :381).
   */
  private processHeight(pos: Vec3, dy: number, ground: Ground | undefined): boolean {
    if ((this.state & ObjSta.DMG_ALL) === ObjSta.DISAPPEAR) return false;
    if (dy < 0) {
      if (this.ground === 1) return false;
      const slide: Vec3 = [0, 0, 0];
      const height = ground ? processUnderCollision(slide, [pos[0], f32(pos[1] + UNDER_FROM), pos[2]], ground) : pos[1];
      pos[1] = f32(pos[1] + dy);
      let landing = false;
      if ((this.state & ObjSta.JUMP_ALL) === ObjSta.SJUMP3) {
        if (pos[1] < height) landing = true;
      } else if (f32(pos[1] - 0.25) > height) {
        if (dy < FALLING_SPEED) {
          // a player takes the falling state (__SYS_COLLECTING, __BS_FIXED_KNOCKBACK); every mover calls OnActDrop
          if ((this.state & ObjSta.COLLECT) === 0 && this.body.isPlayer && (this.state & ObjSta.DMG_FLY_ALL) === 0) {
            this.setState(ObjSta.JUMP_ALL, ObjSta.SJUMP3);
          }
          this.onActDrop();
        }
      } else {
        landing = true;
      }
      if (landing) {
        if (slide[1] !== 0 && this.body.returning !== true) {
          pos[0] = slide[0];
          pos[1] = slide[1];
          pos[2] = slide[2];
          this.ground = 2;
        } else {
          pos[1] = height;
          this.ground = 1;
        }
        this.delta[1] = 0;
      }
    } else if (dy > 0) {
      const head: Vec3 = [pos[0], f32(pos[1] + HEAD_HEIGHT), pos[2]];
      const ceiling = ground ? overHeight(head, ground, this.body.isPlayer === true) : NO_CEILING;
      pos[1] = f32(pos[1] + dy);
      if (f32(pos[1] + HEAD_HEIGHT) > ceiling) {
        pos[1] = f32(ceiling - HEAD_HEIGHT);
        this.delta[1] = CEILING_BOUNCE;
        return true;
      }
    }
    return false;
  }

  /**
   * 2026-12-03 (skill-states): held where it is, `m_dwFlag & MVRF_NOMOVE` (a stun) or `GetAdjParam( DST_CHRSTATE ) &
   * CHS_LOOT` (Ultimate Defense), which refuse a move, a turn, a jump or a motion and stop a run (`ActionMoverMsg.cpp`,
   * `ActionMoverState.cpp:196-200`).
   */
  private held(): boolean {
    return (this.flag & Mvrf.NOMOVE) !== 0 || (this.chrState & Chs.LOOT) !== 0;
  }

  /** `CActionMover::ProcessActMsg1` (`ActionMoverMsg.cpp:101-1170`) for the messages in `ActMsg`. */
  private processActMsg1(msg: number, param1: number, param2: number, param3: number): number {
    const moveState = this.state & ObjSta.MOVE_ALL;
    switch (msg) {
      case ActMsg.STAND: // :108-134
        if (moveState === ObjSta.FMOVE || moveState === ObjSta.BMOVE) this.stopMove();
        if ((this.state & ObjSta.MOVE_ALL) === ObjSta.STAND) return 0;
        if ((this.state & ObjSta.MOVE_ALL) === ObjSta.PICKUP) return 0;
        if (this.state & ObjSta.JUMP_ALL) return -1;
        if (this.state & ObjSta.ATK_ALL) return -2;
        if (this.state & ObjSta.DMG_ALL) return -3;
        if (this.state & ObjSta.DIE_ALL) return -4;
        if (this.state & ObjSta.ACTION_ALL) return 0;
        this.setState(ObjSta.MOVE_ALL, ObjSta.STAND);
        this.setMotion(Mti.STAND);
        this.stateFlag &= ~ObjStaF.ETC;
        return 1;
      case ActMsg.STOP: // :135-153: 0 whatever it did, to match ControlGround
        if (moveState === ObjSta.FMOVE || moveState === ObjSta.BMOVE) this.stopMove();
        this.clearDest();
        return 0;
      case ActMsg.SITDOWN: // :154-171 (the REQ_USESKILL wait is left out)
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (param3 === 0 && this.isBusy()) return 0;
        this.stateFlag |= ObjStaF.SIT;
        this.processActMsg1(ActMsg.STOP, 0, 0, 0);
        this.setMotion(Mti.SIT, AniLoop.CONT);
        this.setState(ObjSta.MOVE_ALL, ObjSta.SIT);
        return 1;
      case ActMsg.STANDUP: // :172-188
        if ((this.stateFlag & ObjStaF.SIT) === 0) return 0;
        if (param3 === 0 && this.isBusy()) return 0;
        this.setState(ObjSta.MOVE_ALL, ObjSta.SIT); // ends the sitting state, so the flag goes back on
        this.stateFlag |= ObjStaF.SIT;
        this.setMotion(Mti.GETUP, AniLoop.CONT);
        return 1;
      case ActMsg.FORWARD: // :355-380
        if (this.state & ObjSta.JUMP_ALL) return -1;
        if (this.state & ObjSta.ATK_ALL) return -2;
        if (this.inDamage()) return -3;
        if ((this.state & ObjSta.MOVE_ALL) === ObjSta.FMOVE) return 0;
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.held()) return 0; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:364-366)
        this.setState(ObjSta.MOVE_ALL, ObjSta.FMOVE);
        this.setMotion(this.stateFlag & ObjStaF.WALK ? Mti.WALK : Mti.RUN);
        return 1;
      case ActMsg.BACKWARD: // :403-417
        if (this.state & ObjSta.JUMP_ALL) return -1;
        if (this.state & ObjSta.ATK_ALL) return -2;
        if (this.state & ObjSta.DMG_ALL) return -3;
        if (moveState === ObjSta.BMOVE) return 0;
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.state & ObjSta.ACTION_ALL) return 0;
        if (this.held()) return 0; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:410-412)
        this.setState(ObjSta.MOVE_ALL, ObjSta.BMOVE);
        this.setMotion(Mti.WALK);
        return 1;
      case ActMsg.LTURN: // :419-435
      case ActMsg.RTURN: { // :436-452
        const turn = msg === ActMsg.LTURN ? ObjSta.LTURN : ObjSta.RTURN;
        if (this.state & ObjSta.JUMP_ALL) return -1;
        if (this.state & ObjSta.ATK_ALL) return -2;
        if (this.inDamage()) return -3;
        if ((this.state & ObjSta.TURN_ALL) === turn) return 0;
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.state & ObjSta.ACTION_ALL) return 0;
        if (this.held()) return 0; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:429-431, :446-448)
        this.setState(ObjSta.TURN_ALL, turn);
        return 1;
      }
      case ActMsg.TURNMOVE: // :253-274 (SetAngleX is a flying NPC's)
        if (moveState === ObjSta.FMOVE && Math.trunc(this.body.angle) === param1) return 0;
        if (this.held()) return 0; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:255-259)
        if (this.state & ObjSta.DMG_FLY_ALL) return 0;
        if (this.state & ObjSta.ATK_ALL) return -2;
        if (this.inDamage()) return -3;
        this.body.angle = wrapAngle(param1);
        if (this.body.flying) this.angleX = f32(param2); // a flying NPC's pitch (ActionMoverMsg.cpp:270-271)
        this.processActMsg1(ActMsg.STOP_TURN, 0, 0, 0);
        this.processActMsg1(ActMsg.FORWARD, 0, 0, 0);
        return 1;
      case ActMsg.STOP_TURN: // :453-456
        if ((this.state & ObjSta.TURN_ALL) === 0) return 0;
        this.setState(ObjSta.TURN_ALL, 0);
        return 1;
      case ActMsg.STUN: // :227-234, 2026-12-03 (skill-states): stunned in any state, every action banned
        this.setState(ObjSta.ACTION_ALL, ObjSta.STUN);
        this.flag |= Mvrf.NOACTION;
        // `GetState() == OBJSTA_STAND` never holds with OBJSTA_STUN just set: the groggy motion comes with the state's step
        if (this.state === ObjSta.STAND) this.setMotion(Mti.GROGGY, AniLoop.LOOP, Mop.FIXED);
        return 1;
      case ActMsg.JUMP: // ActionMoverMsg.cpp:498-519
        if (this.state & (ObjSta.JUMP_ALL | ObjSta.ATK_ALL | ObjSta.DMG_ALL | ObjSta.ACTION_ALL)) return 0;
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.held()) return 0; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:504-506)
        this.processActMsg1(ActMsg.STOP_TURN, 0, 0, 0);
        this.setState(ObjSta.JUMP_ALL, ObjSta.SJUMP1);
        this.setMotion(Mti.JUMP1, AniLoop.ONE_PLAY);
        return 1;
      case ActMsg.ATK1: // :596-704
      case ActMsg.ATK2:
      case ActMsg.ATK3:
      case ActMsg.ATK4:
        return this.swing(SWINGS.get(msg)!, param1);
      case ActMsg.MELEESKILL: // :736-772
        return this.meleeSkill(param1, param2);
      case ActMsg.MAGICSKILL: // :774-812, Piece 7 M2
      case ActMsg.MAGICCASTING:
        return this.magicSkill(param1, param2, param3);
      case ActMsg.ATK_MAGIC1: // :522-553
        return this.magicShot(param1);
      case ActMsg.ATK_RANGE1: // :555-594
        return this.rangeShot(param1, param2);
      case ActMsg.DIE: // :842-1003
        this.die(param1, param2);
        return 1;
      case ActMsg.RESURRECTION: // :1127-1131, 2026-12-02 (resurrection-confirm): every state ends, and the getting up plays
        this.clearState();
        this.setState(ObjSta.DMG_ALL, ObjSta.RESURRECTION);
        this.setMotion(Mti.ASS_RESURRECTION, AniLoop.ONE_PLAY, Mop.FIXED);
        return 1;
      case ActMsg.MODE_COMBAT: // :1010-1020
        if (this.stateFlag & ObjStaF.COMBAT) return 0;
        if (this.state & (ObjSta.JUMP_ALL | ObjSta.ATK_ALL | ObjSta.DMG_ALL)) return 0;
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.state & ObjSta.ACTION_ALL) return 0;
        this.stateFlag |= ObjStaF.COMBAT;
        this.motion = NO_MOTION; // the same motion again, so that the weapon's set of it is loaded
        this.setMotion(Mti.STAND);
        return 1;
      case ActMsg.MODE_PEACE: // :1021-1031, 2026-11-14 (motion window)
        if ((this.stateFlag & ObjStaF.COMBAT) === 0) return 0;
        if (this.state & (ObjSta.JUMP_ALL | ObjSta.ATK_ALL | ObjSta.DMG_ALL)) return 0;
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.state & ObjSta.ACTION_ALL) return 0;
        this.stateFlag &= ~ObjStaF.COMBAT;
        this.motion = NO_MOTION;
        this.setMotion(Mti.STAND);
        return 1;
      case ActMsg.MOTION: // :1105-1124, 2026-11-14 (motion window); RemoveInvisible is the server's
        if (this.stateFlag & ObjStaF.SIT) return 0;
        if (this.state & (ObjSta.ACTION_ALL | ObjSta.JUMP_ALL | ObjSta.ATK_ALL | ObjSta.DMG_ALL)) return 0;
        if (this.held()) return 0; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:1112-1114)
        this.stateFlag |= ObjStaF.ETC;
        this.motionEx = param1;
        if (param1 !== -1) this.setMotion(param1, param2, Mop.FIXED);
        return 1;
      case ActMsg.MODE_WALK: // :1032-1037
        if (this.stateFlag & ObjStaF.SIT || this.state & ObjSta.ACTION_ALL) return 0;
        if (this.stateFlag & ObjStaF.WALK) return 0;
        this.stateFlag |= ObjStaF.WALK;
        return 1;
      case ActMsg.MODE_RUN: // :1038-1043
        if (this.stateFlag & ObjStaF.SIT || this.state & ObjSta.ACTION_ALL) return 0;
        if ((this.stateFlag & ObjStaF.WALK) === 0) return 0;
        this.stateFlag &= ~ObjStaF.WALK;
        return 1;
      default: // the other messages are not copied: they change nothing
        return 0;
    }
  }

  /**
   * `OBJMSG_ATK1` to `OBJMSG_ATK4` (`ActionMoverMsg.cpp:596-704`) at the mover `targetId`: refused (0) in an action and
   * while swinging, which `OnMeleeAttack` keeps for later; -1 for a target out of view or dead; -3 in a damage state
   * other than a flinch, which the swing ends. Then combat mode, a stop of the turn, standing, the attack speed for a
   * player, the swing's state and motion (`ANILOOP_1PLAY`, `MOP_SWDFORCE | MOP_NO_TRANS`), and the mover turns to the
   * target. The client never rolls the hit (`AF_GENERIC`). The own character with a wand or a bow is refused, -2
   * (`rangedHand`, :608-616; Piece 7 M2). Left out: `NO_ATTACK_MODE`; the steal rule (server);
   * `__XSLOW1018`'s slow blow (not built); and `SetJJim`'s `m_idTargeter`. The swing starts `m_nAtkCnt` (:685).
   */
  private swing(swing: { state: number; motion: number }, targetId: number): number {
    if (this.state & ObjSta.ACTION_ALL) return 0;
    if (this.flag & Mvrf.NOATTACK) return -2; // 2026-12-03 (skill-states): :603-604
    if (this.rangedHand()) return -2; // Piece 7 M2: the own mover with a wand or a bow (:608-616)
    const target = this.findMover(targetId);
    if (target === undefined) return -1;
    this.targetId = targetId;
    if (target.isDie()) return -1;
    if (this.state & ObjSta.ATK_ALL) return 0;
    if (this.stateFlag & ObjStaF.SIT) this.resetState(ObjSta.MOVE_ALL);
    if ((this.state & ObjSta.DMG_ALL) === ObjSta.DMG) this.resetState(ObjSta.DMG_ALL);
    else if (this.state & ObjSta.DMG_ALL) return -3;
    if ((this.stateFlag & ObjStaF.COMBAT) === 0) this.processActMsg1(ActMsg.MODE_COMBAT, 0, 0, 0);
    this.processActMsg1(ActMsg.STOP_TURN, 0, 0, 0);
    this.processActMsg1(ActMsg.STAND, 0, 0, 0);
    if (this.body.isPlayer) this.aniSpeed = this.attackSpeed();
    this.setState(ObjSta.ATK_ALL, swing.state);
    this.setMotion(swing.motion, AniLoop.ONE_PLAY, Mop.SWDFORCE | Mop.NO_TRANS);
    this.body.angle = wrapAngle(getDegree(target.body.pos, this.body.pos));
    this.atkCnt = 1;
    this.hitId = targetId;
    return AF_GENERIC;
  }

  /**
   * Piece 7 M2: `OBJMSG_ATK_MAGIC1` (`ActionMoverMsg.cpp:522-553`), the wand's shot at the mover `targetId`: refused (0)
   * in an action; a sitting mover stands up first; 0 while already attacking; -1 for a target out of view or dead. Then a
   * damage state ends, combat mode, a stop of the turn and standing, the state and `MTI_ATK1` once (no option: the
   * weapon's set makes it the wand's), and `m_nAtkCnt` starts. Left out: `NO_ATTACK_MODE`, the
   * steal rule (server), `SetJJim`; `OnAttackStart` does nothing. It does not face the target: `DoAttackMagic` does.
   */
  private magicShot(targetId: number): number {
    if (this.state & ObjSta.ACTION_ALL) return 0;
    if (this.stateFlag & ObjStaF.SIT) this.resetState(ObjSta.MOVE_ALL);
    if (this.state & ObjSta.ATK_ALL) return 0;
    if (this.flag & Mvrf.NOATTACK) return -1; // 2026-12-03 (skill-states): :528
    const target = this.findMover(targetId);
    if (target === undefined || target.isDie()) return -1;
    if (this.state & ObjSta.DMG_ALL) this.resetState(ObjSta.DMG_ALL);
    if ((this.stateFlag & ObjStaF.COMBAT) === 0) this.processActMsg1(ActMsg.MODE_COMBAT, 0, 0, 0);
    this.processActMsg1(ActMsg.STOP_TURN, 0, 0, 0);
    this.processActMsg1(ActMsg.STAND, 0, 0, 0);
    this.setState(ObjSta.ATK_ALL, ObjSta.ATK_MAGIC1);
    this.setMotion(Mti.ATK1, AniLoop.ONE_PLAY);
    this.atkCnt = 1;
    return 1;
  }

  /**
   * Piece 7 M2: `OBJMSG_ATK_RANGE1` (`ActionMoverMsg.cpp:555-594`), the bow's shot at the mover `targetId` with the motion
   * `motion`: refused (0) in an action; a sitting mover stands up first; 0 while already attacking; -1 for a target out of
   * view or dead. Then `m_idTarget`; a flinch ends, any other damage state refuses it (-1); combat mode; the state and the
   * motion once. No stop of the turn and no standing (:586-587). Left out as for the wand.
   */
  private rangeShot(targetId: number, motion: number): number {
    if (this.state & ObjSta.ACTION_ALL) return 0;
    if (this.flag & Mvrf.NOATTACK) return -1; // 2026-12-03 (skill-states): :558
    if (this.stateFlag & ObjStaF.SIT) this.resetState(ObjSta.MOVE_ALL);
    if (this.state & ObjSta.ATK_ALL) return 0;
    const target = this.findMover(targetId);
    if (target === undefined || target.isDie()) return -1;
    this.targetId = targetId;
    if ((this.state & ObjSta.DMG_ALL) === ObjSta.DMG) this.resetState(ObjSta.DMG_ALL);
    else if (this.state & ObjSta.DMG_ALL) return -1;
    if ((this.stateFlag & ObjStaF.COMBAT) === 0) this.processActMsg1(ActMsg.MODE_COMBAT, 0, 0, 0);
    this.setState(ObjSta.ATK_ALL, ObjSta.ATK_RANGE1);
    this.setMotion(motion, AniLoop.ONE_PLAY);
    this.atkCnt = 1;
    return 1;
  }

  /**
   * `OBJMSG_MELEESKILL` (`ActionMoverMsg.cpp:736-772`, the client's branch) with the skill's motion `motion` at the mover
   * `targetId`: refused (-2) in an action, or at a target out of view (`IsValidObj`); else, as the server's word comes,
   * whatever the mover was doing: `m_dwMotion = -1` and `ClearState`, the melee-skill state alone, and the motion once and
   * as it is (`ANILOOP_1PLAY`, `MOP_SWDFORCE | MOP_NO_TRANS | MOP_FIXED`: no weapon set), its hits counted from 0. It does
   * not face the target: `DoUseSkill` turns the mover first. Left out: the looping motion of two
   * later jobs' skills (`SI_BLD_DOUBLESW_SILENTSTRIKE`, `SI_ACR_YOYO_COUNTER`, read from the skill used before) and the
   * disguise's `MTI_ATK1` (`IK3_TEXT_DISGUISE`, a buff); `OnAttackStart` does nothing.
   */
  private meleeSkill(motion: number, targetId: number): number {
    if (this.state & ObjSta.ACTION_ALL) return -2;
    if (this.flag & Mvrf.NOATTACK) return -2; // 2026-12-03 (skill-states): :739
    if (this.findMover(targetId) === undefined) return -2;
    this.motion = NO_MOTION;
    this.clearState();
    this.setState(ObjSta.ATK_ALL, ObjSta.ATK_MELEESKILL);
    this.setMotion(motion, AniLoop.ONE_PLAY, Mop.SWDFORCE | Mop.NO_TRANS | Mop.FIXED);
    this.motionHitCount = 0;
    return 1;
  }

  /**
   * Piece 7 M2: `OBJMSG_MAGICSKILL` and `OBJMSG_MAGICCASTING` (`ActionMoverMsg.cpp:774-812`) with the motion `motion` at the
   * mover `targetId` and the server's cast time `castingTime`: refused (-2) in an action or at a target out of view (the
   * server's busy rule is its own); else, whatever the mover was doing, `m_dwMotion = -1` and `ClearState`, the cast time
   * in ticks (`* 4`), a cast of some time from a count of 0 (`CASTING1`), none the shot at once (`MAGICSKILL`), the motion
   * once and as it is, its hits counted from 0. The disguise's `MTI_ATK1` is left out.
   */
  private magicSkill(motion: number, targetId: number, castingTime: number): number {
    if (this.state & ObjSta.ACTION_ALL) return -2;
    if (this.flag & Mvrf.NOATTACK) return -2; // 2026-12-03 (skill-states): :778
    if (this.findMover(targetId) === undefined) return -2;
    this.motion = NO_MOTION;
    this.clearState();
    this.castingTime = castingTime * CASTING_TICKS;
    if (this.castingTime > 0) {
      this.count = 0;
      this.setState(ObjSta.ATK_ALL, ObjSta.ATK_CASTING1);
    } else {
      this.setState(ObjSta.ATK_ALL, ObjSta.ATK_MAGICSKILL);
    }
    this.setMotion(motion, AniLoop.ONE_PLAY, CAST_OPTION);
    this.motionHitCount = 0;
    return 1;
  }

  /**
   * `OBJMSG_DIE` (`ActionMoverMsg.cpp:842-1003`, `__BS_DEATH_ACTION` off): `how` is the blow that killed (`OBJMSG_DAMAGE`,
   * `OBJMSG_DAMAGE_FORCE` or 0), `attackerId` the attacker. Sitting ends, every state is cleared, and the mover stops;
   * a forced blow knocks it flying the way its attacker faces (`OBJSTA_DMG_FLY`, `MTI_DMGFLY`); any other lays it dead
   * (`OBJSTA_DEAD`, `MTI_DIE1`), both held on their last frame. The duel and steal bookkeeping (`m_idAttacker`), the
   * buffs (`RemoveInvisible`) and the corpse's count to vanishing (`m_nDeadCnt`) are `CMover`'s and the server's.
   */
  private die(how: number, attackerId: number): void {
    if (this.stateFlag & ObjStaF.SIT) this.resetState(ObjSta.MOVE_ALL);
    this.clearState();
    this.delta[0] = this.delta[2] = 0;
    if (how === ActMsg.DAMAGE_FORCE) {
      this.setState(ObjSta.DMG_ALL, ObjSta.DMG_FLY);
      this.setMotion(Mti.DMGFLY, AniLoop.CONT);
      const attacker = this.findMover(attackerId);
      if (attacker !== undefined) this.doDamageFly(attacker.body.angle, DIE_FLY_ANGLE_Y, DIE_FLY_POWER);
    } else {
      this.setState(ObjSta.DMG_ALL, ObjSta.DEAD);
      this.setMotion(Mti.DIE1, AniLoop.CONT);
    }
  }

  /**
   * `CActionMover::DoDamageFly` (`ActionMover.cpp:446-454`): a push `power` strong, `angleXZ` degrees round on the
   * ground (the attacker's angle) and `angleY` degrees from straight down: up into `m_vDelta.y`, along into the
   * outside force.
   */
  private doDamageFly(angleXZ: number, angleY: number, power: number): void {
    const theta = radians(angleXZ);
    const theta2 = radians(angleY);
    this.delta[1] = f32(this.delta[1] + f32(-f32(Math.cos(theta2)) * power));
    const dist = f32(f32(Math.sin(theta2)) * power);
    this.deltaE[0] = f32(this.deltaE[0] + f32(f32(Math.sin(theta)) * dist));
    this.deltaE[2] = f32(this.deltaE[2] + f32(-f32(Math.cos(theta)) * dist));
  }

  /**
   * `CActionMover::ProcessState1` (`ActionMoverState.cpp:32-587`) for the copied states; `speed` is
   * `GetSpeed( m_fSpeed )`. The angle is read before this step's turn. Drawing (motion blending, the camera quake,
   * the stretching effect) is left out, and so are the random idle motions of a standing mover.
   */
  private processState1(dwState: number, speed: number): void {
    const theta = radians(this.body.angle);
    switch (dwState) {
      case ObjSta.STAND: // :41-89
        if (this.state === ObjSta.STAND) {
          if (this.stateFlag & ObjStaF.ETC) {
            // a custom motion: a one-play one ends by itself; a held or looping one at the own player's click (2026-11-14,
            // the motion window: `IsActiveMover() && m_bLButtonDown`, ActionMoverState.cpp:52-60), at its last frame
            if (this.loop === AniLoop.ONE_PLAY ? this.isEndFrame() : this.lButtonDown() && this.isEndFrame()) this.stateFlag &= ~ObjStaF.ETC;
          } else if (this.isEndFrame()) {
            this.setMotion(Mti.STAND);
          }
        }
        if (this.ground && this.delta[1] <= 0) this.delta[0] = this.delta[2] = 0;
        break;
      case ObjSta.FMOVE: { // :194-241, not flying
        if (this.held()) break; // 2026-12-03 (skill-states): MVRF_NOMOVE, CHS_LOOT (:196-200): no step, no run motion
        const walk = (this.stateFlag & ObjStaF.WALK) !== 0;
        if (this.body.flying) angleToVector(this.delta, this.body.angle, -this.angleX, moveSpeed(ObjSta.FMOVE, walk, speed)!);
        else moveDelta(this.delta, theta, moveSpeed(ObjSta.FMOVE, walk, speed)!);
        if (this.state !== ObjSta.FMOVE) break;
        this.setMotion(walk ? Mti.WALK : Mti.RUN);
        break;
      }
      case ObjSta.BMOVE: // :254-263
        if (this.state & ObjSta.DMG_ALL) break;
        moveDelta(this.delta, theta, moveSpeed(ObjSta.BMOVE, false, speed)!);
        if (this.state !== ObjSta.BMOVE) break;
        this.setMotion(Mti.BACK);
        break;
      case ObjSta.SIT: // :269-301
        if (this.motion === Mti.SIT) {
          if (this.isEndFrame()) this.setMotion(Mti.SITSTAND, AniLoop.LOOP);
        } else if (this.motion === Mti.GETUP) {
          if (this.isEndFrame()) this.resetState(ObjSta.MOVE_ALL);
        } else if (this.motion !== Mti.SITSTAND) {
          this.setMotion(Mti.SITSTAND, AniLoop.LOOP);
        }
        break;
      case ObjSta.LTURN: // :349-352: CObj::AddAngle (Obj.cpp:657)
        if ((this.state & ObjSta.ATK_ALL) === 0) this.body.angle = wrapAngle(this.body.angle + 4);
        break;
      case ObjSta.RTURN: // :353-356
        if ((this.state & ObjSta.ATK_ALL) === 0) this.body.angle = wrapAngle(this.body.angle - 4);
        break;
      case ObjSta.SJUMP1: // ActionMoverState.cpp:370-382
        if (this.flag & Mvrf.NOMOVE) break; // 2026-12-03 (skill-states): :371
        this.setState(ObjSta.JUMP_ALL, ObjSta.SJUMP2);
        this.delta[1] = f32(f32(0.2) + f32(this.jumpBonus() / 1000));
        if ((this.state & ObjSta.COLLECT) === 0) this.setMotion(Mti.JUMP2, AniLoop.CONT);
        break;
      case ObjSta.SJUMP2: // :384-393
        if (this.flag & Mvrf.NOMOVE) break; // 2026-12-03 (skill-states): :382
        if ((this.state & ObjSta.COLLECT) === 0) this.setMotion(Mti.JUMP2, AniLoop.CONT);
        if (this.delta[1] <= 0) {
          this.setState(ObjSta.JUMP_ALL, ObjSta.SJUMP3);
          if ((this.state & ObjSta.COLLECT) === 0) this.setMotion(Mti.JUMP3, AniLoop.CONT);
        }
        break;
      case ObjSta.SJUMP3: // :395-412, falling (OnActLanding only shakes the camera for a boss)
        if (this.flag & Mvrf.NOMOVE) break; // 2026-12-03 (skill-states): :396
        if ((this.state & ObjSta.DMG_ALL) === 0 || (this.state & ObjSta.COLLECT) === 0) this.setMotion(Mti.JUMP3, AniLoop.CONT);
        if (this.ground) {
          this.setState(ObjSta.JUMP_ALL, ObjSta.SJUMP4);
          if (this.state & ObjSta.DMG_ALL) break;
          this.setMotion(Mti.JUMP4, AniLoop.ONE_PLAY);
        }
        break;
      case ObjSta.SJUMP4: // :414-437, landed: the state ends at once, and with it OnActEndJump4 (resetState)
        this.resetState(ObjSta.JUMP_ALL);
        break;
      case ObjSta.ATK1: // :439-444
      case ObjSta.ATK2:
      case ObjSta.ATK3:
      case ObjSta.ATK4:
        this.processStateAttack(dwState);
        break;
      case ObjSta.ATK_MELEESKILL: // :460-462
        this.processStateMeleeSkill();
        break;
      case ObjSta.ATK_CASTING1: // ProcessStateMagicCasting (:686-725), Piece 7 M2: the cast motion over, its loop
        if (this.isEndFrame()) {
          this.setMotion(this.motion + 1, AniLoop.LOOP, CAST_OPTION);
          this.setState(ObjSta.ATK_ALL, ObjSta.ATK_CASTING2);
        }
        break;
      case ObjSta.ATK_CASTING2: // the cast time counted out (the count runs from the cast's start), the shot motion
        if (this.count >= this.castingTime) {
          this.setMotion(this.motion + 1, AniLoop.ONE_PLAY, CAST_OPTION);
          this.setState(ObjSta.ATK_ALL, ObjSta.ATK_MAGICSKILL);
        }
        break;
      case ObjSta.ATK_MAGICSKILL:
        this.processStateMagicSkill();
        break;
      case ObjSta.ATK_MAGIC1: // :452-454, ProcessStateAttackMagic (:1135-1152)
        if (this.isEndFrame()) this.resetState(ObjSta.ATK_ALL);
        if (this.isAttrHit() >= 0) this.onAttackMagic();
        break;
      case ObjSta.ATK_RANGE1: { // :456-458, ProcessStateAttackRange (:1158-1182); MVRF_HITCONT is three monsters'
        if (this.isEndFrame()) this.resetState(ObjSta.ATK_ALL);
        if (this.isAttrHit() < 0) break;
        const target = this.targetId === null ? undefined : this.findMover(this.targetId);
        if (target !== undefined && (!target.isDie() || target.hitPoint() > 0)) this.onAttackRange();
        break;
      }
      case ObjSta.DMG: // :472-477: the flinch ends with its motion
        if (this.isEndFrame()) this.resetState(ObjSta.DMG_ALL);
        break;
      case ObjSta.DMG_FLY: // :478-502
        // 2026-12-03 (skill-states): a stunned mover's flight ends on the ground, it does not lie down (:481-485)
        if (this.ground && this.state & ObjSta.STUN) {
          this.resetState(ObjSta.DMG_FLY);
          break;
        }
        // on the ground with no rise: landed (it is on the ground as it takes off too, but rising)
        if (this.ground && this.delta[1] === 0) {
          this.delta[0] = this.delta[2] = 0;
          this.deltaE[0] = this.delta[0];
          this.deltaE[2] = this.delta[2];
          this.delta[1] = LANDING_BOUNCE;
          this.setState(ObjSta.DMG_ALL, ObjSta.DMG_DIE);
          this.setMotion(Mti.DMGDIE, AniLoop.CONT);
        }
        break;
      case ObjSta.DMG_DIE: // :504-521: down; with HP left it gets up, else it is dead
        this.delta[0] = this.delta[2] = 0;
        if (this.isEndFrame()) {
          if (this.hitPoint() > 0) {
            this.setState(ObjSta.DMG_ALL, ObjSta.DMG_LIVE);
            this.setMotion(Mti.DMGLIVE, AniLoop.ONE_PLAY);
          } else {
            this.setState(ObjSta.DMG_ALL, ObjSta.DEAD);
          }
        }
        break;
      case ObjSta.DMG_LIVE: // :523-530 (MVRF_NOACTION is CMover's)
        if (this.isEndFrame()) {
          this.resetState(ObjSta.DMG_ALL);
          this.resetState(ObjSta.ATK_ALL);
        }
        break;
      case ObjSta.DEAD: // :531-572: the body keeps the last frame; the count to vanishing is the server's, the quake drawing
        if (this.loop !== AniLoop.CONT) this.loop = AniLoop.CONT;
        break;
      case ObjSta.RESURRECTION: // :582-585, 2026-12-02 (resurrection-confirm): up and alive as its motion ends
        if (this.isEndFrame()) this.resetState(ObjSta.DMG_ALL);
        break;
      case ObjSta.STUN: // :327-337, 2026-12-03 (skill-states)
        // the groggy motion again unless it plays (the test against OBJSTA_NOT_STAND, 0xfe, nearly always holds)
        if (this.motion !== Mti.GROGGY && ((this.state & ~ObjSta.ACTION_ALL) >>> 0) !== NOT_STAND) {
          this.setMotion(Mti.GROGGY, AniLoop.LOOP, Mop.FIXED);
        }
        if ((this.chrState & Chs.STUN) === 0) { // CHS_STUN gone (RESETDESTPARAM, SETSTUN 0): the ban and the state end
          this.flag &= ~Mvrf.NOACTION;
          this.resetState(ObjSta.ACTION_ALL);
        }
        break;
    }
  }

  /**
   * `CActionMover::_ProcessStateAttack` (`ActionMoverState.cpp:778-1105`) for a melee swing `dwState`. As its motion has
   * played to its end the state is reset (which may start a kept swing, `resetState`) and `onAttackEnd` told: a player's
   * at :809-814, where the own character's combo follows (its owner's); a monster's at :938-944, after `m_objidHit` is
   * cleared. Then, in the same step, a paused model counts a step off (:953-1031), and an unpaused one is asked for a
   * hit frame (:1080-1090), which `onHit` gets while the target is in view and alive (`IsLive`, `Mover.h:1222`).
   * Drawing is left out: the sparks of a player's pause, and three monsters' charge effects and quakes; a player's quake
   * frame is told to `onAttackQuake` (Piece 7 M2: the yoyo's throw, :1040-1078). Left out too: `MVRF_HITCONT` and `OnAttackMeleeContinue` (three monsters' specials) and `OnEndMeleeAttack` (server AI).
   */
  private processStateAttack(dwState: number): void {
    if (this.isEndFrame()) {
      if (!this.body.isPlayer) this.hitId = null;
      this.resetState(ObjSta.ATK_ALL);
      this.onAttackEnd(dwState);
    }
    if (this.paused > 0) {
      this.paused--;
      return;
    }
    if (this.body.isPlayer && this.isAttrQuake()) this.onAttackQuake();
    const hit = this.isAttrHit();
    if (hit < 0) return;
    const target = this.targetId === null ? undefined : this.findMover(this.targetId);
    if (target !== undefined && (!target.isDie() || target.hitPoint() > 0)) this.onHit(hit, dwState);
  }

  /**
   * `CActionMover::ProcessStateMeleeSkill` (`ActionMoverState.cpp:593-679`) for the skills that are no exception (the
   * Vagrant's): once the model's frame has reached 65% of its frames the state ends (`ResetState( OBJSTA_ATK_ALL )`,
   * :614-619, whose end clears the skill in use); a paused model counts a step off; an unpaused one that passed a hit
   * frame calls `onMeleeSkill` with the hits so far, counts it, and holds 4 steps (`m_nPause = 4`, :651-658). With no
   * frame to tell yet (the file loading) nothing ends. The `m_bEndFrame = TRUE` of the cut is left out: every motion set
   * after it is another one or set with `m_dwMotion = -1` first, so no rule here reads it. Left out with their skills:
   * the two exceptions (`SI_ACR_YOYO_COUNTER`, and `SI_BLD_DOUBLESW_SILENTSTRIKE`'s end and dash), `SI_BIL_KNU_BELIALSMESHING`'s
   * dash, and the shots of a skill with an `nSkillCount` (`m_nShootCnt`, every fourth step, :622-629, :668-676).
   */
  private processStateMeleeSkill(): void {
    const frame = this.modelFrame();
    if (frame !== null && frame.current >= f32(frame.max * MELEE_SKILL_CUT)) {
      this.resetState(ObjSta.ATK_ALL);
      return;
    }
    if (this.paused > 0) {
      this.paused--;
      return;
    }
    if (this.isAttrHit() < 0) return;
    this.onMeleeSkill(this.motionHitCount);
    this.motionHitCount++;
    this.paused = MELEE_SKILL_PAUSE;
  }

  /**
   * Piece 7 M2: `CActionMover::ProcessStateMagicSkill` (`ActionMoverState.cpp:729-771`): at the motion's end the state
   * ends (`ResetState`, whose end clears the skill in use), with no cut and no pause; every 4th step a shot left of Water
   * Ball's is made (`(g_nProcessCnt & 3) == 0`, here the mover's own count); at the hit frame the shot, its hits counted,
   * and a skill of `nSkillCount` shots keeps the others for the later steps. Its leftover shots go with the state (plan,
   * Decisions 13: Neuz keeps them for the next).
   */
  private processStateMagicSkill(): void {
    if (this.isEndFrame()) {
      this.shootCount = 0;
      this.resetState(ObjSta.ATK_ALL);
      return;
    }
    if ((this.count & 3) === 0 && this.shootCount > 0) {
      this.onMagicSkill(0);
      this.shootCount--;
    }
    if (this.isAttrHit() < 0) return;
    this.onMagicSkill(this.motionHitCount);
    this.motionHitCount++;
    const act = this.skillAct;
    if (act === null) return;
    const shots = this.skillCountOf(act.skill, act.level);
    if (shots > 0) this.shootCount = shots - 1;
  }

  /**
   * `CMover::SetMotion` (`Mover.cpp:4817-4977`): false when the same motion with the same option is still playing,
   * loops, or holds its last frame. The weapon's motion set (`motionFor`) changes only the file played, not
   * `m_dwMotion`, and is its drawer's. A motion set loads it into the model, which starts it from its first frame
   * unpaused (`InitAnimate`): `motionSets` counts it and `paused` goes to 0.
   */
  private setMotion(motion: number, loop: number = AniLoop.LOOP, option = 0): boolean {
    if (this.motion === motion && this.motionOption === option) {
      if (loop === AniLoop.LOOP) return false;
      if (!this.isEndFrame()) return false;
      if (loop === AniLoop.CONT) return false;
    }
    this.motion = motion;
    this.motionOption = option;
    this.loop = loop;
    this.motionSets++;
    this.paused = 0;
    return true;
  }

  /** `CAction::SetState` and its `SetMoveState`/`SetTurnState`/`SetJumpState` (`Action.h:292-296`). */
  private setState(group: number, value: number): void {
    this.resetState(group);
    this.state = (this.state | value) >>> 0;
  }

  /**
   * `CAction::ResetState` (`Action.cpp:163-207`): clears the groups in `mask`, a group at a time, in its order, each
   * time all of `mask` (so a group's handler may set bits a later group clears). Ending a sitting state takes the
   * sitting flag off (`OnEndMoveState`, :69-78, before the clearing), ending a landing calls `onEndJump4`
   * (`OnEndJumpState( dw )` with the state as it was, :90-99) and ending a swing may start a kept one
   * (`OnEndAttackState( dw )`); the other `OnEnd*` handlers do nothing.
   */
  private resetState(mask: number): void {
    const was = this.state;
    const clear = (): void => {
      this.state = (this.state & ~mask) >>> 0;
    };
    if (mask & ObjSta.MOVE_ALL) {
      if ((this.state & ObjSta.MOVE_ALL) === ObjSta.SIT) this.stateFlag &= ~ObjStaF.SIT;
      clear();
    }
    if (mask & ObjSta.TURN_ALL) clear();
    if (mask & ObjSta.LOOK_ALL) clear();
    if (mask & ObjSta.JUMP_ALL) {
      clear();
      if ((was & ObjSta.JUMP_ALL) === ObjSta.SJUMP4) this.onEndJump4();
    }
    if (mask & ObjSta.ATK_ALL) {
      clear();
      this.onEndAttackState(was);
    }
    if (mask & ObjSta.DMG_ALL) clear();
    if (mask & ObjSta.ACTION_ALL) clear();
  }

  /**
   * `CAction::ClearState` (`Action.cpp:147-159`): every state ends, the handlers called. Death does it, and a revival
   * (`CDPClient::OnRevival`, `OnRevivalLodestar`, `Neuz/DPClient.cpp:3455`, :3489), after which the next step stands.
   */
  clearState(): void {
    this.resetState(ObjSta.ALL);
    this.state = 0;
  }

  /**
   * `CAction::OnEndAttackState` (`Action.cpp:101-135`) on the client, for the copied states. A melee skill's end is
   * `CMover::OnActEndMeleeSkill` (`MoverActEvent.cpp:2056-2068`): `ClearActParam`, the skill in use gone (`MVRF_SKILL`,
   * which nothing on the client reads, is not kept; the action slot's next skill is the server's). A swing's starts the
   * next kept swing (`ProcessAtkMsg`, `CMeleeAtkMsgq::Process`, `ActionMover.cpp:32-57`): one that starts (above 0) leaves
   * the queue; a busy answer (0) keeps it and stops; one refused (below 0) leaves the queue and the next is tried. The own
   * character keeps none (`meleeAttack`), so its `IsActiveMover()` test is left out.
   */
  private onEndAttackState(was: number): void {
    // OnActEndMeleeSkill and, Piece 7 M2, OnActEndMagicSkill (Action.cpp:128-133, MoverActEvent.cpp:2073-2086): ClearActParam
    if ((was & ObjSta.ATK_ALL) === ObjSta.ATK_MELEESKILL || (was & ObjSta.ATK_ALL) === ObjSta.ATK_MAGICSKILL) {
      this.skillAct = null;
      return;
    }
    if (!atAttackSpeed(was & ObjSta.ATK_ALL)) return; // the swings and, Piece 7 M2, the two shots (Action.cpp:113-118)
    // ProcessAtkMsg (Action.cpp:56-60): the melee queue, and the magic one when the melee one started nothing
    if (!this.processKeptSwings()) this.processKeptShots();
  }

  /** `CMeleeAtkMsgq::Process` (`ActionMover.cpp:32-57`): true where a kept swing started. */
  private processKeptSwings(): boolean {
    for (let kept = this.keptAttacks[0]; kept !== undefined; kept = this.keptAttacks[0]) {
      const result = this.processActMsg1(kept.msg, kept.param1, kept.param2, kept.param3);
      if (result === 0) return false;
      this.keptAttacks.shift();
      if (result > 0) return true;
    }
    return false;
  }

  /**
   * Piece 7 M2: `CMagicAtkMsgq::Process` (`ActionMover.cpp:59-93`): the first kept shot through `DoAttackMagic` or
   * `DoAttackRange` (`doKeptMagicAttack`); started (1) it leaves the queue, busy (0) it stays, refused (-1) it leaves and
   * the next is tried.
   */
  private processKeptShots(): void {
    for (let kept = this.keptMagic[0]; kept !== undefined; kept = this.keptMagic[0]) {
      const result = this.doKeptMagicAttack(kept);
      if (result === 0) return;
      this.keptMagic.shift();
      if (result === 1) return;
    }
  }

  /** The stop that `OBJMSG_STAND` and `OBJMSG_STOP` make of a forward or backward move (:110-122, :138-150). */
  private stopMove(): void {
    this.resetState(ObjSta.MOVE_ALL);
    this.delta[0] = this.delta[2] = 0;
    // a flying NPC also stops rising or diving, and levels (ActionMoverMsg.cpp:115-121, :143-149)
    if (this.body.flying) {
      this.delta[1] = 0;
      this.angleX = 0;
    }
  }

  /** `IsActJump() || IsActAttack() || IsActDamage() || IsAction()`, which keep a mover from sitting down or up. */
  private isBusy(): boolean {
    return (this.state & (ObjSta.JUMP_ALL | ObjSta.ATK_ALL | ObjSta.DMG_ALL | ObjSta.ACTION_ALL)) !== 0;
  }

  /** A command during a hit clears the hit; any other damage state refuses it (e.g. `ActionMoverMsg.cpp:358-361`). */
  private inDamage(): boolean {
    if ((this.state & ObjSta.DMG_ALL) === ObjSta.DMG) {
      this.resetState(ObjSta.DMG_ALL);
      return false;
    }
    return (this.state & ObjSta.DMG_ALL) !== 0;
  }
}
