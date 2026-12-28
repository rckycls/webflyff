// Using skills (spec §3.11, [skills §4]): the own character's skill use (SkillUse) with the attack loop and the world, as
// the world screen steps them: a bar slot's skill walks to the focus and sends USESKILL on arrival, the action slot
// sends its first skill, the server's USESKILL plays the skill's motion and its hits, and its other answers (and their
// absence) end the request. With them, the own numbers' skill messages and CREATESFXOBJ.

import { describe, expect, it, vi } from 'vitest';
import type { WebSkill } from '@flyffweb/formats';
import { MAX_SKILL_JOB, NULL_ID, ShortcutKind } from '@flyffweb/protocol';
import type { MoveReport, Shortcut, SkillSlot, Vec3, WorldMessage } from '@flyffweb/protocol';
import { newVagrantOwn } from '@flyffweb/testkit';
import { ServerClock } from '../src/net/serverClock';
import { AttackLoop } from '../src/world/combat/attackLoop';
import { Focus } from '../src/world/combat/focus';
import { playCombatEvent } from '../src/world/fx/combatEffects';
import type { CombatFxOut } from '../src/world/fx/combatEffects';
import type { EffectRequest } from '../src/world/fx/EffectManager';
import { OwnState } from '../src/world/OwnState';
import type { OwnEvent } from '../src/world/OwnState';
import { terrainGround } from '../src/world/sim/collision';
import type { CollisionObject, Ground } from '../src/world/sim/collision';
import { ActMsg, Belli, Ik3, Mop, Mti, ObjSta } from '../src/world/sim/constants';
import { SkillUse } from '../src/world/skills/skillUse';
import { WorldState } from '../src/world/WorldState';
import type { CombatEvent, Mover } from '../src/world/WorldState';
import { MI_MALE, addedNpc, addedPlayer, webMoverOf } from './helpers/movers';
import { OWN_ID, STARTER_EQUIPMENT, itemProp, ownAdded, ownGameData } from './helpers/ownState';
import { CLEAN_HIT, FLURRY, OVER_CUT, vagrantSkills } from './helpers/skills';
import { TRAFFIC_BUDGET, busiestSecond } from './helpers/traffic';

/** `MI_AIBATT1`, a monster that can be killed. */
const AIBATT = 20;
const MONSTER_ID = 30;
const PLAYER_ID = 50;
const OWN_AT: Vec3 = [100, 0, 100];
/** 5 m east of the own mover, which faces east (angle 90: D3D +x). */
const MONSTER_AT: Vec3 = [105, 0, 100];
/** `TID_RESKILLPOINT_ERROR` and `TID_GAME_BLOCKTARGETING` (`Resource/defineText.h:1239`, :289). */
const RESKILLPOINT_ERROR = 2362;
const BLOCKTARGETING = 671;

/** The motions the fake models play, by `MTI_*`: frames and hit frames (the `.ani`s of [skills §1.6]). */
const MOTIONS = new Map<number, { frames: number; hits: number[] }>([
  [Mti.VAG_ONE_CLEANHIT, { frames: 51, hits: [27] }],
  [Mti.VAG_ONE_BRANDISH, { frames: 61, hits: [7, 23, 39] }],
  [Mti.VAG_ONE_OVERCUTTER, { frames: 51, hits: [23] }],
  // 2026-11-30 (blinkpool): Blinkpool's shot, its dwUseMotion 1066 + 2 with no cast time (MoverSkill.cpp:812-825)
  [1068, { frames: 40, hits: [20] }],
]);
/** Any other motion: 24 frames (a swing at speed 1 ends in 46 steps) and no blow. */
const OTHER_MOTION = { frames: 24, hits: [] as number[] };

/** A shortcut of the skill in slot `index` of `m_aJobSkill`, `data` 1 on an item bar, 2 in the action slot. */
const skillShortcut = (index: number, data: 1 | 2): Shortcut =>
  ({ kind: ShortcutKind.SKILL, id: index, type: 0, index: 0, userId: 0, data, text: '' });

/** A Vagrant's skill slots with Clean Hit, Flurry and Over Cut at these levels, the 42 others empty. */
function skillsAt(cleanHit: number, flurry = 0, overCut = 0): SkillSlot[] {
  const levels = [cleanHit, flurry, overCut];
  return Array.from({ length: MAX_SKILL_JOB }, (_, i) => (i < 3 ? { skill: i + 1, level: levels[i]! } : { skill: NULL_ID, level: 0 }));
}

/** The plane x = `x` from height 0 to 10 and z 90 to 110. */
function wallAt(x: number): CollisionObject {
  const a: Vec3 = [x, 0, 110];
  const b: Vec3 = [x, 10, 110];
  const c: Vec3 = [x, 0, 90];
  const d: Vec3 = [x, 10, 90];
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return { triangles: new Float32Array([a, b, c, b, d, c].flat()), matrix: identity };
}

type Sent =
  | ['destObj', number, number]
  | ['melee', number, number]
  | ['useSkill', number, number, number]
  | ['endSkillQueue']
  | ['doUseSkillPoint', SkillSlot[]]
  | ['behavior']
  | ['getDestObj']
  | ['teleSkill', Vec3];

interface RigOptions {
  /** Piece 7 M3: the item cast's guard (`ItemCast.interrupt`). */
  interruptCast?: () => boolean;
  /** 2026-11-30 (blinkpool): the point under the mouse (`SkillUseWorld.telePoint`); none by default. */
  telePoint?: (own: Mover, range: number) => Vec3 | null;
  /** The own skill slots; Clean Hit and Flurry at 1 by default. */
  skills?: SkillSlot[];
  /** The action slot's shortcuts (TASKBAR's queue); none by default. */
  queue?: Shortcut[];
  /** Where the Aibatt stands; 5 m east by default. */
  monsterAt?: Vec3;
  ground?: Ground;
  /** More rows of the skills catalog than the Vagrant's three. */
  catalog?: WebSkill[];
}

/**
 * The own character (a level 5 Vagrant with the Wooden Sword) facing an Aibatt 5 m east, and another player, in a
 * `WorldState` with the own numbers; the skill use and the attack loop over one fake session, wired as the world screen
 * wires them; fake models that play each motion at 0.5 frames a step (held while paused) with the skills' hit frames;
 * and a rules step as the world screen takes one: the skill use's step, the attack loop's, the world's, the models'.
 * The clock starts at 0 as the skill use is made (`m_SkillTimer` starts) and is at 10 s for the test.
 */
