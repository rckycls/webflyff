// custom (owner 2026-12-08): Advance Assist's casts as the hidden body runs them. The driver (assistDriver.ts) with the
// real skill use, attack loop, own mover and world rules, stepped in AssistBody.step's order, the main standing 3 m away,
// and AssistBody's hooks (a USESKILL sent, the skill use's own refusals): a pressed Heal, a quick button and Rebuff All
// must each reach the server as USESKILL, back to back, and every refusal is said.

import { describe, expect, it } from 'vitest';
import type { WebSkill } from '@flyffweb/formats';
import { MAX_SKILL_JOB, NULL_ID } from '@flyffweb/protocol';
import type { MoveReport, SkillSlot, Vec3, WorldMessage } from '@flyffweb/protocol';
import type { MoveIntent } from '@flyffweb/scene';
import { newVagrantOwn } from '@flyffweb/testkit';
import { ServerClock } from '../src/net/serverClock';
import type { AssistBody } from '../src/world/assist/assistBody';
import { AssistDriver, HELD_TEXT, NOT_CAST_TEXT, SERVER_REFUSED_TEXT } from '../src/world/assist/assistDriver';
import { defaultAssistSettings } from '../src/world/assist/assistSettings';
import type { AssistSettings } from '../src/world/assist/assistSettings';
import { AttackLoop } from '../src/world/combat/attackLoop';
import { Focus } from '../src/world/combat/focus';
import { BUFF_SKILL } from '../src/world/buffs';
import type { BuffShown } from '../src/world/buffs';
import type { ClientText } from '../src/world/gameData';
import { OwnState } from '../src/world/OwnState';
import { OwnMover } from '../src/world/ownMover';
import { terrainGround } from '../src/world/sim/collision';
import { ObjSta } from '../src/world/sim/constants';
import { SkillUse } from '../src/world/skills/skillUse';
import { WorldState } from '../src/world/WorldState';
import type { Mover } from '../src/world/WorldState';
import { MI_MALE, addedPlayer, webMoverOf } from './helpers/movers';
import { OWN_ID, STARTER_EQUIPMENT, ownAdded, ownGameData } from './helpers/ownState';

const MAIN_ID = 50;
const MAIN_PLAYER_ID = 70002;
const STAND: MoveIntent = { forward: 0, turn: 0, run: false };
/** TID_GAME_REQMP's number here, and the line it says. */
const REQ_MP_ID = 9001;
const REQ_MP_TEXT = 'Not enough MP.';
const BLOCKED_TEXT = 'The target is blocked.';

const level = (reqMp: number, castingTime: number, skillTime: number) => ({
  reqMp, reqFp: -1, cooldown: -1, skillCount: -1, castingTime, skillTime, painTime: -1, destParams: [], adjParams: [], chgParams: [],
});
/** Heal and two buffs as the catalog has them (exeTarget 9, useChance 4), five levels. */
const skillRow = (id: number, name: string, attackRange: number, skillTime: number): WebSkill => ({
  id, name, description: '', icon: null, jobType: 1, job: 3, handed: -1, attackRange, reqLevel: 1, reqSkills: [], useMotion: 1043,
  sfxHit: -1, exeTarget: 9, useChance: 4, skillType: 1, evildoing: 1, maxLevel: 5, comboStyle: 4,
  levels: Array.from({ length: 5 }, () => level(20, 150, skillTime)),
} as unknown as WebSkill);
const HEAL = skillRow(44, 'Heal', 5, -1);
const PATIENCE = skillRow(46, 'Patience', 4, 300_000);
const BUFF_B = skillRow(52, 'Buff B', 4, 300_000);

const text = (id: string, line: string, textId?: number): [string, ClientText] =>
  [id, { id, text: line, color: 0, textId } as unknown as ClientText];

