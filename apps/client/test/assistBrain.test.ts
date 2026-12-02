// custom (owner 2026-12-02): Advance Assist. The Assist's next move: its death, potions, resurrect, heal, skills by
// priority, follow, stand; stand-by when the main's weekly hours are used up; never an attack.
import { describe, expect, it } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { BUFF_SKILL } from '../src/world/buffs';
import type { BuffShown } from '../src/world/buffs';
import { PotionPacer } from '../src/world/autoplay/potions';
import type { SkillReach } from '../src/world/autoplay/support';
import { ASSIST_DEATH_WAIT_MS, pickAssistAction } from '../src/world/assist/assistBrain';
import type { AssistMover, AssistView } from '../src/world/assist/assistBrain';
import { defaultAssistSettings } from '../src/world/assist/assistSettings';
import type { AssistSettings } from '../src/world/assist/assistSettings';

const HEAL = 44, CIRCLE = 51, RES = 45, HASTE = 20, PROTECT = 21, SELF_BUFF = 30;
const REACH: Record<number, SkillReach> = {
  [CIRCLE]: { kind: 'party', range: 16, self: true },
  [SELF_BUFF]: { kind: 'self' },
};
const HP_POT = 500, MP_POT = 501;

function mover(objectId: number, pos: Vec3, over: Partial<AssistMover> = {}): AssistMover {
  return { objectId, hp: 100, maxHp: 100, pos, dead: false, buffs: [], inParty: true, ...over };
}

function bag(...items: Array<[number, number]>): Map<number, InventoryItem> {
  return new Map(items.map(([itemId, count], i) => [i + 1, { objectId: i + 1, itemId, count } as InventoryItem]));
}

function setup(over: Partial<AssistView> = {}, ready: number[] = [HEAL, CIRCLE, RES, HASTE, PROTECT, SELF_BUFF]) {
  const view: AssistView = {
    now: 100_000,
    own: { ...mover(1, [0, 0, 0]), deadSince: null },
    gauges: { hp: 100, maxHp: 100, mp: 100, maxMp: 100, fp: 10, maxFp: 10 },
    bag: bag([HP_POT, 5], [MP_POT, 5]),
    itemCooldownLeft: () => 0,
    pacer: new PotionPacer(),
    main: mover(2, [2, 0, 0]),
    party: [],
    known: (skill) => [HEAL, CIRCLE, RES, HASTE, PROTECT, SELF_BUFF].includes(skill),
    ready: (skill) => ready.includes(skill),
    reach: (skill) => REACH[skill] ?? { kind: 'target' },
    resurrectSkill: RES,
    recent: () => false,
    standBy: false,
    ...over,
  };
  const s: AssistSettings = defaultAssistSettings();
  s.heal.skills = [HEAL, CIRCLE];
  s.pots.hp.itemIndex = HP_POT;
  s.pots.mp.itemIndex = MP_POT;
  s.setups[0] = [
    { skill: HASTE, on: true, target: 'main' },
    { skill: PROTECT, on: false, target: 'main' },
    { skill: SELF_BUFF, on: true, target: 'self' },
  ];
  return { view, s };
}

const buff = (id: number, leftMs = 600_000): BuffShown => ({ buffType: BUFF_SKILL, id, level: 1, leftMs, totalMs: 1_200_000 } as BuffShown);
const allBuffed = (): BuffShown[] => [buff(HASTE), buff(PROTECT), buff(SELF_BUFF)];