function rig(options: RigOptions = {}) {
  const data = ownGameData({
    movers: new Map([
      [MI_MALE, webMoverOf({ index: MI_MALE, name: 'Male', speed: 0.1, ai: 1, killable: 1 })],
      [AIBATT, webMoverOf({ index: AIBATT, name: 'Aibatt', killable: 1, belligerence: Belli.ACTIVEATTACK })],
    ]),
    skills: new Map([...vagrantSkills(), ...(options.catalog ?? []).map((s): [number, WebSkill] => [s.id, s])]),
    texts: new Map([
      ['TID_RESKILLPOINT_ERROR', { id: 'TID_RESKILLPOINT_ERROR', text: 'There was a problem.', color: 0xffffffff, textId: RESKILLPOINT_ERROR }],
      ['TID_GAME_BLOCKTARGETING', { id: 'TID_GAME_BLOCKTARGETING', text: 'Blocked.', color: 0xffffffff, textId: BLOCKTARGETING }],
    ]),
  });
  const added = {
    ...ownAdded(5, { ...newVagrantOwn(), skills: options.skills ?? skillsAt(1, 1) }), pos: OWN_AT, angle: 90,
    state: ObjSta.STAND,
  };
  const numbers = new OwnState(data, added, STARTER_EQUIPMENT);
  const ground = options.ground ?? terrainGround(() => 0);
  const world = new WorldState(data, new ServerClock(() => 0), ground, numbers);
  world.apply(OWN_ID, { type: 'addMover', mover: added });
  const monsterAt = options.monsterAt ?? MONSTER_AT;
  world.apply(MONSTER_ID, {
    type: 'addMover',
    mover: addedNpc(MONSTER_ID, AIBATT, {}, { pos: monsterAt, angle: 270, state: ObjSta.STAND, belligerence: Belli.ACTIVEATTACK }),
  });
  world.apply(PLAYER_ID, { type: 'addMover', mover: addedPlayer(PLAYER_ID, {}, { pos: [100, 0, 97], angle: 180, state: ObjSta.STAND }) });
  world.takeChanges();
  for (const m of world.movers.values()) m.radius = 0.5;
  numbers.apply({ type: 'taskBar', taskBar: { applets: [], items: [], queue: options.queue ?? [], actionPoint: 50 } }, OWN_ID);
  const own = world.self()!;

  // the models: each motion from frame 0 at its set, 0.5 frames a step at the animation speed, held while paused
  const frames = new Map<Mover, { sets: number; current: number; old: number }>();
  const motionOf = (m: Mover): { frames: number; hits: number[] } => MOTIONS.get(m.act.motion) ?? OTHER_MOTION;
  for (const m of world.movers.values()) {
    const f = { sets: m.act.motionSets, current: 0, old: -1 };
    frames.set(m, f);
    m.act.isEndFrame = () => f.sets === m.act.motionSets && f.current >= motionOf(m).frames - 1;
    m.act.modelFrame = () => ({ current: f.sets === m.act.motionSets ? f.current : 0, max: motionOf(m).frames });
    m.act.isAttrHit = () => {
      const [o, c] = f.sets === m.act.motionSets ? [f.old, f.current] : [-1, 0];
      return motionOf(m).hits.findIndex((h) => Math.trunc(h) === Math.trunc(c) && o < h && h <= c);
    };
  }
  const frameMove = (): void => {
    for (const [m, f] of frames) {
      if (f.sets !== m.act.motionSets) Object.assign(f, { sets: m.act.motionSets, current: 0, old: -1 });
      if (m.act.paused > 0) continue;
      f.old = f.current;
      f.current = Math.min(f.current + 0.5 * m.act.aniSpeed, motionOf(m).frames - 1);
    }
  };

  let now = 0;
  const sent: Sent[] = [];
  const sentAt: number[] = [];
  const controls: boolean[] = []; // 2026-12-22: USESKILL's bControl
  const session = {
    sendDestObj: (targetId: number, range: number) => void sent.push(['destObj', targetId, range]),
    sendMeleeAttack: (message: number, targetId: number) => void sent.push(['melee', message, targetId]),
    sendGetDestObj: () => void sent.push(['getDestObj']),
    sendBehavior: (_m: MoveReport) => void sent.push(['behavior']),
    sendSetTarget: () => {},
    sendUseSkill: (index: number, targetId: number, useType: number, control = false) => {
      sent.push(['useSkill', index, targetId, useType]);
      controls.push(control);
      sentAt.push(now);
    },
    sendEndSkillQueue: () => void sent.push(['endSkillQueue']),
    sendDoUseSkillPoint: (skills: readonly SkillSlot[]) => void sent.push(['doUseSkillPoint', [...skills]]),
    sendMagicAttack: () => {}, sendRangeAttack: () => {}, // Piece 7 M2: the wand's and the bow's shots, not used here
    sendTeleSkill: (pos: Vec3) => void sent.push(['teleSkill', [...pos] as Vec3]), // 2026-11-30 (blinkpool)
  };
  const focus = new Focus(session);
  const skills = new SkillUse(session, focus, () => numbers, () => now, data, {
    tick: () => 1000n, ground: () => ground, ...(options.interruptCast !== undefined ? { interruptCast: options.interruptCast } : {}),
    ...(options.telePoint !== undefined ? { telePoint: options.telePoint } : {}),
  });
  const loop = new AttackLoop(session, focus, world, () => numbers, { tick: () => 1000n }, data.movers, skills);
  skills.attack = loop;
  world.onUseSkill = (casterId, message, started) => skills.onUseSkill(casterId, message, started);
  world.onBlinkpool = (own) => skills.blink(own); // 2026-11-30 (blinkpool), as the world screen wires it
  const texts: string[] = [];
  skills.onText = (id) => texts.push(id);
  // 2026-11-30 (blinkpool): the presses the client refused (Auto Play's skillFailed) and Blinkpool's marks
  const refused: number[] = [];
  skills.onRefused = (index) => void refused.push(index);
  const marks: Vec3[] = [];
  skills.onTeleMark = (pos) => void marks.push([...pos] as Vec3);
  now = 10_000;

  const combat: CombatEvent[] = [];
  const ownEvents: OwnEvent[] = [];
  const take = (): void => {
    const changes = world.takeChanges();
    combat.push(...changes.combat);
    ownEvents.push(...changes.own);
  };
  const step = (): void => {
    loop.step(skills.step(own, (id) => world.movers.get(id)));
    world.step();
    frameMove();
    take();
    now += 1000 / 60;
  };
  const steps = (n: number): void => {
    for (let i = 0; i < n; i++) step();
  };
  /** Steps until `done` holds, at most `limit` steps; fails if it never does. The steps it took. */
  const until = (done: () => boolean, limit = 600): number => {
    for (let i = 0; i < limit; i++) {
      if (done()) return i;
      step();
    }
    throw new Error(`still not done after ${limit} steps`);
  };
  /** A message of the server, about `objectId`, as the world screen applies it. */
  const apply = (objectId: number, message: WorldMessage): void => {
    world.apply(objectId, message);
    skills.onMessage(objectId, message, world.self());
    take();
  };
  /** The server's USESKILL of `casterId`: the skill `skill` (`SI_*`) at `level`, at `targetId`. */
  const useSkill = (casterId: number, skill: number, level: number, targetId: number, useType = 0): void =>
    apply(casterId, { type: 'useSkill', skill, level, targetId, useType, castingTime: 1 });
  /** A tap on the mover `objectId`: pressed and let go before the next step. */
  const tap = (objectId: number): void => {
    loop.onMoverPressed(objectId, now, false);
    loop.onReleased();
  };
  const kinds = (): string[] => sent.map((s) => s.join(' '));
  const skillHits = (): CombatEvent[] => combat.filter((e) => e.kind === 'skillHit');
  return {
    world, own, numbers, skills, loop, focus, sent, sentAt, controls, texts, combat, ownEvents, step, steps, until, apply, useSkill,
    tap, kinds, skillHits, refused, marks, monster: world.movers.get(MONSTER_ID)!, player: world.movers.get(PLAYER_ID)!, now: () => now,
    setNow: (t: number) => {
      now = t;
    },
  };
}

const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe('SkillUse: in the air (Piece 7 M5, MoverMsg.cpp:176)', () => {
  it('no skill in the air', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.own.act.modeFly(5000, { speed: Math.fround(0.0023), turn: Math.fround(0.6), pitch: 1, motion: 31 }, 1200);
    r.skills.useSlot(0);
    r.step();
    expect(r.sent).toEqual([]);
    expect(r.skills.commanding).toBe(false);
  });
});

