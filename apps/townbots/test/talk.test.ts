import { describe, expect, it } from 'vitest';
import { LinePicker, Reactor, ShoutClock, ShoutFullWatch, TalkTimer, isBigRank, langLines, repliesFor, shoutLine } from '../src/talk';
import { Refusals } from '../src/refusals';
import type { RefusalSends } from '../src/refusals';
import type { TalkPlan } from '../src/settings';

const MIN = 60_000;

describe('ShoutClock (2026-11-24: one shout every 3-5 minutes across the programs)', () => {
  it('a program with every shouter shouts every 3-5 minutes', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 1);
    expect(clock.due()).toBe(false);
    t = 3 * MIN;
    expect(clock.due()).toBe(true);
    expect(clock.due()).toBe(false);
    t = 6 * MIN - 1;
    expect(clock.due()).toBe(false);
    t = 6 * MIN;
    expect(clock.due()).toBe(true);
  });

  it('a program with half of the shouters shouts half as often (6-10 minutes), so together it stays 3-5', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0.999999, () => t, 0.5);
    t = 10 * MIN - 1000;
    expect(clock.due()).toBe(false);
    t = 10 * MIN;
    expect(clock.due()).toBe(true);
  });

  it('takes its own gap from the settings (owner 2026-11-24: a busier chat), in seconds', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 1, [40, 100]);
    t = 39_000;
    expect(clock.due()).toBe(false);
    t = 40_000;
    expect(clock.due()).toBe(true);
    const late = new ShoutClock(() => 0.999999, () => t, 1, [40, 100]);
    t = 40_000 + 99_000;
    expect(late.due()).toBe(false);
    t = 40_000 + 100_000;
    expect(late.due()).toBe(true);
  });

  it('a program with no shouters never shouts', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 0);
    t = 999 * MIN;
    expect(clock.due()).toBe(false);
  });
});

describe('LinePicker', () => {
  it('never says a line it said among its last 20', () => {
    const lines = Array.from({ length: 25 }, (_, i) => `line ${i}`);
    let r = 0;
    const picker = new LinePicker(() => { r = (r + 0.37) % 1; return r; });
    const said: string[] = [];
    for (let i = 0; i < 200; i++) said.push(picker.pick(lines)!);
    for (let i = 20; i < said.length; i++) expect(said.slice(i - 20, i)).not.toContain(said[i]);
  });

  it('with few lines, never the same twice in a row; none with no lines', () => {
    const picker = new LinePicker(() => 0);
    const said = [picker.pick(['a', 'b']), picker.pick(['a', 'b']), picker.pick(['a', 'b'])];
    expect(said).toEqual(['a', 'b', 'a']);
    expect(picker.pick([])).toBeUndefined();
  });
});

describe('TalkTimer (a Vietnamese speaker\'s small talk)', () => {
  it('talks every 8-20 minutes when a player is near; with nobody near it waits and asks again', () => {
    let t = 0;
    const timer = new TalkTimer(() => 0, () => t);
    expect(timer.due(true)).toBe(false);
    t = 8 * MIN;
    expect(timer.due(false)).toBe(false);
    t = 8 * MIN + 1;
    expect(timer.due(true)).toBe(true);
    expect(timer.due(true)).toBe(false);
    t = 16 * MIN + 1;
    expect(timer.due(true)).toBe(true);
  });
});

describe('ShoutFullWatch (a Full Shout is an SM mode: SM_SHOUT15 4, SM_SHOUT30 5, SM_SHOUT001 24)', () => {
  it('on for the seconds the server gives, from one mode or from the list at login; off at 0', () => {
    let t = 0;
    const w = new ShoutFullWatch(() => t);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smMode', smType: 5, seconds: 100 } as never);
    expect(w.on()).toBe(true);
    t = 100_000;
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smModeAll', modes: [{ type: 0, seconds: 50 }, { type: 24, seconds: 60 }] } as never);
    expect(w.on()).toBe(true);
    w.onMessage({ type: 'smMode', smType: 24, seconds: 0 } as never);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smMode', smType: 0, seconds: 999 } as never);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smModeAll', modes: [{ type: 0, seconds: 50 }] } as never);
    expect(w.on()).toBe(false);
  });
});

