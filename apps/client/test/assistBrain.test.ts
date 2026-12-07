// custom (owner 2026-12-02): Advance Assist. The Assist's next move; never an attack.
// custom (owner 2026-12-07): Advance Assist 2: the owner's order (own death, Resurrection, the revive rebuff, presses,
// heals of the main and the Assist only, a buff recast alone, the timed rebuff, follow past the distance), Holy Cross on
// the main's monster target only, and the Items tab's rules.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { BUFF_ITEM, BUFF_SKILL } from '../src/world/buffs';
import type { BuffShown } from '../src/world/buffs';
import type { SkillReach } from '../src/world/autoplay/support';
import { ASSIST_DEATH_WAIT_MS, pickAssistAction, pickAssistItem } from '../src/world/assist/assistBrain';
import type { AssistItemView, AssistMover, AssistView, NotReady } from '../src/world/assist/assistBrain';
import { defaultAssistSettings } from '../src/world/assist/assistSettings';

const HEAL = 44, RES = 45, CIRCLE = 51, RAIN = 144, HOLY = 145, GVUR = 149, HASTE = 20, PROTECT = 21, SELF_BUFF = 30;
const KNOWN = [HEAL, RES, CIRCLE, RAIN, HOLY, GVUR, HASTE, PROTECT, SELF_BUFF];
const REACH: Record<number, SkillReach> = {
  [CIRCLE]: { kind: 'party', range: 16, self: true },
  [RAIN]: { kind: 'party', range: 16, self: true },
  [SELF_BUFF]: { kind: 'self' },
};

function mover(objectId: number, pos: Vec3, over: Partial<AssistMover> = {}): AssistMover {
  return { objectId, hp: 100, maxHp: 100, pos, dead: false, buffs: [], inParty: true, ...over };
}

const buff = (id: number, leftMs = 600_000): BuffShown => ({ buffType: BUFF_SKILL, id, level: 1, leftMs, totalMs: 1_200_000 } as BuffShown);

function setup(over: Partial<AssistView> = {}, notReady: Partial<Record<number, NotReady>> = {}) {
  const view: AssistView = {
    now: 100_000,
    own: { ...mover(1, [0, 0, 0], { buffs: [buff(HASTE), buff(SELF_BUFF)] }), deadSince: null },
    main: mover(2, [2, 0, 0], { buffs: [buff(HASTE)] }),
    known: (skill) => KNOWN.includes(skill),
    isBuff: (skill) => [HASTE, PROTECT, SELF_BUFF].includes(skill),
    hostile: (skill) => skill === HOLY,
    notReady: (skill) => notReady[skill] ?? null,
    reach: (skill) => REACH[skill] ?? { kind: 'target' },
    recent: () => false,
    standBy: false,
    stay: false,
    press: null,
    round: null,
    ...over,
  };
  const s = defaultAssistSettings();
  s.buffs = [{ skill: HASTE, onMain: true, onSelf: true }, { skill: PROTECT, onMain: false, onSelf: false },
    { skill: SELF_BUFF, onMain: true, onSelf: true }];
  return { view, s };
}