describe('SkillUse: a bar slot (UseSkillShortCut, CMD_SetUseSkill, ProcessMoveArrival)', () => {
  it('carries bControl for a target chosen to be attacked on the PK channel, and only there (2026-12-22)', () => {
    for (const pk of [true, false]) {
      const r = rig();
      r.loop.pkOn = () => pk;
      r.loop.onMoverPressed(MONSTER_ID, 0, false, true);
      r.loop.onReleased();
      r.skills.useSlot(0);
      r.until(() => r.controls.length > 0);
      expect(r.controls).toEqual([pk]);
    }
  });

  it('walks to an Aibatt 5 m away with PLAYERSETDESTOBJ( target, 2.0 ), sends USESKILL( 0, target, SUT_NORMAL ) on arrival, and plays nothing before the server\'s word', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.step();
    // GetAttackRange( AR_SHORT ) = 2.0 (MoverMsg.cpp:144)
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 2]]);
    expect(r.skills.commanding).toBe(true);
    r.until(() => r.sent.length > 1);
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 2], ['useSkill', 0, MONSTER_ID, 0]]);
    expect(r.skills.pending).toBe(true);
    expect(r.skills.commanding).toBe(false);
    // in range as IsRangeObj says (0.8 * 0.5 + 0.8 * 0.5 + 2.0 = 2.8), and stopped there: ClearDestObj and OBJMSG_STOP
    const d = distance(r.own.act.body.pos, MONSTER_AT);
    expect(d).toBeLessThan(2.8);
    expect(d).toBeGreaterThan(2.6);
    expect(r.own.dest?.targetId ?? null).toBeNull();
    // the client starts no motion of its own (MoverMove.cpp:170-180): it waits for the server
    r.steps(30);
    expect(r.own.act.state & ObjSta.ATK_ALL).toBe(0);
    expect(r.own.act.motion).not.toBe(Mti.VAG_ONE_CLEANHIT);
    expect(r.sent).toHaveLength(2);
    expect(r.skillHits()).toEqual([]);
  });

  it('plays the server\'s USESKILL: Clean Hit\'s motion 1000 as it is (MOP_FIXED), its blow at frame 27 a skillHit, the Aibatt flinching', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.until(() => r.skills.pending);
    r.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID);
    // OnUseSkill: REQ_USESKILL off; DoUseSkill: faced, OBJMSG_MELEESKILL, the skill in use
    expect(r.skills.pending).toBe(false);
    expect(r.own.act.state).toBe(ObjSta.ATK_MELEESKILL);
    expect(r.own.act.motion).toBe(Mti.VAG_ONE_CLEANHIT);
    expect(r.own.act.motionOption).toBe(Mop.SWDFORCE | Mop.NO_TRANS | Mop.FIXED);
    expect(r.own.act.skillAct).toEqual({ skill: CLEAN_HIT.id, targetId: MONSTER_ID, level: 1 });
    expect(r.own.act.body.angle).toBe(90);
    // frame 27 at 0.5 a step: the 54th frame move, which the 55th step reads
    const steps = r.until(() => r.skillHits().length > 0) ;
    expect(steps).toBe(55);
    const hit = r.combat.findIndex((e) => e.kind === 'skillHit');
    // OnMeleeSkill: the caster's flash from its target's side, then the blow (flinch) and the effect (CreateSkillSfx)
    expect(r.combat.slice(hit - 1, hit + 1)).toEqual([
      { kind: 'spark', moverId: OWN_ID, fromId: MONSTER_ID },
      { kind: 'skillHit', casterId: OWN_ID, targetId: MONSTER_ID, skill: CLEAN_HIT.id, landed: true, level: 1 },
    ]);
    expect(r.monster.act.state & ObjSta.DMG_ALL).toBe(ObjSta.DMG);
    expect(r.own.act.paused).toBe(4);
    // the skill's effect: CSfxFixed 1.3 m before the caster and 1 m up, turned by the caster's raw angle (ruling R11)
    const effects: EffectRequest[] = [];
    const out: CombatFxOut = { effect: (e) => void effects.push(e), number: () => {}, flash: () => {}, shake: () => {}, quake: () => {} };
    const fxWorld = {
      movers: r.world.movers, selfId: OWN_ID, gameMaster: false, focusId: MONSTER_ID, itemProps: new Map(), skills: vagrantSkills(),
    };
    playCombatEvent(r.combat[hit]!, fxWorld, out);
    expect(effects).toHaveLength(1);
    expect(effects[0]!.xi).toBe(CLEAN_HIT.sfxHit);
    expect(effects[0]!.sourceAngle).toBe(90);
    expect(effects[0]!.pos[0]).toBeCloseTo(r.own.act.body.pos[0] + 1.3, 4);
    expect(effects[0]!.pos[1]).toBe(1);
  });

  it('Flurry\'s three hit frames give three skillHits, the last before its motion ends at 65%', () => {
    const r = rig();
    r.useSkill(OWN_ID, FLURRY.id, 1, MONSTER_ID);
    r.until(() => (r.own.act.state & ObjSta.ATK_ALL) === 0);
    expect(r.skillHits()).toEqual([1, 2, 3].map(() =>
      ({ kind: 'skillHit', casterId: OWN_ID, targetId: MONSTER_ID, skill: FLURRY.id, landed: true, level: 1 })));
    // OnActEndMeleeSkill: the skill in use goes with the state
    expect(r.own.act.skillAct).toBeNull();
  });

  it('turns the auto-attack on as the server begins the skill (OnUseSkill), which swings once the skill has ended', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.until(() => r.skills.pending);
    expect(r.loop.autoAttack).toBe(false);
    r.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID);
    expect(r.loop.autoAttack).toBe(true);
    // nothing while the skill plays (UseFocusObj refuses an attack action); then the walk in and ATK1
    r.until(() => (r.own.act.state & ObjSta.ATK_ALL) === 0);
    expect(r.kinds()).toEqual([`destObj ${MONSTER_ID} 2`, `useSkill 0 ${MONSTER_ID} 0`]);
    r.until(() => r.sent.some((s) => s[0] === 'melee'));
    expect(r.kinds().slice(2)).toEqual([`destObj ${MONSTER_ID} 0`, `melee ${ActMsg.ATK1} ${MONSTER_ID}`]);
  });

  it('does not turn the auto-attack on with a staff in the hand, nor for a skill the server did not begin', () => {
    const staff = rig();
    staff.numbers.equipped = { weapon: itemProp({ id: 31, kind1: 1, kind2: 2, kind3: Ik3.STAFF, part: 10 }), armour: [] };
    staff.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID);
    expect(staff.own.act.state).toBe(ObjSta.ATK_MELEESKILL);
    expect(staff.loop.autoAttack).toBe(false);
    // a target out of view: DoUseSkill fails (IsInvalidObj), nothing plays, and the request is answered all the same
    const gone = rig();
    gone.tap(MONSTER_ID);
    gone.skills.useSlot(0);
    gone.until(() => gone.skills.pending);
    gone.useSkill(OWN_ID, CLEAN_HIT.id, 1, 999);
    expect(gone.skills.pending).toBe(false);
    expect(gone.own.act.state & ObjSta.ATK_ALL).toBe(0);
    expect(gone.loop.autoAttack).toBe(false);
  });

  it('waits for the server: no swing while the skill walks or its USESKILL waits, whatever the auto-attack', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.tap(MONSTER_ID); // auto-attack on: the walk to swing begins
    r.step();
    expect(r.kinds()).toEqual([`destObj ${MONSTER_ID} 0`]);
    // CMD_SetUseSkill takes over the one command; the object followed is the same, so no new PLAYERSETDESTOBJ
    r.skills.useSlot(0);
    r.until(() => r.skills.pending);
    expect(r.kinds()).toEqual([`destObj ${MONSTER_ID} 0`, `useSkill 0 ${MONSTER_ID} 0`]);
    r.steps(60);
    expect(r.sent).toHaveLength(2);
    // refused: the attack goes on (WndWorld.cpp:8514-8522 no longer hold it)
    r.apply(OWN_ID, { type: 'clearUseSkill' });
    r.until(() => r.sent.some((s) => s[0] === 'melee'));
  });

  it('a skill pressed while swinging is reserved, ends the combo, and goes once the swing is over', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.tap(MONSTER_ID);
    r.until(() => r.sent.some((s) => s[0] === 'melee'));
    expect(r.own.act.state & ObjSta.ATK_ALL).toBe(ObjSta.ATK1);
    r.skills.useSlot(0);
    r.step();
    // refused while attacking: SetNextSkill( dwSkillIdx ), and the branch of Process is the reserved skill's
    expect(r.skills.reserved).toBe(true);
    r.until(() => r.sent.some((s) => s[0] === 'useSkill'));
    // no ATK2 (level 5 would have it): the reserved skill ends the combo (ActionMoverState.cpp:826-828)
    expect(r.kinds()).toEqual([
      `destObj ${MONSTER_ID} 0`, `melee ${ActMsg.ATK1} ${MONSTER_ID}`, `destObj ${MONSTER_ID} 2`, `useSkill 0 ${MONSTER_ID} 0`,
    ]);
    expect(r.skills.reserved).toBe(false);
  });

  it('holds a second use within 1 s of the last on arrival, unless a key was let go (m_SkillTimer, m_SkillTimerStop)', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.until(() => r.skills.pending);
    r.apply(OWN_ID, { type: 'clearUseSkill' });
    // within the second: the arrival drops the command without a USESKILL (MoverMove.cpp:81)
    r.skills.useSlot(0);
    r.steps(3);
    expect(r.kinds()).toEqual([`destObj ${MONSTER_ID} 2`, `useSkill 0 ${MONSTER_ID} 0`, `destObj ${MONSTER_ID} 2`]);
    expect(r.skills.commanding).toBe(false);
    expect(r.skills.pending).toBe(false);
    // a key let go since: at once
    r.skills.keyUp();
    r.skills.useSlot(0);
    r.steps(3);
    expect(r.kinds().slice(3)).toEqual([`destObj ${MONSTER_ID} 2`, `useSkill 0 ${MONSTER_ID} 0`]);
    // a key down again, and the second past: at once too
    r.apply(OWN_ID, { type: 'clearUseSkill' });
    r.skills.keyDown();
    r.setNow(r.sentAt[1]! + 1000);
    r.skills.useSlot(0);
    r.steps(3);
    expect(r.kinds().slice(5)).toEqual([`destObj ${MONSTER_ID} 2`, `useSkill 0 ${MONSTER_ID} 0`]);
  });

  it('sends nothing at a target behind an obstacle, and says TID_GAME_BLOCKTARGETING (IntersectObjLine, MoverMove.cpp:83-92)', () => {
    const r = rig({ monsterAt: [102, 0, 100], ground: { ...terrainGround(() => 0), objectsNear: () => [wallAt(101)] } });
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.steps(3);
    expect(r.kinds()).toEqual([`destObj ${MONSTER_ID} 2`]);
    expect(r.texts).toEqual(['TID_GAME_BLOCKTARGETING']);
    expect(r.skills.commanding).toBe(false);
    expect(r.skills.pending).toBe(false);
    // with the command gone, the next arrival is the default one: the following ends
    expect(r.own.dest?.targetId ?? null).toBeNull();
  });

  it('walks, but sends no USESKILL the server would drop without a word: a skill of level 0 (DPSrvrLux.cpp:74-75)', () => {
    const r = rig({ skills: skillsAt(0) });
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.step();
    expect(r.skills.commanding).toBe(true);
    r.until(() => !r.skills.commanding);
    expect(r.kinds()).toEqual([`destObj ${MONSTER_ID} 2`]);
    expect(r.skills.pending).toBe(false);
    expect(r.own.dest?.targetId ?? null).toBeNull();
    // an empty slot has no skill: no command at all (CMD_SetUseSkill finds no property)
    r.skills.useSlot(3);
    r.step();
    expect(r.sent).toHaveLength(1);
    // and a slot outside m_aJobSkill is never taken
    r.skills.useSlot(MAX_SKILL_JOB);
    r.step();
    expect(r.sent).toHaveLength(1);
  });

  it('uses no skill with no target (EXT_MELEEATK needs one), nor at a dead one', () => {
    const r = rig();
    r.skills.useSlot(0);
    r.steps(5);
    expect(r.sent).toEqual([]);
    expect(r.skills.commanding).toBe(false);
    r.tap(MONSTER_ID);
    r.apply(MONSTER_ID, { type: 'moverDeath', message: 0, attackerId: PLAYER_ID });
    r.skills.useSlot(0);
    r.steps(5);
    expect(r.sent).toEqual([]);
  });

  it('a move key drops the skill\'s command (ClearCmd, WndWorldControlPlayer.cpp:399): the arrival is the default one', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.step();
    expect(r.skills.commanding).toBe(true);
    r.loop.stop('move');
    expect(r.skills.commanding).toBe(false);
    // the following stays (ClearCmd leaves the destination): the mover still comes in range, and stops there
    r.until(() => r.own.dest?.targetId == null);
    r.steps(30);
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 2]]);
    expect(r.skills.pending).toBe(false);
  });

  it('uses a job skill shortcut of the bar or the applet row (ObjectExecutor), not a party skill nor another shortcut', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    // m_dwType 2: a troupe's skill (WndManager.cpp:2782-2875), not Piece 4's
    r.skills.useShortcut({ ...skillShortcut(0, 1), type: 2 });
    // an applet (APP_STATUS), which the task bar runs itself
    r.skills.useShortcut({ kind: ShortcutKind.APPLET, id: 0, type: 0, index: 0, userId: 0, data: 0, text: '' });
    r.steps(3);
    expect(r.sent).toEqual([]);
    // m_dwType 0, the job skill in slot 0 of m_aJobSkill: UseSkillShortCut( 0, 0 )
    r.skills.useShortcut(skillShortcut(0, 1));
    r.step();
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 2]]);
    expect(r.skills.commanding).toBe(true);
  });

  it('a type-2 shortcut goes to onPartySkill, one call per tap', () => {
    const r = rig();
    const party: number[] = [];
    r.skills.onPartySkill = (skill) => party.push(skill);
    // m_dwType 2, m_dwId the troupe skill (WndManager.cpp:2782-2875): Linked Attack
    r.skills.useShortcut({ ...skillShortcut(5, 1), type: 2 });
    expect(party).toEqual([5]);
    r.steps(3);
    // nothing queued for the job skills, and no second call from the steps
    expect(party).toEqual([5]);
    expect(r.sent).toEqual([]);
    r.skills.useShortcut({ ...skillShortcut(8, 1), type: 2 });
    expect(party).toEqual([5, 8]);
  });
});

