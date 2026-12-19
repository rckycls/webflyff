import { describe, expect, it } from 'vitest';
import { ConversationBook } from '../src/conversations';
import type { Talker } from '../src/conversations';
import type { Lang, Script } from '../src/settings';

const MIN = 60_000;

interface Fake extends Talker { said: string[]; player: boolean }

function bot(name: string, x: number, lang: Lang = 'th', worldId = 1): Fake {
  const b: Fake = {
    name, lang, worldId, pos: [x, 0, 0], busy: false, said: [], player: true,
    realPlayerWithin: () => b.player,
    say: (line) => { b.said.push(line); },
  };
  return b;
}

const two: Script = { speakers: 2, lines: [{ who: 0, text: 'a0' }, { who: 1, text: 'b1' }, { who: 0, text: 'a2' }] };
const three: Script = { speakers: 3, lines: [{ who: 0, text: 'x0' }, { who: 1, text: 'y1' }, { who: 2, text: 'z2' }] };

function setup(scripts: Script[], random: () => number = () => 0, chance?: number) {
  const clock = { t: 0 };
  const book = new ConversationBook({ th: scripts, pt: scripts }, random, () => clock.t, chance);
  return { clock, book };
}

describe('ConversationBook', () => {
  it('two th bots 10 m apart with a player near start a 2-speaker script', () => {
    const { book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 10);
    book.tick([a, b]);
    expect(a.said).toEqual(['a0']);
  });

  it('no player near: nothing', () => {
    const { book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 10);
    a.player = false; b.player = false;
    book.tick([a, b]);
    expect(a.said.length + b.said.length).toBe(0);
  });

  it('20 m apart: nothing', () => {
    const { book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 20);
    book.tick([a, b]);
    expect(a.said.length + b.said.length).toBe(0);
  });

  it('a busy bot or one off position never starts', () => {
    const { book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 5);
    b.busy = true;
    book.tick([a, b]);
    expect(a.said.length).toBe(0);
    b.busy = false; b.pos = undefined;
    book.tick([a, b]);
    expect(a.said.length).toBe(0);
  });

  it('lines in order with 2-8 s gaps', () => {
    for (const r of [0, 0.999999]) {
      const { clock, book } = setup([{ speakers: 2, lines: [{ who: 0, text: 'a' }, { who: 1, text: 'b'.repeat(100) }, { who: 0, text: 'c' }] }], () => r, 1);
      const a = bot('A', 0), b = bot('B', 5);
      book.tick([a, b]);
      expect(a.said).toEqual(['a']);
      clock.t = 1999; book.tick([a, b]);
      expect(b.said.length).toBe(0);
      clock.t = 8000; book.tick([a, b]);
      expect(b.said.length).toBe(1);
      // the third (short) line waits 2-8 s from the second
      clock.t = 8000 + 1999; book.tick([a, b]);
      expect(a.said).toEqual(['a']);
      clock.t = 8000 + 8000; book.tick([a, b]);
      expect(a.said).toEqual(['a', 'c']);
    }
  });

  it('a longer line waits longer', () => {
    const gaps: number[] = [];
    for (const text of ['b', 'b'.repeat(90)]) {
      const { clock, book } = setup([{ speakers: 2, lines: [{ who: 0, text: 'a' }, { who: 1, text }] }]);
      const a = bot('A', 0), b = bot('B', 5);
      book.tick([a, b]);
      let t = 0;
      while (b.said.length === 0 && t < 20_000) { t += 100; clock.t = t; book.tick([a, b]); }
      gaps.push(t);
    }
    expect(gaps[1]!).toBeGreaterThan(gaps[0]!);
    expect(gaps[0]!).toBeGreaterThanOrEqual(2000);
    expect(gaps[1]!).toBeLessThanOrEqual(8000);
  });

  it('a 3-speaker script needs three bots, all within 15 m of each other', () => {
    const { book } = setup([three]);
    const a = bot('A', 0), b = bot('B', 10), c = bot('C', 30);
    book.tick([a, b, c]);
    expect(a.said.length + b.said.length + c.said.length).toBe(0);
    const { book: book2 } = setup([three]);
    const c2 = bot('C', 5);
    book2.tick([a, b, c2]);
    expect(a.said).toEqual(['x0']);
  });

  it('speaker dies mid-script: ends, both free', () => {
    const { clock, book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 5);
    book.tick([a, b]);
    b.busy = true;
    clock.t = 10_000; book.tick([a, b]);
    expect(b.said.length).toBe(0);
    b.busy = false;
    // free again: a different group could use them, so the script of this group is not still running
    clock.t = 10_001; book.tick([a, b]);
    expect(b.said.length).toBe(0); // group waits its 10-20 min
    expect(book.active()).toBe(0);
  });

  it('a speaker gone or off-world ends the script', () => {
    const { clock, book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 5);
    book.tick([a, b]);
    clock.t = 10_000; book.tick([a]);
    expect(book.active()).toBe(0);
    const s2 = setup([two]);
    const c = bot('C', 0), d = bot('D', 5);
    s2.book.tick([c, d]);
    d.worldId = 2;
    s2.clock.t = 10_000; s2.book.tick([c, d]);
    expect(s2.book.active()).toBe(0);
    expect(d.said.length).toBe(0);
  });

  it('group waits 10-20 min', () => {
    const { clock, book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 5);
    book.tick([a, b]);
    for (let t = 1000; t <= 40_000; t += 1000) { clock.t = t; book.tick([a, b]); }
    expect(a.said).toEqual(['a0', 'a2']);
    clock.t = 10 * MIN - 1; book.tick([a, b]);
    expect(a.said.length).toBe(2);
    clock.t = 20 * MIN + 1; book.tick([a, b]);
    expect(a.said.length).toBeGreaterThan(2);
  });

  it('script not repeated among the last 20', () => {
    const scripts: Script[] = Array.from({ length: 25 }, (_, i) => ({ speakers: 2 as const, lines: [{ who: 0 as const, text: `s${i}` }, { who: 1 as const, text: 'r' }] }));
    const { clock, book } = setup(scripts);
    const a = bot('A', 0), b = bot('B', 5);
    const starts: string[] = [];
    for (let n = 0; n < 24; n++) {
      clock.t += 21 * MIN;
      const before = a.said.length;
      book.tick([a, b]);
      expect(a.said.length).toBe(before + 1);
      starts.push(a.said[a.said.length - 1]!);
      clock.t += 10_000; book.tick([a, b]); // the reply
    }
    for (let i = 20; i < starts.length; i++) expect(starts.slice(i - 20, i)).not.toContain(starts[i]);
  });

  it('different languages never pair', () => {
    const { book } = setup([two]);
    const a = bot('A', 0, 'th'), b = bot('B', 5, 'pt');
    book.tick([a, b]);
    expect(a.said.length + b.said.length).toBe(0);
    const c = bot('C', 5); delete c.lang;
    book.tick([a, c]);
    expect(a.said.length + c.said.length).toBe(0);
  });

  it('a bot is in one script at a time', () => {
    const { book } = setup([two]);
    const a = bot('A', 0), b = bot('B', 5), c = bot('C', 8);
    book.tick([a, b, c]);
    book.tick([a, b, c]);
    expect(book.active()).toBe(1);
    expect(c.said.length).toBe(0);
  });

  it("the wait follows each bot: A, B, C together, AB talked, B busy: A and C do not start at once", () => {
    const { clock, book } = setup([two]);
    const a = bot("A", 0), b = bot("B", 5), c = bot("C", 8);
    book.tick([a, b, c]);
    expect(a.said).toEqual(["a0"]);
    clock.t = 10_000; book.tick([a, b, c]);
    clock.t = 20_000; book.tick([a, b, c]);
    expect(book.active()).toBe(0);
    b.busy = true;
    clock.t = 30_000; book.tick([a, b, c]);
    expect(c.said.length).toBe(0);
    expect(a.said).toEqual(["a0", "a2"]);
    clock.t = 10 * MIN - 1; book.tick([a, b, c]);
    expect(c.said.length).toBe(0);
    clock.t = 20 * MIN + 1; book.tick([a, b, c]);
    expect(a.said.length).toBe(3);
  });
});

