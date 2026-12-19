// custom (owner 2026-12-15, "Elementor and Psykeeper auto always stopping and turning to normal attacks. It shoudnt happen
// especially with Activtion and Refresher hold"): Auto Play with a staff (Elementor) and a wand (Psykeeper), over the real
// skill use, attack loop and world, against a little World server that answers as the V15 one does: the action slot's cast
// times all up front (GetQueueCastingTime), AP for the next slots unless Activition runs (SetNextSkill), a skill's own
// cooldown from its hit, MP unless Refresher Hold runs (IncManaPoint), and the chain at the target last set.

import { describe, expect, it } from 'vitest';
import type { WebSkill } from '@flyffweb/formats';
import { MAX_SKILL_JOB, NULL_ID, ShortcutKind } from '@flyffweb/protocol';
import type { Shortcut, SkillSlot, Vec3, WorldMessage } from '@flyffweb/protocol';
import { newVagrantOwn } from '@flyffweb/testkit';
import { ServerClock } from '../src/net/serverClock';
import { casterHooks } from '../src/world/autoplay/casterHooks';
import { AutoPlay } from '../src/world/autoplay/controller';
import type { AutoPlayHooks } from '../src/world/autoplay/controller';
import { defaultSettings } from '../src/world/autoplay/settings';
import type { AutoPlaySettings } from '../src/world/autoplay/settings';
import { AttackLoop } from '../src/world/combat/attackLoop';
import { Focus } from '../src/world/combat/focus';
import { OwnState } from '../src/world/OwnState';
import { terrainGround } from '../src/world/sim/collision';
import type { CollisionObject } from '../src/world/sim/collision';
import { Belli, Ik3, ObjSta } from '../src/world/sim/constants';
import { SkillCooldowns } from '../src/world/skills/skillCooldowns';
import { SkillUse } from '../src/world/skills/skillUse';
import { WorldState } from '../src/world/WorldState';
import type { Mover } from '../src/world/WorldState';
import { MI_MALE, addedNpc, webMoverOf } from './helpers/movers';
import { OWN_ID, itemProp, ownAdded, ownGameData } from './helpers/ownState';

const STEP_MS = 1000 / 60;
/** One way between the browser and the World (ms). */
const LAG_MS = 60;
const MONSTER = 20, MONSTER_ID = 30, STAFF = 900, WAND = 901, SWORD = 21;
/** Every fake motion: 24 frames at half a frame a step, its hit in the middle. */
const FRAMES = 24, HIT_FRAME = 12, MOTION_MS = (FRAMES - 1) * 2 * STEP_MS;
/** `SUT_NORMAL`, `SUT_QUEUESTART`, `SUT_QUEUEING`. */
const QUEUESTART = 1, QUEUEING = 2;
const SLOT_AP = [0, 6, 8, 11, 30];

/** The converted catalog's numbers (data/skills.json): id, name, weapon, MP, cast time, cooldown. */
const spell = (id: number, name: string, linkKind: number, reqMp: number, castingTime: number, cooldown: number): WebSkill => ({
  id, name, description: '', icon: null, jobType: 2, job: linkKind === 7 ? 13 : 12, handed: -1, attackRange: 5, reqLevel: 1,
  reqSkills: [], useMotion: 1000 + id, sfxHit: -1, exeTarget: 4, useChance: 4, skillType: 1, evildoing: -1, maxLevel: 1,
  comboStyle: 4, linkKind, levels: [{ reqMp, reqFp: -1, cooldown, skillCount: -1, castingTime }],
});
const FIREBIRD = spell(168, 'Firebird', 7, 48, 600, 0), ICESHARK = spell(177, 'Iceshark', 7, 48, 600, 0);
const VOID = spell(180, 'Void', 7, 48, 600, 0);
const METEO = spell(183, 'Meteo Shower', 7, 90, 2000, 10_000), BLIZZARD = spell(186, 'Blizzard', 7, 90, 4000, 15_000);
const LIGHTNING = spell(184, 'Lightingstorm', 7, 90, 2000, 10_000), SANDSTORM = spell(185, 'Sandstorm', 7, 90, 2000, 10_000);
const WINDFIELD = spell(182, 'Windfield', 7, 60, 600, 0);
const BOMB = spell(162, 'Psychic Bomb', 6, 58, 600, 0), SPIRIT = spell(164, 'Spirit Bomb', 6, 60, 600, 0);
const DEMON = spell(160, 'Demonology', 6, 39, 100, 0), SQUARE = spell(167, 'Psychic Square', 6, 100, 600, 12_000);