describe('SkillUse: the answer to USESKILL (OnUseSkill, OnClearUseSkill, the 2 s guard)', () => {
  it('CLEAR_USESKILL clears the request; another mover\'s does not', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.until(() => r.skills.pending);
    r.apply(PLAYER_ID, { type: 'clearUseSkill' });
    expect(r.skills.pending).toBe(true);
    r.apply(OWN_ID, { type: 'clearUseSkill' });
    expect(r.skills.pending).toBe(false);
    expect(r.own.act.state & ObjSta.ATK_ALL).toBe(0);
  });

  it('no answer for 2000 ms clears the request, which can then be made again', () => {
    const r = rig();
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.until(() => r.skills.pending);
    const at = r.sentAt[0]!;
    r.setNow(at + 1999);
    r.step();
    expect(r.skills.pending).toBe(true);
    r.setNow(at + 2000);
    r.step();
    expect(r.skills.pending).toBe(false);
    r.skills.useSlot(0);
    r.steps(3);
    expect(r.kinds().slice(-1)).toEqual([`useSkill 0 ${MONSTER_ID} 0`]);
  });
});

describe('SkillUse: the action slot (UseSkillQueue, ENDSKILLQUEUE)', () => {
  it('sends the first skill with SUT_QUEUESTART, runs once the server begins it, and ENDSKILLQUEUE ends it', () => {
    const r = rig({ queue: [skillShortcut(0, 2), skillShortcut(1, 2)] });
    r.tap(MONSTER_ID);
    r.skills.useActionSlot();
    r.step();
    // CWndWorld::UseSkill reserves it, Process takes it at once: m_nExecute 1, the walk; UseSkillToFocusObj's auto-attack
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 2]]);
    expect(r.skills.execute).toBe(1);
    expect(r.skills.reserved).toBe(false);
    expect(r.loop.autoAttack).toBe(true);
    r.until(() => r.skills.pending);
    expect(r.sent.slice(1)).toEqual([['useSkill', 0, MONSTER_ID, 1]]);
    // ENDSKILLQUEUE while the request waits is not taken (OnCancelSkill, WndTaskBar.cpp:2440-2441)
    r.apply(OWN_ID, { type: 'endSkillQueue' });
    expect(r.skills.execute).toBe(1);
    r.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID, 1);
    expect(r.skills.execute).toBe(2);
    expect(r.own.act.state).toBe(ObjSta.ATK_MELEESKILL);
    // the server's chain: SETACTIONPOINT, then the next skill's USESKILL (SUT_QUEUEING), then ENDSKILLQUEUE
    r.until(() => (r.own.act.state & ObjSta.ATK_ALL) === 0);
    r.apply(NULL_ID, { type: 'setActionPoint', actionPoint: 44 });
    expect(r.numbers.taskBar?.actionPoint).toBe(44);
    r.useSkill(OWN_ID, FLURRY.id, 1, MONSTER_ID, 2);
    expect(r.own.act.motion).toBe(Mti.VAG_ONE_BRANDISH);
    expect(r.skills.execute).toBe(2);
    r.apply(OWN_ID, { type: 'endSkillQueue' });
    expect(r.skills.execute).toBe(0);
    // the client sent nothing of the chain itself
    expect(r.sent.filter((s) => s[0] === 'useSkill')).toHaveLength(1);
  });

  it('a press in the world while the chain runs sends ENDSKILLQUEUE: on the ground or on a mover, not a double click\'s second', () => {
    const r = rig({ queue: [skillShortcut(0, 2)] });
    r.tap(MONSTER_ID);
    r.loop.onGroundPressed(false);
    expect(r.sent).toEqual([]); // idle: nothing to stop
    r.tap(MONSTER_ID);
    r.skills.useActionSlot();
    r.until(() => r.skills.pending);
    r.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID, 1);
    const before = r.sent.length;
    r.loop.onGroundPressed(false);
    expect(r.sent.slice(before)).toEqual([['endSkillQueue']]);
    r.loop.onGroundPressed(true);
    r.loop.onMoverPressed(MONSTER_ID, r.now(), true);
    expect(r.sent).toHaveLength(before + 1);
    r.loop.onMoverPressed(MONSTER_ID, r.now(), false);
    r.loop.onReleased();
    expect(r.sent.slice(before)).toEqual([['endSkillQueue'], ['endSkillQueue']]);
    // the server answers: the chain is over, and a press stops nothing more
    r.apply(OWN_ID, { type: 'endSkillQueue' });
    r.loop.onGroundPressed(false);
    expect(r.sent).toHaveLength(before + 2);
  });

  it('a bar slot does nothing while the action slot runs, and an empty action slot only drops the reservation', () => {
    const r = rig({ queue: [skillShortcut(0, 2)] });
    r.tap(MONSTER_ID);
    r.skills.useActionSlot();
    r.until(() => r.skills.pending);
    r.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID, 1);
    r.until(() => (r.own.act.state & ObjSta.ATK_ALL) === 0);
    // m_nExecute is 2 until the server's ENDSKILLQUEUE: UseSkillShortCut does nothing (WndManager.cpp:6832); the
    // auto-attack the action slot turned on may walk and swing meanwhile
    const before = r.sent.length;
    r.skills.useSlot(0);
    r.step();
    expect(r.skills.commanding).toBe(false);
    expect(r.sent.slice(before).some((s) => s[0] === 'useSkill' || (s[0] === 'destObj' && s[2] === 2))).toBe(false);
    const empty = rig();
    empty.tap(MONSTER_ID);
    empty.skills.useActionSlot();
    empty.step();
    expect(empty.sent).toEqual([]);
    expect(empty.skills.reserved).toBe(false);
    expect(empty.skills.execute).toBe(0);
  });

  it('ENDSKILLQUEUE during the walk to the target ends it (OnCancelSkill: ClearDestObj), and no USESKILL goes', () => {
    const r = rig({ queue: [skillShortcut(0, 2)] });
    r.tap(MONSTER_ID);
    r.skills.useActionSlot();
    r.step();
    expect(r.skills.execute).toBe(1);
    expect(r.own.dest?.targetId).toBe(MONSTER_ID);
    expect(r.skills.pending).toBe(false);
    r.apply(OWN_ID, { type: 'endSkillQueue' });
    expect(r.skills.execute).toBe(0);
    // the following is over: no arrival comes (the controls' STAND stops the run, ControlGround with no destination)
    expect(r.own.dest?.targetId ?? null).toBeNull();
    r.steps(120);
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 2]]);
  });

  it('a queue start answered after the 2 s guard runs the action slot all the same, so a press can stop its chain', () => {
    const r = rig({ queue: [skillShortcut(0, 2)] });
    r.tap(MONSTER_ID);
    r.skills.useActionSlot();
    r.until(() => r.skills.pending);
    r.setNow(r.sentAt[0]! + 2000);
    r.step();
    expect([r.skills.pending, r.skills.execute]).toEqual([false, 0]);
    // the server's answer comes late: the guard's m_nExecute = 0 is repaired, the server running the chain
    r.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID, 1);
    expect(r.own.act.state).toBe(ObjSta.ATK_MELEESKILL);
    expect(r.skills.execute).toBe(2);
    const before = r.sent.length;
    r.loop.onGroundPressed(false);
    expect(r.sent.slice(before)).toEqual([['endSkillQueue']]);
    // a bar slot's late answer (SUT_NORMAL) is no chain: the action slot stays idle
    const bar = rig();
    bar.tap(MONSTER_ID);
    bar.skills.useSlot(0);
    bar.until(() => bar.skills.pending);
    bar.setNow(bar.sentAt[0]! + 2000);
    bar.step();
    bar.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID, 0);
    expect(bar.own.act.state).toBe(ObjSta.ATK_MELEESKILL);
    expect(bar.skills.execute).toBe(0);
  });

  it('2026-12-09: the target gone from view stops the chain where it is, sending nothing (CWndTaskBar::Process, :2313-2320)', () => {
    // during the walk to it: the action slot is idle and the walk stops
    const walk = rig({ queue: [skillShortcut(0, 2), skillShortcut(1, 2)] });
    walk.tap(MONSTER_ID);
    walk.skills.useActionSlot();
    walk.step();
    expect(walk.skills.execute).toBe(1);
    walk.world.apply(MONSTER_ID, { type: 'delObj' });
    walk.step();
    expect(walk.skills.execute).toBe(0);
    expect(walk.own.dest?.targetId ?? null).toBeNull();
    expect(walk.sent).toEqual([['destObj', MONSTER_ID, 2]]);
    // while its USESKILL waits for the answer, nothing (OnCancelSkill's REQ_USESKILL); once the chain runs, it stops
    const run = rig({ queue: [skillShortcut(0, 2), skillShortcut(1, 2)] });
    run.tap(MONSTER_ID);
    run.skills.useActionSlot();
    run.until(() => run.skills.pending);
    const other = rig({ queue: [skillShortcut(0, 2)] });
    other.tap(MONSTER_ID);
    other.skills.useActionSlot();
    other.until(() => other.skills.pending);
    other.world.apply(MONSTER_ID, { type: 'delObj' });
    other.step();
    expect(other.skills.execute).toBe(1);
    run.useSkill(OWN_ID, CLEAN_HIT.id, 1, MONSTER_ID, 1);
    expect(run.skills.execute).toBe(2);
    const before = run.sent.length;
    run.world.apply(MONSTER_ID, { type: 'delObj' });
    run.step();
    expect(run.skills.execute).toBe(0);
    expect(run.sent.slice(before).filter((s) => s[0] === 'endSkillQueue' || s[0] === 'useSkill')).toEqual([]);
  });
});

