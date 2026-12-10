// 2026-12-09 (bot service part 2): a worker asks the manager's habit book (`RemoteHabits`) and waits 5 s at the most for
// the answer (Review Focus 2: a manager restarting or busy: refused, and the bot carries on); `LocalHabits` asks a book
// of its own at once (one program, no manager).
import { describe, expect, it } from 'vitest';
import { HabitBook } from '../../src/habits/book';
import { ANSWER_MS, LocalHabits, RemoteHabits } from '../../src/habits/gate';
import type { FromWorker } from '../../src/worker/protocol';

function remote() {
  let t = 0;
  const posts: FromWorker[] = [];
  const r = new RemoteHabits((m) => posts.push(m), () => t);
  return { r, posts, at: (ms: number) => { t = ms; } };
}

const idOf = (m: FromWorker | undefined): number => (m as { id: number }).id;

describe('RemoteHabits', () => {
  it('answers match their asks by id', () => {
    const { r, posts } = remote();
    const got: string[] = [];
    r.ask('a', 'stand', 'X', 60_000, (ok) => got.push(`a ${ok}`));
    r.ask('b', 'sit', 'Y', 30_000, (ok) => got.push(`b ${ok}`));
    expect(posts).toEqual([
      { type: 'habit', id: idOf(posts[0]), account: 'a', habit: 'stand', area: 'X', holdMs: 60_000 },
      { type: 'habit', id: idOf(posts[1]), account: 'b', habit: 'sit', area: 'Y', holdMs: 30_000 },
    ]);
    expect(idOf(posts[0])).not.toBe(idOf(posts[1]));
    r.onAnswer(idOf(posts[1]), false);
    r.onAnswer(idOf(posts[0]), true);
    expect(got).toEqual(['b false', 'a true']);
    // a second answer, or one for no ask, does nothing
    r.onAnswer(idOf(posts[0]), true);
    r.onAnswer(999, true);
    expect(got).toHaveLength(2);
  });

  it('an ask with no answer in 5 s is refused, once', () => {
    const { r, posts, at } = remote();
    expect(ANSWER_MS).toBe(5_000);
    const got: boolean[] = [];
    r.ask('a', 'npc', 'X', 60_000, (ok) => got.push(ok));
    const id = idOf(posts[0]);
    at(ANSWER_MS - 1);
    r.tick();
    expect(got).toEqual([]);
    at(ANSWER_MS);
    r.tick();
    expect(got).toEqual([false]);
    // the manager is told it is over, so a late yes holds nothing
    expect(posts[posts.length - 1]).toEqual({ type: 'habitDone', account: 'a' });
    r.tick();
    r.onAnswer(id, true);
    expect(got).toEqual([false]);
  });

  it('done tells the manager', () => {
    const { r, posts } = remote();
    r.done('a');
    expect(posts).toEqual([{ type: 'habitDone', account: 'a' }]);
  });
});

describe('LocalHabits', () => {
  it('asks a book of its own at once', () => {
    const book = new HabitBook(() => 0);
    const l = new LocalHabits(book);
    const got: boolean[] = [];
    l.ask('a', 'stand', 'X', 60_000, (ok) => got.push(ok));
    l.ask('b', 'stand', 'X', 60_000, (ok) => got.push(ok));
    expect(got).toEqual([true, false]);
    l.done('a');
    expect(book.held()).toBe(0);
  });
});