/** The plane x = `x` from height 0 to 10 and z 90 to 110. */
function wallAt(x: number): CollisionObject {
  const a: Vec3 = [x, 0, 110];
  const b: Vec3 = [x, 10, 110];
  const c: Vec3 = [x, 0, 90];
  const d: Vec3 = [x, 10, 90];
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return { triangles: new Float32Array([a, b, c, b, d, c].flat()), matrix: identity };
}

interface Options {
  weapon: number;
  /** The Action Slot, in order. */
  slot: WebSkill[];
  activition?: boolean;
  refresher?: boolean;
  settings?: (s: AutoPlaySettings) => void;
  /** Blows until the monster dies and another comes; none by default. */
  hitsToKill?: number;
  /** How far east of the player the monsters stand (m); 12 by default. */
  dist?: number;
  /** An object stands on the line to the monster. */
  behindObject?: boolean;
  /** The World takes no skill (a monster another player claimed). */
  refuseAll?: boolean;
  /** Started as the world opens: the client drops the first cast. */
  atOnce?: boolean;
}

function fight(options: Options) {
  const { weapon, slot, activition = false, refresher = false } = options;
  const data = ownGameData({
    movers: new Map([
      [MI_MALE, webMoverOf({ index: MI_MALE, name: 'Male', speed: 0.1, ai: 1, killable: 1 })],
      [MONSTER, webMoverOf({ index: MONSTER, name: 'Monster', killable: 1, belligerence: Belli.ACTIVEATTACK })],
    ]),
    skills: new Map(slot.map((s) => [s.id, s])),
    itemProps: new Map([
      [STAFF, itemProp({ id: STAFF, name: 'Staff', kind1: 1, kind2: 3, kind3: Ik3.STAFF, handed: 2, part: 10, attackSpeed: 0.07, attackRange: 1 })],
      [WAND, itemProp({ id: WAND, name: 'Wand', kind1: 1, kind2: 3, kind3: Ik3.WAND, handed: 1, part: 10, attackSpeed: 0.07, attackRange: 5 })],
    ]),
    texts: new Map([['TID_GAME_BLOCKTARGETING', { id: 'TID_GAME_BLOCKTARGETING', text: '', color: 0, textId: 671 }]]),
  });
  const known = [...new Set(slot)];
  const skillSlots: SkillSlot[] = Array.from({ length: MAX_SKILL_JOB }, (_, i) =>
    (known[i] !== undefined ? { skill: known[i]!.id, level: 1 } : { skill: NULL_ID, level: 0 }));
  const added = { ...ownAdded(90, { ...newVagrantOwn(), skills: skillSlots }), pos: [100, 0, 100] as Vec3, angle: 90, state: ObjSta.STAND };
  const numbers = new OwnState(data, added, [weapon]);
  const world = new WorldState(data, new ServerClock(() => 0), terrainGround(() => 0), numbers);
  world.apply(OWN_ID, { type: 'addMover', mover: added });
  const queue: Shortcut[] = slot.map((s, index) =>
    ({ kind: ShortcutKind.SKILL, id: known.indexOf(s), type: 0, index, userId: 0, data: 2, text: '' }));
  numbers.apply({ type: 'taskBar', taskBar: { applets: [], items: [], queue, actionPoint: 100 } }, OWN_ID);
  const own = world.self()!;

  // the models: every motion from frame 0 at its set, half a frame a step
  const frames = new Map<Mover, { sets: number; current: number; old: number }>();
  const addModel = (m: Mover): void => {
    const f = { sets: m.act.motionSets, current: 0, old: -1 };
    frames.set(m, f);
    m.radius = 0.5;
    m.act.isEndFrame = () => f.sets === m.act.motionSets && f.current >= FRAMES - 1;
    m.act.modelFrame = () => ({ current: f.sets === m.act.motionSets ? f.current : 0, max: FRAMES });
    m.act.isAttrHit = () => (f.sets === m.act.motionSets && f.old < HIT_FRAME && HIT_FRAME <= f.current ? 0 : -1);
  };
  addModel(own);
  let monster = MONSTER_ID, blows = 0;
  /** 12 m east by default: inside the spells' 15 m (`AR_WAND`). */
  const monsterAt: Vec3 = [100 + (options.dist ?? 12), 0, 100];
  const spawn = (): void => {
    world.apply(monster, {
      type: 'addMover',
      mover: addedNpc(monster, MONSTER, {}, { pos: monsterAt, angle: 270, state: ObjSta.STAND, belligerence: Belli.ACTIVEATTACK }),
    });
    addModel(world.movers.get(monster)!);
  };
  spawn();

  let now = 10_000;
  let gaveUp = 0;
  const log = { melee: 0, shots: 0, walks: 0, queueEnds: 0, skills: [] as string[], refused: 0, castAt: [] as number[] };

  // the World server
  const wires: Array<{ at: number; run: () => void }> = [];
  const later = (ms: number, run: () => void): void => void wires.push({ at: now + ms, run });
  const server = { target: NULL_ID, ap: 100, mp: 2000, busy: false, chain: -1, ready: new Map<number, number>() };
  const tell = (message: WorldMessage): void => later(LAG_MS, () => apply(message));
  const blow = (): void => {
    const id = monster;
    play.onEvent({ kind: 'hit', attackerId: OWN_ID, victimId: id });
    if (++blows !== options.hitsToKill) return;
    blows = 0;
    const dead = world.movers.get(id)!;
    frames.delete(dead);
    loop.onRemoved(id);
    world.apply(id, { type: 'delMover' } as unknown as WorldMessage);
    play.onEvent({ kind: 'kill', targetId: id, pos: monsterAt });
    monster++;
    spawn();
  };
  const refuse = (): false => {
    log.refused++;
    play.onEvent({ kind: 'skillRefused', skillIndex: -1 });
    return false;
  };
  const begin = (index: number, useType: number): boolean => {
    const skill = known[index]!, level = skill.levels[0]!;
    if (options.refuseAll === true || server.busy || (server.ready.get(index) ?? 0) > now || server.mp < level.reqMp) return refuse();
    const castMs = useType === QUEUEING ? 0
      : useType === QUEUESTART ? slot.reduce((ms, s) => ms + s.levels[0]!.castingTime!, 0) * 0.7 : level.castingTime!;
    server.busy = true;
    log.skills.push(skill.name);
    log.castAt.push(now);
    const ticks = Math.trunc(castMs * 15 / 1000);
    tell({ type: 'useSkill', skill: skill.id, level: 1, targetId: server.target, useType, castingTime: ticks });
    const shotAt = castMs === 0 ? 0 : Math.max(castMs, MOTION_MS);
    later(shotAt + MOTION_MS / 2, () => {
      server.ready.set(index, now + level.cooldown);
      if (!refresher) server.mp -= level.reqMp;
      later(LAG_MS, blow);
    });
    later(shotAt + MOTION_MS, () => { server.busy = false; next(); });
    return true;
  };
  const endChain = (): void => { server.chain = -1; tell({ type: 'endSkillQueue' }); };
  /** `CUserTaskBar::SetNextSkill`. */
  const next = (): void => {
    if (server.chain < 0) return;
    const place = ++server.chain, ap = activition ? 0 : SLOT_AP[place] ?? 0;
    if (place >= slot.length || server.ap < ap || server.target === NULL_ID) { endChain(); return; }
    server.ap -= ap;
    if (!begin(queue[place]!.id, QUEUEING)) endChain();
  };

  const session = {
    sendDestObj: () => {}, sendGetDestObj: () => {}, sendBehavior: () => {}, sendDoUseSkillPoint: () => {}, sendTeleSkill: () => {},
    sendMeleeAttack: () => { log.melee++; play.onEvent({ kind: 'swing', attackerId: OWN_ID, targetId: monster }); },
    sendMagicAttack: () => { log.shots++; later(LAG_MS, blow); },
    sendRangeAttack: () => {},
    sendSetTarget: (id: number, clear: number) => later(LAG_MS, () => {
      if (clear === 2) server.target = id;
      else if (server.target === id) server.target = NULL_ID;
    }),
    sendUseSkill: (index: number, _target: number, useType: number) => later(LAG_MS, () => {
      if (!begin(index, useType)) tell({ type: 'clearUseSkill' });
      else if (useType === QUEUESTART) server.chain = 0;
    }),
    sendEndSkillQueue: () => later(LAG_MS, () => { log.queueEnds++; endChain(); }),
  };

  const focus = new Focus(session);
  const skillUse = new SkillUse(session, focus, () => numbers, () => now, data, { tick: () => 1000n, ground: () => ({ ...terrainGround(() => 0), ...(options.behindObject === true ? { objectsNear: () => [wallAt(106)] } : {}) }) });
  const loop = new AttackLoop(session, focus, world, () => numbers, { tick: () => 1000n }, data.movers, skillUse);
  skillUse.attack = loop;
  const cooldowns = new SkillCooldowns((id) => data.skills.get(id)!.levels[0]!.cooldown);
  const settings = defaultSettings();
  options.settings?.(settings);
  const apply = (message: WorldMessage): void => {
    world.apply(OWN_ID, message);
    skillUse.onMessage(OWN_ID, message, own);
    if (message.type === 'clearUseSkill') play.onEvent({ kind: 'skillRefused', skillIndex: -1 });
    if (message.type === 'endSkillQueue') play.onEvent({ kind: 'chainEnded' });
  };
  skillUse.onRefused = (skillIndex) => play.onEvent({ kind: 'skillFailed', skillIndex, name: known[skillIndex]?.name ?? '' });
  world.onUseSkill = (casterId, message, started) => {
    skillUse.onUseSkill(casterId, message, started);
    cooldowns.started(message.skill, message.level, now);
    if (started) play.onEvent({ kind: 'skillOk', skillIndex: skillSlots.findIndex((s) => s.skill === message.skill) });
  };
  world.onOwnSkillHit = (skill, level) => cooldowns.hit(skill, level, now);

  // the hooks, as WorldScreen makes them
  const holdsWand = weapon === WAND;
  const hooks = {
    now: () => now, worldId: () => 1, inDuel: () => false, alive: () => true, flying: () => false, bagFull: () => false,
    gauges: () => ({ hp: 1000, maxHp: 1000, mp: server.mp, maxMp: 2000, fp: 300, maxFp: 300 }),
    inventory: () => new Map(), cooldownLeft: () => 0, useItem: () => false, say: () => {}, save: () => {},
    self: () => own, movers: () => world.movers.values(), rankOf: () => 1, attackable: (m) => m.kind === 'monster' && m.hp > 0,
    isPlayer: (id) => id === OWN_ID, partyIds: () => new Set<number>(),
    engage: (id) => {
      if (focus.targetId !== null && focus.targetId !== id) loop.stop('ground');
      loop.onMoverPressed(id, now, false);
      loop.onMoverPressed(id, now, true);
    },
    focusId: () => focus.targetId,
    walkTo: () => { log.walks++; },
    pick: () => false, itemThere: () => false, holdsWand: () => holdsWand,
    wandHold: (on) => { if (on) loop.attackButtonDown(now); else loop.attackButtonUp(now); },
    alert: () => {}, flashTitle: () => {}, keepAwake: () => {},
    actionSlotHasSkills: () => queue.length > 0,
    chainBusy: () => skillUse.execute !== 0 || skillUse.pending || skillUse.reserved || skillUse.commanding,
    useActionSlot: () => skillUse.useActionSlot(), useSkill: (i) => skillUse.useSlot(i),
    skillKnown: (i) => known[i] !== undefined, skillCostOk: (i) => server.mp >= known[i]!.levels[0]!.reqMp,
    skillCooldownMs: (i) => known[i]!.levels[0]!.cooldown, buffs: () => [], standing: () => true, buffSkillId: (i) => known[i]?.id,
    disengage: () => { gaveUp++; loop.stop('ground'); focus.select(null); own.act.clearDest(); },
    indexOf: () => MONSTER, lineBlocked: () => options.behindObject === true, partner: () => null, castOn: () => {}, follow: () => {}, followInAir: () => {},
    resurrectSkill: () => null, supportSkill: () => undefined, usageLeftMin: () => null, usageTick: () => {},
    ...casterHooks({
      self: () => own, own: () => numbers, loop: () => loop, skillUse: () => skillUse, focusId: () => focus.targetId,
      cost: (i) => known[i]?.levels[0], cooldownLeft: (id) => cooldowns.leftMs(id, now), now: () => now,
    }),
  } as AutoPlayHooks;
  const play = new AutoPlay(hooks, settings);
  const errors: unknown[] = [];
  play.onError = (error) => void errors.push(error);

  const run = (seconds: number): void => {
    for (let end = now + seconds * 1000; now < end; now += STEP_MS) {
      for (const wire of wires.filter((w) => w.at <= now)) { wires.splice(wires.indexOf(wire), 1); wire.run(); }
      numbers.mp = server.mp; // SETPOINTPARAM
      loop.onReleased(); // no finger is on the world, as WorldScreen says it each step
      play.step();
      loop.step(skillUse.step(own, (id) => world.movers.get(id)), now);
      world.step();
      for (const [m, f] of frames) {
        if (f.sets !== m.act.motionSets) Object.assign(f, { sets: m.act.motionSets, current: 0, old: -1 });
        if (m.act.paused > 0) continue;
        f.old = f.current;
        f.current = Math.min(f.current + 0.5, FRAMES - 1);
      }
      world.takeChanges();
    }
  };
  if (options.atOnce !== true) run(1.5); // past the skill timer the own mover starts with (m_SkillTimer)
  play.start();
  return { run, log, play, errors, server, loop, gaveUp: () => gaveUp, moved: () => Math.abs(own.act.body.pos[0] - 100) };
}