describe('SkillUse: a target behind a wall (Piece 6 M0)', () => {
  // 8 m east, so that the wall stops the walk before the skill's range (2.8 m through the wall would arrive and say
  // TID_GAME_BLOCKTARGETING instead, `arrive`)
  const behindWall = (): ReturnType<typeof rig> => rig({
    ground: { ...terrainGround(() => 0), objectsNear: () => [wallAt(103)] }, queue: [skillShortcut(0, 2)],
    monsterAt: [108, 0, 100],
  });
  /**
   * `steps` rules steps of `r`, with `act` before the first: the step of each packet sent, the PLAYERCORR the step owes
   * included (which the world screen sends and clears, `OwnMover.corrected`), and the steps of the PLAYERSETDESTOBJs and
   * of the PLAYERCORRs.
   */
  const counted = (r: ReturnType<typeof rig>, steps: number, act: () => void) => {
    const at: number[] = [];
    const destObjAt: number[] = [];
    const corrAt: number[] = [];
    for (let s = 0; s < steps; s++) {
      const before = r.sent.length;
      if (s === 0) act();
      r.step();
      for (const sent of r.sent.slice(before)) {
        at.push(s);
        if (sent[0] === 'destObj') destObjAt.push(s);
      }
      if (r.own.corrReport) {
        at.push(s);
        corrAt.push(s);
        r.own.corrReport = null;
      }
    }
    return { at, destObjAt, corrAt };
  };

  it('a skill pressed while the walk-up waits goes out once the wait ends, and the auto-attack carries on', () => {
    // the auto-attack bumping at the wall, the Aibatt 5 m east: within the skill's 2.8 m through the wall
    const r = rig({ ground: { ...terrainGround(() => 0), objectsNear: () => [wallAt(103)] } });
    r.tap(MONSTER_ID);
    r.tap(MONSTER_ID);
    // the first bump ends a long walk; the walk-up again bumps at once, and the next one waits
    for (let bump = 0; bump < 2; bump++) {
      r.until(() => r.own.corrReport != null);
      r.own.corrReport = null;
    }
    expect(r.own.approachWait).toBeGreaterThan(0);
    const before = r.sent.length;
    r.skills.useSlot(0);
    // held at first, then the walk-up with the skill's range, which arrives and meets the wall's line-of-sight rule
    r.until(() => r.texts.includes('TID_GAME_BLOCKTARGETING'), 7);
    expect(r.sent.slice(before)).toContainEqual(['destObj', MONSTER_ID, 2]);
    expect(r.skills.commanding).toBe(false);
    const afterSkill = r.sent.length;
    r.steps(12);
    expect(r.sent.slice(afterSkill)).toContainEqual(['destObj', MONSTER_ID, 0]);
  });

  it('a skill from the bar on a target behind a wall bumps once and asks no more', () => {
    const r = behindWall();
    const { at, destObjAt, corrAt } = counted(r, 300, () => {
      r.tap(MONSTER_ID);
      r.skills.useSlot(0);
    });
    expect(destObjAt).toHaveLength(1);
    expect(corrAt).toHaveLength(1);
    expect(busiestSecond(at)).toBeLessThanOrEqual(TRAFFIC_BUDGET);
  });

  it('the action slot with a staff keeps walking up at most 10 times a second, within the traffic budget', () => {
    const r = behindWall();
    r.numbers.equipped = { weapon: itemProp({ id: 31, kind1: 1, kind2: 2, kind3: Ik3.STAFF, part: 10 }), armour: [] };
    const { at, destObjAt } = counted(r, 300, () => {
      r.tap(MONSTER_ID);
      r.skills.useActionSlot();
    });
    expect(busiestSecond(at)).toBeLessThanOrEqual(TRAFFIC_BUDGET);
    const lastFourSeconds = destObjAt.filter((s) => s >= 60).length;
    expect(lastFourSeconds).toBeGreaterThanOrEqual(36);
    expect(lastFourSeconds).toBeLessThanOrEqual(40);
  });
});