function rig(settings: AssistSettings = defaultAssistSettings(), mainBuffs: BuffShown[] = []) {
  const data = ownGameData({
    movers: new Map([[MI_MALE, webMoverOf({ index: MI_MALE, name: 'Male', speed: 0.1, ai: 1, killable: 1 })]]),
    skills: new Map([[HEAL.id, HEAL], [PATIENCE.id, PATIENCE], [BUFF_B.id, BUFF_B]]),
    texts: new Map([text('TID_GAME_REQMP', REQ_MP_TEXT, REQ_MP_ID), text('TID_GAME_BLOCKTARGETING', BLOCKED_TEXT)]),
  });
  const row = [HEAL, PATIENCE, BUFF_B];
  const slots: SkillSlot[] = Array.from({ length: MAX_SKILL_JOB }, (_, i) =>
    i < row.length ? { skill: row[i]!.id, level: 5 } : { skill: NULL_ID, level: 0 });
  const added = { ...ownAdded(20, { ...newVagrantOwn(), skills: slots, manaPoint: 500 }), pos: [100, 0, 100] as Vec3, angle: 90, state: ObjSta.STAND };
  const numbers = new OwnState(data, added, STARTER_EQUIPMENT);
  const ground = terrainGround(() => 0);
  const world = new WorldState(data, new ServerClock(() => 0), ground, numbers);
  world.apply(OWN_ID, { type: 'addMover', mover: added });
  world.apply(MAIN_ID, { type: 'addMover', mover: addedPlayer(MAIN_ID, {}, { pos: [103, 0, 100], angle: 270, state: ObjSta.STAND, hitPoint: 500 }) });
  world.takeChanges();
  for (const m of world.movers.values()) m.radius = 0.5;
  const own = world.self()!;
  // models: every motion 24 frames, 0.5 a step
  const frames = new Map<Mover, { sets: number; current: number }>();
  for (const m of world.movers.values()) {
    const f = { sets: m.act.motionSets, current: 0 };
    frames.set(m, f);
    m.act.isEndFrame = () => f.sets === m.act.motionSets && f.current >= 23;
    m.act.modelFrame = () => ({ current: f.sets === m.act.motionSets ? f.current : 0, max: 24 });
    m.act.isAttrHit = () => -1;
  }

  let now = 10_000;
  const sent: string[] = [];
  let onSent: (index: number) => void = () => {};
  const session = {
    sendDestObj: (targetId: number, range: number) => void sent.push(`destObj ${targetId} ${range}`),
    sendMeleeAttack: () => void sent.push('melee'),
    sendGetDestObj: () => {},
    sendBehavior: (_m: MoveReport) => {},
    sendSetTarget: () => {},
    // AssistBody's wrapper: the send, then `onSkillSent`
    sendUseSkill: (index: number, targetId: number, useType: number) => { sent.push(`useSkill ${index} ${targetId} ${useType}`); onSent(index); },
    sendEndSkillQueue: () => void sent.push('endSkillQueue'),
    sendDoUseSkillPoint: () => {},
    sendMagicAttack: () => {}, sendRangeAttack: () => {}, sendTeleSkill: () => {},
    sendMoved: () => {}, sendDestPos: () => void sent.push('destPos'), sendCorr: () => {}, sendMotion: () => {},
  };
  const focus = new Focus(session);
  const skills = new SkillUse(session, focus, () => numbers, () => now, data, { tick: () => 1000n, ground: () => ground });
  const loop = new AttackLoop(session, focus, world, () => numbers, { tick: () => 1000n }, data.movers, skills);
  skills.attack = loop;
  const ownMover = new OwnMover(session, { tick: () => 1000n }, { show: () => {} });
  const notices: string[] = [];
  const body = {
    playing: true, data, session: undefined, stepsAlso: () => false,
    world: () => world, own: () => numbers, self: () => world.self(), focus: () => focus, skillUse: () => skills,
    itemUse: () => undefined, worldId: () => 1,
    walkTo: (pos: Vec3) => { const self = world.self(); if (self !== undefined) ownMover.walkTo(self, pos, true); },
  } as unknown as AssistBody;
  const main = world.movers.get(MAIN_ID)!;
  const driver = new AssistDriver({
    body: () => body,
    supportPlayerId: () => 1,
    settings: () => settings,
    main: () => ({ objectId: MAIN_ID, playerId: MAIN_PLAYER_ID, worldId: 1, hp: main.hp, maxHp: 500, pos: main.act.body.pos, dead: false,
      flying: false, buffs: mainBuffs, targetId: null }),
    limit: { leftMin: () => null, tick: () => {} },
    notice: (line) => void notices.push(line),
    clock: () => now,
  });
  // AssistBody.startSkills and AdvanceAssist.entered: the hooks
  onSent = (index) => driver.skillSent(index);
  skills.onText = (id) => driver.skillText(id);
  skills.onRefused = (index) => driver.skillRefused(index);
  world.onUseSkill = (casterId, message, started) => {
    skills.onUseSkill(casterId, message, started);
    if (started && casterId === world.self()?.objectId) driver.skillOk(message.skill);
  };
  const apply = (objectId: number, message: WorldMessage): void => {
    world.apply(objectId, message);
    skills.onMessage(objectId, message, world.self());
    driver.message(objectId, message);
    world.takeChanges();
  };
  /** AssistBody.step: the press let go, the driver at Auto Play's place, the skill use's step, the attack loop's, the world's. */
  const step = (): void => {
    loop.onReleased();
    driver.step();
    const branch = skills.step(own, (id) => world.movers.get(id));
    if (loop.step(branch, now)) ownMover.control(own, STAND, null, false, false);
    world.step();
    ownMover.corrected(own);
    for (const [m, f] of frames) {
      if (f.sets !== m.act.motionSets) Object.assign(f, { sets: m.act.motionSets, current: 0 });
      f.current = Math.min(f.current + 0.5, 23);
    }
    world.takeChanges();
    now += 1000 / 60;
  };
  /** The server's answer to the last USESKILL: begun. */
  const answer = (skill: number): void => apply(OWN_ID, { type: 'useSkill', skill, level: 5, targetId: MAIN_ID, useType: 0, castingTime: 1 });
  const steps = (n: number): void => { for (let i = 0; i < n; i++) step(); };
  const casts = (): string[] => sent.filter((s) => s.startsWith('useSkill'));
  /** Steps until a new USESKILL goes out (at most `n`). */
  const stepsToCast = (n: number): void => { const was = casts().length; for (let i = 0; i < n && casts().length === was; i++) step(); };
  return { world, own, driver, skills, sent, casts, notices, step, steps, stepsToCast, answer, apply, main };
}

