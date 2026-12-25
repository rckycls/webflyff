import { describe, expect, it } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { AutoPlay, PENYA_AGAIN_MS } from '../src/world/autoplay/controller';
import type { AutoPlayHooks } from '../src/world/autoplay/controller';
import type { Gauges } from '../src/world/autoplay/potions';
import { defaultSettings } from '../src/world/autoplay/settings';
import type { AutoPlaySettings } from '../src/world/autoplay/settings';
import type { TargetMover } from '../src/world/autoplay/targets';

const HP_POT = 1001;
const US = 1;

type Mob = { -readonly [K in keyof TargetMover]: TargetMover[K] } & { pos: Vec3 };

function mob(objectId: number, x: number, z: number): Mob {
  const pos: Vec3 = [x, 0, z];
  return { objectId, kind: 'monster', hp: 100, maxHp: 100, flying: false, dest: null, act: { body: { pos } }, pos };
}

/** Fake hooks around a little world state the tests change. */
function world() {
  const selfPos: Vec3 = [0, 0, 0];
  const state = {
    now: 0,
    worldId: 1,
    inDuel: false,
    alive: true,
    flying: false,
    wand: false,
    bagFull: false,
    gauges: { hp: 1000, maxHp: 1000, mp: 500, maxMp: 500, fp: 300, maxFp: 300 } as Gauges,
    inventory: new Map<number, InventoryItem>([[10, { objectId: 10, itemId: HP_POT, count: 3 }]]),
    self: { objectId: US, kind: 'player', hp: 1000, maxHp: 1000, flying: false, dest: null, act: { body: { pos: selfPos } } } as TargetMover,
    selfPos,
    mobs: [] as Mob[],
    items: new Set<number>(),
    focus: null as number | null,
    used: [] as number[],
    said: [] as string[],
    saved: [] as AutoPlaySettings[],
    engaged: [] as number[],
    walks: [] as Vec3[],
    picks: [] as number[],
    wandHolds: [] as boolean[],
    alerts: 0,
    titles: [] as string[],
    actionSlot: true,
    chainBusy: false,
    slots: 0,
    skills: [] as number[],
    buffs: [] as Array<{ buffType: number; id: number; level: number; leftMs: number; totalMs: number }>,
    standing: true,
    awake: [] as boolean[],
    disengages: 0,
    throwMovers: false,
    kinds: new Map<number, number>(),
    blockedIds: new Set<number>(),
    partner: null as null | { objectId: number; hp: number; maxHp: number; pos: Vec3; dead: boolean; buffs: Array<{ buffType: number; id: number; level: number; leftMs: number; totalMs: number }>; flying?: boolean },
    casts: [] as Array<[number, number]>,
    follows: [] as number[],
    airFollows: [] as Array<number | null>,
    left: null as number | null,
    usageTicks: 0,
    usageMs: [] as number[],
    // 2026-12-02 (autoplay-rm): the party in view, the slots short of MP, and the skills' catalog rows
    party: new Set<number>(),
    noMp: new Set<number>(),
    skillRows: new Map<number, { id: number; name: string; exeTarget: number; useChance: number }>(),
    // 2026-12-16 (autoplay-perin): the carried penya, the bag button's uses left and the converts sent
    gold: 0,
    perinUses: undefined as number | null | undefined,
    perinBusy: false,
    converts: 0,
  };
  const hooks: AutoPlayHooks = {
    now: () => state.now,
    worldId: () => state.worldId,
    inDuel: () => state.inDuel,
    alive: () => state.alive,
    gauges: () => state.gauges,
    inventory: () => state.inventory,
    cooldownLeft: () => 0,
    useItem: (objectId) => { state.used.push(objectId); return true; },
    say: (text) => { state.said.push(text); },
    save: (s) => { state.saved.push(structuredClone(s)); },
    self: () => state.self,
    movers: () => { if (state.throwMovers) throw new Error('boom'); return state.mobs; },
    rankOf: () => 1,
    attackable: (m) => m.hp > 0,
    isPlayer: (id) => id === US || id >= 900,
    partyIds: () => state.party,
    flying: () => state.flying,
    engage: (id) => { state.engaged.push(id); state.focus = id; },
    focusId: () => state.focus,
    walkTo: (pos) => { state.walks.push([...pos] as Vec3); },
    pick: (id) => { state.picks.push(id); return true; },
    itemThere: (id) => state.items.has(id),
    bagFull: () => state.bagFull,
    holdsWand: () => state.wand,
    wandHold: (on) => { state.wandHolds.push(on); },
    alert: () => { state.alerts++; },
    flashTitle: (reason) => { state.titles.push(reason); },
    actionSlotHasSkills: () => state.actionSlot,
    chainBusy: () => state.chainBusy,
    useActionSlot: () => { state.slots++; },
    useSkill: (i) => { state.skills.push(i); },
    skillKnown: (i) => i !== 99,
    skillCostOk: (i) => !state.noMp.has(i),
    skillCooldownMs: () => 5000,
    buffs: () => state.buffs,
    standing: () => state.standing,
    buffSkillId: (i) => 100 + i,
    keepAwake: (on) => { state.awake.push(on); },
    disengage: () => { state.disengages++; state.focus = null; },
    indexOf: (m) => state.kinds.get(m.objectId) ?? 0,
    lineBlocked: (m) => state.blockedIds.has(m.objectId),
    partner: (playerId) => (playerId === 501 ? state.partner : null),
    castOn: (skillIndex, objectId) => { state.casts.push([skillIndex, objectId]); },
    follow: (objectId) => { state.follows.push(objectId); },
    followInAir: (objectId) => { if (state.airFollows.at(-1) !== objectId) state.airFollows.push(objectId); },
    resurrectSkill: () => 9,
    supportSkill: (i) => state.skillRows.get(i),
    usageLeftMin: () => state.left,
    usageTick: (ms) => { state.usageTicks++; state.usageMs.push(ms); },
    gold: () => state.gold,
    perinUsesLeft: () => state.perinUses,
    convertPenya: () => { if (state.perinBusy) return false; state.converts++; return true; },
  };
  return { state, hooks };
}

/** The hunting area centred where Start was pressed (the bot walks back to it), as before 2026-11-18. */
function startPoint(): AutoPlaySettings {
  const s = defaultSettings();
  s.farm.center = 'start';
  return s;
}

function potsOn(): AutoPlaySettings {
  const s = defaultSettings();
  s.pots.enabled = true;
  s.pots.rows.hp.itemIndex = HP_POT;
  return s;
}

/** Runs `steps` rules steps of 1000/60 ms. */
function run(play: AutoPlay, state: ReturnType<typeof world>['state'], steps: number): void {
  for (let i = 0; i < steps; i++) {
    state.now += 1000 / 60;
    play.step();
  }
}