describe('WorldState: another player\'s USESKILL, and a monster\'s', () => {
  it('another player\'s plays its motion and hits; a monster\'s is not a player\'s skill and does nothing (IsNPC)', () => {
    const r = rig();
    r.useSkill(PLAYER_ID, OVER_CUT.id, 1, MONSTER_ID);
    expect(r.player.act.state).toBe(ObjSta.ATK_MELEESKILL);
    expect(r.player.act.motion).toBe(Mti.VAG_ONE_OVERCUTTER);
    r.until(() => (r.player.act.state & ObjSta.ATK_ALL) === 0);
    expect(r.skillHits()).toEqual([{ kind: 'skillHit', casterId: PLAYER_ID, targetId: MONSTER_ID, skill: OVER_CUT.id, landed: true, level: 1 }]);
    r.useSkill(MONSTER_ID, CLEAN_HIT.id, 1, PLAYER_ID);
    expect(r.monster.act.state & ObjSta.ATK_ALL).toBe(0);
  });
});

describe('SkillUse: the skill-point spend (DOUSESKILLPOINT\'s three answers)', () => {
  it('sends one spend at a time, answered by DOUSESKILLPOINT, by TID_RESKILLPOINT_ERROR, or by 2 s of nothing', () => {
    const r = rig();
    const plan = skillsAt(2, 1);
    expect(r.skills.spendSkillPoints(plan)).toBe(true);
    expect(r.skills.spendSkillPoints(plan)).toBe(false);
    expect(r.sent).toEqual([['doUseSkillPoint', plan]]);
    r.apply(OWN_ID, { type: 'doUseSkillPoint', skills: plan, skillPoint: 3 });
    expect(r.skills.spendPending).toBe(false);
    expect(r.skills.spendSkillPoints(plan)).toBe(true);
    r.apply(NULL_ID, { type: 'definedText', textId: BLOCKTARGETING, args: null });
    expect(r.skills.spendPending).toBe(true);
    r.apply(NULL_ID, { type: 'definedText', textId: RESKILLPOINT_ERROR, args: null });
    expect(r.skills.spendPending).toBe(false);
    expect(r.skills.spendSkillPoints(plan)).toBe(true);
    r.setNow(r.now() + 2000);
    r.step();
    expect(r.skills.spendPending).toBe(false);
  });

  it('says a spend the encoder refuses in the console, and waits for nothing', () => {
    const r = rig();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const session = {
        sendUseSkill: () => {}, sendEndSkillQueue: () => {}, sendDestObj: () => {}, sendBehavior: () => {}, sendTeleSkill: () => {},
        sendDoUseSkillPoint: () => {
          throw new Error('a skill array has 45 slots, not 3');
        },
      };
      const skills = new SkillUse(session, r.focus, () => r.numbers, () => 0, { skills: vagrantSkills(), texts: new Map(), movers: new Map() });
      expect(skills.spendSkillPoints(skillsAt(1).slice(0, 3))).toBe(false);
      expect(skills.spendPending).toBe(false);
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
    }
  });
});

describe('OwnState: the skill messages (OnDoUseSkillPoint, OnInitSkillPoint, OnSetActionPoint, OnTaskBar)', () => {
  it('DOUSESKILLPOINT sets each level by skill ID, whatever the slot it comes in, then the points', () => {
    const r = rig({ skills: skillsAt(1) });
    const answer = skillsAt(0);
    answer[0] = { skill: FLURRY.id, level: 4 };
    answer[1] = { skill: CLEAN_HIT.id, level: 3 };
    answer[5] = { skill: 999, level: 7 }; // a skill the player lacks: skipped
    r.apply(OWN_ID, { type: 'doUseSkillPoint', skills: answer, skillPoint: 6 });
    expect(r.numbers.skills.slice(0, 3)).toEqual([
      { skill: CLEAN_HIT.id, level: 3 }, { skill: FLURRY.id, level: 4 }, { skill: OVER_CUT.id, level: 0 },
    ]);
    expect(r.numbers.skills.some((s) => s.skill === 999)).toBe(false);
    expect(r.numbers.skillPoint).toBe(6);
  });

  it('CMDSETSKILLLEVEL sets one skill the player has, and says so; one it lacks changes nothing (2026-11-10, /skilllevel)', () => {
    const r = rig({ skills: skillsAt(1, 1, 1) });
    expect(r.numbers.apply({ type: 'cmdSetSkillLevel', skill: FLURRY.id, level: 9 }, OWN_ID))
      .toEqual([{ kind: 'skillLevelSet', skill: FLURRY.id, level: 9 }]);
    expect(r.numbers.skills.find((s) => s.skill === FLURRY.id)?.level).toBe(9);
    expect(r.numbers.apply({ type: 'cmdSetSkillLevel', skill: 999, level: 9 }, OWN_ID)).toEqual([]);
  });

  it('INITSKILLPOINT sets the three levels to 0 and the points to the value, with the level-up effect when they rose', () => {
    const r = rig({ skills: skillsAt(3, 3, 1) });
    r.numbers.skillPoint = 2;
    r.apply(OWN_ID, { type: 'initSkillPoint', skillPoint: 9 });
    expect(r.numbers.skills.slice(0, 3).map((s) => s.level)).toEqual([0, 0, 0]);
    expect(r.numbers.skillPoint).toBe(9);
    expect(r.ownEvents).toEqual([{ kind: 'skillPointReset', effect: true, chatLine: true }]);
    // fewer points: no effect
    r.apply(OWN_ID, { type: 'initSkillPoint', skillPoint: 4 });
    expect(r.ownEvents.slice(1)).toEqual([{ kind: 'skillPointReset', effect: false, chatLine: true }]);
  });

  it('INITSKILLPOINT stops at a skill with a level the catalog lacks (return, DPClient.cpp:14701-14702), and keeps a master\'s', () => {
    const skills = skillsAt(3, 0, 2);
    skills[1] = { skill: 998, level: 2 };
    skills[3] = { skill: 997, level: 1 };
    const r = rig({ skills });
    r.world.apply(OWN_ID, { type: 'initSkillPoint', skillPoint: 0 });
    // Clean Hit reset; the unknown skill stops it: it and Over Cut after it keep their levels; no chat line
    expect(r.numbers.skills.slice(0, 3).map((s) => s.level)).toEqual([0, 2, 2]);
    expect(r.world.takeChanges().own).toEqual([{ kind: 'skillPointReset', effect: false, chatLine: false }]);
    // a master's skill (JTYPE_MASTER) keeps its level
    const masterSkills = skillsAt(3);
    masterSkills[43] = { skill: 997, level: 1 };
    const master = rig({ skills: masterSkills, catalog: [{ ...CLEAN_HIT, id: 997, jobType: 5 }] });
    master.apply(OWN_ID, { type: 'initSkillPoint', skillPoint: 0 });
    expect(master.numbers.skills[0]!.level).toBe(0);
    expect(master.numbers.skills[43]).toEqual({ skill: 997, level: 1 });
  });

  it('SETACTIONPOINT sets the task bar\'s action points, and the TASKBAR sent again after a reset replaces the bars', () => {
    const r = rig({ queue: [skillShortcut(0, 2)] });
    const bars = r.numbers.taskBar!;
    expect(bars.actionPoint).toBe(50);
    r.apply(NULL_ID, { type: 'setActionPoint', actionPoint: 12 });
    // m_nActionPoint alone: the same bars, which the task bar then does not load anew
    expect(r.numbers.taskBar).toBe(bars);
    expect(bars.actionPoint).toBe(12);
    // InitSkillExp (Mover.cpp:1855-1900) empties the skill shortcuts and sends the bars again
    r.apply(OWN_ID, { type: 'initSkillPoint', skillPoint: 3 });
    r.apply(OWN_ID, { type: 'taskBar', taskBar: { applets: [], items: [], queue: [], actionPoint: 12 } });
    expect(r.numbers.taskBar?.queue).toEqual([]);
  });
});