describe('Advance Assist: casts through the real skill use (owner 2026-12-08: heals, quick buttons and Rebuff All did nothing)', () => {
  it('a pressed Heal on the main sends USESKILL( slot 0, main ), even right after the world opened', () => {
    const r = rig();
    r.steps(5);
    r.driver.press(44, 'main');
    r.steps(120);
    expect(r.casts()).toEqual([`useSkill 0 ${MAIN_ID} 0`]);
    expect(r.notices).toEqual([]);
  });

  it('a second press during the first cast waits for its motion to end, then goes', () => {
    const r = rig();
    r.steps(5);
    r.driver.press(44, 'main');
    r.stepsToCast(60);
    r.answer(44);
    r.steps(3);
    r.driver.press(44, 'main');
    r.stepsToCast(150); // the cast's two motions, 46 steps each here
    expect(r.casts()).toEqual([`useSkill 0 ${MAIN_ID} 0`, `useSkill 0 ${MAIN_ID} 0`]);
    expect(r.notices).toEqual([]);
  });

  it('Rebuff All casts Patience on the main', () => {
    const s = defaultAssistSettings();
    s.buffs = [{ skill: 46, onMain: true, onSelf: false }];
    const r = rig(s);
    r.steps(5);
    // the auto buff may cast it first (it is missing): answer whatever went, then press Rebuff All
    for (let i = 0; i < 3 && r.casts().length > 0; i++) { r.answer(46); r.steps(200); }
    const before = r.casts().length;
    r.driver.rebuffAll();
    r.steps(300);
    expect(r.casts().slice(before)).toEqual([`useSkill 1 ${MAIN_ID} 0`]);
  });

  it('Rebuff All casts its two buffs back to back', () => {
    const s = defaultAssistSettings();
    s.buffs = [{ skill: 46, onMain: true, onSelf: false }, { skill: 52, onMain: true, onSelf: false }];
    s.rebuffMin = 60;
    // both on the main, no end: nothing is kept up by itself, so Rebuff All alone casts
    const on = (id: number): BuffShown => ({ buffType: BUFF_SKILL, id, level: 5, leftMs: 0, totalMs: 0 });
    const r = rig(s, [on(46), on(52)]);
    r.steps(2);
    r.driver.rebuffAll();
    r.stepsToCast(60);
    expect(r.casts()).toEqual([`useSkill 1 ${MAIN_ID} 0`]);
    r.answer(46);
    r.stepsToCast(150); // after the first's cast motions
    expect(r.casts()).toEqual([`useSkill 1 ${MAIN_ID} 0`, `useSkill 2 ${MAIN_ID} 0`]);
    expect(r.notices).toEqual([]);
  });

  it("the server's refusal is said with the text that came with it", () => {
    const r = rig();
    r.steps(5);
    r.driver.press(44, 'main');
    r.stepsToCast(60);
    r.apply(NULL_ID, { type: 'definedText', textId: REQ_MP_ID, args: null });
    r.apply(OWN_ID, { type: 'clearUseSkill' });
    expect(r.notices).toEqual([`Heal: ${REQ_MP_TEXT}`]);
  });

  it("the server's refusal with no text is said too", () => {
    const r = rig();
    r.steps(5);
    r.driver.press(44, 'main');
    r.stepsToCast(60);
    r.apply(OWN_ID, { type: 'clearUseSkill' });
    expect(r.notices).toEqual([`Heal: ${SERVER_REFUSED_TEXT}.`]);
  });

  it('a press the skill use dropped without sending is tried again, and goes', () => {
    const r = rig();
    const real = r.skills.useSlot.bind(r.skills);
    let drops = 2;
    r.skills.useSlot = (index) => { if (drops-- > 0) return; real(index); };
    r.steps(5);
    r.driver.press(44, 'main');
    r.steps(240);
    expect(r.casts()).toEqual([`useSkill 0 ${MAIN_ID} 0`]);
    expect(r.notices).toEqual([]);
  });

  it('a press the skill use keeps dropping is given up after three tries, with its reason', () => {
    const r = rig();
    r.skills.useSlot = (index) => { r.skills.onText('TID_GAME_BLOCKTARGETING'); r.skills.onRefused(index); };
    r.steps(5);
    r.driver.press(44, 'main');
    r.steps(300);
    expect(r.casts()).toEqual([]);
    expect(r.notices).toEqual([`Heal: ${BLOCKED_TEXT}`]);
  });

  it("a press held behind a skill motion that never ends is said, not lost (the stuck watchdog)", () => {
    const r = rig();
    r.steps(5);
    r.driver.press(44, 'main');
    r.stepsToCast(60);
    r.answer(44);
    r.own.act.isEndFrame = () => false; // the cast's motion never ends
    r.steps(3);
    r.driver.press(44, 'main');
    r.steps(700);
    expect(r.casts()).toEqual([`useSkill 0 ${MAIN_ID} 0`]);
    expect(r.notices).toEqual([`Heal: ${HELD_TEXT}.`]);
  });

  it('with no reason, the give-up line says the Assist could not cast it', () => {
    const r = rig();
    r.skills.useSlot = () => {};
    r.steps(5);
    r.driver.press(44, 'main');
    r.steps(300);
    expect(r.casts()).toEqual([]);
    expect(r.notices).toEqual([`Heal: ${NOT_CAST_TEXT}.`]);
  });
});