describe('AutoPlay controller: auto pots (custom, owner 2026-11-15)', () => {
  it('pots on, HP low → useItem with the stack id', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    state.gauges = { ...state.gauges, hp: 300 };
    play.step();
    expect(state.used).toEqual([10]);
  });

  it('paces: two steps in a row use one item', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    state.gauges = { ...state.gauges, hp: 300 };
    play.step();
    state.now = 16;
    play.step();
    expect(state.used).toEqual([10]);
    state.now = 816;
    play.step();
    expect(state.used).toEqual([10, 10]);
  });

  it('pots off → nothing', () => {
    const { state, hooks } = world();
    const s = potsOn(); s.pots.enabled = false;
    const play = new AutoPlay(hooks, s);
    state.gauges = { ...state.gauges, hp: 300 };
    play.step();
    expect(state.used).toEqual([]);
  });

  it('dead → nothing', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    state.gauges = { ...state.gauges, hp: 0 };
    state.alive = false;
    play.step();
    expect(state.used).toEqual([]);
  });

  it('world 208 → nothing; in a duel → nothing', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    state.gauges = { ...state.gauges, hp: 300 };
    state.worldId = 208;
    play.step();
    state.worldId = 1;
    state.inDuel = true;
    play.step();
    expect(state.used).toEqual([]);
  });

  it('count 0 → one "no HP items left" line, not repeated each step; again after a refill runs out', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    state.inventory = new Map();
    play.step();
    play.step();
    expect(state.said).toEqual(['Auto pots: no HP items left.']);
    state.inventory = new Map([[11, { objectId: 11, itemId: HP_POT, count: 1 }]]);
    play.step();
    state.inventory = new Map();
    play.step();
    expect(state.said).toEqual(['Auto pots: no HP items left.', 'Auto pots: no HP items left.']);
  });

  it('saved() hands the current settings to the save hook', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    play.settings.pots.rows.hp.below = 70;
    play.saved();
    expect(state.saved).toHaveLength(1);
    expect(state.saved[0]!.pots.rows.hp.below).toBe(70);
  });
});

describe('AutoPlay controller: the farm bot (spec 6.2-6.5, 6.8)', () => {
  it('start in 208 → false, with the stop line; flying → false', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    state.worldId = 208;
    expect(play.start()).toBe(false);
    expect(state.said).toEqual(['Auto Play stopped: not allowed here.']);
    state.worldId = 1;
    state.flying = true;
    expect(play.start()).toBe(false);
    expect(play.farm).toBe('off');
  });

  it('start engages the nearest monster', () => {
    const { state, hooks } = world();
    state.mobs = [mob(20, 8, 0), mob(21, 3, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.start()).toBe(true);
    expect(state.said).toEqual(['Auto Play started.']);
    run(play, state, 1);
    expect(state.engaged).toEqual([21]);
    expect(play.phase).toBe('fighting');
  });

  it('a kill → engages the next', () => {
    const { state, hooks } = world();
    const first = mob(21, 3, 0), second = mob(20, 8, 0);
    state.mobs = [first, second];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 1);
    first.hp = 0;
    state.mobs = [second];
    play.onEvent({ kind: 'kill', targetId: 21, pos: first.pos });
    run(play, state, 2);
    expect(state.engaged).toEqual([21, 20]);
  });

  it('a target that leaves the radius mid-fight is still fought (Review Focus 1)', () => {
    const { state, hooks } = world();
    const runner = mob(21, 3, 0);
    state.mobs = [runner, mob(22, 10, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 1);
    runner.pos[0] = 25;
    play.onEvent({ kind: 'hit', attackerId: US, victimId: 21 });
    run(play, state, 60);
    expect(new Set(state.engaged)).toEqual(new Set([21]));
  });

  it('no target and 4 m from the anchor → walks back to it', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, startPoint());
    play.start();
    state.selfPos[0] = 4;
    run(play, state, 40);
    expect(state.walks[0]).toEqual([0, 0, 0]);
    expect(play.phase).toBe('returning');
  });

  it('a cleared walk (the tab hidden: stopOwnMover) is sent again within a second (Review Focus 5)', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, startPoint());
    play.start();
    state.selfPos[0] = 6;
    run(play, state, 30);
    expect(state.walks).toHaveLength(1);
    run(play, state, 61);
    expect(state.walks).toHaveLength(2);
  });

  it('5 s without an attack of ours → another target (owner 2026-11-17)', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0), mob(22, 9, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 60 * 5 - 5);
    expect(state.engaged.at(-1)).toBe(21);
    run(play, state, 10);
    expect(state.engaged.at(-1)).toBe(22);
  });

  it('our hit, swing or skill on the target starts the 5 s again', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0), mob(22, 9, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 60 * 4);
    play.onEvent({ kind: 'hit', attackerId: US, victimId: 21 });
    run(play, state, 60 * 3);
    play.onEvent({ kind: 'swing', attackerId: US, targetId: 21 });
    run(play, state, 60 * 3);
    play.onEvent({ kind: 'skillOk', skillIndex: 3 });
    run(play, state, 60 * 3);
    expect(new Set(state.engaged)).toEqual(new Set([21]));
    run(play, state, 60 * 3);
    expect(state.engaged.at(-1)).toBe(22);
  });

  it('3 stuck in a row → walks back to the anchor', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0), mob(22, 6, 0), mob(23, 9, 0), mob(24, 12, 0)];
    const play = new AutoPlay(hooks, startPoint());
    play.start();
    state.selfPos[0] = 5;
    run(play, state, 61 * 16);
    expect(state.walks.some((w) => w[0] === 0 && w[1] === 0 && w[2] === 0)).toBe(true);
  });

  it('an item 2 m from our kill 1 s later is picked; one there 2 s before the kill is not', () => {
    const { state, hooks } = world();
    const m = mob(21, 3, 0);
    state.mobs = [m];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 1);
    play.onEvent({ kind: 'itemAppeared', id: 50, pos: [3, 0, 1] });
    state.items.add(50);
    run(play, state, 120);
    m.hp = 0;
    state.mobs = [];
    play.onEvent({ kind: 'kill', targetId: 21, pos: m.pos });
    run(play, state, 60);
    play.onEvent({ kind: 'itemAppeared', id: 51, pos: [4, 0, 1] });
    state.items.add(51);
    run(play, state, 2);
    expect(state.picks).toEqual([51]);
    expect(play.phase).toBe('looting');
  });

  it('pickRefused → the next item', () => {
    const { state, hooks } = world();
    const m = mob(21, 3, 0);
    state.mobs = [m];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 1);
    m.hp = 0;
    state.mobs = [];
    play.onEvent({ kind: 'kill', targetId: 21, pos: m.pos });
    for (const id of [51, 52]) { play.onEvent({ kind: 'itemAppeared', id, pos: [3, 0, 0] }); state.items.add(id); }
    run(play, state, 2);
    expect(play.lootingId).toBe(51);
    play.onEvent({ kind: 'pickRefused', id: 51 });
    run(play, state, 2);
    expect(state.picks).toEqual([51, 52]);
  });

  it('bag full → no pick, still engages', () => {
    const { state, hooks } = world();
    const m = mob(21, 3, 0);
    state.mobs = [m];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 1);
    m.hp = 0;
    play.onEvent({ kind: 'bagFull' });
    state.bagFull = true;
    play.onEvent({ kind: 'kill', targetId: 21, pos: m.pos });
    play.onEvent({ kind: 'itemAppeared', id: 51, pos: [3, 0, 0] });
    state.items.add(51);
    state.mobs = [mob(22, 6, 0)];
    run(play, state, 2);
    expect(state.picks).toEqual([]);
    expect(state.engaged).toEqual([21, 22]);
    expect(play.bagIsFull).toBe(true);
  });

  it('2026-12-10: an Event GM cannot start either mode', () => {
    const { state, hooks } = world();
    const play = new AutoPlay({ ...hooks, eventGm: () => true }, defaultSettings());
    expect(play.start()).toBe(false);
    expect(play.startSupport()).toBe(false);
    expect(play.farm).not.toBe('running');
    expect(state.said).toEqual(["Event GMs can't use Auto Play.", "Event GMs can't use Auto Play."]);
  });

  it('died → stopped, "you died", one line, the alert and the title', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    play.onEvent({ kind: 'died' });
    play.onEvent({ kind: 'died' });
    expect(play.farm).toBe('stopped');
    expect(play.lastStop).toBe('you died');
    expect(state.said).toEqual(['Auto Play started.', 'Auto Play stopped: you died.']);
    expect([state.alerts, state.titles]).toEqual([1, ['you died']]);
  });

  it('stop after 60 min → "time limit" at 60 min', () => {
    const { state, hooks } = world();
    const s = defaultSettings();
    s.farm.stopAfterMin = 60;
    const play = new AutoPlay(hooks, s);
    play.start();
    state.now = 59 * 60_000;
    play.step();
    expect(play.farm).toBe('running');
    state.now = 60 * 60_000;
    play.step();
    expect(play.lastStop).toBe('time limit');
  });

  it('HP 15 % with no HP item → "low HP, no potions"; with potions on and in stock it goes on', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, potsOn());
    play.start();
    state.gauges = { ...state.gauges, hp: 150 };
    play.step();
    expect(play.farm).toBe('running');
    state.inventory = new Map();
    play.step();
    expect(play.lastStop).toBe('low HP, no potions');
  });

  it('the screen is kept on while the farm bot runs (spec 6.10)', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    play.stop('time limit');
    expect(state.awake).toEqual([true, false]);
  });

  it('a wand is held on a target and let go at the stop', () => {
    const { state, hooks } = world();
    state.wand = true;
    state.actionSlot = false;
    state.mobs = [mob(21, 3, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 3);
    play.stop('you took control');
    expect(state.wandHolds).toEqual([true, false]);
  });
});