describe('WorldState: CREATESFXOBJ (OnCreateSfxObj, DPClient.cpp:4038-4067)', () => {
  it('a zero position plays on the message\'s mover, following it with its angle; any other is absolute, for an object not in view too', () => {
    const r = rig();
    r.apply(MONSTER_ID, { type: 'createSfxObj', sfxId: 108, pos: [0, 0, 0], flag: 0 });
    r.apply(999, { type: 'createSfxObj', sfxId: 108, pos: [1, 2, 3], flag: 0 });
    r.apply(MONSTER_ID, { type: 'createSfxObj', sfxId: 108, pos: [0, -0, 4], flag: 1 });
    r.apply(999, { type: 'createSfxObj', sfxId: 108, pos: [0, 0, 0], flag: 0 }); // no position, no object: nothing
    const sfx = r.combat.filter((e) => e.kind === 'sfxObj');
    expect(sfx).toEqual([
      { kind: 'sfxObj', xi: 108, pos: null, moverId: MONSTER_ID },
      { kind: 'sfxObj', xi: 108, pos: [1, 2, 3], moverId: null },
      { kind: 'sfxObj', xi: 108, pos: [0, -0, 4], moverId: null },
    ]);
    const effects: EffectRequest[] = [];
    const out: CombatFxOut = { effect: (e) => void effects.push(e), number: () => {}, flash: () => {}, shake: () => {}, quake: () => {} };
    const fxWorld = { movers: r.world.movers, selfId: OWN_ID, gameMaster: false, focusId: null, itemProps: new Map() };
    playCombatEvent(sfx[0]!, fxWorld, out);
    expect(effects).toEqual([{ xi: 108, pos: MONSTER_AT, followId: MONSTER_ID, followDest: true, sourceAngle: 270 }]);
  });
});

describe('SkillUse: a bow skill needs arrows (CMD_SetUseSkill, IsBullet; Piece 7 M2)', () => {
  it('a bow skill without arrows says "Equip arrows first." and sends nothing', () => {
    // SI_ACR_BOW_AIMEDSHOT: a bow's KT_SKILL that needs IK2_BULLET
    const AIMED_SHOT = {
      ...vagrantSkills().get(1)!, id: 199, name: 'Aimed Shot', job: 2, linkKind: 12, linkKindBullet: 25, exeTarget: 14,
      sfxMissile: 537, attackRange: 5,
    } as WebSkill;
    const r = rig({ catalog: [AIMED_SHOT], skills: [{ skill: AIMED_SHOT.id, level: 1 }, ...skillsAt(1, 1).slice(1)] });
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.steps(30);
    expect(r.texts).toContain('TID_TIP_NEEDSATTACKITEM');
    expect(r.sent).toEqual([]);
  });
});

describe('SkillUse: Eye of the Hawk (SI_RAG_HERO_HAWKEYE; 2026-12-28, owner: "Ranger hero skills not working")', () => {
  // data/skills.json's row 240: on oneself (WUI_NOW, EXT_SELFCHGPARAMET), no range, no weapon asked for
  const HAWKEYE = {
    ...vagrantSkills().get(1)!, id: 240, name: 'Eye of the Hawk', jobType: 6, job: 27, handed: -1, attackRange: -1,
    exeTarget: 1, useChance: 1, evildoing: 1, maxLevel: 5,
  } as WebSkill;
  /** A bow skill's range (AR_WAND, 15 m), without the arrows it needs. */
  const SHOT = { ...vagrantSkills().get(1)!, id: 199, name: 'Aimed Shot', job: 2, exeTarget: 14, attackRange: 5 } as WebSkill;
  const hawkRig = () => rig({
    catalog: [HAWKEYE, SHOT], skills: [{ skill: SHOT.id, level: 1 }, { skill: HAWKEYE.id, level: 1 }, ...skillsAt(1, 1).slice(2)],
    monsterAt: [119, 0, 100],
  });

  it('is sent at once, on oneself', () => {
    const r = hawkRig();
    r.skills.useSlot(1);
    r.steps(3);
    expect(r.sent.filter((s) => s[0] === 'useSkill')).toEqual([['useSkill', 1, OWN_ID, 0]]);
  });

  it('a skill\'s 15 m is 19.5 m while it is on: a monster 19 m away is shot from where the player stands', () => {
    const r = hawkRig();
    r.tap(MONSTER_ID);
    r.numbers.apply({ type: 'setDestParam', dst: 90, adj: 30, chg: 0x7fffffff }, OWN_ID);
    r.skills.useSlot(0);
    r.steps(3);
    expect(r.sent).toEqual([['destObj', MONSTER_ID, 19.5], ['useSkill', 0, MONSTER_ID, 0]]);
    expect(distance(r.own.act.body.pos, OWN_AT)).toBeLessThan(0.3);
  });
});

describe('SkillUse: the from-behind rule (MoverMove.cpp:128-153; Piece 7 M2)', () => {
  // SI_ACR_YOYO_SNITCH: AS_BACK (dwAtkStyle 8), a yoyo's melee skill
  const SNITCH = { ...vagrantSkills().get(1)!, id: 203, name: 'Snitch', job: 2, atkStyle: 8 } as WebSkill;

  it('Snitch from the front says TID_GAME_NEVERKILLSTOP and sends nothing; from behind it goes', () => {
    // the Aibatt 5 m east faces west (270): the own player is before it
    const front = rig({ catalog: [SNITCH], skills: [{ skill: SNITCH.id, level: 1 }, ...skillsAt(1, 1).slice(1)] });
    front.monster.act.body.angle = 270;
    front.tap(MONSTER_ID);
    front.skills.useSlot(0);
    front.until(() => front.texts.length > 0);
    expect(front.texts).toEqual(['TID_GAME_NEVERKILLSTOP']);
    expect(front.sent.filter((s) => s[0] === 'useSkill')).toEqual([]);
    // turned away (east, 90): the own player is behind it
    const behind = rig({ catalog: [SNITCH], skills: [{ skill: SNITCH.id, level: 1 }, ...skillsAt(1, 1).slice(1)] });
    behind.monster.act.body.angle = 90;
    behind.tap(MONSTER_ID);
    behind.skills.useSlot(0);
    behind.until(() => behind.sent.some((s) => s[0] === 'useSkill'));
    expect(behind.texts).toEqual([]);
    expect(front.refused).toEqual([0]); // 2026-11-30 (blinkpool): told as refused, for Auto Play
    expect(behind.refused).toEqual([]);
  });
});

