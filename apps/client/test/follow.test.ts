// 2026-11-15 (social): following a player (docs/2026-11-15-social-research.md §3): `m_objidTracking` and ControlGround's
// part of it (_Interface/WndWorldControlPlayer.cpp:406-417).

import { describe, expect, it, vi } from 'vitest';
import type { AngleReport, FlightReport, Vec3 } from '@flyffweb/protocol';
import { FlightControl, NO_FLIGHT_INPUT } from '../src/world/flightControl';
import { ActionMover } from '../src/world/sim/ActionMover';
import { terrainGround } from '../src/world/sim/collision';
import { ObjStaF } from '../src/world/sim/constants';
import { AIR_NEAR, FOLLOW_REARM_SQ, Follow, TAKE_OFF_WAIT } from '../src/world/social/follow';
import type { FollowGroundActs, FollowLeader } from '../src/world/social/follow';
import { TRAFFIC_BUDGET, busiestSecond } from './helpers/traffic';

describe('the follow (m_objidTracking)', () => {
  it('walks to the player again only farther than 4 m (3-D, d² > 16)', () => {
    const follow = new Follow();
    const walk = vi.fn();
    const places = new Map<number, Vec3>([[7, [104, 0, 100]]]);
    follow.start(7);
    follow.step([100, 0, 100], (id) => places.get(id), walk); // 4 m: d² 16, not more
    expect(walk).not.toHaveBeenCalled();
    places.set(7, [104, 0.5, 100]);
    follow.step([100, 0, 100], (id) => places.get(id), walk);
    expect(walk).toHaveBeenCalledWith(7);
    expect(FOLLOW_REARM_SQ).toBe(16);
    expect(follow.targetId).toBe(7);
  });

  it('ends when the player is gone from view, when either dies, or when stopped', () => {
    const follow = new Follow();
    const walk = vi.fn();
    follow.start(7);
    follow.step([0, 0, 0], () => undefined, walk);
    expect(follow.targetId).toBeNull();
    follow.start(7);
    follow.died(9, 1);
    expect(follow.targetId).toBe(7);
    follow.died(1, 1);
    expect(follow.targetId).toBeNull();
    follow.start(7);
    follow.died(7, 1);
    expect(follow.targetId).toBeNull();
    follow.start(7);
    follow.stop();
    expect(follow.targetId).toBeNull();
    expect(walk).not.toHaveBeenCalled();
  });
});

// 2026-11-30 (fly-follow): CUSTOM, the follow when either player flies (social/follow.ts).

const LEAD = 7;

function groundActs(takeOff: ReturnType<FollowGroundActs['takeOff']> = 'asked') {
  const log: string[] = [];
  const acts: FollowGroundActs = {
    walk: (id) => void log.push(`walk ${id}`),
    walkBelow: (at) => void log.push(`below ${at[0]},${at[2]}`),
    takeOff: () => { log.push('takeOff'); return takeOff; },
    say: (text) => void log.push(`say ${text}`),
  };
  return { log, acts };
}

const standing = (pos: Vec3) => ({ pos, walkingTo: false, walking: false, casting: false });