describe('AutoPlay controller: auto skills and buffs (spec 6.4, 6.7)', () => {
  function fighting(settings = defaultSettings()) {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0)];
    const play = new AutoPlay(hooks, settings);
    play.start();
    run(play, state, 1);
    return { state, play };
  }

  it('a ready skill goes before the Action Slot; then the Action Slot', () => {
    const s = defaultSettings();
    s.skills.ready = [7];
    const { state, play } = fighting(s);
    run(play, state, 61);
    expect(state.skills).toEqual([7]);
    play.onEvent({ kind: 'skillOk', skillIndex: 7 });
    run(play, state, 70);
    expect(state.slots).toBe(1);
  });

  it('the Action Slot is not fired while the chain runs, and again 1 s after it ended', () => {
    const { state, play } = fighting();
    run(play, state, 61);
    expect(state.slots).toBe(1);
    state.chainBusy = true;
    run(play, state, 200);
    expect(state.slots).toBe(1);
    state.chainBusy = false;
    play.onEvent({ kind: 'hit', attackerId: US, victimId: 21 }); // the chain's skills land (the 5 s rule, 2026-11-17)
    play.onEvent({ kind: 'chainEnded' });
    run(play, state, 50);
    expect(state.slots).toBe(1);
    run(play, state, 20);
    expect(state.slots).toBe(2);
  });

  it('Use Action Slot off → only auto attack', () => {
    const s = defaultSettings();
    s.skills.actionSlot = false;
    const { state, play } = fighting(s);
    run(play, state, 300);
    expect([state.slots, state.skills]).toEqual([0, []]);
  });

  it('a buff is cast between fights, not while a monster hits us', () => {
    const { state, hooks } = world();
    const s = defaultSettings();
    s.skills.buffs = [{ kind: 'skill', index: 4 }];
    const play = new AutoPlay(hooks, s);
    play.start();
    play.onEvent({ kind: 'hit', attackerId: 30, victimId: US });
    run(play, state, 2);
    expect(state.skills).toEqual([]);
    state.now += 6000;
    run(play, state, 2);
    expect(state.skills).toEqual([4]);
    expect(play.phase).toBe('buffing');
    state.buffs = [{ buffType: 1, id: 104, level: 1, leftMs: 60_000, totalMs: 60_000 }];
    run(play, state, 200);
    expect(state.skills).toEqual([4]);
  });

  it('a buff waits while the player moves', () => {
    const { state, hooks } = world();
    const s = defaultSettings();
    s.skills.buffs = [{ kind: 'skill', index: 4 }];
    const play = new AutoPlay(hooks, s);
    play.start();
    state.standing = false;
    run(play, state, 10);
    expect(state.skills).toEqual([]);
  });
});

describe('AutoPlay in a hidden tab (spec 6.10): the rules step from the worker clock, not from frames', () => {
  it('worker pulses alone (no frame) keep the farm bot engaging, kill after kill; the saver stops only the drawing', async () => {
    const { SimulationClock } = await import('../src/world/simulationClock');
    const { SaverScreen } = await import('../src/world/hud/autoPlay/saverScreen');
    const { state, hooks } = world();
    const first = mob(21, 3, 0), second = mob(22, 6, 0);
    state.mobs = [first, second];
    const play = new AutoPlay(hooks, defaultSettings());
    let pulse: (() => void) | null = null, clockNow = 0, drawing = true;
    const saver = new SaverScreen(play, { isPhone: () => false, autoOpen: () => true, gauges: () => state.gauges, onShow: (shown) => { drawing = !shown; } }, {
      createElement: () => ({ append() {}, addEventListener() {}, setAttribute() {}, style: {}, dataset: {}, className: '', hidden: true, textContent: '' }),
    } as unknown as Document);
    const clock = new SimulationClock((steps) => {
      for (let i = 0; i < steps; i++) { state.now += 1000 / 60; play.step(); saver.step(state.now); }
    }, () => false, () => ({ addEventListener: (_type, listener) => { pulse = listener; }, terminate: () => {} }), () => clockNow);
    play.start();
    saver.show();
    expect(drawing).toBe(false);
    for (let i = 0; i < 10; i++) { clockNow += 50; pulse!(); }
    expect(state.engaged).toEqual([21]);
    first.hp = 0;
    state.mobs = [second];
    play.onEvent({ kind: 'kill', targetId: 21, pos: first.pos });
    for (let i = 0; i < 10; i++) { clockNow += 50; pulse!(); }
    expect(state.engaged).toEqual([21, 22]);
    expect(play.farm).toBe('running');
    clock.dispose();
  });
});

describe('AutoPlay controller: the review fixes (2026-11-15)', () => {
  it('dispose (log out, a world gone) lets the screen sleep again, without a chat line', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    play.dispose();
    expect(state.awake).toEqual([true, false]);
    expect(state.said).toEqual(['Auto Play started.']);
    expect(play.farm).toBe('off');
  });

  it('a stuck target is let go (the V15 auto attack no longer chases it), and so before walking home', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0)];
    const play = new AutoPlay(hooks, startPoint());
    play.start();
    run(play, state, 61 * 10);
    expect(state.disengages).toBe(1);
    expect(play.phase).not.toBe('fighting');
    state.focus = 21;
    state.selfPos[0] = 30;
    run(play, state, 2);
    expect(state.disengages).toBe(2);
    expect(state.walks.at(-1)).toEqual([0, 0, 0]);
  });

  it('a wand is not held again while a fired Action Slot waits for its answer (a press would drop it)', () => {
    const { state, hooks } = world();
    state.wand = true;
    state.mobs = [mob(21, 3, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 3);
    expect(state.slots).toBe(1);
    run(play, state, 120);
    expect(state.wandHolds).toEqual([]);
    play.onEvent({ kind: 'chainEnded' });
    run(play, state, 30);
    expect(state.wandHolds).toEqual([]);
    state.chainBusy = true;
    run(play, state, 60);
    expect(state.wandHolds).toEqual([]);
  });

  it('a buff item is used once, the bot does not stand for it, and one whose buff never shows is skipped with a line', () => {
    const { state, hooks } = world();
    const s = defaultSettings();
    s.skills.buffs = [{ kind: 'item', index: 2001 }];
    state.inventory = new Map([[40, { objectId: 40, itemId: 2001, count: 5 }]]);
    const play = new AutoPlay(hooks, s);
    play.start();
    run(play, state, 2);
    expect(state.used).toEqual([40]);
    run(play, state, 30);
    expect(play.phase).not.toBe('buffing');
    run(play, state, 200);
    expect(state.said).toContain('Auto Play: a buff item showed no buff, so it is skipped.');
    run(play, state, 1200);
    expect(state.used).toEqual([40]);
  });

  it('a buff item whose buff shows is used again only when it runs low', () => {
    const { state, hooks } = world();
    const s = defaultSettings();
    s.skills.buffs = [{ kind: 'item', index: 2001 }];
    state.inventory = new Map([[40, { objectId: 40, itemId: 2001, count: 5 }]]);
    const play = new AutoPlay(hooks, s);
    play.start();
    run(play, state, 2);
    state.buffs = [{ buffType: 3, id: 2001, level: 1, leftMs: 600_000, totalMs: 600_000 }];
    run(play, state, 600);
    expect(state.used).toEqual([40]);
    expect(state.said.some((line) => line.includes('skipped'))).toBe(false);
  });

  it('an error inside Auto Play stops it ("error") and never reaches the game\'s rules step', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    state.throwMovers = true;
    expect(() => play.step()).not.toThrow();
    expect(play.lastStop).toBe('error');
    expect(() => play.step()).not.toThrow();
  });
});