describe('Advance Assist brain (custom, owner 2026-12-02)', () => {
  it('dead: stands for 60 s (a resurrection may come), then goes back to town', () => {
    const { view, s } = setup();
    view.own = { ...view.own, dead: true, deadSince: view.now - ASSIST_DEATH_WAIT_MS + 1 };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.own = { ...view.own, deadSince: view.now - ASSIST_DEATH_WAIT_MS };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'town' });
  });

  it('its own HP pot below its percent comes first, then MP below its own', () => {
    const { view, s } = setup();
    view.gauges = { ...view.gauges, hp: 49, mp: 29 };
    view.main = mover(2, [2, 0, 0], { dead: true });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'pot', row: 'hp', objectId: 1 });
    view.gauges = { ...view.gauges, hp: 50 };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'pot', row: 'mp', objectId: 2 });
  });

  it('resurrects the main before a party member; the party only when that is on', () => {
    const { view, s } = setup();
    view.main = mover(2, [2, 0, 0], { dead: true });
    view.party = [mover(3, [3, 0, 0], { dead: true })];
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: RES, targetId: 2, why: 'res' });
    view.main = mover(2, [2, 0, 0], { buffs: allBuffed() });
    view.own = { ...view.own, buffs: allBuffed() };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    s.heal.resurrectParty = true;
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: RES, targetId: 3, why: 'res' });
  });

  it('heals the main first, then itself, then the lowest party member', () => {
    const { view, s } = setup();
    view.main = mover(2, [2, 0, 0], { hp: 60 });
    view.own = { ...view.own, hp: 40 };
    view.party = [mover(3, [3, 0, 0], { hp: 45 }), mover(4, [3, 0, 1], { hp: 20 })];
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HEAL, targetId: 2, why: 'heal' });
    view.main = mover(2, [2, 0, 0], { hp: 80 });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HEAL, targetId: 1, why: 'heal' });
    view.own = { ...view.own, hp: 90 };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HEAL, targetId: 4, why: 'heal' });
  });

  it('a party heal waits for the main to be in the party and near; buffs wait while a heal does', () => {
    const { view, s } = setup({}, [CIRCLE, HASTE]);
    s.heal.skills = [CIRCLE];
    view.main = mover(2, [20, 0, 0], { hp: 50 });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'follow', targetId: 2 });
    view.main = mover(2, [5, 0, 0], { hp: 50 });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: CIRCLE, targetId: 2, why: 'heal' });
    view.main = mover(2, [5, 0, 0], { hp: 50, inParty: false });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HASTE, targetId: 2, why: 'buff' });
  });

  it('skills in the list\'s order, the ones turned off skipped, each on its target', () => {
    const { view, s } = setup();
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HASTE, targetId: 2, why: 'buff' });
    view.main = mover(2, [2, 0, 0], { buffs: [buff(HASTE)] });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: SELF_BUFF, targetId: 1, why: 'buff' });
    view.own = { ...view.own, buffs: [buff(SELF_BUFF)] };
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.main = mover(2, [2, 0, 0], { buffs: [buff(HASTE, 5_000)] });
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HASTE, targetId: 2 });
  });

  it('a Party row buffs each member in reach who lacks it, the main too; not one just cast on', () => {
    const { view, s } = setup();
    s.setups[0] = [{ skill: HASTE, on: true, target: 'party' }];
    view.main = mover(2, [2, 0, 0], { buffs: [buff(HASTE)] });
    view.party = [mover(3, [40, 0, 0]), mover(4, [6, 0, 0]), mover(5, [3, 0, 0], { inParty: false })];
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'cast', skill: HASTE, targetId: 4 });
    view.recent = (skill, target) => skill === HASTE && target === 4;
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
  });

  it('follows the main farther than 4 m, flying when it flies; stands near it', () => {
    const { view, s } = setup();
    view.own = { ...view.own, buffs: allBuffed() };
    view.main = mover(2, [3, 0, 0], { buffs: allBuffed() });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.main = mover(2, [9, 30, 0], { buffs: allBuffed(), flying: true });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'follow', targetId: 2, pos: [9, 30, 0], fly: true });
  });

  it('stands by when the weekly hours are used up: no follow, heal, buff or resurrect, its pots stay on', () => {
    const { view, s } = setup({ standBy: true });
    view.main = mover(2, [30, 0, 0], { hp: 10 });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.main = mover(2, [2, 0, 0], { dead: true });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    view.gauges = { ...view.gauges, hp: 10 };
    expect(pickAssistAction(view, s)).toMatchObject({ kind: 'pot', row: 'hp' });
  });

  it('idles with the main out of view, and never attacks', () => {
    const { view, s } = setup({ main: null });
    expect(pickAssistAction(view, s)).toEqual({ kind: 'stand' });
    const kinds = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const v = setup().view;
      v.main = mover(2, [i % 13, 0, 0], { hp: (i * 7) % 101, dead: i % 9 === 0, flying: i % 5 === 0, buffs: i % 2 ? allBuffed() : [] });
      v.party = [mover(3, [1, 0, i % 30], { hp: (i * 3) % 101, dead: i % 11 === 0 })];
      v.own = { ...v.own, hp: (i * 11) % 101, dead: i % 17 === 0, deadSince: 0 };
      v.gauges = { ...v.gauges, hp: (i * 11) % 101, mp: (i * 5) % 101 };
      kinds.add(pickAssistAction(v, setup().s).kind);
    }
    for (const kind of kinds) expect(['pot', 'cast', 'follow', 'town', 'stand']).toContain(kind);
  });
});