/** The longest time with no skill begun (ms). */
const longestGap = (at: number[]): number => Math.max(...at.slice(1).map((t, i) => t - at[i]!));

const JOBS = [
  { job: 'Elementor (staff)', weapon: STAFF, slot: [FIREBIRD, ICESHARK, VOID, FIREBIRD, ICESHARK] },
  { job: 'Psykeeper (wand)', weapon: WAND, slot: [BOMB, SPIRIT, DEMON, BOMB, SPIRIT] },
];
const ITEMS = [
  { items: 'no item', activition: false, refresher: false },
  { items: 'Activition', activition: true, refresher: false },
  { items: 'Refresher Hold', activition: false, refresher: true },
  { items: 'Activition and Refresher Hold', activition: true, refresher: true },
];

describe.each(JOBS)('Auto Play casters: $job keeps casting', ({ weapon, slot }) => {
  it.each(ITEMS)('a full Action Slot, $items: never a normal attack, a side step or a chain cut short', ({ activition, refresher }) => {
    const f = fight({ weapon, slot, activition, refresher });
    f.server.mp = refresher ? 100 : 1_000_000;
    f.run(60);
    expect(f.errors).toEqual([]);
    expect(f.play.farm).toBe('running');
    expect([f.log.melee, f.log.shots, f.log.walks, f.log.queueEnds, f.log.refused]).toEqual([0, 0, 0, 0, 0]);
    expect(f.moved()).toBeLessThan(0.5); // a staff does not run in to hit
    if (activition) expect(f.log.skills.slice(0, 5)).toEqual(slot.map((s) => s.name));
    expect(f.log.skills.length).toBeGreaterThan(15);
    expect(longestGap(f.log.castAt)).toBeLessThan(4500);
  });

  it('a cast the client dropped is asked for again, with no side step', () => {
    const f = fight({ weapon, slot, activition: true, refresher: true, atOnce: true });
    f.run(10);
    expect(f.errors).toEqual([]);
    expect([f.log.melee, f.log.shots, f.log.walks]).toEqual([0, 0, 0]);
    expect(f.log.skills.length).toBeGreaterThan(3);
  });

  it('kill after kill with both items: the next monster gets skills at once', () => {
    const f = fight({ weapon, slot, activition: true, refresher: true, hitsToKill: 3 });
    f.run(60);
    expect(f.errors).toEqual([]);
    expect([f.log.melee, f.log.shots, f.log.walks]).toEqual([0, 0, 0]);
    expect(longestGap(f.log.castAt)).toBeLessThan(6000);
  });

  it('nothing to cast: the normal attack', () => {
    const f = fight({ weapon, slot, settings: (s) => { s.skills.actionSlot = false; } });
    f.run(20);
    expect(f.log.skills).toEqual([]);
    if (weapon === WAND) expect(f.log.shots).toBeGreaterThan(2);
    else expect(f.moved()).toBeGreaterThan(5);
  });
});