describe('AutoPlay controller: obstacles and the owner\'s options (2026-11-17)', () => {
  it('blocked on the way (no step closer and no attack for 1.5 s, still far): a side step, then at it again', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 10, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 85);
    expect(state.walks).toEqual([]);
    run(play, state, 10);
    expect(state.disengages).toBe(1);
    expect(state.walks).toHaveLength(1);
    const [x, , z] = state.walks[0]!;
    expect(Math.abs(x)).toBeLessThan(0.01);
    expect(Math.abs(Math.abs(z) - 4)).toBeLessThan(0.01);
    run(play, state, 60);
    expect(state.engaged).toEqual([21]);
    run(play, state, 30);
    expect(state.engaged).toEqual([21, 21]);
  });

  it('no side step while close (within 4 m): only the 5 s rule', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 60 * 4);
    expect(state.walks).toEqual([]);
  });

  it('a monster behind an obstacle gives way to a clear one', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0), mob(22, 9, 0)];
    state.blockedIds.add(21);
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 1);
    expect(state.engaged).toEqual([22]);
  });

  it('only the chosen kinds; Avoid giants off lets a giant be chosen', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0), mob(22, 9, 0)];
    state.kinds.set(21, 100).set(22, 200);
    const s = defaultSettings();
    s.farm.only = [200];
    const play = new AutoPlay(hooks, s);
    play.start();
    run(play, state, 1);
    expect(state.engaged).toEqual([22]);
    const giants = world();
    giants.state.mobs = [mob(30, 3, 0)];
    const g = defaultSettings();
    g.farm.avoidGiants = false;
    const rank7 = { ...giants.hooks, rankOf: () => 7 };
    const play2 = new AutoPlay(rank7, g);
    play2.start();
    run(play2, giants.state, 1);
    expect(giants.state.engaged).toEqual([30]);
  });
});

describe('AutoPlay: the farm centre (2026-11-17)', () => {
  it('anchorAt: where Start was pressed while it runs, null otherwise', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.anchorAt).toBeNull();
    state.selfPos[0] = 7;
    play.start();
    state.selfPos[0] = 9;
    expect(play.anchorAt).toEqual([7, 0, 0]);
    play.stop('time limit');
    expect(play.anchorAt).toBeNull();
  });
});