describe('the follow under a player who flies (2026-11-30, fly-follow)', () => {
  it('on the ground with the player on the ground: V15\'s walk again past 4 m (3-D)', () => {
    const follow = new Follow();
    const { log, acts } = groundActs();
    const lead: FollowLeader = { pos: [104, 0, 100], flying: false, name: 'Lead' };
    follow.start(LEAD);
    follow.stepGround(standing([100, 0, 100]), () => lead, acts);
    expect(log).toEqual([]);
    lead.pos = [104, 0.5, 100];
    follow.stepGround(standing([100, 0, 100]), () => lead, acts);
    expect(log).toEqual([`walk ${LEAD}`]);
  });

  it('the player takes off: one take-off, held still through its cast; then, still on the ground, the walk below', () => {
    const follow = new Follow();
    const { log, acts } = groundActs('asked');
    const lead: FollowLeader = { pos: [110, 30, 100], flying: true, name: 'Lead' };
    const own = standing([100, 0, 100]);
    follow.start(LEAD);
    follow.stepGround(own, () => lead, acts);
    expect(log).toEqual(['takeOff', 'say Taking off to follow Lead.']);
    own.casting = true;
    for (let i = 0; i < 500; i++) follow.stepGround(own, () => lead, acts); // the cast: no walk, no second take-off
    own.casting = false;
    for (let i = 0; i < 20; i++) follow.stepGround(own, () => lead, acts); // the DOEQUIP's wait
    expect(log).toHaveLength(2);
    for (let i = 0; i < 20; i++) follow.stepGround(own, () => lead, acts); // no DOEQUIP: refused
    expect(log.slice(2)).toEqual(['say Lead is flying: you follow on the ground below.', 'below 110,100']);
    expect(log.filter((l) => l === 'takeOff')).toHaveLength(1);
  });

  it('with no ride: said once; a walk to the ground below them past 4 m, anew once they moved 2 m, at most every 30 steps', () => {
    const follow = new Follow();
    const { log, acts } = groundActs('noRide');
    const lead: FollowLeader = { pos: [100, 40, 103], flying: true, name: 'Lead' }; // 3 m away on the ground, 40 m up
    const own = standing([100, 0, 100]);
    follow.start(LEAD);
    follow.stepGround(own, () => lead, acts);
    expect(log).toEqual(['takeOff', 'say Lead is flying and you have no flying item you can use: you follow on the ground below.']);
    log.length = 0;
    follow.stepGround(own, () => lead, acts); // 3 m on the ground: no walk (V15's 3-D test would walk to the flier)
    expect(log).toEqual([]);
    lead.pos = [100, 40, 105];
    follow.stepGround(own, () => lead, acts);
    expect(log).toEqual(['below 100,105']);
    own.walking = true; // on its way there
    lead.pos = [100, 40, 106];
    for (let i = 0; i < 40; i++) follow.stepGround(own, () => lead, acts); // within 2 m of the point: the walk goes on
    expect(log).toHaveLength(1);
    lead.pos = [100, 40, 112];
    for (let i = 0; i < 40; i++) follow.stepGround(own, () => lead, acts);
    expect(log).toEqual(['below 100,105', 'below 100,112']);
    // V15's walk to the flier itself (from before it took off) is turned into the walk below at once
    own.walkingTo = true;
    follow.stepGround(own, () => lead, acts);
    expect(log).toEqual(['below 100,105', 'below 100,112', 'below 100,112']);
    // it lands, then flies again: a new take-off is tried, and said again
    log.length = 0;
    lead.flying = false;
    lead.pos = [100, 0, 104];
    own.walkingTo = false;
    follow.stepGround(own, () => lead, acts);
    lead.flying = true;
    follow.stepGround(own, () => lead, acts);
    expect(log.filter((l) => l === 'takeOff')).toHaveLength(1);
    expect(log.filter((l) => l.startsWith('say'))).toHaveLength(1);
  });

  it('the take-off waits TAKE_OFF_WAIT steps for its cast, then gives up', () => {
    const follow = new Follow();
    const { log, acts } = groundActs('asked');
    const lead: FollowLeader = { pos: [130, 30, 100], flying: true, name: 'Lead' };
    follow.start(LEAD);
    for (let i = 0; i < TAKE_OFF_WAIT; i++) follow.stepGround(standing([100, 0, 100]), () => lead, acts);
    expect(log.some((l) => l.startsWith('below'))).toBe(false);
    follow.stepGround(standing([100, 0, 100]), () => lead, acts);
    expect(log.at(-1)).toBe('below 130,100');
  });
});

const f32 = Math.fround;
const BROOM = { speed: f32(0.0023), turn: f32(0.6), pitch: 1, motion: 31 };
const FLAT = terrainGround(() => 0);