describe('the wait after a talk from the settings (2026-12-02: owner, more talk between bots close by)', () => {
  it('a group waits scriptWaitSeconds after a talk, not 10-20 min', () => {
    const clock = { t: 0 };
    const book = new ConversationBook({ th: [two] }, () => 0, () => clock.t, undefined, [120, 240]);
    const a = bot('A', 0), b = bot('B', 5);
    book.tick([a, b]);
    for (let t = 1000; t <= 40_000; t += 1000) { clock.t = t; book.tick([a, b]); }
    expect(a.said).toEqual(['a0', 'a2']);
    clock.t = 120_000 - 1; book.tick([a, b]);
    expect(a.said.length).toBe(2);
    clock.t = 120_000; book.tick([a, b]);
    expect(a.said.length).toBe(3);
  });
});

describe('talkShare (2026-12-20: owner, reduce the bot scripts by 90%)', () => {
  it('a talk left out of the share is not played, and its bots wait as after a talk', () => {
    const clock = { t: 0 };
    let r = 0.2;
    const book = new ConversationBook({ th: [two] }, () => r, () => clock.t, undefined, [120, 120], 0.1);
    const a = bot('A', 0), b = bot('B', 5);
    book.tick([a, b]);
    expect(a.said).toEqual([]);
    expect(book.active()).toBe(0);
    r = 0;
    clock.t = 119_000; book.tick([a, b]);
    expect(a.said).toEqual([]);
    clock.t = 120_000; book.tick([a, b]);
    expect(a.said).toEqual(['a0']);
  });
});
