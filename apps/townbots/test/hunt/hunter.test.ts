import type { Vec3 } from '@flyffweb/protocol';
import { defaultSettings } from '@flyffweb/client/src/world/autoplay/settings';
import type { AutoPlaySettings } from '@flyffweb/client/src/world/autoplay/settings';
import { describe, expect, it } from 'vitest';
import { Hunter } from '../../src/hunt/hunter';
import type { HuntSetup } from '../../src/hunt/hunter';
import { MonsterBook } from '../../src/hunt/monsters';
import type { Traits } from '../../src/traits';
import { fakeHooks, SELF_ID } from './fakeHooks';
import type { Fake, FakeOptions } from './fakeHooks';

/** A seeded random (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TRAITS: Traits = { potionAt: 60, backOffAt: 40, plainHits: 0.3, gather: 3, hopsPerMin: 0, breaksPerHour: 1, social: 0.5, pausesPerMin: 1 };
const POTION = 7000;
const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);

interface Run { f: Fake; h: Hunter; book: MonsterBook }

/** A hunter in a 30 m field round (100, 100), started at t = 0. */
function hunt(o: FakeOptions & { setup?: Partial<HuntSetup>; ready?: number[]; potion?: boolean; book?: MonsterBook; seed?: number } = {}): Run {
  const f = fakeHooks(o);
  const book = o.book ?? new MonsterBook();
  const setup: HuntSetup = {
    key: 'me', level: () => 30, traits: TRAITS, field: { center: [100, 0, 100], radius: 30 }, monsters: book,
    levelOf: (m) => f.levelOf(m), ranged: false, areaSkills: [], gatherFrom: 60, othersAt: () => [], ...o.setup,
  };
  const h = new Hunter(f.hooks, setup, seeded(o.seed ?? 1));
  const s: AutoPlaySettings = defaultSettings();
  s.farm = { radius: 30, loot: false, stopAfterMin: 0, avoidGiants: true, only: [], center: 'start' };
  s.pots.enabled = o.potion === true;
  s.pots.rows.hp = { itemIndex: o.potion === true ? POTION : 0, below: 50, on: o.potion === true };
  s.skills = { actionSlot: false, ready: o.ready ?? [], buffs: [] };
  expect(h.start(s)).toBe(true);
  return { f, h, book };
}

const hitBy = (h: Hunter, attackerId: number): void => h.onEvent({ kind: 'hit', attackerId, victimId: SELF_ID });
const weHit = (h: Hunter, targetId: number): void => h.onEvent({ kind: 'swing', attackerId: SELF_ID, targetId });