describe('Advance Assist brain (custom, owner 2026-12-07)', () => {
  it('dead: stands for 60 s (a resurrection may come), then goes back to town', () => {
    const { view, s } = setup();
    view.own = { ...view.own, dead: true, deadSince: view.now - ASSIST_DEATH_WAIT_MS + 1 };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.own = { ...view.own, deadSince: view.now - ASSIST_DEATH_WAIT_MS };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'town' });
  });

  it('resurrects the dead main first; then the revive round comes before any heal', () => {
    const { view, s } = setup();
    view.main = mover(2, [2, 0, 0], { dead: true });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'cast', skill: RES, targetId: 2, why: 'res' });
    view.main = mover(2, [2, 0, 0], { hp: 10 });
    view.round = { why: 'revive', left: [{ skill: HASTE, on: 'main' }] };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'cast', skill: HASTE, targetId: 2, why: 'round' });
  });

  it('heals the main only below its percents, Gvur Tialla first; then Heal on the Assist; never a party member', () => {
    const { view, s } = setup();
    view.main = mover(2, [2, 0, 0], { hp: 39, buffs: [buff(HASTE)] });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: GVUR, targetId: 2 });
    view.main = { ...view.main, hp: 69 };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HEAL, targetId: 2 });
    view.main = { ...view.main, hp: 100 };
    view.own = { ...view.own, hp: 49 };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HEAL, targetId: 1 });
    view.own = { ...view.own, hp: 100 };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
  });

  it('Circle Healing and Heal Rain are off by default; on, they go below their own percents', () => {
    const { view, s } = setup({}, { [HEAL]: 'cooldown', [GVUR]: 'cooldown' });
    view.main = mover(2, [2, 0, 0], { hp: 45, buffs: [buff(HASTE)] });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    s.heal.circle = { on: true, below: 50 };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: CIRCLE, targetId: 2 });
  });

  it('a buff missing or ending is recast alone, on each side ticked, and never one the Assist cannot keep there', () => {
    const { view, s } = setup();
    view.main = mover(2, [2, 0, 0], { buffs: [] });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'cast', skill: HASTE, targetId: 2, why: 'buff' });
    view.main = mover(2, [2, 0, 0], { buffs: [buff(HASTE)] });
    view.own = { ...view.own, buffs: [buff(HASTE, 5_000)] };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'cast', skill: HASTE, targetId: 1, why: 'buff' });
    // a self-only buff ticked "on me" is not cast on the main
    view.own = { ...view.own, buffs: [buff(HASTE), buff(SELF_BUFF)] };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
  });

  it('a heal still waiting (cooling) keeps the buffs back', () => {
    const { view, s } = setup({}, { [HEAL]: 'cooldown', [GVUR]: 'cooldown' });
    view.main = mover(2, [2, 0, 0], { hp: 60, buffs: [] });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
  });

  it('the timed round goes after the buffs; one short of MP is dropped with the reason', () => {
    const { view, s } = setup({ round: { why: 'timer', left: [{ skill: PROTECT, on: 'main' }] } }, { [PROTECT]: 'mp' });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'drop', what: 'round', skill: PROTECT, reason: 'not enough MP' });
  });

  it('follows past the follow distance, and holds its place on Stay', () => {
    const { view, s } = setup();
    view.main = mover(2, [10, 0, 0], { buffs: [buff(HASTE)] });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'follow', targetId: 2, pos: [10, 0, 0], fly: false });
    s.followDistance = 12;
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    s.followDistance = 4;
    view.stay = true;
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
  });

  it('Holy Cross goes on the main\'s monster target only, by a press; any other way it is refused with the reason', () => {
    const monster = { ...mover(9, [3, 0, 0], { inParty: false }), monster: true };
    const { view, s } = setup({ press: { skill: HOLY, on: 'target', target: monster } });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'cast', skill: HOLY, targetId: 9, why: 'press' });
    view.press = { skill: HOLY, on: 'target', target: null };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'you have no target' });
    view.press = { skill: HOLY, on: 'target', target: { ...monster, monster: false } };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'your target is not a monster' });
    view.press = { skill: HOLY, on: 'target', target: { ...monster, dead: true } };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'your target is dead' });
    view.press = { skill: HOLY, on: 'main', target: monster };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'your Assist never attacks' });
    // never by itself: a hostile skill ticked as a buff is passed over
    view.press = null;
    s.buffs = [{ skill: HOLY, onMain: true, onSelf: true }];
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
  });

  it('a press says why it cannot go: not learned, cooling, not dead, left behind; waits while another cast runs', () => {
    const { view, s } = setup({ press: { skill: 999, on: 'main', target: null } }, { [HEAL]: 'cooldown', [HASTE]: 'busy' });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'your Assist has not learned it' });
    view.press = { skill: HEAL, on: 'main', target: null };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'still cooling down' });
    view.press = { skill: RES, on: 'main', target: null };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'you are not dead' });
    view.press = { skill: HASTE, on: 'main', target: null };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.main = null;
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'drop', reason: 'your Assist is not with you' });
  });

  it('stand-by (weekly hours used up): presses only', () => {
    const { view, s } = setup({ standBy: true });
    view.main = mover(2, [2, 0, 0], { hp: 10 });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.press = { skill: HEAL, on: 'main', target: null };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'cast', skill: HEAL, targetId: 2, why: 'press' });
  });
});

describe('Advance Assist items (custom, owner 2026-12-07)', () => {
  const view = (over: Partial<AssistItemView> = {}): AssistItemView => ({
    dead: false,
    gauges: { hp: 100, maxHp: 100, mp: 100, maxMp: 100, fp: 100, maxFp: 100 },
    buffs: [],
    stack: (itemIndex) => (itemIndex === 777 ? null : itemIndex * 10),
    usable: () => true,
    ...over,
  });

  it('nothing while every row is off (the default) or the Assist is dead', () => {
    const rows = [{ itemIndex: 500, on: false, rule: 'hp' as const, below: 50 }];
    expect(pickAssistItem(view({ gauges: { hp: 1, maxHp: 100, mp: 1, maxMp: 100, fp: 1, maxFp: 100 } }), rows)).toBeNull();
    expect(pickAssistItem(view({ dead: true }), [{ ...rows[0]!, on: true, rule: 'effect' }])).toBeNull();
  });

  it('HP / MP / FP below the percent, or the effect gone; a row with none left or not usable is passed over', () => {
    const rows = [
      { itemIndex: 777, on: true, rule: 'mp' as const, below: 50 },
      { itemIndex: 500, on: true, rule: 'mp' as const, below: 50 },
      { itemIndex: 600, on: true, rule: 'effect' as const, below: 50 },
    ];
    const low = view({ gauges: { hp: 100, maxHp: 100, mp: 40, maxMp: 100, fp: 100, maxFp: 100 } });
    expect(pickAssistItem(low, rows)).toEqual({ row: rows[1], objectId: 5000 });
    expect(pickAssistItem(view(), rows)).toEqual({ row: rows[2], objectId: 6000 });
    const on = view({ buffs: [{ buffType: BUFF_ITEM, id: 600, level: 0, leftMs: 1, totalMs: 2 } as BuffShown] });
    expect(pickAssistItem(on, rows)).toBeNull();
    expect(pickAssistItem(view({ usable: () => false }), rows)).toBeNull();
  });
});
