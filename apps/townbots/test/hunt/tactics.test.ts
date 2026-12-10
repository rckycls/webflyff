import type { Vec3 } from '@flyffweb/protocol';
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import { describe, expect, it } from 'vitest';
import { awayPoint, backOff, circlePoint, Gatherer, GATHER_MS, kitePoint, pickAttack } from '../../src/hunt/tactics';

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

const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
const mover = (objectId: number, pos: Vec3): TargetMover => ({ objectId, kind: 'monster', hp: 100, maxHp: 100, flying: false, dest: null, act: { body: { pos } } });

describe('hunter tactics (2026-12-09 part 2)', () => {
  it('plain hits at about their share', () => {
    const random = seeded(1);
    let plain = 0;
    for (let i = 0; i < 1000; i++) if (pickAttack([1, 2, 3], () => true, null, 0.3, random) === null) plain++;
    expect(plain / 1000).toBeGreaterThanOrEqual(0.25);
    expect(plain / 1000).toBeLessThanOrEqual(0.35);
  });

  it('never the same skill twice in a row when another is ready', () => {
    const random = seeded(2);
    let last: number | null = null;
    for (let i = 0; i < 200; i++) {
      const slot = pickAttack([1, 2], () => true, last, 0, random);
      expect(slot).not.toBeNull();
      expect(slot).not.toBe(last);
      last = slot;
    }
    expect(pickAttack([1, 2], (s) => s === 1, 1, 0, random)).toBe(1); // the only usable one
    expect(pickAttack([1, 2], () => false, null, 0, random)).toBeNull();
  });

  it('backs off only from two or more when low', () => {
    expect(backOff(30, 2, 40)).toBe(true);
    expect(backOff(30, 1, 40)).toBe(false);
    expect(backOff(50, 3, 40)).toBe(false);
  });

  it('the away point stays inside the field', () => {
    const field = { center: [0, 0, 0] as Vec3, radius: 30 };
    const edge: Vec3 = [29, 0, 0];
    expect(flat(awayPoint(edge, [[25, 0, 0], [26, 0, 1]], field, 10), field.center)).toBeLessThanOrEqual(0.9 * 30 + 1e-9);
    expect(flat(awayPoint(edge, [[35, 0, 0], [36, 0, 1]], field, 10), field.center)).toBeLessThanOrEqual(0.9 * 30 + 1e-9);
    const mid = awayPoint([0, 0, 0], [[5, 0, 0]], field, 8);
    expect(mid[0]).toBeCloseTo(-8);
  });

  it('at the edge with the monsters inside, the away point still moves it (final review)', () => {
    const field = { center: [0, 0, 0] as Vec3, radius: 30 };
    const edge: Vec3 = [28, 0, 0], mean: Vec3 = [24.5, 0, 0.5];
    const p = awayPoint(edge, [[24, 0, 0], [25, 0, 1]], field, 8);
    expect(flat(p, field.center)).toBeLessThanOrEqual(0.9 * 30 + 1e-9);
    expect(flat(p, edge)).toBeGreaterThanOrEqual(4);
    expect(flat(p, mean)).toBeGreaterThan(flat(edge, mean));
  });

  it('a ranged bot steps back only when its target is close', () => {
    const random = seeded(3);
    for (let i = 0; i < 50; i++) {
      const p = kitePoint([2, 0, 0], [0, 0, 0], random)!;
      expect(flat(p, [0, 0, 0])).toBeGreaterThanOrEqual(5 - 1e-9);
      expect(flat(p, [0, 0, 0])).toBeLessThanOrEqual(7 + 1e-9);
      expect(Math.abs(Math.atan2(p[2], p[0]))).toBeLessThanOrEqual(Math.PI / 6 + 1e-9);
    }
    expect(kitePoint([4, 0, 0], [0, 0, 0], random)).toBeNull();
  });

  it('circling keeps the distance', () => {
    const random = seeded(4);
    for (let i = 0; i < 50; i++) {
      const p = circlePoint([3, 0, 0], [0, 0, 0], random);
      expect(flat(p, [0, 0, 0])).toBeCloseTo(3);
      const turn = Math.abs(Math.atan2(p[2], p[0])) * 180 / Math.PI;
      expect(turn).toBeGreaterThanOrEqual(40 - 1e-6);
      expect(turn).toBeLessThanOrEqual(80 + 1e-6);
    }
    expect(flat(circlePoint([0.5, 0, 0], [0, 0, 0], random), [0, 0, 0])).toBeCloseTo(1.2);
  });

  it('gathers until enough hit it, then blasts', () => {
    const near = [mover(10, [3, 0, 0]), mover(11, [5, 0, 0]), mover(12, [7, 0, 0])];
    const g = new Gatherer(3, 0);
    const at: Vec3 = [0, 0, 0];
    expect(g.next({ hittingUs: new Set(), candidates: near, at, now: 0 })).toEqual({ tag: 10 });
    expect(g.next({ hittingUs: new Set(), candidates: near, at, now: 500 })).toEqual({ tag: 10 }); // not landed yet
    expect(g.next({ hittingUs: new Set([10]), candidates: near, at, now: 1000 })).toEqual({ tag: 11 });
    expect(g.next({ hittingUs: new Set([10, 11]), candidates: near, at, now: 2000 })).toEqual({ tag: 12 });
    expect(g.next({ hittingUs: new Set([10, 11, 12]), candidates: near, at, now: 3000 })).toBe('blast');
  });

  it('blasts with two after 12 s, gives up with one', () => {
    const near = [mover(10, [3, 0, 0]), mover(11, [5, 0, 0]), mover(12, [7, 0, 0])];
    const at: Vec3 = [0, 0, 0];
    expect(new Gatherer(4, 0).next({ hittingUs: new Set([10, 11]), candidates: near, at, now: GATHER_MS })).toBe('blast');
    expect(new Gatherer(4, 0).next({ hittingUs: new Set([10]), candidates: near, at, now: GATHER_MS })).toBeNull();
  });

  it('tags the nearest untouched monster within 10 m', () => {
    const g = new Gatherer(3, 0);
    const list = [mover(10, [12, 0, 0]), mover(11, [6, 0, 0]), mover(12, [4, 0, 0])];
    expect(g.next({ hittingUs: new Set([12]), candidates: list, at: [0, 0, 0], now: 0 })).toEqual({ tag: 11 });
    const lone = new Gatherer(3, 0);
    // nothing else within 10 m and fewer than two on us: no gather
    expect(lone.next({ hittingUs: new Set([12]), candidates: [mover(10, [12, 0, 0]), mover(12, [4, 0, 0])], at: [0, 0, 0], now: 0 })).toBeNull();
    // nothing else within 10 m but two on us: blast now
    expect(lone.next({ hittingUs: new Set([11, 12]), candidates: [mover(10, [12, 0, 0])], at: [0, 0, 0], now: 0 })).toBe('blast');
  });
});
