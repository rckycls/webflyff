// 2026-12-09 (part 2): Auto Play's hooks over a made-up field, for the Hunter's tests: the bot (object 1) and its
// monsters stand still unless a test moves them (`place`); what the hunter sends is recorded.
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import type { AutoPlayHooks } from '@flyffweb/client/src/world/autoplay/controller';
import type { Gauges } from '@flyffweb/client/src/world/autoplay/potions';
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import type { BuffShown } from '@flyffweb/client/src/world/buffs';

export const SELF_ID = 1;

export interface FakeMonster { id: number; pos: Vec3; rank?: number; level?: number; index?: number }

export interface FakeOptions {
  /** Where the bot stands (default [100, 0, 100]). */
  self?: Vec3;
  monsters?: FakeMonster[];
  hp?: number;
  inventory?: InventoryItem[];
  /** Skill slot → skill id: the slots it knows. */
  skillIds?: Record<number, number>;
  cooldownMs?: number;
  wand?: boolean;
  buffs?: BuffShown[];
}

interface Body { objectId: number; kind: TargetMover['kind']; hp: number; maxHp: number; flying: boolean; dest: null; act: { body: { pos: Vec3 } } }

export interface Fake {
  hooks: AutoPlayHooks;
  engaged: number[];
  walks: Vec3[];
  skills: number[];
  used: number[];
  gauges: Gauges;
  disengaged(): number;
  at(ms: number): void;
  place(id: number, pos: Vec3): void;
  remove(id: number): void;
  levelOf(m: TargetMover): number;
  pos(id: number): Vec3;
}

export function fakeHooks(o: FakeOptions = {}): Fake {
  let now = 0, focus: number | null = null, disengaged = 0;
  const engaged: number[] = [], walks: Vec3[] = [], skills: number[] = [], used: number[] = [];
  const bodies = new Map<number, Body>();
  const body = (objectId: number, kind: TargetMover['kind'], pos: Vec3): Body => ({ objectId, kind, hp: 100, maxHp: 100, flying: false, dest: null, act: { body: { pos } } });
  bodies.set(SELF_ID, body(SELF_ID, 'player', o.self ?? [100, 0, 100]));
  const ranks = new Map<number, number>(), levels = new Map<number, number>(), kinds = new Map<number, number>();
  for (const m of o.monsters ?? []) {
    bodies.set(m.id, body(m.id, 'monster', m.pos));
    ranks.set(m.id, m.rank ?? 2);
    levels.set(m.id, m.level ?? 30);
    kinds.set(m.id, m.index ?? 7);
  }
  const gauges: Gauges = { hp: o.hp ?? 100, maxHp: 100, mp: 100, maxMp: 100, fp: 100, maxFp: 100 };
  const inventory = o.inventory ?? [];
  const skillIds = o.skillIds ?? {};
  const hooks: AutoPlayHooks = {
    now: () => now,
    worldId: () => 1,
    inDuel: () => false,
    alive: () => gauges.hp > 0,
    gauges: () => gauges,
    inventory: () => new Map(inventory.map((item) => [item.objectId, item])),
    cooldownLeft: () => 0,
    useItem: (objectId) => { used.push(objectId); return true; },
    say: () => {},
    save: () => {},
    self: () => bodies.get(SELF_ID),
    movers: () => bodies.values(),
    rankOf: (m) => ranks.get(m.objectId) ?? 2,
    attackable: (m) => m.kind === 'monster' && bodies.has(m.objectId),
    isPlayer: (id) => id === SELF_ID,
    partyIds: () => new Set(),
    flying: () => false,
    engage: (id) => { engaged.push(id); focus = id; },
    focusId: () => focus,
    walkTo: (pos) => { walks.push([...pos] as Vec3); },
    pick: () => false,
    itemThere: () => false,
    bagFull: () => false,
    holdsWand: () => o.wand ?? false,
    wandHold: () => {},
    alert: () => {},
    flashTitle: () => {},
    actionSlotHasSkills: () => false,
    chainBusy: () => false,
    useActionSlot: () => {},
    useSkill: (skillIndex) => { skills.push(skillIndex); },
    skillKnown: (skillIndex) => skillIds[skillIndex] !== undefined,
    skillCostOk: () => true,
    skillCooldownMs: () => o.cooldownMs ?? 3000,
    buffs: () => o.buffs ?? [],
    standing: () => true,
    buffSkillId: (skillIndex) => skillIds[skillIndex],
    keepAwake: () => {},
    disengage: () => { disengaged++; focus = null; },
    indexOf: (m) => kinds.get(m.objectId) ?? 7,
    lineBlocked: () => false,
    partner: () => null,
    castOn: (skillIndex) => { skills.push(skillIndex); },
    follow: () => {},
    followInAir: () => {},
    resurrectSkill: () => null,
    supportSkill: () => undefined,
    usageLeftMin: () => null,
    usageTick: () => {},
  };
  return {
    hooks, engaged, walks, skills, used, gauges,
    disengaged: () => disengaged,
    at: (ms) => { now = ms; },
    place: (id, pos) => { const b = bodies.get(id); if (b !== undefined) b.act.body.pos = pos; },
    remove: (id) => { bodies.delete(id); if (focus === id) focus = null; },
    levelOf: (m) => levels.get(m.objectId) ?? 30,
    pos: (id) => bodies.get(id)!.act.body.pos,
  };
}