// 2026-11-30 (blinkpool): it replaces "Blinkpool says it is not in the browser yet and sends nothing" (Piece 7 M2's refusal,
// which Auto Play's Support mode kept firing on a phone, owner's screenshot)
describe('SkillUse: Blinkpool (MoverMsg.cpp:227-358, MoverMove.cpp:106-125, MoverActEvent.cpp:541-564; 2026-11-30)', () => {
  // SI_MAG_MAG_BLINKPOOL as the catalog has it: KT_MAGIC, EXT_MAGIC, WUI_TARGETCURSORPTZ, dwUseMotion 1066, 20 levels
  const BLINKPOOL = {
    ...vagrantSkills().get(1)!, id: 107, name: 'Blinkpool', job: 4, skillType: 1, exeTarget: 7, useChance: 12, useMotion: 1066,
    attackRange: 5, maxLevel: 20,
  } as WebSkill;
  /** The own player (at 100, 0, 100, facing east) with Blinkpool at `level` in slot 0, the mouse on `point`. */
  const blinkRig = (point: Vec3 | null, level = 1, ground?: Ground) => rig({
    catalog: [BLINKPOOL], skills: [{ skill: BLINKPOOL.id, level }, ...skillsAt(1, 1).slice(1)], telePoint: () => point,
    ...(ground !== undefined ? { ground } : {}),
  });
  /** The World's USESKILL for `casterId`'s Blinkpool: on itself, no cast time (its levels' dwCastingTime 0). */
  const blinkUse = (casterId: number): WorldMessage =>
    ({ type: 'useSkill', skill: BLINKPOOL.id, level: 1, targetId: casterId, useType: 0, castingTime: 0 });
  const teleSkills = (r: ReturnType<typeof rig>): Sent[] => r.sent.filter((s) => s[0] === 'teleSkill');

  it('at the point under the mouse: turned to it, its mark, USESKILL on the player itself; at the hit TELESKILL with the point; SETPOS puts the player there', () => {
    // 6 m east and 8 m north: 10 m, within level 1's 14 m
    const r = blinkRig([106, 0, 92]);
    r.skills.useSlot(0);
    r.until(() => r.sent.some((s) => s[0] === 'useSkill'));
    expect(r.sent.filter((s) => s[0] === 'useSkill')).toEqual([['useSkill', 0, OWN_ID, 0]]);
    expect(r.marks).toEqual([[106, 0, 92]]);
    // SetAngle( GetDegree( vPos, GetPos() ) ): acos( 0.8 ), east of north
    expect(r.own.act.body.angle).toBeCloseTo(36.87, 1);
    expect(r.texts).toEqual([]);
    expect(r.refused).toEqual([]);
    expect(teleSkills(r)).toEqual([]);
    // the World begins it: its shot motion, and at its hit TELESKILL with the point, once
    r.apply(OWN_ID, blinkUse(OWN_ID));
    expect(r.skills.pending).toBe(false);
    r.until(() => teleSkills(r).length > 0, 120);
    expect(teleSkills(r)).toEqual([['teleSkill', [106, 0, 92]]]);
    expect(r.skillHits()).toEqual([{ kind: 'skillHit', casterId: OWN_ID, targetId: OWN_ID, skill: BLINKPOOL.id, landed: false, level: 1 }]);
    r.apply(OWN_ID, { type: 'setPos', pos: [106, 0, 92] });
    expect(r.own.act.body.pos).toEqual([106, 0, 92]);
    r.steps(60);
    expect(teleSkills(r)).toHaveLength(1);
  });

  it('farther than its range: the range along the way, 14 m at level 1 and 20 m at level 20', () => {
    for (const [level, x] of [[1, 114], [20, 120]] as const) {
      const r = blinkRig([130, 0, 100], level);
      r.skills.useSlot(0);
      r.until(() => r.marks.length > 0);
      expect(r.marks[0]![0]).toBeCloseTo(x, 4);
      expect(r.marks[0]![1]).toBe(0);
      expect(r.marks[0]![2]).toBeCloseTo(100, 4);
    }
  });

  it('nothing under the mouse: TID_GAME_NOMOVING, nothing sent, the press told as refused', () => {
    const r = blinkRig(null);
    r.skills.useSlot(0);
    r.steps(20);
    expect(r.texts).toEqual(['TID_GAME_NOMOVING']);
    expect(r.sent).toEqual([]);
    expect(r.refused).toEqual([0]);
    expect(r.skills.commanding).toBe(false);
  });

  it('an object between the player and the point: TID_GAME_BLOCKTARGETING on arrival, no mark, no USESKILL', () => {
    const r = blinkRig([110, 0, 100], 1, { ...terrainGround(() => 0), objectsNear: () => [wallAt(105)] });
    r.skills.useSlot(0);
    r.steps(20);
    expect(r.texts).toEqual(['TID_GAME_BLOCKTARGETING']);
    expect(r.sent.filter((s) => s[0] === 'useSkill')).toEqual([]);
    expect(r.marks).toEqual([]);
    expect(r.refused).toEqual([0]);
  });

  it('another player\'s Blinkpool sends nothing; only the own one\'s hit sends TELESKILL', () => {
    const r = blinkRig([110, 0, 100]);
    r.skills.useSlot(0);
    r.until(() => r.sent.some((s) => s[0] === 'useSkill'));
    r.apply(PLAYER_ID, blinkUse(PLAYER_ID));
    r.steps(60);
    expect(r.skillHits().map((e) => e.kind === 'skillHit' && e.casterId)).toEqual([PLAYER_ID]);
    expect(teleSkills(r)).toEqual([]);
    r.apply(OWN_ID, blinkUse(OWN_ID));
    r.until(() => teleSkills(r).length > 0, 120);
    expect(teleSkills(r)).toEqual([['teleSkill', [110, 0, 100]]]);
  });
});

describe('SkillUse: an item cast (CMD_SetUseSkill, MoverMsg.cpp:196-202; Piece 7 M3)', () => {
  it('a skill during a cast sends the cancel and is not used', () => {
    let asked = 0;
    const r = rig({ interruptCast: () => { asked++; return true; } });
    r.tap(MONSTER_ID);
    r.skills.useSlot(0);
    r.steps(30);
    expect(asked).toBeGreaterThan(0);
    expect(r.sent).toEqual([]);
    expect(r.skills.commanding).toBe(false);
  });
});

describe('SkillUse: an attack skill on another player (2026-11-10; CMD_SetUseSkill\'s IsAttackAble, MoverMsg.cpp:209-224)', () => {
  /** The own mover at the Arena circle's centre (490, 507) and the player 3 m north of it. */
  const intoArena = (r: ReturnType<typeof rig>, worldId: number): void => {
    r.loop.worldId = () => worldId;
    r.own.act.body.pos = [490, 0, 507];
    r.player.act.body.pos = [490, 0, 504];
  };

  it('goes out in the Arena, inside its circle: the walk to the player, then USESKILL at them', () => {
    const r = rig();
    intoArena(r, 208);
    r.tap(PLAYER_ID);
    r.skills.useSlot(0);
    r.step();
    expect(r.sent[0]).toEqual(['destObj', PLAYER_ID, 2]);
    r.until(() => r.sent.some((s) => s[0] === 'useSkill'));
    expect(r.sent.find((s) => s[0] === 'useSkill')).toEqual(['useSkill', 0, PLAYER_ID, 0]);
  });

  it('is refused anywhere else, with the same places', () => {
    const r = rig();
    intoArena(r, 1);
    r.tap(PLAYER_ID);
    r.skills.useSlot(0);
    r.steps(30);
    expect(r.sent).toEqual([]);
  });
});