describe('AutoPlay controller: Support mode (owner 2026-11-17)', () => {
  const PAL = 77, HEAL = 3, BLESS = 6;
  function support() {
    const w = world();
    w.state.partner = { objectId: PAL, hp: 1000, maxHp: 1000, pos: [2, 0, 0], dead: false, buffs: [{ buffType: 1, id: 106, level: 1, leftMs: 600_000, totalMs: 600_000 }] };
    const s = defaultSettings();
    s.support.partnerPlayerId = 501;
    s.support.partnerName = 'Rocky';
    s.support.heals = [HEAL];
    s.support.buffs = [BLESS];
    const play = new AutoPlay(w.hooks, s);
    return { ...w, play };
  }

  it('refused with no partner, and in the Arena; allowed in an instance dungeon (121)', () => {
    const { state, play } = support();
    play.settings.support.partnerPlayerId = 0;
    expect(play.startSupport()).toBe(false);
    expect(state.said.at(-1)).toBe('Auto Play stopped: no partner.');
    play.settings.support.partnerPlayerId = 501;
    state.worldId = 208;
    expect(play.startSupport()).toBe(false);
    state.worldId = 121;
    expect(play.startSupport()).toBe(true);
    expect(state.said.at(-1)).toBe('Support started.');
    expect(play.mode).toBe('support');
    expect(play.settings.mode).toBe('support');
  });

  it('the partner under 70 % → one heal on them (then waits for the answer)', () => {
    const { state, play } = support();
    play.startSupport();
    state.partner!.hp = 600;
    run(play, state, 30);
    expect(state.casts).toEqual([[HEAL, PAL]]);
  });

  // 2026-12-02 (resurrection-confirm): the World asks the dead partner (their confirm box) and ignores more casts until they
  // answer; Support leaves them RESURRECT_AGAIN_MS to say Yes, and stops once they are up
  it('the partner dead → one Resurrection; once the World took it, none again for 10 s; none once the partner is up', () => {
    const { state, play } = support();
    play.startSupport();
    state.partner!.dead = true;
    state.partner!.hp = 0;
    run(play, state, 2);
    expect(state.casts).toEqual([[9, PAL]]);
    play.onEvent({ kind: 'skillOk', skillIndex: 9 });
    run(play, state, 60 * 9); // past the skill's own 5 s timer, inside the 10 s hold
    expect(state.casts).toEqual([[9, PAL]]);
    run(play, state, 60 * 2); // the partner said No (or nothing): asked again
    expect(state.casts).toEqual([[9, PAL], [9, PAL]]);
    play.onEvent({ kind: 'skillOk', skillIndex: 9 });
    // Yes: the World's RESURRECTION and SETPOINTPARAM get them up
    state.partner!.dead = false;
    state.partner!.hp = 900;
    run(play, state, 60 * 15);
    expect(state.casts.filter(([i]) => i === 9)).toHaveLength(2);
    expect(play.mode).toBe('support');
  });

  it('a Resurrection the World refused holds nothing back: cast again as its timer allows', () => {
    const { state, play } = support();
    play.startSupport();
    state.partner!.dead = true;
    state.partner!.hp = 0;
    run(play, state, 2);
    play.onEvent({ kind: 'skillRefused', skillIndex: 9 });
    run(play, state, 60 * 7);
    expect(state.casts).toEqual([[9, PAL], [9, PAL]]);
  });

  it('a partner buff gone → recast on them; far partner → follow, again each second', () => {
    const { state, play } = support();
    play.startSupport();
    state.partner!.buffs = [];
    run(play, state, 2);
    expect(state.casts).toEqual([[BLESS, PAL]]);
    play.onEvent({ kind: 'skillOk', skillIndex: BLESS });
    state.partner!.buffs = [{ buffType: 1, id: 106, level: 1, leftMs: 600_000, totalMs: 600_000 }];
    state.partner!.pos = [20, 0, 0];
    run(play, state, 120);
    expect(state.follows.length).toBeGreaterThanOrEqual(1);
    expect(state.follows.every((id) => id === PAL)).toBe(true);
    expect(play.phase).toBe('following');
  });

  it('never attacks: a monster near is left alone', () => {
    const { state, play } = support();
    state.mobs = [mob(21, 3, 0)];
    play.startSupport();
    run(play, state, 120);
    expect(state.engaged).toEqual([]);
  });

  it('the partner out of sight 10 s → "partner gone"', () => {
    const { state, play } = support();
    play.startSupport();
    state.partner = null;
    run(play, state, 595);
    expect(play.farm).toBe('running');
    run(play, state, 10);
    expect(play.lastStop).toBe('partner gone');
  });

  it('a whisper from the partner does not stop it; from anyone else it does', () => {
    const { play } = support();
    play.startSupport();
    play.onEvent({ kind: 'whisper', from: 'Rocky' });
    expect(play.farm).toBe('running');
    play.onEvent({ kind: 'whisper', from: 'GM_Ann' });
    expect(play.lastStop).toBe('message from GM_Ann');
  });

  it('2026-11-30 (fly-follow): a partner flying → the screen\'s follow, no cast; both landed → let go, casts again', () => {
    const { state, play } = support();
    play.startSupport();
    state.partner!.flying = true;
    state.partner!.hp = 600; // a heal would be due on the ground
    run(play, state, 30);
    expect(state.airFollows).toEqual([PAL]);
    expect(state.casts).toEqual([]);
    expect(play.phase).toBe('following');
    state.partner!.flying = false;
    run(play, state, 30);
    expect(state.airFollows).toEqual([PAL, null]);
    expect(state.casts).toEqual([[HEAL, PAL]]);
  });

  it('2026-11-30 (fly-follow): flying itself → only the follow; starts while flying; a take-off does not stop it', () => {
    const { state, play } = support();
    state.flying = true;
    expect(play.startSupport()).toBe(true);
    play.onEvent({ kind: 'flying' });
    expect(play.farm).toBe('running');
    state.partner!.buffs = [];
    run(play, state, 30);
    expect(state.casts).toEqual([]);
    expect(state.airFollows).toEqual([PAL]);
    play.stop('you took control');
    expect(state.airFollows).toEqual([PAL, null]); // the screen's follow let go
  });

  it('2026-11-30 (fly-follow): the farm bot still stops at a take-off', () => {
    const { state, hooks } = world();
    state.mobs = [mob(21, 3, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    play.onEvent({ kind: 'flying' });
    expect(play.lastStop).toBe('flying');
  });

  it('startMode: the AUTO button starts the mode last started', () => {
    const { state, play } = support();
    play.startSupport();
    play.stop('you took control');
    expect(play.startMode()).toBe(true);
    expect(play.mode).toBe('support');
    play.stop('you took control');
    state.mobs = [mob(21, 3, 0)];
    play.start();
    play.stop('you took control');
    play.startMode();
    expect(play.mode).toBe('farm');
  });

  // 2026-12-02 (autoplay-rm), the owner's Ringmaster: "on auto support my rm keep buffing my dps even without the range it
  // is geburah"; "RM not autohealing as support"
  it('owner: Geburah Tiphreth: partner out of the party → never cast, said once; in it but far → follow, no cast; near → once', () => {
    const { state, play } = support();
    const GEB = 8; // its buff: id 108 (buffSkillId)
    state.skillRows.set(GEB, { id: 150, name: 'Geburah Tiphreth', exeTarget: 13, useChance: 1 });
    play.settings.support.buffs = [GEB];
    play.startSupport();
    run(play, state, 120);
    expect(state.casts).toEqual([]);
    expect(state.said.filter((line) => line.includes('party members only')))
      .toEqual(['Auto Play: Geburah Tiphreth reaches party members only, so it waits until Rocky is in your party.']);
    state.party = new Set([PAL]);
    state.partner!.pos = [12, 0, 0];
    run(play, state, 120);
    expect(state.casts).toEqual([]);
    expect(state.follows.length).toBeGreaterThanOrEqual(1);
    expect(play.phase).toBe('following');
    state.partner!.pos = [3, 0, 0];
    run(play, state, 2);
    expect(state.casts).toEqual([[GEB, PAL]]);
    play.onEvent({ kind: 'skillOk', skillIndex: GEB });
    state.partner!.buffs.push({ buffType: 1, id: 108, level: 1, leftMs: 20_000, totalMs: 20_000 });
    run(play, state, 600);
    expect(state.casts).toEqual([[GEB, PAL]]); // not again while it is on
    expect(state.said.filter((line) => line.includes('party members only'))).toHaveLength(1);
  });

  it('owner: healing before buffing: the partner hurt, the heal short of MP → no buff (own or partner\'s) until it heals', () => {
    const { state, play } = support();
    play.settings.skills.buffs = [{ kind: 'skill', index: 4 }];
    state.partner!.buffs = [];
    state.partner!.hp = 600;
    state.noMp.add(HEAL);
    play.startSupport();
    run(play, state, 120);
    expect(state.casts).toEqual([]);
    expect(state.skills).toEqual([]);
    state.noMp.delete(HEAL);
    run(play, state, 2);
    expect(state.casts).toEqual([[HEAL, PAL]]);
  });

  it('Heal Rain as the heal: heals the partner in the party only; out of it, a second heal on the target does', () => {
    const { state, play } = support();
    const RAIN = 5;
    state.skillRows.set(RAIN, { id: 144, name: 'Heal Rain', exeTarget: 13, useChance: 1 });
    play.settings.support.heals = [RAIN, HEAL];
    state.partner!.hp = 600;
    play.startSupport();
    run(play, state, 2);
    expect(state.casts).toEqual([[HEAL, PAL]]);
    play.onEvent({ kind: 'skillOk', skillIndex: HEAL });
    state.party = new Set([PAL]);
    run(play, state, 120);
    expect(state.casts).toEqual([[HEAL, PAL], [RAIN, PAL]]);
  });
});

// 2026-12-03 (autoplay-support-16), the owner's full-support Ringmaster: "it can't use full buff it always spam buff the
// first buff on the slot... if the canon ball is on the first slot, it always spam cannon ball and the next slot is not
// working". Here a little World: a cast goes where the client aims it (`castOn`: on that mover, the focus set to it, none
// for oneself; `useSkill`: on the focus, as SkillUse.useSlot does, or on oneself with none), USESKILL answers it 100 ms
// later (`skillOk`), and its buff goes on at the cast's hit, 1.5 s after that (a 1 s casting time and the release).
describe('AutoPlay controller: a full-support Ringmaster\'s buffs (owner 2026-12-03)', () => {
  const PAL = 77, CANNON = 3, BEEF = 4, HEAP = 5, MENTAL = 6, HASTE = 7, CATS = 8;
  const ANSWER_MS = 100, HIT_MS = 1500;
  /** Support with the partner targeted ("Use target"), `partnerBuffs` on the Support tab, `ownBuffs` on the Skills tab. */
  function fsrm(partnerBuffs: number[], ownBuffs: number[] = [], lands: (skillIndex: number) => boolean = () => true) {
    const w = world();
    const { state } = w;
    state.partner = { objectId: PAL, hp: 1000, maxHp: 1000, pos: [2, 0, 0], dead: false, buffs: [] };
    state.focus = PAL;
    const s = defaultSettings();
    s.support.partnerPlayerId = 501;
    s.support.partnerName = 'Rocky';
    s.support.buffs = partnerBuffs;
    s.skills.buffs = ownBuffs.map((index) => ({ kind: 'skill' as const, index }));
    /** Every cast the World saw: [the slot, the mover it went on]. */
    const landed: Array<[number, number]> = [];
    const later: Array<{ at: number; then: () => void }> = [];
    let play: AutoPlay;
    const aim = (skillIndex: number, on: number): void => {
      landed.push([skillIndex, on]);
      state.chainBusy = true;
      const answered = state.now + ANSWER_MS;
      later.push({ at: answered, then: () => { state.chainBusy = false; play.onEvent({ kind: 'skillOk', skillIndex }); } });
      if (!lands(skillIndex)) return;
      later.push({ at: answered + HIT_MS, then: () => {
        const list = on === US ? state.buffs : state.partner!.buffs;
        const id = 100 + skillIndex, at = list.findIndex((b) => b.id === id);
        const buff = { buffType: 1, id, level: 1, leftMs: 180_000, totalMs: 180_000 };
        if (at >= 0) list[at] = buff;
        else list.push(buff);
      } });
    };
    const hooks: AutoPlayHooks = {
      ...w.hooks,
      castOn: (skillIndex, objectId) => { state.focus = objectId === US ? null : objectId; aim(skillIndex, objectId); },
      useSkill: (skillIndex) => aim(skillIndex, state.focus ?? US),
      skillCooldownMs: () => 0,
    };
    play = new AutoPlay(hooks, s);
    /** `seconds` of rules steps, the World's answers and hits coming in as they fall due. */
    const live = (seconds: number): void => {
      for (let i = 0; i < seconds * 60; i++) {
        state.now += 1000 / 60;
        for (const due of later.filter((l) => l.at <= state.now)) {
          later.splice(later.indexOf(due), 1);
          due.then();
        }
        play.step();
      }
    };
    return { state, play, landed, live };
  }

  it('owner: the Support tab\'s buffs each cast once on the partner, in slot order, not the first again before it shows', () => {
    const { play, landed, live } = fsrm([CANNON, BEEF, HEAP, MENTAL, HASTE, CATS]);
    play.startSupport();
    live(30);
    expect(landed).toEqual([CANNON, BEEF, HEAP, MENTAL, HASTE, CATS].map((i) => [i, PAL]));
    expect(play.phase).toBe('supporting');
  });

  it('owner: Skills tab buffs go on the Ringmaster (not on the targeted partner), and the Support tab\'s all go on the partner', () => {
    const { state, play, landed, live } = fsrm([CANNON, BEEF, HEAP], [CANNON, BEEF]);
    play.startSupport();
    live(30);
    expect(landed.filter(([, on]) => on === US)).toEqual([[CANNON, US], [BEEF, US]]);
    expect(landed.filter(([, on]) => on === PAL)).toEqual([[CANNON, PAL], [BEEF, PAL], [HEAP, PAL]]);
    expect(state.buffs.map((b) => b.id)).toEqual([103, 104]);
    expect(state.partner!.buffs.map((b) => b.id)).toEqual([103, 104, 105]);
  });

  it('kept up: a buff ending is cast again once, the others left alone', () => {
    const { state, play, landed, live } = fsrm([CANNON, BEEF]);
    play.startSupport();
    live(10);
    expect(landed).toHaveLength(2);
    state.partner!.buffs[0] = { ...state.partner!.buffs[0]!, leftMs: 8_000 }; // Cannon Ball with 8 s left
    live(10);
    expect(landed).toEqual([[CANNON, PAL], [BEEF, PAL], [CANNON, PAL]]);
  });

  it('a buff the World took that never shows: the next slots go meanwhile; tried again, skipped after 3 in a row, said once', () => {
    const { state, play, landed, live } = fsrm([CANNON, BEEF, HEAP], [], (i) => i !== CANNON);
    state.skillRows.set(CANNON, { id: 103, name: 'Cannon Ball', exeTarget: 9, useChance: 4 });
    play.startSupport();
    live(5);
    expect(landed.slice(0, 3)).toEqual([[CANNON, PAL], [BEEF, PAL], [HEAP, PAL]]);
    live(60);
    expect(landed.filter(([i]) => i === CANNON)).toHaveLength(3);
    expect(state.said.filter((line) => line.includes('skipped')))
      .toEqual(['Auto Play: Cannon Ball showed no buff on Rocky, so it is skipped.']);
    expect(play.farm).toBe('running');
  });

  it('a party skill (Geburah Tiphreth) the partner was out of range for is cast again, never skipped', () => {
    const GEB = 9; // its buff: id 109 (buffSkillId)
    const { state, play, landed, live } = fsrm([GEB], [], () => false);
    state.skillRows.set(GEB, { id: 150, name: 'Geburah Tiphreth', exeTarget: 13, useChance: 1 });
    state.party = new Set([PAL]);
    play.startSupport();
    live(60);
    expect(landed.length).toBeGreaterThanOrEqual(5);
    expect(landed.every(([i, on]) => i === GEB && on === PAL)).toBe(true);
    expect(state.said.filter((line) => line.includes('skipped'))).toEqual([]);
  });
});

// 2026-11-30 (blinkpool): the owner's screenshot: Support mode, "Blinkpool is not in the browser yet." over and over. The
// client refused the skill and sent nothing, so no answer came; the bot waited its 5 s for one and cast it again, for ever.
describe('AutoPlay controller: a skill the client refuses (2026-11-30, blinkpool)', () => {
  const PAL = 77;
  /**
   * Support mode beside a partner with full HP, the own buff list holding slot 4, whose buff never shows. Each cast of the
   * bot is answered at once by the next of `outcomes` ('fail' when none is left): the client's refusal (`skillFailed`,
   * as SkillUse.onRefused tells it) or the server's USESKILL (`skillOk`).
   */
  function refusing(outcomes: Array<'ok' | 'fail'> = []) {
    const w = world();
    w.state.partner = { objectId: PAL, hp: 1000, maxHp: 1000, pos: [2, 0, 0], dead: false, buffs: [] };
    const s = defaultSettings();
    s.support.partnerPlayerId = 501;
    s.support.partnerName = 'Rocky';
    s.skills.buffs = [{ kind: 'skill', index: 4 }];
    // 2026-12-03 (autoplay-support-16): Support casts the own buffs on oneself (castOn), kept here with the skills used
    const hooks: AutoPlayHooks = {
      ...w.hooks,
      castOn: (skillIndex, objectId) => { if (objectId === US) w.state.skills.push(skillIndex); else w.state.casts.push([skillIndex, objectId]); },
    };
    const play = new AutoPlay(hooks, s);
    play.startSupport();
    let told = 0;
    const runAnswering = (steps: number): void => {
      for (let i = 0; i < steps; i++) {
        run(play, w.state, 1);
        while (told < w.state.skills.length) {
          const skillIndex = w.state.skills[told++]!;
          if ((outcomes.shift() ?? 'fail') === 'ok') play.onEvent({ kind: 'skillOk', skillIndex });
          else play.onEvent({ kind: 'skillFailed', skillIndex, name: 'Blinkpool' });
        }
      }
    };
    return { ...w, play, runAnswering };
  }
  const MINUTE = 60 * 60;
  const skippedLines = (said: string[]): string[] => said.filter((line) => line.startsWith('Auto Play: Blinkpool'));

  it('tried again 3 s after each refusal, not every 5 s for ever: after 3 in a row it is skipped for the run, said once', () => {
    const { state, play, runAnswering } = refusing();
    runAnswering(MINUTE);
    expect(state.skills).toEqual([4, 4, 4]);
    expect(skippedLines(state.said)).toEqual(['Auto Play: Blinkpool cannot be used, so it is skipped.']);
    expect(play.farm).toBe('running');
    expect(play.phase).toBe('supporting');
    // a new run tries it again
    play.stop('you took control');
    play.startSupport();
    runAnswering(1);
    expect(state.skills).toEqual([4, 4, 4, 4]);
  });

  it('the server taking it between refusals starts the count again', () => {
    const { state, runAnswering } = refusing(['fail', 'fail', 'ok', 'fail', 'fail']);
    runAnswering(MINUTE);
    expect(state.skills).toHaveLength(6);
    expect(skippedLines(state.said)).toHaveLength(1);
  });

  it('a refused press of another slot (the player\'s own) is not counted, nor answers the bot\'s cast', () => {
    const { state, play } = refusing();
    run(play, state, 1);
    expect(state.skills).toEqual([4]);
    play.onEvent({ kind: 'skillFailed', skillIndex: 7, name: 'Clean Hit' });
    run(play, state, 60 * 4);
    expect(state.skills).toEqual([4]);
    expect(state.said.filter((line) => line.includes('skipped'))).toEqual([]);
  });
});

describe('AutoPlay controller: the weekly hours (owner 2026-11-17)', () => {
  it('no hours left this week: the farm bot and Support mode refuse to start', () => {
    const { state, hooks } = world();
    state.left = 0;
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.start()).toBe(false);
    expect(state.said.at(-1)).toBe('Auto Play stopped: weekly limit reached.');
    play.settings.support.partnerPlayerId = 501;
    expect(play.startSupport()).toBe(false);
  });

  it('a tick a minute while it runs (none while off, none with auto pots alone)', () => {
    const { state, hooks } = world();
    state.left = 600;
    const s = defaultSettings();
    s.pots.enabled = true;
    const play = new AutoPlay(hooks, s);
    run(play, state, 60 * 60 * 3);
    expect(state.usageTicks).toBe(0);
    play.start();
    run(play, state, 60 * 60 * 3 + 2);
    expect(state.usageTicks).toBe(3);
  });

  it('the hours running out mid-run stop it: "weekly limit reached"', () => {
    const { state, hooks } = world();
    state.left = 1;
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 30);
    expect(play.farm).toBe('running');
    state.left = 0;
    run(play, state, 1);
    expect(play.lastStop).toBe('weekly limit reached');
  });

  it('unknown or no limit (null): never held back', () => {
    const { state, hooks } = world();
    state.left = null;
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.start()).toBe(true);
    run(play, state, 120);
    expect(play.farm).toBe('running');
  });
});