const plan = (): TalkPlan => ({
  shouts: ['default shout'], viShouts: ['vi shout'], viLines: ['vi line'],
  langs: {
    th: { shouts: ['th shout'], lines: ['th line'], replies: ['th reply'], deaths: ['th died'], kills: ['th kill'], scripts: [] },
    pt: { shouts: [], lines: [], replies: ['pt reply'], deaths: [], kills: [], scripts: [] },
  },
});

describe('per-language talk (2026-11-25)', () => {
  const pickers = () => [new LinePicker(() => 0), new LinePicker(() => 0), new LinePicker(() => 0)] as const;

  it('a th bot shouts th lines', () => {
    const [a, b, c] = pickers();
    expect(shoutLine(plan(), 'th', a, b, c)).toBe('th shout');
  });

  it("a bot without lang keeps today's lines, a vi bot its own", () => {
    const [a, b, c] = pickers();
    expect(shoutLine(plan(), undefined, a, b, c)).toBe('default shout');
    expect(shoutLine(plan(), 'vi', a, b, c)).toBe('vi shout');
    expect(langLines(plan(), undefined, 'lines')).toEqual([]);
  });

  it('a language with an empty list or no entry falls back to the default shouts and replies', () => {
    const [a, b, c] = pickers();
    expect(shoutLine(plan(), 'pt', a, b, c)).toBe('default shout');
    expect(shoutLine(plan(), 'en', a, b, c)).toBe('default shout');
    expect(repliesFor(['default'], plan(), 'en')).toEqual(['default']);
    expect(repliesFor(['default'], plan(), undefined)).toEqual(['default']);
    expect(repliesFor(['default'], plan(), 'vi')).toEqual(['default']);
    expect(repliesFor(['default'], undefined, 'th')).toEqual(['default']);
    expect(repliesFor(['default'], { ...plan(), langs: { pt: { ...plan().langs!.pt!, replies: [] } } }, 'pt')).toEqual(['default']);
  });

  it('a pt bot answers a whisper in pt', () => {
    const calls: string[] = [];
    const sends = { whisper: (n: string, t: string) => calls.push(`${n} ${t}`) } as unknown as RefusalSends;
    const refusals = new Refusals(sends, repliesFor(['default'], plan(), 'pt'), () => 0, () => 0, {
      ownName: () => 'Abcd', isBot: () => false, ofObject: () => undefined, ofPlayer: () => undefined,
    });
    refusals.onMessage(0, { type: 'whisper', sender: 'Someone', recipient: 'Abcd', text: 'hi', fromId: 0, toId: 0, search: 0 } as never);
    expect(calls).toEqual(['Someone pt reply']);
  });

  it('only captain and boss ranks react to a kill', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter(isBigRank)).toEqual([3, 4, 5, 7]);
  });
});

describe('Reactor (a death or kill line, at most one a minute)', () => {
  it("says one line a minute at most, from the bot's language", () => {
    let t = 0;
    const said: string[] = [];
    const r = new Reactor(() => 0, () => t, (line) => said.push(line));
    r.react('death', plan(), 'th');
    r.react('death', plan(), 'th');
    t = 30_000;
    r.react('kill', plan(), 'th');
    expect(said).toEqual(['th died']);
    t = 60_000;
    r.react('kill', plan(), 'th');
    expect(said).toEqual(['th died', 'th kill']);
  });

  it('is silent with no language, vi, or no lines', () => {
    const said: string[] = [];
    const r = new Reactor(() => 0, () => 0, (line) => said.push(line));
    r.react('death', plan(), undefined);
    r.react('death', plan(), 'vi');
    r.react('death', plan(), 'pt');
    r.react('death', undefined, 'th');
    expect(said).toEqual([]);
  });
});
