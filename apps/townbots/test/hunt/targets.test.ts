import type { Vec3 } from '@flyffweb/protocol';
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import { SkipList } from '@flyffweb/client/src/world/autoplay/targets';
import { describe, expect, it } from 'vitest';
import { CLAIM_MS, MonsterBook } from '../../src/hunt/monsters';
import { chooseTarget } from '../../src/hunt/targets';
import type { ChoiceInput } from '../../src/hunt/targets';

function mover(objectId: number, pos: Vec3, kind: TargetMover['kind'] = 'monster'): TargetMover {
  return { objectId, kind, hp: 100, maxHp: 100, flying: false, dest: null, act: { body: { pos } } };
}

const SELF = mover(1, [100, 0, 100], 'player');

/** A level-30 bot in a 30 m field round (100, 100); every monster rank 2, level 30, kind 7. */
function input(movers: TargetMover[], o: Partial<ChoiceInput> & { ranks?: Record<number, number>; levels?: Record<number, number> } = {}): ChoiceInput {
  return {
    self: SELF, level: 30, field: { center: [100, 0, 100], radius: 30 }, movers,
    rankOf: (m) => o.ranks?.[m.objectId] ?? 2, levelOf: (m) => o.levels?.[m.objectId] ?? 30,
    attackable: () => true, busy: () => false, taken: () => false, hittingUs: new Set(), skip: new SkipList(), now: 0,
    kinds: new Set([7]), indexOf: () => 7, ...o,
  };
}

describe('chooseTarget (2026-12-09 part 2)', () => {
  it('a monster hitting us comes first, whatever its rank', () => {
    const near = mover(10, [102, 0, 100]), boss = mover(11, [110, 0, 100]);
    expect(chooseTarget(input([near, boss], { hittingUs: new Set([11]), ranks: { 11: 4 } }))?.objectId).toBe(11);
  });

  it("never a boss, mid-boss or giant; a captain only at or below the bot's level", () => {
    const boss = mover(10, [101, 0, 100]), mid = mover(11, [101, 0, 101]), giant = mover(12, [101, 0, 99]), captain = mover(13, [105, 0, 100]);
    const ranks = { 10: 4, 11: 5, 12: 7, 13: 3 };
    expect(chooseTarget(input([boss, mid, giant], { ranks }))).toBeNull();
    expect(chooseTarget(input([boss, captain], { ranks, levels: { 13: 30 } }))?.objectId).toBe(13);
    expect(chooseTarget(input([boss, captain], { ranks, levels: { 13: 31 } }))).toBeNull();
    expect(chooseTarget(input([captain], { ranks, levels: { 13: 31 }, level: 31 }))?.objectId).toBe(13);
  });

  it('giants mode takes only ranks 4, 5 and 7', () => {
    const small = mover(10, [101, 0, 100]), giant = mover(12, [110, 0, 100]);
    expect(chooseTarget(input([small, giant], { giants: true, ranks: { 12: 7 } }))?.objectId).toBe(12);
    expect(chooseTarget(input([small], { giants: true }))).toBeNull();
  });

  it("leaves monsters another bot holds, near another bot's monster, or a real player fights", () => {
    const a = mover(10, [102, 0, 100]), b = mover(11, [104, 0, 100]), c = mover(12, [108, 0, 100]);
    const held = input([a, b, c], { taken: (m) => m.objectId === 10, busy: (m) => m.objectId === 11 });
    expect(chooseTarget(held)?.objectId).toBe(12);
  });

  it('only inside the field and within 20 m; the nearest clear one', () => {
    const outside = mover(10, [135, 0, 100]), far = mover(11, [100, 0, 125]), blocked = mover(12, [103, 0, 100]), clear = mover(13, [106, 0, 100]);
    expect(chooseTarget(input([outside, far]))).toBeNull();
    expect(chooseTarget(input([outside, far, blocked, clear], { blocked: (m) => m.objectId === 12 }))?.objectId).toBe(13);
    expect(chooseTarget(input([blocked], { blocked: () => true }))?.objectId).toBe(12);
  });

  it("only the field's kinds; none given: every kind", () => {
    const other = mover(10, [102, 0, 100]);
    expect(chooseTarget(input([other], { indexOf: () => 8 }))).toBeNull();
    expect(chooseTarget(input([other], { indexOf: () => 8, kinds: undefined }))?.objectId).toBe(10);
  });

  it('never a flying, skipped, unattackable or non-monster one', () => {
    const fly = { ...mover(10, [101, 0, 100]), flying: true }, skipped = mover(11, [102, 0, 100]), npc = mover(12, [103, 0, 100], 'npc'), dead = mover(13, [104, 0, 100]);
    const skip = new SkipList();
    skip.add(11, 0, 1000);
    expect(chooseTarget(input([fly, skipped, npc, dead], { skip, attackable: (m) => m.objectId !== 13 }))).toBeNull();
  });
});

describe('MonsterBook (2026-12-09 part 2)', () => {
  it('one bot per monster and per group of monsters', () => {
    const book = new MonsterBook();
    book.claim('a', 10, [100, 0, 100], 0);
    expect(book.taken('b', 10, [100, 0, 100], 1000)).toBe(true);
    expect(book.taken('b', 11, [105, 0, 100], 1000)).toBe(true); // within 8 m of a's monster
    expect(book.taken('b', 12, [110, 0, 100], 1000)).toBe(false);
    expect(book.taken('a', 11, [105, 0, 100], 1000)).toBe(false); // its own group
  });

  it('a bot holds one claim; release lets it go', () => {
    const book = new MonsterBook();
    book.claim('a', 10, [100, 0, 100], 0);
    book.claim('a', 20, [200, 0, 200], 10);
    expect(book.taken('b', 10, [100, 0, 100], 20)).toBe(false);
    expect(book.taken('b', 20, [200, 0, 200], 20)).toBe(true);
    book.release('a');
    expect(book.taken('b', 20, [200, 0, 200], 30)).toBe(false);
  });

  it('a claim not refreshed for 60 s no longer holds', () => {
    const book = new MonsterBook();
    book.claim('a', 10, [100, 0, 100], 0);
    expect(book.taken('b', 10, [100, 0, 100], CLAIM_MS - 1)).toBe(true);
    expect(book.taken('b', 10, [100, 0, 100], CLAIM_MS + 1)).toBe(false);
    book.claim('a', 10, [100, 0, 100], CLAIM_MS);
    expect(book.taken('b', 10, [100, 0, 100], CLAIM_MS + 1)).toBe(true);
  });
});