describe('AutoPlay controller: owner bugs of 2026-11-18', () => {
  it('each weekly tick carries the minute it ran; a stop sends the part-minute; nothing for under a second', () => {
    const { state, hooks } = world();
    state.left = 600;
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 60 * 90);
    play.stop('you took control');
    expect(state.usageMs.map((ms) => Math.round(ms / 1000))).toEqual([60, 30]);
    run(play, state, 60 * 120);
    expect(state.usageTicks).toBe(2);
    play.start();
    play.stop('you took control');
    expect(state.usageTicks).toBe(2);
  });

  it('the world going (log out, travel) sends the part-minute too', () => {
    const { state, hooks } = world();
    state.left = 600;
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 60 * 20);
    play.dispose();
    expect(state.usageMs.map((ms) => Math.round(ms / 1000))).toEqual([20]);
  });

  it('the Time line stops with the bot ("still counting even when stopped")', () => {
    const { state, hooks } = world();
    const play = new AutoPlay(hooks, defaultSettings());
    play.start();
    run(play, state, 60 * 5);
    play.stop('you took control');
    run(play, state, 60 * 60);
    expect(play.stats.lines(state.now)[0]).toBe('Time 5s');
  });

  it('Last kill (the default): the radius moves to where the last monster died', () => {
    const { state, hooks } = world();
    const first = mob(21, 3, 0), far = mob(22, 26, 0);
    state.mobs = [first, far];
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.settings.farm.center).toBe('lastKill');
    play.start();
    run(play, state, 1);
    expect(state.engaged).toEqual([21]);
    first.hp = 0;
    state.mobs = [far];
    play.onEvent({ kind: 'kill', targetId: 21, pos: [14, 0, 0] });
    run(play, state, 2);
    expect(state.engaged).toEqual([21, 22]);
    expect(play.anchorAt).toEqual([14, 0, 0]);
  });

  it('Start point: the radius stays where Start was pressed', () => {
    const { state, hooks } = world();
    const first = mob(21, 3, 0), far = mob(22, 26, 0);
    state.mobs = [first, far];
    const play = new AutoPlay(hooks, startPoint());
    play.start();
    run(play, state, 1);
    first.hp = 0;
    state.mobs = [far];
    play.onEvent({ kind: 'kill', targetId: 21, pos: [14, 0, 0] });
    run(play, state, 2);
    expect(state.engaged).toEqual([21]);
  });

  it('Last kill never walks back: idle far from where it began, it stays; Start point walks back', () => {
    const lastKill = world();
    const play = new AutoPlay(lastKill.hooks, defaultSettings());
    play.start();
    lastKill.state.selfPos[0] = 40;
    run(play, lastKill.state, 120);
    expect(lastKill.state.walks).toEqual([]);
    const start = world();
    const back = new AutoPlay(start.hooks, startPoint());
    back.start();
    start.state.selfPos[0] = 40;
    run(back, start.state, 120);
    expect(start.state.walks.length).toBeGreaterThan(0);
  });
});