describe('Auto Play casters: what stays as it was', () => {
  it('a sword keeps its auto attack', () => {
    const f = fight({ weapon: SWORD, slot: [] });
    f.run(20);
    expect(f.errors).toEqual([]);
    expect(f.log.melee).toBeGreaterThan(5);
    expect(f.log.walks).toBe(0);
  });

  it.each(JOBS)('$job: an object on the line is still stepped around', ({ weapon, slot }) => {
    const f = fight({ weapon, slot, behindObject: true });
    f.run(8);
    expect(f.errors).toEqual([]);
    expect(f.log.walks).toBeGreaterThan(0);
  });
});

describe('Auto Play casters: skills with a cooldown of their own', () => {
  it.each([
    { job: 'Elementor', weapon: STAFF, slot: [METEO, FIREBIRD, ICESHARK] },
    { job: 'Psykeeper', weapon: WAND, slot: [SQUARE, BOMB, SPIRIT] },
  ])('$job: the first skill cooling down, the others go instead of a refused chain', ({ weapon, slot }) => {
    for (const { activition, refresher } of ITEMS) {
      const f = fight({ weapon, slot, activition, refresher });
      f.server.mp = 1_000_000;
      f.run(60);
      expect(f.errors).toEqual([]);
      expect([f.log.melee, f.log.shots, f.log.walks, f.log.refused]).toEqual([0, 0, 0, 0]);
      expect(f.log.skills.filter((name) => name === slot[0]!.name).length).toBeGreaterThan(2);
      expect(longestGap(f.log.castAt)).toBeLessThan(5000);
    }
  });

  // owner 2026-12-20, "Ready Skill 3 and 4 not working properly": Windfield (no cooldown) in the second slot was taken
  // every time the first was cooling down, so the third and fourth never had a turn
  it('Elementor: the Ready skills take turns, one with no cooldown or not', () => {
    const f = fight({
      weapon: STAFF, slot: [LIGHTNING, WINDFIELD, METEO, BLIZZARD], activition: true, refresher: true,
      settings: (s) => { s.skills.ready = [0, 1, 2, 3]; s.skills.actionSlot = false; },
    });
    f.run(60);
    expect(f.errors).toEqual([]);
    expect(f.log.skills.slice(0, 4)).toEqual(['Lightingstorm', 'Windfield', 'Meteo Shower', 'Blizzard']);
    for (const name of ['Lightingstorm', 'Meteo Shower', 'Blizzard']) {
      expect(f.log.skills.filter((cast) => cast === name).length).toBeGreaterThanOrEqual(2); // Blizzard: 15 s off, 4 s cast
    }
    expect([f.log.melee, f.log.refused]).toEqual([0, 0]);
  });

  it('Elementor: 7 s of cast times up front is no stuck target (the 5 s rule)', () => {
    const f = fight({ weapon: STAFF, slot: [FIREBIRD, BLIZZARD, METEO, VOID, ICESHARK], activition: true, refresher: true });
    f.run(90);
    expect(f.errors).toEqual([]);
    expect([f.log.melee, f.log.walks, f.log.queueEnds]).toEqual([0, 0, 0]);
    expect(f.log.skills).toContain('Blizzard');
  });

  // owner 2026-12-16, "Still doing basic attacks": the big spells alone cool down together for 10 to 15 s (the World counts
  // a skill's own cooldown with Activition too), and the bot ran in and swung until the first was back
  describe.each([
    { job: 'Elementor', weapon: STAFF, slot: [METEO, LIGHTNING, SANDSTORM, BLIZZARD], casts: 10 },
    { job: 'Elementor', weapon: STAFF, slot: [BLIZZARD], casts: 2 },
    { job: 'Psykeeper', weapon: WAND, slot: [SQUARE], casts: 3 },
  ])('$job, $slot.length big spells alone', ({ weapon, slot, casts }) => {
    it.each([1.2, 3, 12])('every one cooling down, a monster at %d m: waited for, never a normal attack', (dist) => {
      for (const hitsToKill of [undefined, 1, 3]) {
        const f = fight({ weapon, slot, dist, activition: true, refresher: true, ...(hitsToKill === undefined ? {} : { hitsToKill }) });
        f.run(60);
        expect(f.errors).toEqual([]);
        expect([f.log.melee, f.log.shots, f.log.walks]).toEqual([0, 0, 0]);
        expect(f.moved()).toBeLessThan(0.5);
        expect(f.gaveUp()).toBe(0); // the wait is no stuck target
        expect(f.log.skills.length).toBeGreaterThanOrEqual(casts);
      }
    });
  });

  it('every skill refused by the World: never a normal attack, and the target is given up', () => {
    for (const { weapon, slot } of JOBS) {
      const f = fight({ weapon, slot, activition: true, refresher: true, refuseAll: true });
      f.run(40);
      expect(f.errors).toEqual([]);
      expect([f.log.melee, f.log.shots]).toEqual([0, 0]);
      expect(f.gaveUp()).toBeGreaterThan(0);
    }
  });

  it('no MP left and no item: the normal attack until there is some', () => {
    const f = fight({ weapon: STAFF, slot: [FIREBIRD, ICESHARK] });
    f.server.mp = 0;
    f.run(20);
    expect(f.log.skills).toEqual([]);
    expect(f.moved()).toBeGreaterThan(5);
    f.server.mp = 1_000_000;
    const before = f.log.melee;
    f.run(30);
    expect(f.log.skills.length).toBeGreaterThan(8);
    expect(f.log.melee - before).toBeLessThan(4);
  });
});