/** The own flier on a broom at [100, 50, 100], facing north (-z), and Lead; `run` steps them as the screen does. */
function flyRig() {
  const act = new ActionMover({ pos: [100, 50, 100], angle: 0, speed: 0.1, isPlayer: true });
  act.modeFly(5000, BROOM, 1200);
  const own = { act, nCorr: 0 };
  let step = 0;
  const sent: Array<{ type: string; step: number }> = [];
  const log = (type: string) => (_r: FlightReport | AngleReport) => void sent.push({ type, step });
  const control = new FlightControl(
    { sendMoved2: log('moved2'), sendBehavior2: log('behavior2'), sendCorr2: log('corr2'), sendAngle: log('angle') },
    { tick: () => BigInt(step) },
  );
  const follow = new Follow();
  const said: string[] = [];
  let lands = 0;
  const lead: FollowLeader = { pos: [100, 60, 40], flying: true, name: 'Lead' };
  /** WorldScreen.stepFlight's order: the follow, the controls, the world's step, the turn's PLAYERANGLE and its flush. */
  const run = (steps: number, move: Vec3 = [0, 0, 0]): void => {
    for (let i = 0; i < steps; i++) {
      step++;
      lead.pos = [lead.pos[0] + move[0], lead.pos[1] + move[1], lead.pos[2] + move[2]];
      const plan = follow.stepAir(
        { pos: act.body.pos, delta: act.delta, angle: act.body.angle, angleX: act.angleX, accelerating: (act.stateFlag & ObjStaF.ACC) !== 0 },
        (id) => (id === LEAD ? lead : undefined),
        { land: () => { lands++; }, say: (text) => void said.push(text) },
      );
      act.steerTo = plan?.steer ?? null;
      control.control(own, { ...NO_FLIGHT_INPUT, ...(plan !== null ? { thrust: plan.thrust } : {}) }, FLAT);
      act.step(FLAT);
      if (act.flight?.turned) control.postAngle();
      control.flushAngle(own);
    }
  };
  const distance = (): number => Math.hypot(lead.pos[0] - act.body.pos[0], lead.pos[1] - act.body.pos[1], lead.pos[2] - act.body.pos[2]);
  run(1); // the first step stands the new flier
  sent.length = 0;
  return { act, follow, sent, said, lead, run, distance, lands: () => lands };
}

describe('the follow in the air (2026-11-30, fly-follow)', () => {
  it('a player hovering 60 m ahead and 10 m up: flown to, the thrust off near them, and it stays there', () => {
    const r = flyRig();
    r.follow.start(LEAD);
    r.run(1500);
    expect(r.distance()).toBeLessThan(AIR_NEAR + 2);
    expect(r.act.stateFlag & ObjStaF.ACC).toBe(0);
    expect(r.act.body.pos[1]).toBeGreaterThan(55); // it climbed toward them
    r.run(600);
    expect(r.distance()).toBeLessThan(AIR_NEAR + 2); // no drift away
    // only what a player sends: PLAYERMOVED2 for the thrust's changes and PLAYERANGLE for the turns, well in the budget
    expect(new Set(r.sent.map((p) => p.type))).toEqual(new Set(['moved2', 'angle']));
    expect(r.sent.filter((p) => p.type === 'moved2').length).toBeLessThan(40);
    expect(busiestSecond(r.sent.map((p) => p.step))).toBeLessThanOrEqual(TRAFFIC_BUDGET);
  });

  it('a player behind: a nudge of thrust (no turn at rest, ProcessFlyMove), the nose turns gliding, then it flies there', () => {
    const r = flyRig();
    r.lead.pos = [100, 50, 160];
    r.follow.start(LEAD);
    r.run(2);
    expect(r.act.stateFlag & ObjStaF.ACC).toBe(ObjStaF.ACC);
    r.run(28);
    expect(r.act.stateFlag & ObjStaF.ACC).toBe(0); // the player behind: off after the hold, the nose still turning
    expect(r.act.body.angle).toBeGreaterThan(30);
    r.run(1500);
    expect(r.distance()).toBeLessThan(AIR_NEAR + 2);
  });

  it('a player flying on: kept up with', () => {
    const r = flyRig();
    r.follow.start(LEAD);
    r.run(900);
    r.run(1200, [0.08, 0, 0]); // ~5 m/s east
    expect(r.distance()).toBeLessThan(15);
    expect(r.act.body.pos[0]).toBeGreaterThan(160);
  });

  it('a player who landed: flown to, and landed by within 6 m (said once, asked once a second)', () => {
    const r = flyRig();
    r.lead.flying = false;
    r.lead.pos = [100, 0, 60];
    r.follow.start(LEAD);
    r.run(1200);
    expect(Math.hypot(r.lead.pos[0] - r.act.body.pos[0], r.lead.pos[2] - r.act.body.pos[2])).toBeLessThanOrEqual(6);
    expect(r.lands()).toBeGreaterThanOrEqual(1);
    expect(r.lands()).toBeLessThan(25);
    expect(r.said).toEqual(['Lead landed: you land to follow.']);
    expect(r.act.stateFlag & ObjStaF.ACC).toBe(0);
  });

  it('the player gone from view ends it (stepAir gives null)', () => {
    const r = flyRig();
    r.follow.start(LEAD);
    r.run(10);
    const plan = r.follow.stepAir({ pos: [0, 0, 0], delta: [0, 0, 0], angle: 0, angleX: 0, accelerating: true }, () => undefined, {
      land: () => {}, say: () => {},
    });
    expect(plan).toBeNull();
    expect(r.follow.targetId).toBeNull();
  });
});