describe('AutoPlay controller: the phone Attack button\'s nearest monster (custom, owner 2026-11-20)', () => {
  it('the nearest monster round the player, by the bot\'s hooks, with the bot off', () => {
    const { state, hooks } = world();
    state.selfPos[0] = 100; // far from where any Start was pressed: the button looks round the player
    state.mobs = [mob(20, 109, 0), mob(21, 104, 0), mob(22, 130, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.farm).toBe('off');
    expect(play.nearestMonster(true)?.objectId).toBe(21);
    state.mobs = [mob(22, 130, 0)];
    expect(play.nearestMonster(true)).toBeNull();
  });

  it('skips a monster another player hit in the last 10 s, seen while the bot was off; our own hits do not count', () => {
    const { state, hooks } = world();
    state.mobs = [mob(20, 3, 0), mob(21, 8, 0)];
    const play = new AutoPlay(hooks, defaultSettings());
    play.onEvent({ kind: 'hit', attackerId: US, victimId: 20 });
    expect(play.nearestMonster(true)?.objectId).toBe(20);
    play.onEvent({ kind: 'hit', attackerId: 950, victimId: 20 });
    expect(play.nearestMonster(true)?.objectId).toBe(21);
    state.now += 10_001;
    expect(play.nearestMonster(true)?.objectId).toBe(20);
  });

  it('the World Boss is everyone\'s: another player\'s hit does not keep us off it (owner 2026-12-25)', () => {
    const { state, hooks } = world();
    state.mobs = [mob(20, 3, 0), mob(21, 8, 0)];
    state.kinds.set(20, 1348);
    const play = new AutoPlay(hooks, defaultSettings());
    play.onEvent({ kind: 'hit', attackerId: 950, victimId: 20 });
    expect(play.nearestMonster(true)?.objectId).toBe(20);
  });

  it('the obstacle check only with lineCheck (the press), not for the enabled state', () => {
    const { state, hooks } = world();
    state.mobs = [mob(20, 3, 0), mob(21, 8, 0)];
    state.blockedIds.add(20);
    const play = new AutoPlay(hooks, defaultSettings());
    expect(play.nearestMonster(true)?.objectId).toBe(21);
    expect(play.nearestMonster(false)?.objectId).toBe(20);
  });
});

describe('AutoPlay controller: the target kept on the way (owner bug, 2026-11-30)', () => {
  /** Runs `steps` rules steps, the own player running at `target` at 6 m/s (0.1 m a step, V15's fSpeed) until 1.5 m off. */
  function chase(play: AutoPlay, state: ReturnType<typeof world>['state'], target: Mob, steps: number): void {
    for (let i = 0; i < steps; i++) {
      const dx = target.pos[0] - state.selfPos[0], dz = target.pos[2] - state.selfPos[2], d = Math.hypot(dx, dz);
      if (d > 1.5) { state.selfPos[0] += (dx / d) * 0.1; state.selfPos[2] += (dz / d) * 0.1; }
      state.now += 1000 / 60;
      play.step();
    }
  }

  function farRadius(): AutoPlaySettings {
    const s = defaultSettings();
    s.farm.radius = 60;
    return s;
  }

  it('a far target is kept while the bot runs at it, though a nearer monster comes into range on the way', () => {
    const { state, hooks } = world();
    const far = mob(21, 40, 0);
    state.mobs = [far];
    const play = new AutoPlay(hooks, farRadius());
    play.start();
    run(play, state, 1);
    expect(state.engaged).toEqual([21]);
    chase(play, state, far, 120);
    state.mobs = [far, mob(22, 14, 3)]; // 2 s on: a nearer one, a few metres off the way
    chase(play, state, far, 300); // 7 s in all: more than 5 s with no attack, every step closer
    expect(new Set(state.engaged)).toEqual(new Set([21]));
    expect(play.phase).toBe('fighting');
    expect(state.disengages).toBe(0);
  });

  it('on the way, 5 s with no step closer still gives the target up (the real stuck rule)', () => {
    const { state, hooks } = world();
    const far = mob(21, 40, 0);
    state.mobs = [far, mob(22, -8, 0)];
    state.blockedIds.add(22);
    const play = new AutoPlay(hooks, farRadius());
    play.start();
    run(play, state, 1);
    expect(state.engaged).toEqual([21]);
    chase(play, state, far, 60);
    run(play, state, 60 * 5 - 5); // blocked: standing, no step closer
    expect(state.engaged.at(-1)).toBe(21);
    run(play, state, 10);
    expect(state.engaged.at(-1)).toBe(22);
  });

  it('on the way, a monster hitting us is fought back; once the target is being fought, it is kept', () => {
    const { state, hooks } = world();
    const far = mob(21, 40, 0), biter = mob(23, 4, 2);
    state.mobs = [far, biter];
    state.blockedIds.add(23);
    const play = new AutoPlay(hooks, farRadius());
    play.start();
    run(play, state, 1);
    chase(play, state, far, 30);
    expect(state.engaged).toEqual([21]);
    play.onEvent({ kind: 'hit', attackerId: 23, victimId: US });
    run(play, state, 1);
    expect(state.engaged.at(-1)).toBe(23);
    run(play, state, 10);
    expect(state.engaged.at(-1)).toBe(23); // the attacker is kept: no back and forth
    // fighting a target already (our hit on it): another monster hitting us does not take the bot away
    const near = world();
    near.state.mobs = [mob(31, 2, 0), mob(32, 3, 3)];
    near.state.blockedIds.add(32);
    const play2 = new AutoPlay(near.hooks, defaultSettings());
    play2.start();
    run(play2, near.state, 1);
    play2.onEvent({ kind: 'hit', attackerId: US, victimId: 31 });
    play2.onEvent({ kind: 'hit', attackerId: 32, victimId: US });
    run(play2, near.state, 60);
    expect(new Set(near.state.engaged)).toEqual(new Set([31]));
  });

  it('on the way to the World Boss another player\'s hit does not turn the bot away (owner 2026-12-25)', () => {
    const { state, hooks } = world();
    const boss = mob(21, 30, 0), other = mob(22, -10, 0);
    state.mobs = [boss, other];
    state.kinds.set(21, 1348);
    state.blockedIds.add(22);
    const play = new AutoPlay(hooks, farRadius());
    play.start();
    run(play, state, 1);
    chase(play, state, boss, 60);
    play.onEvent({ kind: 'hit', attackerId: 950, victimId: 21 });
    run(play, state, 1);
    expect(state.engaged).toEqual([21]);
    expect(state.disengages).toBe(0);
  });

  it('on the way, a target another player claims, or one that strays out of the radius, is let go', () => {
    const { state, hooks } = world();
    const far = mob(21, 30, 0), other = mob(22, -10, 0);
    state.mobs = [far, other];
    state.blockedIds.add(22);
    const play = new AutoPlay(hooks, farRadius());
    play.start();
    run(play, state, 1);
    chase(play, state, far, 60);
    play.onEvent({ kind: 'hit', attackerId: 950, victimId: 21 });
    run(play, state, 1);
    expect(state.engaged).toEqual([21, 22]);
    expect(state.disengages).toBe(1);
    // the default radius 15 round where Start was pressed: a target 14 m off that wanders to 21 m before the bot gets there
    const stray = world();
    const wanderer = mob(41, 14, 0);
    stray.state.mobs = [wanderer, mob(42, -6, 0)];
    stray.state.blockedIds.add(42);
    const play2 = new AutoPlay(stray.hooks, defaultSettings());
    play2.start();
    run(play2, stray.state, 1);
    expect(stray.state.engaged).toEqual([41]);
    wanderer.pos[0] = 21;
    run(play2, stray.state, 1);
    expect(stray.state.engaged).toEqual([41, 42]);
  });
});

// custom (owner 2026-12-16, "add autoplay instant convert penya to perin (Add threshold) and only works when autplay is
// started"): the carried penya at the threshold goes to Perins by the bag button's own packet, only while Auto Play runs.
describe('AutoPlay: auto convert Penya to Perin', () => {
  const M = 1_000_000;
  const convertOn = (at = 500 * M): AutoPlaySettings => {
    const s = defaultSettings();
    s.penya = { convert: true, at };
    return s;
  };
  const rig = (settings = convertOn()) => {
    const { state, hooks } = world();
    return { state, play: new AutoPlay(hooks, settings) };
  };

  it('converts as soon as the penya reaches the threshold, not below it', () => {
    const { state, play } = rig();
    play.start();
    state.gold = 499 * M;
    run(play, state, 3);
    expect(state.converts).toBe(0);
    state.gold = 500 * M;
    run(play, state, 1);
    expect(state.converts).toBe(1);
  });

  it('does nothing until Auto Play is started, and nothing after it stops', () => {
    const { state, play } = rig();
    state.gold = 900 * M;
    run(play, state, 3);
    expect(state.converts).toBe(0);
    play.start();
    play.stop('you took control');
    run(play, state, 3);
    expect(state.converts).toBe(0);
  });

  it('does nothing with the option off', () => {
    const s = convertOn();
    s.penya.convert = false;
    const { state, play } = rig(s);
    state.gold = 900 * M;
    play.start();
    run(play, state, 3);
    expect(state.converts).toBe(0);
  });

  it('converts in Support mode too', () => {
    const s = convertOn();
    s.support.partnerPlayerId = 501;
    const { state, play } = rig(s);
    state.gold = 900 * M;
    play.startSupport();
    run(play, state, 1);
    expect(state.converts).toBe(1);
  });

  it('waits for the answer, and goes again at once after a convert went through', () => {
    const { state, play } = rig();
    state.gold = 550 * M;
    play.start();
    run(play, state, 30);
    expect(state.converts).toBe(1);
    state.gold = 50 * M; // the World took the 500,000,000
    run(play, state, 1);
    state.gold = 500 * M;
    run(play, state, 1);
    expect(state.converts).toBe(2);
  });

  it('tries again a minute later when the penya did not move (no bag room, say)', () => {
    const { state, play } = rig();
    state.gold = 550 * M;
    play.start();
    run(play, state, 1);
    state.now += PENYA_AGAIN_MS - 1000;
    run(play, state, 1);
    expect(state.converts).toBe(1);
    state.now += 1000;
    run(play, state, 1);
    expect(state.converts).toBe(2);
  });

  it('sends nothing with no use left today, saying so once', () => {
    const { state, play } = rig();
    state.gold = 900 * M;
    state.perinUses = 0;
    play.start();
    run(play, state, 30);
    expect(state.converts).toBe(0);
    expect(state.said.filter((t) => t === 'Auto convert: no Penya to Perin uses left today.')).toHaveLength(1);
    state.perinUses = 5; // the day turned
    run(play, state, 1);
    expect(state.converts).toBe(1);
  });

  it('waits out a trade or an own shop, then converts', () => {
    const { state, play } = rig();
    state.gold = 900 * M;
    state.perinBusy = true;
    play.start();
    run(play, state, 3);
    expect(state.converts).toBe(0);
    state.perinBusy = false;
    run(play, state, 1);
    expect(state.converts).toBe(1);
  });
});