describe('the Hunter (2026-12-09 part 2)', () => {
  it('engages the nearest free monster of its field and claims it', () => {
    const { f, h, book } = hunt({ monsters: [{ id: 10, pos: [105, 0, 100] }, { id: 11, pos: [110, 0, 100] }] });
    h.step();
    expect(f.engaged).toEqual([10]);
    expect(book.taken('other', 10, [105, 0, 100], 0)).toBe(true);
    expect(h.fighting()).toBe(true);
    expect(h.seeking()).toBe(false);
  });

  it('skips a monster another bot holds', () => {
    const book = new MonsterBook();
    book.claim('other', 10, [105, 0, 100], 0);
    const { f, h } = hunt({ book, monsters: [{ id: 10, pos: [105, 0, 100] }, { id: 11, pos: [100, 0, 115] }] });
    h.step();
    expect(f.engaged).toEqual([11]);
  });

  it('walks to another part of the field when no monster is near', () => {
    const { f, h } = hunt();
    h.step();
    expect(f.walks).toHaveLength(1);
    expect(flat(f.walks[0]!, [100, 0, 100])).toBeGreaterThanOrEqual(10);
    expect(flat(f.walks[0]!, [100, 0, 100])).toBeLessThanOrEqual(0.85 * 30 + 1e-9);
    expect(h.seeking()).toBe(true);
    expect(f.engaged).toEqual([]);
    // arrived: it stands a moment, then walks on
    f.place(SELF_ID, f.walks[0]!);
    f.at(500); h.step();
    expect(f.walks).toHaveLength(1);
    f.at(5000); h.step();
    expect(f.walks).toHaveLength(2);
  });

  it('drinks its potion below its own threshold, not above', () => {
    const { f, h } = hunt({ potion: true, inventory: [{ objectId: 500, itemId: POTION, count: 10 }] });
    f.gauges.hp = 65;
    h.step();
    expect(f.used).toEqual([]);
    f.gauges.hp = 55; // above Auto Play's 50, below its own 60
    f.at(1000); h.step();
    expect(f.used).toEqual([500]);
  });

  it('backs off from two attackers when low', () => {
    const { f, h } = hunt({ hp: 30, monsters: [{ id: 10, pos: [102, 0, 100] }, { id: 11, pos: [102, 0, 101] }] });
    hitBy(h, 10); hitBy(h, 11);
    h.step();
    expect(f.disengaged()).toBeGreaterThanOrEqual(1);
    expect(f.engaged).toEqual([]);
    expect(f.walks.at(-1)![0]).toBeLessThan(100); // away from them
    expect(h.fighting()).toBe(true);
    // after it backed off, it fights what hits it, and does not run again at once
    f.at(5500); hitBy(h, 10); hitBy(h, 11);
    f.at(6000); h.step();
    expect([10, 11]).toContain(f.engaged[0]);
  });

  it('a ranged hunter steps back when its target closes in', () => {
    const { f, h } = hunt({ setup: { ranged: true }, monsters: [{ id: 10, pos: [110, 0, 100] }] });
    h.step();
    expect(f.engaged).toEqual([10]);
    f.at(500); weHit(h, 10); h.step();
    expect(f.walks).toEqual([]);
    f.place(10, [101, 0, 100]);
    f.at(1000); weHit(h, 10); h.step();
    expect(f.walks).toHaveLength(1);
    const d = flat(f.walks[0]!, [101, 0, 100]);
    expect(d).toBeGreaterThanOrEqual(5 - 1e-9);
    expect(d).toBeLessThanOrEqual(7 + 1e-9);
    // then at it again
    f.at(3000); weHit(h, 10); h.step();
    expect(f.engaged.at(-1)).toBe(10);
  });

  it('a melee hunter moves round its target now and then', () => {
    const { f, h } = hunt({ monsters: [{ id: 10, pos: [101, 0, 100] }] });
    for (let t = 0; t <= 60_000; t += 100) {
      f.at(t);
      if (t % 1000 === 0) weHit(h, 10);
      h.step();
    }
    expect(f.walks.length).toBeGreaterThanOrEqual(1);
    expect(f.walks.length).toBeLessThanOrEqual(15);
    for (const w of f.walks) expect(flat(w, [101, 0, 100])).toBeCloseTo(1.2);
  });

  it('gathers its monsters, then uses its area skill', () => {
    const monsters = [{ id: 10, pos: [103, 0, 100] as Vec3 }, { id: 11, pos: [105, 0, 100] as Vec3 }, { id: 12, pos: [100, 0, 107] as Vec3 }];
    const { f, h } = hunt({ monsters, ready: [0, 1], skillIds: { 0: 9001, 1: 9002 }, setup: { level: () => 70, areaSkills: [9001] } });
    h.step();
    expect(f.engaged).toEqual([10]);
    f.at(500); hitBy(h, 10);
    f.at(1000); h.step();
    expect(f.engaged).toEqual([10, 11]);
    f.at(1500); hitBy(h, 11);
    f.at(2000); h.step();
    expect(f.engaged).toEqual([10, 11, 12]);
    expect(f.skills).toEqual([]); // tags are plain hits
    f.at(2500); hitBy(h, 12);
    f.at(3000); h.step();
    expect(f.skills).toEqual([0]);
  });

  it('uses its area skill while two or more monsters hit it, not with one (final review)', () => {
    const run = (hitters: number[]): number[] => {
      const monsters = [{ id: 10, pos: [101, 0, 100] as Vec3 }, { id: 11, pos: [100, 0, 101] as Vec3 }];
      const { f, h } = hunt({ monsters, ready: [0, 1], skillIds: { 0: 9001, 1: 9002 }, setup: { areaSkills: [9001] } });
      for (let t = 0; t <= 10_000; t += 100) {
        f.at(t);
        if (t % 1000 === 0) { weHit(h, 10); for (const id of hitters) hitBy(h, id); }
        const before = f.skills.length;
        h.step();
        if (f.skills.length > before) h.onEvent({ kind: 'skillOk', skillIndex: f.skills.at(-1)! });
      }
      return f.skills;
    };
    expect(run([10, 11])).toContain(0);
    expect(run([10])).not.toContain(0);
  });

  it("helps its party leader's target", () => {
    const book = new MonsterBook();
    book.claim('leader', 11, [110, 0, 100], 0);
    const { f, h } = hunt({ book, setup: { leaderTarget: () => 11 }, monsters: [{ id: 10, pos: [102, 0, 100] }, { id: 11, pos: [110, 0, 100] }] });
    h.step();
    expect(f.engaged).toEqual([11]);
  });

  it('a paused hunter picks no target but fights back', () => {
    const { f, h } = hunt({ monsters: [{ id: 10, pos: [102, 0, 100] }] });
    h.pause(true);
    h.step();
    f.at(1000); h.step();
    expect(f.engaged).toEqual([]);
    expect(f.walks).toEqual([]);
    hitBy(h, 10);
    f.at(1500); h.step();
    expect(f.engaged).toEqual([10]);
  });

  it('releases its claim when its target dies and when it stops', () => {
    const { f, h, book } = hunt({ monsters: [{ id: 10, pos: [102, 0, 100] }, { id: 11, pos: [100, 0, 115] }] });
    h.step();
    expect(book.taken('other', 10, [102, 0, 100], 0)).toBe(true);
    f.remove(10);
    h.onEvent({ kind: 'kill', targetId: 10, pos: [102, 0, 100] });
    expect(book.taken('other', 10, [102, 0, 100], 0)).toBe(false);
    f.at(1000); h.step();
    expect(f.engaged).toEqual([10, 11]);
    expect(book.taken('other', 11, [100, 0, 115], 1000)).toBe(true);
    h.stop('time to go');
    expect(book.taken('other', 11, [100, 0, 115], 1000)).toBe(false);
    expect(f.disengaged()).toBeGreaterThanOrEqual(1);
    expect(h.farm).toBe('stopped');
  });

  it('counts its level-ups and its big kills', () => {
    let level = 30;
    const { f, h } = hunt({ setup: { level: () => level }, monsters: [{ id: 10, pos: [102, 0, 100], rank: 3 }] });
    h.step();
    expect(f.engaged).toEqual([10]);
    f.remove(10);
    h.onEvent({ kind: 'kill', targetId: 10, pos: [102, 0, 100] });
    level = 32;
    f.at(1000); h.step();
    expect(h.takeBigKills()).toBe(1);
    expect(h.takeBigKills()).toBe(0);
    expect(h.takeLevelUps()).toBe(2);
    expect(h.takeLevelUps()).toBe(0);
  });

  it('mixes plain hits with skills in a changing order', () => {
    const { f, h } = hunt({ monsters: [{ id: 10, pos: [101, 0, 100] }], ready: [0, 1, 2], skillIds: { 0: 1, 1: 2, 2: 3 }, cooldownMs: 2000 });
    const castAt: number[] = [];
    for (let t = 0; t <= 60_000; t += 100) {
      f.at(t);
      if (t % 1000 === 0) weHit(h, 10);
      const before = f.skills.length;
      h.step();
      if (f.skills.length > before) {
        castAt.push(t);
        h.onEvent({ kind: 'skillOk', skillIndex: f.skills.at(-1)! });
      }
    }
    expect(f.skills.length).toBeGreaterThan(15);
    expect(f.skills.length).toBeLessThanOrEqual(48); // a skill every second would be 55 or more
    const gaps = castAt.slice(1).map((t, i) => t - castAt[i]!);
    expect(gaps.some((g) => g >= 1500)).toBe(true); // a plain hit between two skills
    const windows = new Set(f.skills.slice(0, -2).map((s, i) => `${s}${f.skills[i + 1]}${f.skills[i + 2]}`));
    expect(windows.size).toBeGreaterThan(3); // not one fixed cycle
  });
});
